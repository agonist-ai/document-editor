import type { ApplyDocumentEditorCommandOptions, DocumentEditorCommand, DocumentEditorCommandResult } from './command-types.js';
import type { DocumentEditorState } from './state-types.js';
export declare function applyDocumentEditorCommand(state: DocumentEditorState, inputCommand: DocumentEditorCommand, options?: ApplyDocumentEditorCommandOptions): DocumentEditorCommandResult;
