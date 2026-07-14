import type { DocumentEditorCommandError } from './command-types.js';
import type { DocumentEditorAnchor, ReviewFindingInput } from './document-types.js';
import type { DocumentEditorState } from './state-types.js';
export declare function serializeDocumentEditorAnchor(anchor: DocumentEditorAnchor): string;
export declare function parseDocumentEditorAnchor(value: string): DocumentEditorAnchor;
export declare function isDocumentEditorAnchor(value: unknown): value is DocumentEditorAnchor;
export declare function normalizeFindingAnchors(input: ReviewFindingInput): DocumentEditorAnchor[];
export declare function withAnchorContext(anchor: DocumentEditorAnchor, revisionId: string, documentId: string): DocumentEditorAnchor;
export declare function validateAnchor(anchor: DocumentEditorAnchor, state: DocumentEditorState): DocumentEditorCommandError | null;
