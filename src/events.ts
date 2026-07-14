// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import type {
  ApplyDocumentEditorCommandOptions,
  CanonicalDocumentEditorCommand,
  DocumentEditorCommandEvent,
} from './command-types.js';
import { immutableSnapshot } from './immutable.js';
import type { DocumentEditorState } from './state-types.js';

export function buildCommandEvent(
  state: DocumentEditorState,
  command: CanonicalDocumentEditorCommand,
  baseRevisionId: string,
  options: ApplyDocumentEditorCommandOptions,
): DocumentEditorCommandEvent {
  const eventId = options.eventId ?? `event:${command.commandId}`;
  const idempotencyKey = options.idempotencyKey ?? command.commandId;
  if (!eventId.trim() || !idempotencyKey.trim()) throw new Error('Event identifiers must not be empty');
  return immutableSnapshot({
    id: eventId,
    idempotencyKey,
    commandId: command.commandId,
    type: command.type,
    scope: state.scope,
    revisionId: state.revision.id,
    baseRevisionId,
    resultRevisionId: state.revision.id,
    ...(options.now === undefined ? {} : { at: options.now }),
    payload: redactCommandPayload(command),
  });
}

function redactCommandPayload(command: CanonicalDocumentEditorCommand): Record<string, unknown> {
  if (command.type === 'annotation.add') {
    return {
      annotationId: command.annotation.id,
      ...(command.annotation.findingId === undefined ? {} : { findingId: command.annotation.findingId }),
      anchorKind: command.annotation.anchor.kind,
      verdict: command.annotation.verdict,
      status: command.annotation.status,
    };
  }
  if (command.type === 'suggestion.add') {
    return {
      suggestionId: command.suggestion.id,
      annotationId: command.suggestion.annotationId,
      replacementLength: command.suggestion.replacement.length,
      ...(command.suggestion.confidence === undefined ? {} : { confidence: command.suggestion.confidence }),
    };
  }
  if (command.type === 'decision.record') {
    return {
      decisionId: command.decision.id,
      annotationId: command.decision.annotationId,
      ...(command.decision.variantId === undefined ? {} : { variantId: command.decision.variantId }),
      status: command.decision.status,
    };
  }
  return {
    blockId: command.blockId,
    receivedRevisionId: command.revisionId,
    ...(command.nextRevisionId === undefined ? {} : { nextRevisionId: command.nextRevisionId }),
    nextTextLength: command.nextText.length,
  };
}
