// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import type { DocumentEditorRevisionId, DocumentEditorScope } from './document-types.js';
import type {
  DocumentAnnotation,
  DocumentEditorDecision,
  DocumentEditorState,
  DocumentSuggestionVariant,
} from './state-types.js';

interface CommandMetadata {
  commandId: string;
  baseRevisionId: DocumentEditorRevisionId;
}

export type DocumentEditorCommand = CommandMetadata &
  (
    | { type: 'annotation.add'; annotation: DocumentAnnotation }
    | { type: 'suggestion.add'; suggestion: DocumentSuggestionVariant }
    | { type: 'decision.record'; decision: DocumentEditorDecision }
    | {
        type: 'block.replace';
        revisionId: DocumentEditorRevisionId;
        blockId: string;
        nextText: string;
        nextRevisionId?: DocumentEditorRevisionId;
      }
  );

export type CanonicalDocumentEditorCommand = DocumentEditorCommand & {
  commandId: string;
  baseRevisionId: DocumentEditorRevisionId;
};

export type DocumentEditorCommandErrorCode =
  | 'REVISION_CONFLICT'
  | 'BLOCK_NOT_FOUND'
  | 'ANCHOR_OUT_OF_RANGE'
  | 'INVALID_ANCHOR'
  | 'REFERENCE_NOT_FOUND'
  | 'DUPLICATE_ID'
  | 'INVALID_COMMAND';

interface CommandErrorBase {
  code: DocumentEditorCommandErrorCode;
  message: string;
  expectedRevisionId?: DocumentEditorRevisionId;
  receivedRevisionId?: DocumentEditorRevisionId;
}

export interface DocumentEditorRevisionConflict extends CommandErrorBase {
  code: 'REVISION_CONFLICT';
  kind: 'stale_revision' | 'compare_and_swap';
  expectedRevisionId: DocumentEditorRevisionId;
  receivedRevisionId: DocumentEditorRevisionId;
}

export type DocumentEditorCommandError =
  | DocumentEditorRevisionConflict
  | (CommandErrorBase & { code: Exclude<DocumentEditorCommandErrorCode, 'REVISION_CONFLICT'> });

export interface DocumentEditorCommandEvent {
  id: string;
  idempotencyKey: string;
  commandId: string;
  type: DocumentEditorCommand['type'];
  scope: DocumentEditorScope;
  /** @deprecated Use resultRevisionId. */
  revisionId: DocumentEditorRevisionId;
  baseRevisionId: DocumentEditorRevisionId;
  resultRevisionId: DocumentEditorRevisionId;
  at?: string;
  payload: Record<string, unknown>;
}

export type DocumentEditorCommandResult =
  | {
      ok: true;
      state: DocumentEditorState;
      command: CanonicalDocumentEditorCommand;
      event: DocumentEditorCommandEvent;
    }
  | { ok: false; state: DocumentEditorState; error: DocumentEditorCommandError };

export interface ApplyDocumentEditorCommandOptions {
  eventId?: string;
  idempotencyKey?: string;
  now?: string;
  actorId?: string;
}
