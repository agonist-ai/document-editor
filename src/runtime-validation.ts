// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import type { ApplyDocumentEditorCommandOptions, DocumentEditorCommand } from './command-types.js';
import type { DocumentEditorAnchor } from './document-types.js';
import { immutableSnapshot } from './immutable.js';
import type {
  BuildDocumentEditorModelInput,
  BuildDocumentEditorStateInput,
} from './state-types.js';

const LIMITS = Object.freeze({
  depth: 16,
  nodes: 50_000,
  objectKeys: 256,
  arrayItems: 10_000,
  keyLength: 256,
  idLength: 512,
  shortTextLength: 4_096,
  longTextLength: 16 * 1024 * 1024,
});

const DOCUMENT_KINDS = new Set(['text', 'markdown', 'html', 'pdf', 'docx', 'dxf', 'dwg', 'ifc', 'zip', 'unknown']);
const VERDICTS = new Set(['FAIL', 'WARN', 'PASS', 'INFO']);
const REVIEW_STATUSES = new Set(['todo', 'accepted', 'rejected', 'rewritten']);

export function snapshotRuntimeCommand(value: unknown): DocumentEditorCommand {
  assertCanonicalJsonData(value, 'Command');
  let snapshot: unknown;
  try {
    snapshot = immutableSnapshot(value);
  } catch {
    throw new Error('Command must contain canonical JSON data.');
  }
  assertCommand(snapshot);
  return snapshot as DocumentEditorCommand;
}

export function snapshotCommandOptions(value: unknown): ApplyDocumentEditorCommandOptions {
  assertCanonicalJsonData(value, 'Command options');
  let snapshot: unknown;
  try {
    snapshot = immutableSnapshot(value);
  } catch {
    throw new Error('Command options must contain canonical JSON data.');
  }
  const options = record(snapshot);
  exactKeys(options, ['eventId', 'idempotencyKey', 'now', 'actorId']);
  optionalId(options, 'eventId');
  optionalId(options, 'idempotencyKey');
  optionalText(options, 'now', LIMITS.shortTextLength);
  optionalId(options, 'actorId');
  return snapshot as ApplyDocumentEditorCommandOptions;
}

export function assertBuildDocumentEditorModelInput(value: unknown): asserts value is BuildDocumentEditorModelInput {
  assertCanonicalJsonData(value, 'Document editor model input');
  const input = record(value);
  exactKeys(input, ['scope', 'document', 'findings', 'skin']);
  assertScope(input.scope);
  assertDocument(input.document);
  optionalArray(input, 'findings', assertFinding, LIMITS.arrayItems);
  if ('skin' in input) record(input.skin);
}

export function assertBuildDocumentEditorStateInput(value: unknown): asserts value is BuildDocumentEditorStateInput {
  assertCanonicalJsonData(value, 'Document editor state input');
  const input = record(value);
  exactKeys(input, ['scope', 'document', 'findings', 'skin', 'revisionId', 'createdAt', 'authorId', 'plugins']);
  assertScope(input.scope);
  assertDocument(input.document);
  optionalArray(input, 'findings', assertFinding, LIMITS.arrayItems);
  optionalId(input, 'revisionId');
  optionalText(input, 'createdAt', LIMITS.shortTextLength);
  optionalId(input, 'authorId');
  optionalArray(input, 'plugins', assertPlugin, 1_024);
  if ('skin' in input) record(input.skin);
}

