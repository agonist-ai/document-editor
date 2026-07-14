// SPDX-FileCopyrightText: 2026 Agonist Development AB
// SPDX-License-Identifier: EUPL-1.2

import { assertUniqueIds, immutableSnapshot } from './immutable.js';
import type {
  DocumentEditorSkin,
  DocumentEditorSkinBinding,
  DocumentEditorSkinPreset,
  PartialDocumentEditorSkin,
  ResolveDocumentEditorSkinInput,
} from './skin-types.js';

const VERSIONED_SKIN_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-v[1-9]\d*$/;
const SAFE_NAME = /^[a-z][a-z0-9_-]{0,127}$/;
const LEGACY_SKIN_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SAFE_COLOR = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;
const TOKEN_KEYS = new Set(['accent', 'surface', 'text', 'danger', 'warning', 'focus', 'border']);

export const DEFAULT_DOCUMENT_EDITOR_SKIN: DocumentEditorSkin = immutableSnapshot({
  id: 'agonist-document-editor-v1',
  density: 'comfortable',
  classNames: {
    root: 'agonist-document-editor',
    sheet: 'agonist-document-editor__sheet',
    block: 'agonist-document-editor__block',
    rail: 'agonist-document-editor__rail',
    suggestion: 'agonist-document-editor__suggestion',
  },
  tokens: {
    accent: '#2563eb',
    surface: '#ffffff',
    text: '#111827',
    danger: '#dc2626',
    warning: '#d97706',
  },
  regions: ['editor', 'rail', 'suggestions'],
  copy: {
    title: 'Document editor',
    emptyTitle: 'Document editor',
    emptyBody: 'Open a document section to review and edit it.',
    suggestionsTitle: 'Suggestions',
    noSuggestions: 'Suggestions will appear after analysis.',
    patchLabel: 'Editor note',
    reviewStatusLabels: {
      todo: 'to review',
      accepted: 'accepted',
      rejected: 'rejected',
      rewritten: 'rewritten',
    },
  },
});

/** Product-owned presets must be supplied by the active Edition. */
export const DOCUMENT_EDITOR_SKIN_PRESETS: readonly DocumentEditorSkinPreset[] = Object.freeze([]);

export function mergeDocumentEditorSkin(override?: PartialDocumentEditorSkin): DocumentEditorSkin {
  validateOverrideShape(override);
  const merged: DocumentEditorSkin = {
    id: override?.id ?? DEFAULT_DOCUMENT_EDITOR_SKIN.id,
    density: override?.density ?? DEFAULT_DOCUMENT_EDITOR_SKIN.density,
    classNames: { ...DEFAULT_DOCUMENT_EDITOR_SKIN.classNames, ...override?.classNames },
    tokens: { ...DEFAULT_DOCUMENT_EDITOR_SKIN.tokens, ...override?.tokens },
    regions: [...(override?.regions ?? DEFAULT_DOCUMENT_EDITOR_SKIN.regions)],
    copy: {
      ...DEFAULT_DOCUMENT_EDITOR_SKIN.copy,
      ...override?.copy,
      reviewStatusLabels: {
        ...DEFAULT_DOCUMENT_EDITOR_SKIN.copy.reviewStatusLabels,
        ...override?.copy?.reviewStatusLabels,
      },
    },
  };
  validateSkin(merged);
  return immutableSnapshot(merged);
}

