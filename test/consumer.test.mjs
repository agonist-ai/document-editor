import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDocumentEditorCommand, buildDocumentEditorState } from '../dist/index.js';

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
    },
  });
}

test('plain Node ESM consumers get fail-closed runtime validation and JSON-safe results', () => {
  const built = state();
  const malformed = applyDocumentEditorCommand(built, {
    type: 'block.replace',
    commandId: 'command_malformed',
    baseRevisionId: 'document_1:rev_1',
    revisionId: 'document_1:rev_1',
    blockId: 'section_1:0',
    nextText: { not: 'text' },
  });

  assert.equal(malformed.ok, false);
  assert.equal(malformed.error.code, 'INVALID_COMMAND');
  assert.doesNotThrow(() => JSON.stringify(malformed));

  const valid = applyDocumentEditorCommand(built, {
    type: 'block.replace',
    commandId: 'command_valid',
    baseRevisionId: 'document_1:rev_1',
    revisionId: 'document_1:rev_1',
    blockId: 'section_1:0',
    nextText: 'Replacement.',
  });
  assert.equal(valid.ok, true);
  assert.doesNotThrow(() => JSON.stringify(valid));

  assert.throws(
    () =>
      buildDocumentEditorState({
        scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
        document: {
          filename: 'fixture.txt',
          kind: 'text',
          sectionId: 'section_1',
          title: 'Fixture',
          text: 'Text.',
          meta: { notJson: 1n },
        },
      }),
    /canonical json/i,
  );
});
