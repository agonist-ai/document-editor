// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import type { DocumentEditorCommandError } from './command-types.js';
import type { DocumentEditorAnchor, DocumentTextSpan, ReviewFindingInput } from './document-types.js';
import { immutableSnapshot } from './immutable.js';
import type { DocumentEditorState } from './state-types.js';

export function serializeDocumentEditorAnchor(anchor: DocumentEditorAnchor): string {
  if (!isDocumentEditorAnchor(anchor)) throw new Error('Invalid document editor anchor');
  return JSON.stringify(anchor);
}

export function parseDocumentEditorAnchor(value: string): DocumentEditorAnchor {
  const parsed = JSON.parse(value) as unknown;
  if (!isDocumentEditorAnchor(parsed)) throw new Error('Invalid document editor anchor');
  return immutableSnapshot(parsed);
}

export function isDocumentEditorAnchor(value: unknown): value is DocumentEditorAnchor {
  if (!isRecord(value) || !optionalId(value.revisionId)) return false;
  if (value.kind === 'text_range') {
    return (
      optionalId(value.documentId) &&
      optionalId(value.blockId) &&
      optionalText(value.quote) &&
      isSpan(value.span)
    );
  }
  if (value.kind === 'page_bbox') {
    return (
      optionalId(value.documentId) &&
      optionalId(value.fileId) &&
      optionalText(value.quote) &&
      Number.isSafeInteger(value.page) &&
      (value.page as number) >= 1 &&
      isBBox(value.bbox)
    );
  }
  if (value.kind === 'plugin_ref') {
    return nonEmpty(value.pluginId) && nonEmpty(value.ref) && (value.data === undefined || isRecord(value.data));
  }
  return false;
}

export function normalizeFindingAnchors(input: ReviewFindingInput): DocumentEditorAnchor[] {
  const anchors = (input.anchors ?? []).map((anchor) => {
    if (!isDocumentEditorAnchor(anchor)) throw new Error('Invalid finding anchor');
    return immutableSnapshot(anchor);
  });
  const textSpan = input.textSpan ?? input.text_span;
  const quote = input.sourceQuote ?? input.source_quote;
  if (textSpan) {
    if (!isSpan(textSpan)) throw new Error('Invalid finding text span');
    anchors.push({
      kind: 'text_range',
      ...(input.revisionId === undefined ? {} : { revisionId: input.revisionId }),
      ...(input.documentId === undefined ? {} : { documentId: input.documentId }),
      ...(input.blockId === undefined ? {} : { blockId: input.blockId }),
      span: { ...textSpan },
      ...(quote === undefined ? {} : { quote }),
    });
  }
  if (input.page !== undefined || input.bbox !== undefined) {
    const candidate = {
      kind: 'page_bbox' as const,
      ...(input.revisionId === undefined ? {} : { revisionId: input.revisionId }),
      ...(input.documentId === undefined ? {} : { documentId: input.documentId }),
      ...(input.fileId === undefined ? {} : { fileId: input.fileId }),
      ...(input.page === undefined ? {} : { page: input.page }),
      ...(input.bbox === undefined ? {} : { bbox: input.bbox }),
      ...(quote === undefined ? {} : { quote }),
    };
    if (!isDocumentEditorAnchor(candidate)) throw new Error('Invalid finding page anchor');
    anchors.push(candidate);
  }
  return anchors;
}

export function withAnchorContext(
  anchor: DocumentEditorAnchor,
  revisionId: string,
  documentId: string,
): DocumentEditorAnchor {
  const next = immutableSnapshot(anchor);
  if (next.kind === 'text_range' || next.kind === 'page_bbox') {
    return { ...next, revisionId: next.revisionId ?? revisionId, documentId: next.documentId ?? documentId };
  }
  return { ...next, revisionId: next.revisionId ?? revisionId };
}

export function validateAnchor(
  anchor: DocumentEditorAnchor,
  state: DocumentEditorState,
): DocumentEditorCommandError | null {
  if (!isDocumentEditorAnchor(anchor)) return error('INVALID_ANCHOR', 'Anchor is not structurally valid.');
  if (anchor.revisionId && anchor.revisionId !== state.revision.id) {
    return {
      code: 'REVISION_CONFLICT',
      kind: 'stale_revision',
      message: 'Anchor targets a stale document revision.',
      expectedRevisionId: state.revision.id,
      receivedRevisionId: anchor.revisionId,
    };
  }
  if (anchor.kind === 'plugin_ref') {
    return state.plugins.some((plugin) => plugin.pluginId === anchor.pluginId)
      ? null
      : error('REFERENCE_NOT_FOUND', 'Anchor targets a missing plugin.');
  }
  if (anchor.documentId && anchor.documentId !== state.revision.documentId) {
    return error('REFERENCE_NOT_FOUND', 'Anchor targets a missing document.');
  }
  if (anchor.kind === 'page_bbox') {
    if (anchor.fileId && anchor.fileId !== state.document.id && anchor.fileId !== state.document.filename) {
      return error('REFERENCE_NOT_FOUND', 'Anchor targets a missing file.');
    }
    if (state.document.nPages !== undefined && anchor.page > state.document.nPages) {
      return error('ANCHOR_OUT_OF_RANGE', 'Page anchor is outside the current document.');
    }
    return null;
  }
  const block = anchor.blockId
    ? state.revision.blocks.find((candidate) => candidate.id === anchor.blockId)
    : undefined;
  if (anchor.blockId && !block) return error('REFERENCE_NOT_FOUND', 'Anchor targets a missing block.');
  const maxLength = block?.text.length ?? state.revision.content.length;
  return anchor.span.end > maxLength
    ? error('ANCHOR_OUT_OF_RANGE', 'Text anchor is outside the current revision range.')
    : null;
}

function isSpan(value: unknown): value is DocumentTextSpan {
  return (
    isRecord(value) &&
    Number.isSafeInteger(value.start) &&
    Number.isSafeInteger(value.end) &&
    (value.start as number) >= 0 &&
    (value.start as number) <= (value.end as number)
  );
}

function isBBox(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((part) => typeof part === 'number' && Number.isFinite(part)) &&
    value[0] <= value[2] &&
    value[1] <= value[3]
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function optionalId(value: unknown): boolean {
  return value === undefined || nonEmpty(value);
}
function optionalText(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}
function error(code: 'INVALID_ANCHOR' | 'REFERENCE_NOT_FOUND' | 'ANCHOR_OUT_OF_RANGE', message: string) {
  return { code, message } as const;
}