function assertCommand(value: unknown): void {
  const command = record(value);
  const type = command.type;
  if (typeof type !== 'string') invalid();
  optionalId(command, 'commandId');
  optionalId(command, 'baseRevisionId');

  if (type === 'annotation.add') {
    exactKeys(command, ['type', 'commandId', 'baseRevisionId', 'annotation']);
    assertAnnotation(command.annotation);
    return;
  }
  if (type === 'suggestion.add') {
    exactKeys(command, ['type', 'commandId', 'baseRevisionId', 'suggestion']);
    assertSuggestion(command.suggestion);
    return;
  }
  if (type === 'decision.record') {
    exactKeys(command, ['type', 'commandId', 'baseRevisionId', 'decision']);
    assertDecision(command.decision);
    return;
  }
  if (type === 'block.replace') {
    exactKeys(command, [
      'type',
      'commandId',
      'baseRevisionId',
      'revisionId',
      'blockId',
      'nextText',
      'nextRevisionId',
    ]);
    requiredId(command.revisionId);
    requiredId(command.blockId);
    requiredText(command.nextText, LIMITS.longTextLength);
    optionalId(command, 'nextRevisionId');
    return;
  }
  invalid();
}

function assertAnnotation(value: unknown): void {
  const annotation = record(value);
  exactKeys(annotation, ['id', 'anchor', 'findingId', 'title', 'body', 'verdict', 'status', 'createdAt']);
  requiredId(annotation.id);
  assertAnchor(annotation.anchor);
  optionalId(annotation, 'findingId');
  requiredText(annotation.title, LIMITS.shortTextLength, true);
  requiredText(annotation.body, LIMITS.longTextLength);
  if (typeof annotation.verdict !== 'string' || !VERDICTS.has(annotation.verdict)) invalid();
  if (typeof annotation.status !== 'string' || !REVIEW_STATUSES.has(annotation.status)) invalid();
  optionalText(annotation, 'createdAt', LIMITS.shortTextLength);
}

function assertSuggestion(value: unknown): void {
  const suggestion = record(value);
  exactKeys(suggestion, ['id', 'annotationId', 'replacement', 'confidence', 'explanation']);
  requiredId(suggestion.id);
  requiredId(suggestion.annotationId);
  requiredText(suggestion.replacement, LIMITS.longTextLength);
  optionalConfidence(suggestion, 'confidence');
  optionalText(suggestion, 'explanation', LIMITS.longTextLength);
}

function assertDecision(value: unknown): void {
  const decision = record(value);
  exactKeys(decision, ['id', 'annotationId', 'variantId', 'status', 'actorId', 'createdAt']);
  requiredId(decision.id);
  requiredId(decision.annotationId);
  optionalId(decision, 'variantId');
  if (typeof decision.status !== 'string' || !REVIEW_STATUSES.has(decision.status)) invalid();
  optionalId(decision, 'actorId');
  optionalText(decision, 'createdAt', LIMITS.shortTextLength);
}

function assertScope(value: unknown): void {
  const scope = record(value);
  exactKeys(scope, ['workspaceId', 'productId', 'projectId', 'documentId']);
  requiredId(scope.workspaceId);
  requiredId(scope.productId);
  requiredId(scope.projectId);
  optionalId(scope, 'documentId');
}

function assertDocument(value: unknown): void {
  const document = record(value);
  exactKeys(document, ['id', 'filename', 'kind', 'sectionId', 'title', 'text', 'nPages', 'meta']);
  optionalId(document, 'id');
  requiredText(document.filename, LIMITS.shortTextLength, true);
  if (typeof document.kind !== 'string' || !DOCUMENT_KINDS.has(document.kind)) invalid();
  requiredId(document.sectionId);
  requiredText(document.title, LIMITS.shortTextLength, true);
  requiredText(document.text, LIMITS.longTextLength);
  if ('nPages' in document && (!Number.isSafeInteger(document.nPages) || Number(document.nPages) < 1)) invalid();
  if ('meta' in document) record(document.meta);
}

