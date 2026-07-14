import type { DocumentTextSpan } from './document-types.js';
import type { DocumentBlock, DocumentRevision } from './state-types.js';
export interface SplitDocumentOptions {
    maxChunkLength?: number;
}
export interface PatchNoteOptions {
    label?: string;
    maxBodyLength?: number;
}
interface TextSlice {
    text: string;
    range: DocumentTextSpan;
}
interface SplitWithRangesResult {
    blocks: TextSlice[];
    separator: string;
}
export declare function splitDocumentText(text: string, options?: SplitDocumentOptions): {
    blocks: string[];
    separator: string;
};
export declare function splitDocumentTextWithRanges(text: string, options?: SplitDocumentOptions): SplitWithRangesResult;
export declare function replaceRevisionBlock(revision: DocumentRevision, blockIndex: number, nextText: string): {
    content: string;
    blocks: DocumentBlock[];
};
export declare function plainText(markdown: string): string;
export declare function updateBlockText(blocks: readonly string[], blockIndex: number, nextValue: string, separator: string): string;
export declare function buildPatchNote(finding: {
    title: string;
    text: string;
}, options?: PatchNoteOptions): string;
export {};
