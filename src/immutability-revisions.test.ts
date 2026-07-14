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
    findings: [{ id: 'finding_1', title: 'Review', verdict: 'WARN', text: 'Review this.' }],
    plugins: [{ pluginId: 'plugin_evidence', title: 'Evidence', meta: { mode: { id: 'safe' } } }],
  });
}

describe('@agonist/document-editor immutable revisions and events', () => {
  it('returns detached deeply frozen state, revision, command, and event snapshots', () => {
    const input = state();
    expect(Object.isFrozen(input)).toBe(true);
    expect(Object.isFrozen(input.revision)).toBe(true);
    expect(Object.isFrozen(input.revision.blocks)).toBe(true);
    expect(Object.isFrozen(input.document.meta?.provenance)).toBe(true);
    expect(Object.isFrozen(input.plugins[0]?.meta?.mode)).toBe(true);

    const command = {
      type: 'annotation.add' as const,
      commandId: 'command_annotation_new',
      baseRevisionId: 'document_1:rev_1',
      annotation: {
        id: 'annotation_new',
        anchor: {
          kind: 'plugin_ref' as const,
          revisionId: 'document_1:rev_1',
          pluginId: 'plugin_evidence',
          ref: 'row_1',
          data: { nested: { value: 'before' } },
        },
        title: 'New note',
        body: 'Body',
        verdict: 'WARN' as const,
        status: 'todo' as const,
      },
    };
    const result = applyDocumentEditorCommand(input, command, {
      eventId: 'event_annotation_new',
      idempotencyKey: 'idempotency_annotation_new', // gitleaks:allow -- deterministic fixture
      now: '2026-07-13T12:00:00.000Z',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected annotation command');
    command.annotation.title = 'mutated after apply';
    command.annotation.anchor.data.nested.value = 'after';
    if (result.command.type !== 'annotation.add') throw new Error('expected annotation snapshot');
    expect(result.command.annotation.title).toBe('New note');
    expect(result.command.annotation.anchor).toMatchObject({ data: { nested: { value: 'before' } } });
    expect([result.state, result.command, result.event, result.event.payload].every(Object.isFrozen)).toBe(true);
  });

  it('emits explicit base/result revision and idempotency identifiers', () => {
    const result = applyDocumentEditorCommand(
      state(),
      {
        type: 'block.replace',
        commandId: 'command_replace_1',
        baseRevisionId: 'document_1:rev_1',
        revisionId: 'document_1:rev_1',
        blockId: 'section_1:0',
        nextText: 'Changed paragraph.',
        nextRevisionId: 'document_1:rev_2',
      },
      {
        eventId: 'event_replace_1',
        idempotencyKey: 'idempotency_replace_1', // gitleaks:allow -- deterministic fixture
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected replacement command');
    expect(result.event).toMatchObject({
      id: 'event_replace_1',
      idempotencyKey: 'idempotency_replace_1', // gitleaks:allow -- deterministic fixture
      commandId: 'command_replace_1',
      baseRevisionId: 'document_1:rev_1',
      resultRevisionId: 'document_1:rev_2',
    });
  });

  it('rejects a next revision ID that already exists in immutable history', () => {
    const first = applyDocumentEditorCommand(state(), {
      type: 'block.replace',
      commandId: 'command_replace_1',
      baseRevisionId: 'document_1:rev_1',
      revisionId: 'document_1:rev_1',
      blockId: 'section_1:0',
      nextText: 'Revision two.',
      nextRevisionId: 'document_1:rev_2',
    });
    if (!first.ok) throw new Error('expected first revision');
    const duplicate = applyDocumentEditorCommand(first.state, {
      type: 'block.replace',
      commandId: 'command_replace_duplicate',
      baseRevisionId: 'document_1:rev_2',
      revisionId: 'document_1:rev_2',
      blockId: 'section_1:0',
      nextText: 'Duplicate revision id.',
      nextRevisionId: 'document_1:rev_1',
    });
    expect(duplicate.ok).toBe(false);
    if (duplicate.ok) throw new Error('expected duplicate revision rejection');
    expect(duplicate.error.code).toBe('DUPLICATE_ID');
  });

  it('rejects duplicate suggestion and decision IDs', () => {
    const suggestion = {
      type: 'suggestion.add' as const,
      commandId: 'command_suggestion_1',
      baseRevisionId: 'document_1:rev_1',
      suggestion: { id: 'suggestion_1', annotationId: 'annotation:finding_1', replacement: 'Replacement.' },
    };
    const addedSuggestion = applyDocumentEditorCommand(state(), suggestion);
    if (!addedSuggestion.ok) throw new Error('expected suggestion');
    const duplicateSuggestion = applyDocumentEditorCommand(addedSuggestion.state, {
      ...suggestion,
      commandId: 'command_suggestion_duplicate',
    });
    expect(duplicateSuggestion.ok).toBe(false);
    if (duplicateSuggestion.ok) throw new Error('expected duplicate suggestion rejection');
    expect(duplicateSuggestion.error.code).toBe('DUPLICATE_ID');

    const decision = {
      type: 'decision.record' as const,
      commandId: 'command_decision_1',
      baseRevisionId: 'document_1:rev_1',
      decision: {
        id: 'decision_1',
        annotationId: 'annotation:finding_1',
        variantId: 'suggestion_1',
        status: 'accepted' as const,
      },
    };
    const addedDecision = applyDocumentEditorCommand(addedSuggestion.state, decision);
    if (!addedDecision.ok) throw new Error('expected decision');
    const duplicateDecision = applyDocumentEditorCommand(addedDecision.state, {
      ...decision,
      commandId: 'command_decision_duplicate',
    });
    expect(duplicateDecision.ok).toBe(false);
    if (duplicateDecision.ok) throw new Error('expected duplicate decision rejection');
    expect(duplicateDecision.error.code).toBe('DUPLICATE_ID');
  });
});
