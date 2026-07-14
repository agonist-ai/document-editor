import { describe, expect, it } from 'vitest';
import {
  applyDocumentEditorCommand,
  buildDocumentEditorState,
  isDocumentEditorAnchor,
  parseDocumentEditorAnchor,
  serializeDocumentEditorAnchor,
  type DocumentEditorAnchor,
} from './index.js';

function state() {
  return buildDocumentEditorState({
    scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
    revisionId: 'document_1:rev_1',
    document: {
      id: 'document_1',
      filename: 'fixture.pdf',
      kind: 'pdf',
      sectionId: 'section_1',
      title: 'Fixture',
      text: 'First block.\n\nSecond block.',
      nPages: 2,
    },
    plugins: [{ pluginId: 'plugin_evidence', title: 'Evidence' }],
  });
}

function annotationCommand(anchor: DocumentEditorAnchor, id = 'annotation_1') {
  return {
    type: 'annotation.add' as const,
    commandId: `command_${id}`,
    baseRevisionId: 'document_1:rev_1',
    annotation: {
      id,
      anchor,
      title: 'Review note',
      body: 'Check this range.',
      verdict: 'WARN' as const,
      status: 'todo' as const,
    },
  };
}

describe('@agonist/document-editor anchor boundary', () => {
  it.each([
    { kind: 'text_range', span: { start: 0.5, end: 2 } },
    { kind: 'text_range', span: { start: -1, end: 2 } },
    { kind: 'text_range', span: { start: 3, end: 2 } },
    { kind: 'page_bbox', page: 1.5, bbox: [0, 0, 1, 1] },
    { kind: 'page_bbox', page: 1, bbox: [5, 0, 1, 1] },
    { kind: 'page_bbox', page: 1, bbox: [0, 5, 1, 1] },
    { kind: 'plugin_ref', pluginId: '', ref: 'row_1' },
    { kind: 'plugin_ref', pluginId: 'plugin_evidence', ref: '' },
  ])('rejects malformed safe-integer or ordered anchor values: %#', (anchor) => {
    expect(isDocumentEditorAnchor(anchor)).toBe(false);
  });

  it('round-trips a structurally valid anchor', () => {
    const anchor: DocumentEditorAnchor = {
      kind: 'page_bbox',
      revisionId: 'document_1:rev_1',
      documentId: 'document_1',
      page: 2,
      bbox: [10, 20, 30, 40],
    };
    expect(parseDocumentEditorAnchor(serializeDocumentEditorAnchor(anchor))).toEqual(anchor);
  });

  it.each([
    [
      'missing block',
      { kind: 'text_range', revisionId: 'document_1:rev_1', documentId: 'document_1', blockId: 'missing', span: { start: 0, end: 1 } },
    ],
    [
      'wrong document',
      { kind: 'text_range', revisionId: 'document_1:rev_1', documentId: 'other', blockId: 'section_1:0', span: { start: 0, end: 1 } },
    ],
    [
      'page outside document',
      { kind: 'page_bbox', revisionId: 'document_1:rev_1', documentId: 'document_1', page: 3, bbox: [0, 0, 1, 1] },
    ],
    [
      'missing plugin',
      { kind: 'plugin_ref', revisionId: 'document_1:rev_1', pluginId: 'missing', ref: 'row_1' },
    ],
  ] as const)('rejects an anchor with a dangling %s reference', (_label, anchor) => {
    const result = applyDocumentEditorCommand(state(), annotationCommand(anchor as DocumentEditorAnchor));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected invalid anchor');
    expect(result.error.code).toMatch(/ANCHOR|REFERENCE/);
  });

  it('accepts text, page, and plugin anchors only when every supplied reference exists', () => {
    const anchors: DocumentEditorAnchor[] = [
      {
        kind: 'text_range',
        revisionId: 'document_1:rev_1',
        documentId: 'document_1',
        blockId: 'section_1:0',
        span: { start: 0, end: 5 },
      },
      {
        kind: 'page_bbox',
        revisionId: 'document_1:rev_1',
        documentId: 'document_1',
        page: 2,
        bbox: [10, 20, 30, 40],
      },
      {
        kind: 'plugin_ref',
        revisionId: 'document_1:rev_1',
        pluginId: 'plugin_evidence',
        ref: 'row_1',
      },
    ];

    let current = state();
    anchors.forEach((anchor, index) => {
      const result = applyDocumentEditorCommand(current, annotationCommand(anchor, `annotation_${index + 1}`));
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected valid anchor');
      current = result.state;
    });
  });

  it('validates every persisted finding anchor, not only the first display anchor', () => {
    expect(() =>
      buildDocumentEditorState({
        scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
        revisionId: 'document_1:rev_1',
        document: {
          id: 'document_1',
          filename: 'fixture.txt',
          kind: 'text',
          sectionId: 'section_1',
          title: 'Fixture',
          text: 'First block.',
        },
        findings: [
          {
            id: 'finding_1',
            title: 'Finding',
            verdict: 'WARN',
            text: 'Finding body.',
            anchors: [
              { kind: 'text_range', blockId: 'section_1:0', span: { start: 0, end: 1 } },
              { kind: 'plugin_ref', pluginId: 'missing', ref: 'row_1' },
            ],
          },
        ],
      }),
    ).toThrow(/missing plugin/i);
  });
});
