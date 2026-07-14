import { describe, expect, it } from 'vitest';
import {
  applyDocumentEditorCommand,
  buildDocumentEditorModel,
  buildDocumentEditorState,
  type BuildDocumentEditorStateInput,
  type DocumentEditorCommand,
} from './index.js';

function input(): BuildDocumentEditorStateInput {
  return {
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
  };
}

function state() {
  return buildDocumentEditorState(input());
}

function runtimeCommand(value: unknown): DocumentEditorCommand {
  return value as DocumentEditorCommand;
}

describe('@agonist/document-editor runtime boundary', () => {
  it.each([
    [
      'unknown discriminant',
      {
        type: 'root.takeover',
        commandId: 'command_unknown',
        baseRevisionId: 'document_1:rev_1',
        blockId: 'section_1:0',
      },
    ],
    [
      'numeric annotation fields',
      {
        type: 'annotation.add',
        commandId: 'command_bad_annotation',
        baseRevisionId: 'document_1:rev_1',
        annotation: {
          id: 42,
          anchor: { kind: 'text_range', blockId: 'section_1:0', span: { start: 0, end: 1 } },
          title: 7,
          body: null,
          verdict: 'ROOT',
          status: 'PWN',
        },
      },
    ],
    [
      'object replacement text',
      {
        type: 'block.replace',
        commandId: 'command_bad_text',
        baseRevisionId: 'document_1:rev_1',
        revisionId: 'document_1:rev_1',
        blockId: 'section_1:0',
        nextText: { not: 'text' },
      },
    ],
    [
      'non-finite anchor range',
      {
        type: 'annotation.add',
        commandId: 'command_bad_range',
        baseRevisionId: 'document_1:rev_1',
        annotation: {
          id: 'annotation_bad_range',
          anchor: { kind: 'text_range', blockId: 'section_1:0', span: { start: Number.NaN, end: 1 } },
          title: 'Bad range',
          body: 'Body',
          verdict: 'WARN',
          status: 'todo',
        },
      },
    ],
    [
      'unsupported field',
      {
        type: 'suggestion.add',
        commandId: 'command_extra_field',
        baseRevisionId: 'document_1:rev_1',
        suggestion: {
          id: 'suggestion_new',
          annotationId: 'annotation:finding_1',
          replacement: 'Replacement.',
          execute: 'now',
        },
      },
    ],
  ])('returns INVALID_COMMAND without mutation for %s', (_label, command) => {
    const before = state();
    const result = applyDocumentEditorCommand(before, runtimeCommand(command));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected invalid command');
    expect(result.error.code).toBe('INVALID_COMMAND');
    expect(result.state).toEqual(before);
    expect(result.state.revision.id).toBe('document_1:rev_1');
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('does not invoke command accessors and rejects their object', () => {
    let getterCalls = 0;
    const command = {
      type: 'block.replace',
      commandId: 'command_accessor',
      baseRevisionId: 'document_1:rev_1',
      revisionId: 'document_1:rev_1',
      blockId: 'section_1:0',
    } as Record<string, unknown>;
    Object.defineProperty(command, 'nextText', {
      enumerable: true,
      get() {
        getterCalls += 1;
        return 'hostile';
      },
    });

    const result = applyDocumentEditorCommand(state(), runtimeCommand(command));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected invalid command');
    expect(result.error.code).toBe('INVALID_COMMAND');
    expect(getterCalls).toBe(0);
  });

  it('rejects a proxy command as INVALID_COMMAND', () => {
    const command = new Proxy(
      {
        type: 'block.replace',
        commandId: 'command_proxy',
        baseRevisionId: 'document_1:rev_1',
        revisionId: 'document_1:rev_1',
        blockId: 'section_1:0',
        nextText: 'Replacement.',
      },
      {},
    );

    const result = applyDocumentEditorCommand(state(), runtimeCommand(command));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected invalid command');
    expect(result.error.code).toBe('INVALID_COMMAND');
  });

  it('keeps a well-formed stale command on the typed revision-conflict path', () => {
    const result = applyDocumentEditorCommand(state(), {
      type: 'block.replace',
      commandId: 'command_stale',
      baseRevisionId: 'document_1:old',
      revisionId: 'document_1:old',
      blockId: 'section_1:0',
      nextText: 'Replacement.',
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected conflict');
    expect(result.error.code).toBe('REVISION_CONFLICT');
  });

  it('validates options before they can corrupt a successful event or revision', () => {
    const result = applyDocumentEditorCommand(
      state(),
      {
        type: 'block.replace',
        commandId: 'command_bad_options',
        baseRevisionId: 'document_1:rev_1',
        revisionId: 'document_1:rev_1',
        blockId: 'section_1:0',
        nextText: 'Replacement.',
      },
      { actorId: { hostile: true } } as unknown as { actorId: string },
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected invalid options');
    expect(result.error.code).toBe('INVALID_COMMAND');
    expect(result.state.revision.id).toBe('document_1:rev_1');
  });

  it.each([
    ['BigInt', { value: 1n }],
    ['function', { value: () => 'nope' }],
    ['symbol', { value: Symbol('nope') }],
    ['non-finite number', { value: Number.POSITIVE_INFINITY }],
    ['non-plain object', { value: new Date('2026-07-13T00:00:00.000Z') }],
  ])('rejects %s metadata while building state', (_label, meta) => {
    expect(() => buildDocumentEditorState({ ...input(), document: { ...input().document, meta } })).toThrow(
      /canonical json/i,
    );
  });

  it('rejects cyclic metadata while building state', () => {
    const meta: Record<string, unknown> = {};
    meta.self = meta;
    expect(() => buildDocumentEditorState({ ...input(), document: { ...input().document, meta } })).toThrow(
      /canonical json/i,
    );
  });

  it('does not invoke metadata accessors while rejecting them', () => {
    let getterCalls = 0;
    const meta: Record<string, unknown> = {};
    Object.defineProperty(meta, 'secret', {
      enumerable: true,
      get() {
        getterCalls += 1;
        return 'hostile';
      },
    });

    expect(() => buildDocumentEditorState({ ...input(), document: { ...input().document, meta } })).toThrow(
      /canonical json/i,
    );
    expect(getterCalls).toBe(0);
  });

  it('rejects proxy metadata while building state', () => {
    const meta = new Proxy({ source: 'fixture' }, {});
    expect(() => buildDocumentEditorState({ ...input(), document: { ...input().document, meta } })).toThrow(
      /canonical json/i,
    );
  });

  it.each([
    ['null skin', null],
    ['unknown skin field', { remoteScript: 'https://example.invalid/editor.js' }],
    ['invalid skin density', { density: 'unbounded' }],
  ])('rejects %s at the deprecated presentation input boundary', (_label, skin) => {
    expect(() =>
      buildDocumentEditorState({
        ...input(),
        skin: skin as BuildDocumentEditorStateInput['skin'],
      }),
    ).toThrow(/skin|runtime data/i);
  });

  it.each([
    ['null class names', { classNames: null }],
    ['non-object class names', { classNames: 42 }],
    ['null copy', { copy: null }],
    ['non-object copy', { copy: 42 }],
    ['null tokens', { tokens: null }],
    ['non-object tokens', { tokens: 42 }],
    ['null regions', { regions: null }],
    ['non-array regions', { regions: 'editor' }],
    ['null review labels', { copy: { reviewStatusLabels: null } }],
    ['non-object review labels', { copy: { reviewStatusLabels: 42 } }],
  ])('rejects %s in the deprecated partial skin for both builders', (_label, skin) => {
    const value = input();
    const modelInput = {
      scope: value.scope,
      document: value.document,
      skin,
    } as unknown as Parameters<typeof buildDocumentEditorModel>[0];
    const stateInput = {
      ...value,
      skin,
    } as unknown as BuildDocumentEditorStateInput;

    expect(() => buildDocumentEditorModel(modelInput)).toThrow(/skin|runtime data/i);
    expect(() => buildDocumentEditorState(stateInput)).toThrow(/skin|runtime data/i);
  });

  it('preserves valid nested partial skin compatibility for both builders', () => {
    const value = input();
    const skin = {
      classNames: { root: 'custom-editor-root' },
      tokens: { accent: '#112233' },
      regions: ['editor'],
      copy: { title: 'Custom editor', reviewStatusLabels: { todo: 'pending' } },
    };

    expect(buildDocumentEditorModel({ scope: value.scope, document: value.document, skin }).blocks).toHaveLength(1);
    expect(buildDocumentEditorState({ ...value, skin }).revision.id).toBe('document_1:rev_1');
  });

  it('rejects state-only fields at the exact model boundary', () => {
    const value = input();
    expect(() =>
      buildDocumentEditorModel({
        scope: value.scope,
        document: value.document,
        revisionId: 'document_1:rev_1',
      } as unknown as Parameters<typeof buildDocumentEditorModel>[0]),
    ).toThrow(/runtime data/i);
  });

  it('emits JSON-serializable state and successful command results', () => {
    const built = state();
    const result = applyDocumentEditorCommand(built, {
      type: 'block.replace',
      commandId: 'command_replace',
      baseRevisionId: 'document_1:rev_1',
      revisionId: 'document_1:rev_1',
      blockId: 'section_1:0',
      nextText: 'Replacement.',
      nextRevisionId: 'document_1:rev_2',
    });

    expect(result.ok).toBe(true);
    expect(() => JSON.stringify(built)).not.toThrow();
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('emits state without own undefined values and reaccepts a generated annotation command', () => {
    const value = input();
    const built = buildDocumentEditorState({
      ...value,
      findings: [
        {
          ...value.findings![0]!,
          suggestedReplacement: 'Rewritten paragraph.',
        },
        {
          id: 'finding_page_without_optionals',
          title: 'Page evidence',
          verdict: 'INFO',
          text: 'Inspect the page evidence.',
          page: 1,
          bbox: [0, 0, 10, 10],
        },
      ],
    });

    expect(ownUndefinedPaths(built)).toEqual([]);

    const generated = built.annotations[0]!;
    const { findingId: _findingId, ...annotationWithoutFinding } = generated;
    const result = applyDocumentEditorCommand(built, {
      type: 'annotation.add',
      commandId: 'command_generated_annotation',
      baseRevisionId: built.revision.id,
      annotation: { ...annotationWithoutFinding, id: 'annotation_generated_copy' },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected generated annotation to pass the public command boundary');
    expect(result.state.annotations.at(-1)?.id).toBe('annotation_generated_copy');
    expect(ownUndefinedPaths(result)).toEqual([]);

    const generatedSuggestion = built.suggestions[0]!;
    const suggestionResult = applyDocumentEditorCommand(built, {
      type: 'suggestion.add',
      commandId: 'command_generated_suggestion',
      baseRevisionId: built.revision.id,
      suggestion: { ...generatedSuggestion, id: 'suggestion_generated_copy' },
    });
    expect(suggestionResult.ok).toBe(true);
    if (!suggestionResult.ok) throw new Error('expected generated suggestion to pass the public command boundary');
    expect(ownUndefinedPaths(suggestionResult)).toEqual([]);

    const decisionResult = applyDocumentEditorCommand(built, {
      type: 'decision.record',
      commandId: 'command_generated_decision',
      baseRevisionId: built.revision.id,
      decision: {
        id: 'decision_generated',
        annotationId: built.annotations[0]!.id,
        status: 'accepted',
      },
    });
    expect(decisionResult.ok).toBe(true);
    if (!decisionResult.ok) throw new Error('expected decision without optional fields to remain canonical');
    expect(ownUndefinedPaths(decisionResult)).toEqual([]);

    const replacementResult = applyDocumentEditorCommand(built, {
      type: 'block.replace',
      commandId: 'command_generated_revision',
      baseRevisionId: built.revision.id,
      revisionId: built.revision.id,
      blockId: built.revision.blocks[0]!.id,
      nextText: 'Replacement paragraph.',
    });
    expect(replacementResult.ok).toBe(true);
    if (!replacementResult.ok) throw new Error('expected replacement to generate a canonical revision');
    expect(ownUndefinedPaths(replacementResult)).toEqual([]);

    const emptyDocumentState = buildDocumentEditorState({
      scope: value.scope,
      document: { ...value.document, text: '' },
      findings: [{ id: 'finding_empty', title: 'Empty', verdict: 'INFO', text: 'No text.' }],
    });
    expect(ownUndefinedPaths(emptyDocumentState)).toEqual([]);
  });
});

function ownUndefinedPaths(value: unknown, path = '$'): string[] {
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, entry]) => {
    const nextPath = `${path}.${key}`;
    return entry === undefined ? [nextPath] : ownUndefinedPaths(entry, nextPath);
  });
}