function validateOverrideShape(override: PartialDocumentEditorSkin | undefined): void {
  if (override === undefined) return;
  const skin = assertPlainRecord(override, 'skin');
  assertKeys(skin, ['id', 'density', 'classNames', 'tokens', 'regions', 'copy'], 'skin');
  if (hasOwn(skin, 'id') && typeof ownDataValue(skin, 'id', 'skin id') !== 'string') {
    throw new Error('Skin id must be a string.');
  }
  if (hasOwn(skin, 'density') && typeof ownDataValue(skin, 'density', 'skin density') !== 'string') {
    throw new Error('Skin density must be a string.');
  }
  if (hasOwn(skin, 'classNames')) {
    const classNames = assertPlainRecord(ownDataValue(skin, 'classNames', 'skin class names'), 'skin class names');
    assertKeys(classNames, ['root', 'sheet', 'block', 'rail', 'suggestion'], 'skin class names');
  }
  if (hasOwn(skin, 'tokens')) assertPlainRecord(ownDataValue(skin, 'tokens', 'skin tokens'), 'skin tokens');
  if (hasOwn(skin, 'regions')) assertPlainArray(ownDataValue(skin, 'regions', 'skin regions'), 'skin regions');
  if (hasOwn(skin, 'copy')) {
    const copy = assertPlainRecord(ownDataValue(skin, 'copy', 'skin copy'), 'skin copy');
    assertKeys(
      copy,
      ['title', 'emptyTitle', 'emptyBody', 'suggestionsTitle', 'noSuggestions', 'patchLabel', 'reviewStatusLabels'],
      'skin copy',
    );
    if (hasOwn(copy, 'reviewStatusLabels')) {
      const labels = assertPlainRecord(ownDataValue(copy, 'reviewStatusLabels', 'skin labels'), 'skin labels');
      assertKeys(labels, ['todo', 'accepted', 'rejected', 'rewritten'], 'skin labels');
    }
  }
}

export function resolveDocumentEditorSkin(input: ResolveDocumentEditorSkinInput): DocumentEditorSkin {
  const presets = [...(input.presets ?? DOCUMENT_EDITOR_SKIN_PRESETS)];
  assertUniqueIds(
    presets.map((preset) => preset.id),
    'skin preset',
  );
  const resolvedPresets = presets.map(validatePreset);
  const byId = new Map(resolvedPresets.map((entry) => [entry.id, entry]));
  const aliases = validateAliases(
    input.aliases ?? {},
    new Map(resolvedPresets.map((entry) => [entry.id, entry.skin])),
  );
  const resolveId = (owner: object, key: string, source: string, required = false) => {
    if (!hasOwn(owner, key)) {
      if (required) throw new Error(`${source} skin id is invalid.`);
      return undefined;
    }
    const id = ownDataValue(owner, key, `${source} skin id`);
    if (typeof id !== 'string' || !LEGACY_SKIN_ID.test(id)) {
      throw new Error(`${source} skin id is invalid.`);
    }
    return aliases.get(id) ?? id;
  };
  const selectedPreset = (id: string, source: string) => {
    const preset = byId.get(id);
    if (!preset) throw new Error(`${source} skin is unknown.`);
    if (preset.productId !== undefined && preset.productId !== input.productId) {
      throw new Error(`${source} skin is not available for this product.`);
    }
    return preset.skin;
  };

  const explicit = resolveId(input, 'skinId', 'Explicit');
  const fallbackId = resolveId(input, 'fallbackSkinId', 'Fallback');
  if (explicit === DEFAULT_DOCUMENT_EDITOR_SKIN.id) return DEFAULT_DOCUMENT_EDITOR_SKIN;
  if (explicit !== undefined) return selectedPreset(explicit, 'Explicit');

  const binding = [...(input.bindings ?? [])]
    .filter((candidate) => candidate.enabled && candidate.productId === input.productId)
    .filter((candidate) => !candidate.projectId || candidate.projectId === input.projectId)
    .filter((candidate) => !candidate.editionId || candidate.editionId === input.editionId)
    .sort((left, right) => scoreSkinBinding(right, input) - scoreSkinBinding(left, input))[0];
  const boundId = binding === undefined ? undefined : resolveId(binding, 'skinId', 'Bound', true);
  if (boundId === DEFAULT_DOCUMENT_EDITOR_SKIN.id) return DEFAULT_DOCUMENT_EDITOR_SKIN;
  if (boundId !== undefined) return selectedPreset(boundId, 'Bound');

  const product = resolvedPresets.find((preset) => preset.productId === input.productId);
  if (product) return product.skin;

  if (fallbackId === DEFAULT_DOCUMENT_EDITOR_SKIN.id) return DEFAULT_DOCUMENT_EDITOR_SKIN;
  if (fallbackId !== undefined) return selectedPreset(fallbackId, 'Fallback');
  return mergeDocumentEditorSkin(input.fallback);
}

