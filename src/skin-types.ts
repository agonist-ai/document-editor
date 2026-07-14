// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import type {
  DocumentEditorProductId,
  DocumentEditorProjectId,
  DocumentEditorSkinId,
  ReviewStatus,
} from './document-types.js';

export type EditorDensity = 'compact' | 'comfortable';

export interface DocumentEditorCopy {
  title: string;
  emptyTitle: string;
  emptyBody: string;
  suggestionsTitle: string;
  noSuggestions: string;
  patchLabel: string;
  reviewStatusLabels: Record<ReviewStatus, string>;
}

export interface DocumentEditorSkin {
  id: DocumentEditorSkinId;
  density: EditorDensity;
  classNames: {
    root: string;
    sheet: string;
    block: string;
    rail: string;
    suggestion: string;
  };
  tokens: Record<string, string>;
  regions: string[];
  copy: DocumentEditorCopy;
}

export type PartialDocumentEditorSkin = Partial<Omit<DocumentEditorSkin, 'copy' | 'classNames'>> & {
  copy?: Partial<DocumentEditorCopy> & {
    reviewStatusLabels?: Partial<Record<ReviewStatus, string>>;
  };
  classNames?: Partial<DocumentEditorSkin['classNames']>;
};

export interface DocumentEditorSkinPreset {
  id: DocumentEditorSkinId;
  title: string;
  productId?: DocumentEditorProductId;
  skin: PartialDocumentEditorSkin;
}

export interface DocumentEditorSkinBinding {
  id: string;
  productId: DocumentEditorProductId;
  projectId?: DocumentEditorProjectId;
  editionId?: string;
  skinId: DocumentEditorSkinId;
  enabled: boolean;
  priority?: number;
}

export interface ResolveDocumentEditorSkinInput {
  productId: DocumentEditorProductId;
  projectId?: DocumentEditorProjectId;
  editionId?: string;
  skinId?: DocumentEditorSkinId;
  bindings?: readonly DocumentEditorSkinBinding[];
  presets?: readonly DocumentEditorSkinPreset[];
  aliases?: Readonly<Record<string, DocumentEditorSkinId>>;
  fallbackSkinId?: DocumentEditorSkinId;
  fallback?: PartialDocumentEditorSkin;
}
