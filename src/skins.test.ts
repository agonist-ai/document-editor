import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_EDITOR_SKIN_PRESETS,
  applyDocumentEditorCommand,
  buildDocumentEditorModel,
  buildDocumentEditorState,
  mergeDocumentEditorSkin,
  resolveDocumentEditorSkin,
  type DocumentEditorSkinPreset,
} from './index.js';

const PRESETS: DocumentEditorSkinPreset[] = [
  {
    id: 'editorial-review-v1',
    title: 'Editorial review',
    productId: 'editorial-app',
    skin: {
      id: 'editorial-review-v1',
      density: 'compact',
      classNames: {
        root: 'editorial-root',
        sheet: 'editorial-sheet',
        block: 'editorial-block',
        rail: 'editorial-rail',
        suggestion: 'editorial-suggestion',
      },
      tokens: {
        accent: '#006666',
        surface: '#fffef8',
        text: '#111111',
        danger: '#aa0000',
        warning: '#996600',
      },
      regions: ['editor', 'evidence', 'rewrite'],
      copy: { title: 'Editorial desk', suggestionsTitle: 'Rewrite options' },
    },
  },
  {
    id: 'technical-review-v2',
    title: 'Technical review',
    productId: 'technical-app',
    skin: {
      id: 'technical-review-v2',
      density: 'comfortable',
      classNames: {
        root: 'technical-root',
        sheet: 'technical-sheet',
        block: 'technical-block',
        rail: 'technical-rail',
        suggestion: 'technical-suggestion',
      },
      tokens: {
        accent: '#334455',
        surface: '#ffffff',
        text: '#0f172a',
        danger: '#bb0000',
        warning: '#885500',
      },
      regions: ['editor', 'audit', 'files'],
      copy: { title: 'Technical desk', suggestionsTitle: 'Corrections' },
    },
  },
];

const DOCUMENT_INPUT = {
  scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
  revisionId: 'document_1:rev_1',
  document: {
    id: 'document_1',
    filename: 'fixture.txt',
    kind: 'text' as const,
    sectionId: 'section_1',
    title: 'Fixture',
    text: 'Original paragraph.\n\nSecond paragraph.',
  },
};