function assertFinding(value: unknown): void {
  const finding = record(value);
  exactKeys(finding, [
    'id', 'criticId', 'critic_id', 'title', 'section', 'pd_section', 'normRefs', 'norm_refs', 'verdict', 'text',
    'relevant', 'anchors', 'revisionId', 'documentId', 'blockId', 'textSpan', 'text_span', 'sourceQuote',
    'source_quote', 'page', 'bbox', 'fileId', 'suggestedReplacement', 'suggested_replacement', 'confidence',
  ]);
  optionalId(finding, 'id');
  optionalId(finding, 'criticId');
  optionalId(finding, 'critic_id');
  requiredText(finding.title, LIMITS.shortTextLength, true);
  optionalText(finding, 'section', LIMITS.shortTextLength);
  optionalText(finding, 'pd_section', LIMITS.shortTextLength);
  optionalStringArray(finding, 'normRefs', 256);
  optionalStringArray(finding, 'norm_refs', 256);
  if (typeof finding.verdict !== 'string' || !VERDICTS.has(finding.verdict)) invalid();
  requiredText(finding.text, LIMITS.longTextLength);
  if ('relevant' in finding && typeof finding.relevant !== 'boolean') invalid();
  optionalArray(finding, 'anchors', assertAnchor, 256);
  optionalId(finding, 'revisionId');
  optionalId(finding, 'documentId');
  optionalId(finding, 'blockId');
  optionalSpan(finding, 'textSpan');
  optionalSpan(finding, 'text_span');
  optionalText(finding, 'sourceQuote', LIMITS.longTextLength);
  optionalText(finding, 'source_quote', LIMITS.longTextLength);
  if ('page' in finding && (!Number.isSafeInteger(finding.page) || Number(finding.page) < 1)) invalid();
  if ('bbox' in finding) assertBBox(finding.bbox);
  optionalId(finding, 'fileId');
  optionalText(finding, 'suggestedReplacement', LIMITS.longTextLength);
  optionalText(finding, 'suggested_replacement', LIMITS.longTextLength);
  optionalConfidence(finding, 'confidence');
}

function assertPlugin(value: unknown): void {
  const plugin = record(value);
  exactKeys(plugin, ['pluginId', 'title', 'regions', 'commandTypes', 'meta']);
  requiredId(plugin.pluginId);
  requiredText(plugin.title, LIMITS.shortTextLength, true);
  optionalStringArray(plugin, 'regions', 256);
  optionalStringArray(plugin, 'commandTypes', 256);
  if ('meta' in plugin) record(plugin.meta);
}

function assertAnchor(value: unknown): asserts value is DocumentEditorAnchor {
  const anchor = record(value);
  optionalId(anchor, 'revisionId');
  if (anchor.kind === 'text_range') {
    exactKeys(anchor, ['kind', 'revisionId', 'documentId', 'blockId', 'span', 'quote']);
    optionalId(anchor, 'documentId');
    optionalId(anchor, 'blockId');
    assertSpan(anchor.span);
    optionalText(anchor, 'quote', LIMITS.longTextLength);
    return;
  }
  if (anchor.kind === 'page_bbox') {
    exactKeys(anchor, ['kind', 'revisionId', 'documentId', 'fileId', 'page', 'bbox', 'quote']);
    optionalId(anchor, 'documentId');
    optionalId(anchor, 'fileId');
    if (!Number.isSafeInteger(anchor.page) || Number(anchor.page) < 1) invalid();
    assertBBox(anchor.bbox);
    optionalText(anchor, 'quote', LIMITS.longTextLength);
    return;
  }
  if (anchor.kind === 'plugin_ref') {
    exactKeys(anchor, ['kind', 'revisionId', 'pluginId', 'ref', 'data']);
    requiredId(anchor.pluginId);
    requiredText(anchor.ref, LIMITS.longTextLength, true);
    if ('data' in anchor) record(anchor.data);
    return;
  }
  invalid();
}

function assertSpan(value: unknown): void {
  const span = record(value);
  exactKeys(span, ['start', 'end']);
  if (
    !Number.isSafeInteger(span.start) ||
    !Number.isSafeInteger(span.end) ||
    Number(span.start) < 0 ||
    Number(span.start) > Number(span.end)
  ) invalid();
}

function assertBBox(value: unknown): void {
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    value.some((part) => typeof part !== 'number' || !Number.isFinite(part) || Math.abs(part) > 1_000_000_000) ||
    Number(value[0]) > Number(value[2]) ||
    Number(value[1]) > Number(value[3])
  ) invalid();
}

