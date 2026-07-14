// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import { validateAnchor } from './anchors.js';
import { commandError, revisionConflict, snapshotCommand } from './command-helpers.js';
import type {
  ApplyDocumentEditorCommandOptions,
  CanonicalDocumentEditorCommand,
  DocumentEditorCommand,
  DocumentEditorCommandError,
  DocumentEditorCommandResult,
} from './command-types.js';
import { buildCommandEvent } from './events.js';
import { immutableSnapshot } from './immutable.js';
import { snapshotCommandOptions } from './runtime-validation.js';
import type { DocumentEditorState } from './state-types.js';
import { replaceRevisionBlock } from './text.js';

export function applyDocumentEditorCommand(
  state: DocumentEditorState,
  inputCommand: DocumentEditorCommand,
  options: ApplyDocumentEditorCommandOptions = {},
): DocumentEditorCommandResult {
  const current = immutableSnapshot(state);
  let command: CanonicalDocumentEditorCommand;
  let canonicalOptions: ApplyDocumentEditorCommandOptions;
  try {
    command = snapshotCommand(current, inputCommand);
    canonicalOptions = snapshotCommandOptions(options);
  } catch {
    return failure(current, commandError('INVALID_COMMAND', 'Command failed runtime validation.'));
  }
  const conflict = revisionConflict(current, command);
  if (conflict) return failure(current, conflict);

  const transition = applyTransition(current, command, canonicalOptions);
  if ('error' in transition) return failure(current, transition.error);
  try {
    const event = buildCommandEvent(transition.state, command, current.revision.id, canonicalOptions);
    return Object.freeze({ ok: true, state: transition.state, command, event });
  } catch {
    return failure(current, commandError('INVALID_COMMAND', 'Command event identifiers are invalid.'));
  }
}

function applyTransition(
  state: DocumentEditorState,
  command: CanonicalDocumentEditorCommand,
  options: ApplyDocumentEditorCommandOptions,
): { state: DocumentEditorState } | { error: DocumentEditorCommandError } {
  if (command.type === 'annotation.add') {
    if (state.annotations.some((item) => item.id === command.annotation.id)) {
      return { error: commandError('DUPLICATE_ID', 'Annotation id already exists.') };
    }
    if (command.annotation.findingId && !state.findings.some((item) => item.id === command.annotation.findingId)) {
      return { error: commandError('REFERENCE_NOT_FOUND', 'Annotation targets a missing finding.') };
    }
    const anchorError = validateAnchor(command.annotation.anchor, state);
    if (anchorError) return { error: anchorError };
    return {
      state: nextState(state, { annotations: [...state.annotations, command.annotation] }),
    };
  }

  if (command.type === 'suggestion.add') {
    if (state.suggestions.some((item) => item.id === command.suggestion.id)) {
      return { error: commandError('DUPLICATE_ID', 'Suggestion id already exists.') };
    }
    if (!state.annotations.some((item) => item.id === command.suggestion.annotationId)) {
      return { error: commandError('REFERENCE_NOT_FOUND', 'Suggestion targets a missing annotation.') };
    }
    return { state: nextState(state, { suggestions: [...state.suggestions, command.suggestion] }) };
  }

  if (command.type === 'decision.record') {
    if (state.decisions.some((item) => item.id === command.decision.id)) {
      return { error: commandError('DUPLICATE_ID', 'Decision id already exists.') };
    }
    if (!state.annotations.some((item) => item.id === command.decision.annotationId)) {
      return { error: commandError('REFERENCE_NOT_FOUND', 'Decision targets a missing annotation.') };
    }
    if (command.decision.variantId) {
      const variant = state.suggestions.find((item) => item.id === command.decision.variantId);
      if (!variant || variant.annotationId !== command.decision.annotationId) {
        return { error: commandError('REFERENCE_NOT_FOUND', 'Decision targets a missing suggestion variant.') };
      }
    }
    return { state: nextState(state, { decisions: [...state.decisions, command.decision] }) };
  }

  const blockIndex = state.revision.blocks.findIndex((block) => block.id === command.blockId);
  if (blockIndex < 0) return { error: commandError('BLOCK_NOT_FOUND', 'Command targets a missing document block.') };
  const nextRevisionId = command.nextRevisionId ?? `${state.revision.id}:${command.commandId}`;
  if (!nextRevisionId.trim() || nextRevisionId === state.revision.id) {
    return {
      error: {
        code: 'REVISION_CONFLICT',
        kind: 'compare_and_swap',
        message: 'Replacement must create a distinct revision.',
        expectedRevisionId: `${state.revision.id}:<next>`,
        receivedRevisionId: nextRevisionId,
      },
    };
  }
  if (state.revisions.some((revision) => revision.id === nextRevisionId)) {
    return { error: commandError('DUPLICATE_ID', 'Revision id already exists.') };
  }
  const replacement = replaceRevisionBlock(state.revision, blockIndex, command.nextText);
  const { createdAt: previousCreatedAt, authorId: previousAuthorId, ...revisionBase } = state.revision;
  const createdAt = options.now ?? previousCreatedAt;
  const authorId = options.actorId ?? previousAuthorId;
  const revision = {
    ...revisionBase,
    id: nextRevisionId,
    parentId: state.revision.id,
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(authorId === undefined ? {} : { authorId }),
    content: replacement.content,
    blocks: replacement.blocks,
    immutable: true as const,
  };
  return {
    state: nextState(state, {
      document: { ...state.document, text: replacement.content },
      revision,
      revisions: [...state.revisions, revision],
    }),
  };
}

function nextState(state: DocumentEditorState, patch: Partial<DocumentEditorState>): DocumentEditorState {
  return immutableSnapshot({ ...state, ...patch });
}

function failure(state: DocumentEditorState, error: DocumentEditorCommandError): DocumentEditorCommandResult {
  return Object.freeze({ ok: false, state, error: immutableSnapshot(error) });
}
