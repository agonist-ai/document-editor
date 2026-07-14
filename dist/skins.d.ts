import type { DocumentEditorSkin, DocumentEditorSkinPreset, PartialDocumentEditorSkin, ResolveDocumentEditorSkinInput } from './skin-types.js';
export declare const DEFAULT_DOCUMENT_EDITOR_SKIN: DocumentEditorSkin;
/** Product-owned presets must be supplied by the active Edition. */
export declare const DOCUMENT_EDITOR_SKIN_PRESETS: readonly DocumentEditorSkinPreset[];
export declare function mergeDocumentEditorSkin(override?: PartialDocumentEditorSkin): DocumentEditorSkin;
export declare function resolveDocumentEditorSkin(input: ResolveDocumentEditorSkinInput): DocumentEditorSkin;