function assertCanonicalJsonData(value: unknown, label: string): void {
  try {
    visitJson(value, 0, { nodes: 0 }, new WeakSet<object>());
    structuredClone(value);
  } catch {
    throw new Error(`${label} must contain canonical JSON data.`);
  }
}

function visitJson(value: unknown, depth: number, budget: { nodes: number }, ancestors: WeakSet<object>): void {
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'string') {
    if (value.length > LIMITS.longTextLength) invalid();
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) invalid();
    return;
  }
  if (typeof value !== 'object' || depth > LIMITS.depth) invalid();
  const object = value as object;
  if (ancestors.has(object) || ++budget.nodes > LIMITS.nodes) invalid();
  const prototype = Object.getPrototypeOf(object);
  const isArray = Array.isArray(object);
  let arrayLength = 0;
  if (isArray) {
    if (prototype !== Array.prototype) invalid();
    const lengthDescriptor = Object.getOwnPropertyDescriptor(object, 'length');
    if (!lengthDescriptor || !('value' in lengthDescriptor) || !Number.isSafeInteger(lengthDescriptor.value)) {
      invalid();
    }
    arrayLength = Number(lengthDescriptor.value);
    if (arrayLength > LIMITS.arrayItems) invalid();
  } else if (prototype !== Object.prototype && prototype !== null) {
    invalid();
  }
  const keys = Reflect.ownKeys(object);
  if (keys.length > LIMITS.objectKeys && !isArray) invalid();
  ancestors.add(object);
  try {
    let arrayValues = 0;
    for (const key of keys) {
      if (typeof key !== 'string' || key.length > LIMITS.keyLength) invalid();
      const descriptor = Object.getOwnPropertyDescriptor(object, key);
      if (!descriptor || !('value' in descriptor)) invalid();
      if (isArray && key === 'length') continue;
      if (!descriptor.enumerable) invalid();
      if (isArray) {
        const index = Number(key);
        if (!/^(?:0|[1-9]\d*)$/u.test(key) || !Number.isSafeInteger(index) || index >= arrayLength) invalid();
        arrayValues += 1;
      }
      visitJson(descriptor.value, depth + 1, budget, ancestors);
    }
    if (isArray && arrayValues !== arrayLength) invalid();
  } finally {
    ancestors.delete(object);
  }
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid();
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) invalid();
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) invalid();
}

function requiredId(value: unknown): void {
  if (typeof value !== 'string' || !value.trim() || value.length > LIMITS.idLength) invalid();
}

function optionalId(value: Record<string, unknown>, key: string): void {
  if (key in value) requiredId(value[key]);
}

function requiredText(value: unknown, maxLength: number, nonEmpty = false): void {
  if (typeof value !== 'string' || value.length > maxLength || (nonEmpty && !value.trim())) invalid();
}

function optionalText(value: Record<string, unknown>, key: string, maxLength: number): void {
  if (key in value) requiredText(value[key], maxLength);
}

function optionalConfidence(value: Record<string, unknown>, key: string): void {
  if (
    key in value &&
    (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || Number(value[key]) < 0 || Number(value[key]) > 1)
  ) invalid();
}

function optionalArray(
  value: Record<string, unknown>,
  key: string,
  validate: (entry: unknown) => void,
  maxLength: number,
): void {
  if (!(key in value)) return;
  const entries = value[key];
  if (!Array.isArray(entries) || entries.length > maxLength) invalid();
  entries.forEach(validate);
}

function optionalStringArray(value: Record<string, unknown>, key: string, maxLength: number): void {
  optionalArray(value, key, (entry) => requiredText(entry, LIMITS.shortTextLength), maxLength);
}

function optionalSpan(value: Record<string, unknown>, key: string): void {
  if (key in value) assertSpan(value[key]);
}

function invalid(): never {
  throw new Error('Invalid document editor runtime data.');
}
