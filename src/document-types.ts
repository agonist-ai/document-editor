// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

export type DocumentEditorProductId = string;
export type DocumentEditorProjectId = string;
export type DocumentEditorWorkspaceId = string;
export type DocumentEditorDocumentId = string;
export type DocumentEditorRevisionId = string;
export type DocumentEditorBlockId = string;
export type DocumentEditorPluginId = string;
export type DocumentEditorSkinId = string;

export type DocumentKind =
  | 'text'
  | 'markdown'
  | 'html'
  | 'pdf'
  | 'docx'
  | 'dxf'
  | 'dwg'
  | 'ifc'
  | 'zip'
  | 'unknown';

export type DocumentEditorVerdict = 'FAIL' | 'WARN' | 'PASS' | 'INFO';
export type ReviewStatus = 'todo' | 'accepted' | 'rejected' | 'rewritten';
export type DocumentEditorDecisionStatus = ReviewStatus;
export type DocumentBBox = readonly [number, number, number, number];

export interface DocumentTextSpan {
  start: number;
  end: number;
}

export interface DocumentEditorScope {
  workspaceId: DocumentEditorWorkspaceId;
  productId: DocumentEditorProductId;
  projectId: DocumentEditorProjectId;
  documentId?: DocumentEditorDocumentId;
}

export type DocumentEditorAnchor =
  | {
      kind: 'text_range';
      revisionId?: DocumentEditorRevisionId;
      documentId?: DocumentEditorDocumentId;
      blockId?: DocumentEditorBlockId;
      span: DocumentTextSpan;
      quote?: string;
    }
  | {
      kind: 'page_bbox';
      revisionId?: DocumentEditorRevisionId;
      documentId?: DocumentEditorDocumentId;
      fileId?: string;
      page: number;
      bbox: DocumentBBox;
      quote?: string;
    }
  | {
      kind: 'plugin_ref';
      revisionId?: DocumentEditorRevisionId;
      pluginId: DocumentEditorPluginId;
      ref: string;
      data?: Record<string, unknown>;
    };

export interface ReviewDocument {
  id?: DocumentEditorDocumentId;
  filename: string;
  kind: DocumentKind;
  sectionId: string;
  title: string;
  text: string;
  nPages?: number;
  meta?: Record<string, unknown>;
}

export interface ReviewFindingInput {
  id?: string;
  criticId?: string;
  critic_id?: string;
  title: string;
  section?: string;
  pd_section?: string;
  normRefs?: string[];
  norm_refs?: string[];
  verdict: DocumentEditorVerdict;
  text: string;
  relevant?: boolean;
  anchors?: DocumentEditorAnchor[];
  revisionId?: DocumentEditorRevisionId;
  documentId?: DocumentEditorDocumentId;
  blockId?: DocumentEditorBlockId;
  textSpan?: DocumentTextSpan;
  text_span?: DocumentTextSpan;
  sourceQuote?: string;
  source_quote?: string;
  page?: number;
  bbox?: DocumentBBox;
  fileId?: string;
  suggestedReplacement?: string;
  suggested_replacement?: string;
  confidence?: number;
}

export interface ReviewFinding {
  id: string;
  title: string;
  section: string;
  normRefs: string[];
  verdict: DocumentEditorVerdict;
  text: string;
  relevant: boolean;
  anchors: DocumentEditorAnchor[];
  suggestedReplacement?: string;
  confidence?: number;
}
