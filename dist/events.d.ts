import type { ApplyDocumentEditorCommandOptions, CanonicalDocumentEditorCommand, DocumentEditorCommandEvent } from './command-types.js';
import type { DocumentEditorState } from './state-types.js';
export declare function buildCommandEvent(state: DocumentEditorState, command: CanonicalDocumentEditorCommand, baseRevisionId: string, options: ApplyDocumentEditorCommandOptions): DocumentEditorCommandEvent;
