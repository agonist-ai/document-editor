// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import { validateAnchor, withAnchorContext } from './anchors.js';
import {
  countFindings,
  mapFindingsToBlocks,
  normalizeFinding,
  severityForFindings,
} from './findings.js';
import { assertUniqueIds, immutableSnapshot } from './immutable.js';
import {
  assertBuildDocumentEditorModelInput,
  assertBuildDocumentEditorStateInput,
} from './runtime-validation.js';
import type {
  BuildDocumentEditorModelInput,
  BuildDocumentEditorStateInput,
  DocumentAnnotation,
  DocumentBlock,
  DocumentEditorModel,
  DocumentEditorState,
  DocumentSuggestionVariant,
} from './state-types.js';
import { mergeDocumentEditorSkin } from './skins.js';
import { splitDocumentTextWithRanges } from './text.js';

export function buildDocumentEditorModel(input: BuildDocumentEditorModelInput): DocumentEditorModel {
  assertBuildDocumentEditorModelInput(input);
  if (input.skin !== undefined) mergeDocumentEditorSkin(input.skin);
  const split = splitDocumentTextWithRanges(input.document.text);
  const normalized = (input.findings ?? []).map(normalizeFinding);
  assertUniqueIds(
    normalized.map((finding) => finding.id),
    'finding',
  );
  const findings = normalized.filter((finding) => finding.relevant);
  const rawBlocks = split.blocks.map((block) => block.text);
  const { blockIndexByFinding, findingIdsByBlock } = mapFindingsToBlocks(rawBlocks, findings);
  const findingById = new Map(findings.map((finding) => [finding.id, finding]));
  const blocks = split.blocks.map((slice, index): DocumentBlock => {
    const findingIds = findingIdsByBlock[index] ?? [];
    const blockFindings = findingIds
      .map((id) => findingById.get(id))
      .filter((finding): finding is NonNullable<typeof finding> => Boolean(finding));
    return {
      id: `${input.document.sectionId}:${index}`,
      index,
      text: slice.text,
      range: { ...slice.range },
      findingIds,
      severity: severityForFindings(blockFindings),
    };
  });
  return immutableSnapshot({
    scope: input.scope,
    document: input.document,
    blocks,
    findings,
    findingIdsByBlock,
    blockIndexByFinding,
    counts: countFindings(findings),
    separator: split.separator,
  });
}

export function buildDocumentEditorState(input: BuildDocumentEditorStateInput): DocumentEditorState {
  assertBuildDocumentEditorStateInput(input);
  const model = buildDocumentEditorModel({
    scope: input.scope,
    document: input.document,
    ...(input.findings === undefined ? {} : { findings: input.findings }),
    ...(input.skin === undefined ? {} : { skin: input.skin }),
  });
  const documentId = input.document.id ?? input.scope.documentId ?? input.document.sectionId;
  const revisionId = input.revisionId ?? `${documentId}:rev_1`;
  const plugins = immutableSnapshot(input.plugins ?? []);
  assertUniqueIds(
    plugins.map((plugin) => plugin.pluginId),
    'plugin',
  );
  const blocks = model.blocks.map((block) => ({
    ...block,
    range: { ...block.range },
    findingIds: [...block.findingIds],
  }));
  const findings = model.findings.map((finding) => ({
    ...finding,
    anchors: finding.anchors.map((anchor) => withAnchorContext(anchor, revisionId, documentId)),
  }));
  const findingById = new Map(findings.map((finding) => [finding.id, finding]));
  const annotations = findings.map((finding): DocumentAnnotation => {
    const blockIndex = model.blockIndexByFinding[finding.id] ?? 0;
    const block = blocks[blockIndex] ?? blocks[0];
    const anchor = finding.anchors[0] ?? defaultTextAnchor(revisionId, block);
    return {
      id: `annotation:${finding.id}`,
      anchor: withAnchorContext(anchor, revisionId, documentId),
      findingId: finding.id,
      title: finding.title,
      body: finding.text,
      verdict: finding.verdict,
      status: 'todo',
      ...(input.createdAt === undefined ? {} : { createdAt: input.createdAt }),
    };
  });
  const suggestions = annotations.flatMap((annotation): DocumentSuggestionVariant[] => {
    const finding = annotation.findingId ? findingById.get(annotation.findingId) : undefined;
    return finding?.suggestedReplacement
      ? [
          {
            id: `suggestion:${annotation.id}:1`,
            annotationId: annotation.id,
            replacement: finding.suggestedReplacement,
            ...(finding.confidence === undefined ? {} : { confidence: finding.confidence }),
          },
        ]
      : [];
  });
  const revision = {
    id: revisionId,
    documentId,
    ...(input.createdAt === undefined ? {} : { createdAt: input.createdAt }),
    ...(input.authorId === undefined ? {} : { authorId: input.authorId }),
    content: input.document.text,
    blocks,
    separator: model.separator,
    immutable: true as const,
  };
  const state = immutableSnapshot({
    scope: { ...input.scope, documentId },
    document: { ...input.document, id: documentId },
    revision,
    revisions: [revision],
    findings,
    annotations,
    suggestions,
    decisions: [],
    plugins,
  });
  for (const annotation of state.annotations) {
    const anchorError = validateAnchor(annotation.anchor, state);
    if (anchorError) throw new Error(anchorError.message);
  }
  for (const finding of state.findings) {
    for (const anchor of finding.anchors) {
      const anchorError = validateAnchor(anchor, state);
      if (anchorError) throw new Error(anchorError.message);
    }
  }
  return state;
}

function defaultTextAnchor(revisionId: string, block: DocumentBlock | undefined) {
  const text = block?.text ?? '';
  return {
    kind: 'text_range' as const,
    revisionId,
    ...(block === undefined ? {} : { blockId: block.id }),
    span: { start: 0, end: text.length },
    quote: text.slice(0, 220),
  };
}
