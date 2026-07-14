import type { CanonicalDocumentEditorCommand, DocumentEditorCommand, DocumentEditorCommandError, DocumentEditorRevisionConflict } from './command-types.js';
import type { DocumentEditorState } from './state-types.js';
export declare function snapshotCommand(state: DocumentEditorState, command: DocumentEditorCommand): CanonicalDocumentEditorCommand;
export declare function revisionConflict(state: DocumentEditorState, command: CanonicalDocumentEditorCommand): DocumentEditorRevisionConflict | null;
export declare function commandError(code: Exclude<DocumentEditorCommandError['code'], 'REVISION_CONFLICT'>, message: string): DocumentEditorCommandError;
