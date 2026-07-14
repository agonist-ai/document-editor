import { describe, expect, it } from 'vitest';
import { applyDocumentEditorCommand, buildDocumentEditorState } from './index.js';

function state() {
  return buildDocumentEditorState({
    scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
    revisionId: 'document_1:rev_1',
    document: {
      id: 'document_1',
      filename: 'fixture.txt',
      kind: 'text',
      sectionId: 'section_1',
      title: 'Fixture',
      text: 'Original paragraph.',
      meta: { provenance: { source: 'fixture' } },
    },
    findings: [
      {
        id: 'finding_1',
        title: 'Needs review',
        verdict: 'WARN',
        text: 'Review this paragraph.',
        textSpan: { start: 0, end: 8 },
      },
    ],
    plugins: [{ pluginId: 'plugin_evidence', title: 'Evidence', meta: { mode: { id: 'safe' } } }],
  });
}

describe('@agonist/document-editor command reducer', () => {
  it('returns a typed stale compare-and-swap conflict for every command family', () => {
    const result = applyDocumentEditorCommand(state(), {
      type: 'annotation.add',
      commandId: 'command_stale',
      baseRevisionId: 'document_1:old',
      annotation: {
        id: 'annotation_new',
        anchor: { kind: 'text_range', blockId: 'section_1:0', span: { start: 0, end: 1 } },
        title: 'Note',
        body: 'Body',
        verdict: 'WARN',
        status: 'todo',
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected stale conflict');
    expect(result.error).toMatchObject({
      code: 'REVISION_CONFLICT',
      kind: 'stale_revision',
      expectedRevisionId: 'document_1:rev_1',
      receivedRevisionId: 'document_1:old',
    });
  });

  it.each([
    [
      'dangling suggestion annotation',
      {
        type: 'suggestion.add',
        commandId: 'command_suggestion',
        baseRevisionId: 'document_1:rev_1',
        suggestion: { id: 'suggestion_new', annotationId: 'missing', replacement: 'Replacement' },
      },
    ],
    [
      'dangling decision annotation',
      {
        type: 'decision.record',
        commandId: 'command_decision_annotation',
        baseRevisionId: 'document_1:rev_1',
        decision: { id: 'decision_new', annotationId: 'missing', status: 'accepted' },
      },
    ],
    [
      'dangling decision variant',
      {
        type: 'decision.record',
        commandId: 'command_decision_variant',
        baseRevisionId: 'document_1:rev_1',
        decision: {
          id: 'decision_new',
          annotationId: 'annotation:finding_1',
          variantId: 'missing',
          status: 'accepted',
        },
      },
    ],
  ] as const)('rejects %s IDs', (_label, command) => {
    const result = applyDocumentEditorCommand(state(), command);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected dangling reference');
    expect(result.error.code).toBe('REFERENCE_NOT_FOUND');
  });

  it.each([
    [
      'annotation',
      {
        type: 'annotation.add',
        commandId: 'command_duplicate_annotation',
        baseRevisionId: 'document_1:rev_1',
        annotation: {
          id: 'annotation:finding_1',
          anchor: { kind: 'text_range', blockId: 'section_1:0', span: { start: 0, end: 1 } },
          title: 'Duplicate',
          body: 'Duplicate',
          verdict: 'WARN',
          status: 'todo',
        },
      },
    ],
  ] as const)('rejects duplicate %s IDs', (_label, command) => {
    const result = applyDocumentEditorCommand(state(), command);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected duplicate id');
    expect(result.error.code).toBe('DUPLICATE_ID');
  });

  it('rejects duplicate finding and plugin IDs while building canonical state', () => {
    const duplicateFinding = {
      id: 'finding_same',
      title: 'Duplicate',
      verdict: 'WARN' as const,
      text: 'Duplicate.',
    };
    const base = {
      scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
      document: {
        id: 'document_1',
        filename: 'fixture.txt',
        kind: 'text' as const,
        sectionId: 'section_1',
        title: 'Fixture',
        text: 'Text.',
      },
    };

    expect(() => buildDocumentEditorState({ ...base, findings: [duplicateFinding, duplicateFinding] })).toThrow(
      /duplicate finding/i,
    );
    expect(() =>
      buildDocumentEditorState({
        ...base,
        plugins: [
          { pluginId: 'plugin_same', title: 'One' },
          { pluginId: 'plugin_same', title: 'Two' },
        ],
      }),
    ).toThrow(/duplicate plugin/i);
  });

});
