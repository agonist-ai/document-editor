import type { DocumentEditorAnchor, DocumentEditorDecisionStatus, DocumentEditorDocumentId, DocumentEditorRevisionId, DocumentEditorScope, DocumentEditorVerdict, DocumentTextSpan, ReviewDocument, ReviewFinding, ReviewFindingInput, ReviewStatus } from './document-types.js';
import type { PartialDocumentEditorSkin } from './skin-types.js';
export interface DocumentBlock {
    id: string;
    index: number;
    text: string;
    range: DocumentTextSpan;
    findingIds: string[];
    severity: DocumentEditorVerdict | null;
}
export interface DocumentEditorModel {
    scope: DocumentEditorScope;
    document: ReviewDocument;
    blocks: DocumentBlock[];
    findings: ReviewFinding[];
    findingIdsByBlock: Record<number, string[]>;
    blockIndexByFinding: Record<string, number>;
    counts: Record<DocumentEditorVerdict, number>;
    separator: string;
}
export interface DocumentRevision {
    id: DocumentEditorRevisionId;
    documentId: DocumentEditorDocumentId;
    parentId?: DocumentEditorRevisionId;
    createdAt?: string;
    authorId?: string;
    content: string;
    blocks: DocumentBlock[];
    separator: string;
    immutable: true;
    meta?: Record<string, unknown>;
}
export interface DocumentAnnotation {
    id: string;
    anchor: DocumentEditorAnchor;
    findingId?: string;
    title: string;
    body: string;
    verdict: DocumentEditorVerdict;
    status: ReviewStatus;
    createdAt?: string;
}
export interface DocumentSuggestionVariant {
    id: string;
    annotationId: string;
    replacement: string;
    confidence?: number;
    explanation?: string;
}
export interface DocumentEditorDecision {
    id: string;
    annotationId: string;
    variantId?: string;
    status: DocumentEditorDecisionStatus;
    actorId?: string;
    createdAt?: string;
}
export interface DocumentEditorPluginContribution {
    pluginId: string;
    title: string;
    regions?: string[];
    commandTypes?: string[];
    meta?: Record<string, unknown>;
}
export interface DocumentEditorState {
    scope: DocumentEditorScope;
    document: ReviewDocument;
    revision: DocumentRevision;
    revisions: DocumentRevision[];
    findings: ReviewFinding[];
    annotations: DocumentAnnotation[];
    suggestions: DocumentSuggestionVariant[];
    decisions: DocumentEditorDecision[];
    plugins: DocumentEditorPluginContribution[];
}
export interface BuildDocumentEditorModelInput {
    scope: DocumentEditorScope;
    document: ReviewDocument;
    findings?: ReviewFindingInput[];
    /** @deprecated Presentation is resolved separately and never persisted. */
    skin?: PartialDocumentEditorSkin;
}
export interface BuildDocumentEditorStateInput extends BuildDocumentEditorModelInput {
    revisionId?: DocumentEditorRevisionId;
    createdAt?: string;
    authorId?: string;
    plugins?: DocumentEditorPluginContribution[];
}