function validatePreset(preset: DocumentEditorSkinPreset) {
  if (!VERSIONED_SKIN_ID.test(preset.id) || preset.skin.id !== preset.id) {
    throw new Error('Skin preset must use one matching canonical versioned id.');
  }
  validatePlainText(preset.title, 'skin preset title');
  if (preset.productId !== undefined && !SAFE_NAME.test(preset.productId)) {
    throw new Error('Skin preset product id is invalid.');
  }
  return { ...preset, skin: mergeDocumentEditorSkin(preset.skin) };
}

function validateSkin(skin: DocumentEditorSkin): void {
  if (!VERSIONED_SKIN_ID.test(skin.id)) throw new Error('Skin id must be canonical and versioned.');
  if (skin.density !== 'compact' && skin.density !== 'comfortable') throw new Error('Skin density is invalid.');
  Object.values(skin.classNames).forEach((value) => {
    if (!SAFE_NAME.test(value)) throw new Error('Skin class name is invalid.');
  });
  for (const [key, value] of Object.entries(skin.tokens)) {
    if (!TOKEN_KEYS.has(key) || !SAFE_COLOR.test(value)) throw new Error('Skin token is invalid.');
  }
  if (skin.regions.length > 16 || new Set(skin.regions).size !== skin.regions.length) {
    throw new Error('Skin regions are invalid.');
  }
  skin.regions.forEach((region) => {
    if (!SAFE_NAME.test(region)) throw new Error('Skin region is invalid.');
  });
  const copy = skin.copy;
  [copy.title, copy.emptyTitle, copy.emptyBody, copy.suggestionsTitle, copy.noSuggestions, copy.patchLabel]
    .concat(Object.values(copy.reviewStatusLabels))
    .forEach((value) => validatePlainText(value, 'skin copy'));
}

function validateAliases(
  input: Readonly<Record<string, string>>,
  presets: ReadonlyMap<string, DocumentEditorSkin>,
): ReadonlyMap<string, string> {
  const aliases = new Map<string, string>();
  for (const [legacyId, canonicalId] of Object.entries(input)) {
    const knownCanonical = presets.has(canonicalId) || canonicalId === DEFAULT_DOCUMENT_EDITOR_SKIN.id;
    if (!LEGACY_SKIN_ID.test(legacyId) || !VERSIONED_SKIN_ID.test(canonicalId) || !knownCanonical) {
      throw new Error('Skin migration alias is invalid.');
    }
    aliases.set(legacyId, canonicalId);
  }
  return aliases;
}

function validatePlainText(value: string, label: string): void {
  if (!value.trim() || value.length > 256 || /[<>\u0000-\u001f\u007f]/u.test(value)) {
    throw new Error(`${label} is invalid.`);
  }
}

function assertPlainRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new Error(`${label} must be an object.`);
  const record = value as Record<string, unknown>;
  for (const key of Reflect.ownKeys(record)) {
    if (typeof key !== 'string') throw new Error(`${label} must contain data fields only.`);
    ownDataValue(record, key, label);
  }
  return record;
}

function assertPlainArray(value: unknown, label: string): asserts value is unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
    throw new Error(`${label} must be an array.`);
  }
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') continue;
    if (typeof key !== 'string') throw new Error(`${label} must contain data fields only.`);
    ownDataValue(value, key, label);
  }
}

function assertKeys(value: object, allowed: readonly string[], label: string): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) throw new Error(`${label} contains an unknown field.`);
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownDataValue(value: object, key: string, label: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) {
    throw new Error(`${label} must be an enumerable data field.`);
  }
  return descriptor.value;
}

function scoreSkinBinding(binding: DocumentEditorSkinBinding, input: ResolveDocumentEditorSkinInput): number {
  return (
    (binding.projectId && binding.projectId === input.projectId ? 100 : 0) +
    (binding.editionId && binding.editionId === input.editionId ? 20 : 0) +
    (Number.isSafeInteger(binding.priority) ? binding.priority ?? 0 : 0)
  );
}
