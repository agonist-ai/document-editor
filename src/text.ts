// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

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

export function splitDocumentText(
  text: string,
  options: SplitDocumentOptions = {},
): { blocks: string[]; separator: string } {
  const result = splitDocumentTextWithRanges(text, options);
  return { blocks: result.blocks.map((block) => block.text), separator: result.separator };
}

export function splitDocumentTextWithRanges(
  text: string,
  options: SplitDocumentOptions = {},
): SplitWithRangesResult {
  const paragraph = splitAt(text, /(?:\r\n|\n|\r)[\t ]*(?:\r\n|\n|\r)+(?:[\t ]*)/g);
  if (paragraph.blocks.length > 1) return paragraph;

  const lines = splitAt(text, /\r\n|\n|\r/g);
  if (lines.blocks.length > 1) return lines;

  const contentRange = trimRange(text, 0, text.length);
  if (!contentRange) return { blocks: [], separator: '\n\n' };
  const max = options.maxChunkLength ?? 900;
  if (!Number.isSafeInteger(max) || max < 1) throw new Error('maxChunkLength must be a positive safe integer');
  return { blocks: chunkRange(text, contentRange, max), separator: '\n\n' };
}

export function replaceRevisionBlock(
  revision: DocumentRevision,
  blockIndex: number,
  nextText: string,
): { content: string; blocks: DocumentBlock[] } {
  const target = revision.blocks[blockIndex];
  if (!target) throw new Error('Document block does not exist');
  const content =
    revision.content.slice(0, target.range.start) + nextText + revision.content.slice(target.range.end);
  const delta = nextText.length - (target.range.end - target.range.start);
  const blocks = revision.blocks.map((block, index): DocumentBlock => {
    if (index === blockIndex) {
      return { ...block, text: nextText, range: { start: block.range.start, end: block.range.start + nextText.length } };
    }
    if (block.range.start >= target.range.end) {
      return {
        ...block,
        findingIds: [...block.findingIds],
        range: { start: block.range.start + delta, end: block.range.end + delta },
      };
    }
    return { ...block, findingIds: [...block.findingIds], range: { ...block.range } };
  });
  return { content, blocks };
}

export function plainText(markdown: string): string {
  return markdown.replace(/[`*_#[\]()>{}|]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function updateBlockText(
  blocks: readonly string[],
  blockIndex: number,
  nextValue: string,
  separator: string,
): string {
  return blocks.map((block, index) => (index === blockIndex ? nextValue : block)).join(separator);
}

export function buildPatchNote(
  finding: { title: string; text: string },
  options: PatchNoteOptions = {},
): string {
  const body = plainText(finding.text).slice(0, options.maxBodyLength ?? 220);
  const label = options.label ?? 'Editor note';
  return `[${label}: ${finding.title}${body ? ` - ${body}` : ''}]`;
}

function splitAt(text: string, separatorPattern: RegExp): SplitWithRangesResult {
  const ranges: DocumentTextSpan[] = [];
  let cursor = 0;
  let separator = '';
  for (const match of text.matchAll(separatorPattern)) {
    const start = match.index;
    if (start === undefined) continue;
    const range = trimRange(text, cursor, start);
    if (range) ranges.push(range);
    separator ||= match[0];
    cursor = start + match[0].length;
  }
  const finalRange = trimRange(text, cursor, text.length);
  if (finalRange) ranges.push(finalRange);
  return {
    blocks: ranges.map((range) => ({ text: text.slice(range.start, range.end), range })),
    separator: separator || '\n\n',
  };
}

function trimRange(text: string, start: number, end: number): DocumentTextSpan | undefined {
  while (start < end && /\s/u.test(text[start] ?? '')) start += 1;
  while (end > start && /\s/u.test(text[end - 1] ?? '')) end -= 1;
  return start < end ? { start, end } : undefined;
}

function chunkRange(text: string, range: DocumentTextSpan, max: number): TextSlice[] {
  const blocks: TextSlice[] = [];
  let cursor = range.start;
  while (cursor < range.end) {
    while (cursor < range.end && /\s/u.test(text[cursor] ?? '')) cursor += 1;
    if (cursor >= range.end) break;
    let end = Math.min(cursor + max, range.end);
    if (end < range.end) {
      const candidate = text.slice(cursor, end).search(/\s+\S*$/u);
      if (candidate > 0) end = cursor + candidate;
    }
    const trimmed = trimRange(text, cursor, end);
    if (trimmed) blocks.push({ text: text.slice(trimmed.start, trimmed.end), range: trimmed });
    cursor = Math.max(end, cursor + 1);
  }
  return blocks;
}