describe('@agonist/document-editor presentation boundary', () => {
  it('ships no product-owned presets and uses a canonical versioned default ID', () => {
    expect(DOCUMENT_EDITOR_SKIN_PRESETS).toEqual([]);
    expect(resolveDocumentEditorSkin({ productId: 'neutral' }).id).toMatch(/-v[1-9]\d*$/);
  });

  it.each([
    ['null id', { id: null }],
    ['undefined id', { id: undefined }],
    ['non-string id', { id: 42 }],
    ['null density', { density: null }],
    ['undefined density', { density: undefined }],
    ['non-string density', { density: 42 }],
  ])('rejects explicitly present %s at the partial skin merge boundary', (_label, skin) => {
    expect(() =>
      mergeDocumentEditorSkin(skin as unknown as Parameters<typeof mergeDocumentEditorSkin>[0]),
    ).toThrow(/skin (id|density)/i);
  });

  it('resolves legacy aliases only as input and always emits the canonical preset ID', () => {
    const resolved = resolveDocumentEditorSkin({
      productId: 'editorial-app',
      skinId: 'legacy.editorial',
      presets: PRESETS,
      aliases: { 'legacy.editorial': 'editorial-review-v1' },
    });
    expect(resolved.id).toBe('editorial-review-v1');
    expect(JSON.stringify(resolved)).not.toContain('legacy.editorial');
  });

  it('can migrate an old default ID to the bundled canonical default', () => {
    const resolved = resolveDocumentEditorSkin({
      productId: 'neutral',
      skinId: 'legacy.default',
      aliases: { 'legacy.default': 'agonist-document-editor-v1' },
    });
    expect(resolved.id).toBe('agonist-document-editor-v1');
  });

  it.each([
    ['explicit cross-product skin', { skinId: 'technical-review-v2' }],
    ['unknown explicit skin', { skinId: 'missing-review-v1' }],
    [
      'cross-product bound skin',
      {
        bindings: [
          {
            id: 'binding_editorial',
            productId: 'editorial-app',
            skinId: 'technical-review-v2',
            enabled: true,
          },
        ],
      },
    ],
    [
      'unknown bound skin',
      {
        bindings: [
          {
            id: 'binding_editorial',
            productId: 'editorial-app',
            skinId: 'missing-review-v1',
            enabled: true,
          },
        ],
      },
    ],
  ] as const)('fails closed for %s', (_label, selection) => {
    expect(() =>
      resolveDocumentEditorSkin({ productId: 'editorial-app', presets: PRESETS, ...selection }),
    ).toThrow(/not available|unknown/i);
  });

  it('keeps the active product fallback when no explicit or bound selection exists', () => {
    expect(resolveDocumentEditorSkin({ productId: 'editorial-app', presets: PRESETS }).id).toBe(
      'editorial-review-v1',
    );
  });

  it.each([
    ['empty explicit id', { skinId: '' }],
    ['null explicit id', { skinId: null }],
    ['non-string explicit id', { skinId: 42 }],
    ['present undefined explicit id', { skinId: undefined }],
    ['empty fallback id', { fallbackSkinId: '' }],
    ['null fallback id', { fallbackSkinId: null }],
    ['non-string fallback id', { fallbackSkinId: 42 }],
    ['present undefined fallback id', { fallbackSkinId: undefined }],
  ])('rejects %s instead of treating it as absent', (_label, selection) => {
    expect(() =>
      resolveDocumentEditorSkin({
        productId: 'editorial-app',
        presets: PRESETS,
        ...(selection as object),
      }),
    ).toThrow(/skin id/i);
  });

  it.each([
    ['empty', ''],
    ['null', null],
    ['non-string', 42],
    ['present undefined', undefined],
  ])('rejects a selected binding with a %s skin id', (_label, skinId) => {
    expect(() =>
      resolveDocumentEditorSkin({
        productId: 'editorial-app',
        presets: PRESETS,
        bindings: [
          {
            id: 'binding_editorial',
            productId: 'editorial-app',
            skinId,
            enabled: true,
          },
        ],
      } as Parameters<typeof resolveDocumentEditorSkin>[0]),
    ).toThrow(/skin id/i);
  });

  it('resolves a valid active-product binding', () => {
    const resolved = resolveDocumentEditorSkin({
      productId: 'editorial-app',
      presets: PRESETS,
      bindings: [
        {
          id: 'binding_editorial',
          productId: 'editorial-app',
          skinId: 'editorial-review-v1',
          enabled: true,
        },
      ],
    });
    expect(resolved.id).toBe('editorial-review-v1');
  });

  it.each([
    [
      'unversioned ID',
      { ...PRESETS[0]!, id: 'editorial-review', skin: { ...PRESETS[0]!.skin, id: 'editorial-review' } },
    ],
    [
      'mismatched emitted ID',
      { ...PRESETS[0]!, skin: { ...PRESETS[0]!.skin, id: 'technical-review-v2' } },
    ],
    [
      'unsafe class name',
      {
        ...PRESETS[0]!,
        skin: { ...PRESETS[0]!.skin, classNames: { ...PRESETS[0]!.skin.classNames, root: 'root remote' } },
      },
    ],
    [
      'remote token value',
      {
        ...PRESETS[0]!,
        skin: { ...PRESETS[0]!.skin, tokens: { ...PRESETS[0]!.skin.tokens, accent: 'url(https://example.invalid)' } },
      },
    ],
    [
      'unknown executable field',
      {
        ...PRESETS[0]!,
        skin: { ...PRESETS[0]!.skin, remoteScript: 'https://example.invalid/editor.js' },
      },
    ],
    [
      'unknown class slot',
      {
        ...PRESETS[0]!,
        skin: {
          ...PRESETS[0]!.skin,
          classNames: { ...PRESETS[0]!.skin.classNames, remote: 'remote-class' },
        },
      },
    ],
  ] as const)('rejects a constrained preset with %s', (_label, preset) => {
    expect(() =>
      resolveDocumentEditorSkin({ productId: 'editorial-app', presets: [preset as DocumentEditorSkinPreset] }),
    ).toThrow(/skin/i);
  });

  it('keeps canonical model, state, and events identical under materially different skins', () => {
    const editorial = resolveDocumentEditorSkin({ productId: 'editorial-app', presets: PRESETS });
    const technical = resolveDocumentEditorSkin({ productId: 'technical-app', presets: PRESETS });
    expect(editorial.classNames.root).not.toBe(technical.classNames.root);
    expect(editorial.regions).not.toEqual(technical.regions);

    const modelInput = { scope: DOCUMENT_INPUT.scope, document: DOCUMENT_INPUT.document };
    const editorialModel = buildDocumentEditorModel({ ...modelInput, skin: editorial });
    const technicalModel = buildDocumentEditorModel({ ...modelInput, skin: technical });
    expect(editorialModel).toEqual(technicalModel);
    expect(editorialModel).not.toHaveProperty('skin');

    const editorialState = buildDocumentEditorState({ ...DOCUMENT_INPUT, skin: editorial });
    const technicalState = buildDocumentEditorState({ ...DOCUMENT_INPUT, skin: technical });
    expect(editorialState).toEqual(technicalState);
    expect(JSON.stringify(editorialState)).not.toMatch(/editorial-root|Editorial desk|classNames|copy|skin/);

    const command = {
      type: 'block.replace' as const,
      commandId: 'command_replace_1',
      baseRevisionId: 'document_1:rev_1',
      revisionId: 'document_1:rev_1',
      blockId: 'section_1:0',
      nextText: 'Changed paragraph.',
      nextRevisionId: 'document_1:rev_2',
    };
    const options = {
      eventId: 'event_replace_1',
      idempotencyKey: 'idempotency_replace_1', // gitleaks:allow -- deterministic fixture
    };
    expect(applyDocumentEditorCommand(editorialState, command, options)).toEqual(
      applyDocumentEditorCommand(technicalState, command, options),
    );
  });
});
