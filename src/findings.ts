// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import { normalizeFindingAnchors } from './anchors.js';
import type { DocumentEditorVerdict, ReviewFinding, ReviewFindingInput } from './document-types.js';
import { plainText } from './text.js';

const STOP_WORDS = new Set([
  'если',
  'или',
  'для',
  'как',
  'что',
  'это',
  'при',
  'раздел',
  'документ',
  'проект',
  'проверка',
  'нарушение',
  'соответствие',
  'требование',
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'text',
  'document',
]);

export function normalizeFinding(input: ReviewFindingInput, index = 0): ReviewFinding {
  const id = input.id ?? input.criticId ?? input.critic_id ?? `finding_${index + 1}`;
  const suggestedReplacement = input.suggestedReplacement ?? input.suggested_replacement;
  if (!id) throw new Error('Finding id must not be empty');
  return {
    id,
    title: input.title,
    section: input.section ?? input.pd_section ?? '',
    normRefs: [...(input.normRefs ?? input.norm_refs ?? [])],
    verdict: input.verdict,
    text: input.text,
    relevant: input.relevant ?? true,
    anchors: normalizeFindingAnchors(input),
    ...(suggestedReplacement === undefined ? {} : { suggestedReplacement }),
    ...(input.confidence === undefined ? {} : { confidence: input.confidence }),
  };
}

export function mapFindingsToBlocks(
  blocks: readonly string[],
  findings: readonly ReviewFinding[],
): { blockIndexByFinding: Record<string, number>; findingIdsByBlock: Record<number, string[]> } {
  const blockIndexByFinding: Record<string, number> = {};
  const findingIdsByBlock: Record<number, string[]> = {};
  if (blocks.length === 0) return { blockIndexByFinding, findingIdsByBlock };
  findings.forEach((finding, findingIndex) => {
    let bestIndex = findingIndex % blocks.length;
    let bestScore = 0;
    blocks.forEach((block, blockIndex) => {
      const score = scoreBlock(block, finding);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = blockIndex;
      }
    });
    blockIndexByFinding[finding.id] = bestIndex;
    findingIdsByBlock[bestIndex] = [...(findingIdsByBlock[bestIndex] ?? []), finding.id];
  });
  return { blockIndexByFinding, findingIdsByBlock };
}

export function severityForFindings(
  findings: readonly Pick<ReviewFinding, 'verdict'>[],
): DocumentEditorVerdict | null {
  if (findings.some((finding) => finding.verdict === 'FAIL')) return 'FAIL';
  if (findings.some((finding) => finding.verdict === 'WARN')) return 'WARN';
  if (findings.some((finding) => finding.verdict === 'INFO')) return 'INFO';
  if (findings.some((finding) => finding.verdict === 'PASS')) return 'PASS';
  return null;
}

export function countFindings(
  findings: readonly Pick<ReviewFinding, 'verdict'>[],
): Record<DocumentEditorVerdict, number> {
  return findings.reduce<Record<DocumentEditorVerdict, number>>(
    (counts, finding) => {
      counts[finding.verdict] += 1;
      return counts;
    },
    { FAIL: 0, WARN: 0, PASS: 0, INFO: 0 },
  );
}

function scoreBlock(block: string, finding: ReviewFinding): number {
  const blockText = block.toLowerCase();
  return tokenize(findingSource(finding)).reduce((score, token) => {
    if (!blockText.includes(token)) return score;
    return score + (finding.title.toLowerCase().includes(token) ? 3 : 1);
  }, 0);
}

function findingSource(finding: ReviewFinding): string {
  const quotes = finding.anchors
    .map((anchor) => ('quote' in anchor ? anchor.quote : undefined))
    .filter(Boolean)
    .join(' ');
  return [
    finding.title,
    finding.section,
    finding.normRefs.join(' '),
    plainText(finding.text),
    finding.suggestedReplacement,
    quotes,
  ].join(' ');
}

function tokenize(value: string): string[] {
  const matches = value.toLowerCase().match(/[a-zа-яё0-9.-]{4,}/gi) ?? [];
  return [...new Set(matches.filter((word) => !STOP_WORDS.has(word)))].slice(0, 40);
}
