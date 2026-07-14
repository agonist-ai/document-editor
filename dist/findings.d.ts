import type { DocumentEditorVerdict, ReviewFinding, ReviewFindingInput } from './document-types.js';
export declare function normalizeFinding(input: ReviewFindingInput, index?: number): ReviewFinding;
export declare function mapFindingsToBlocks(blocks: readonly string[], findings: readonly ReviewFinding[]): {
    blockIndexByFinding: Record<string, number>;
    findingIdsByBlock: Record<number, string[]>;
};
export declare function severityForFindings(findings: readonly Pick<ReviewFinding, 'verdict'>[]): DocumentEditorVerdict | null;
export declare function countFindings(findings: readonly Pick<ReviewFinding, 'verdict'>[]): Record<DocumentEditorVerdict, number>;
