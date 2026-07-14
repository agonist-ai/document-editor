import { describe, expect, it } from 'vitest';
import {
  applyDocumentEditorCommand,
  buildDocumentEditorState,
  buildPatchNote,
  splitDocumentText,
  updateBlockText,
} from './index.js';

function stateFor(text: string) {
  return buildDocumentEditorState({
    scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
    revisionId: 'document_1:rev_1',
    document: {
      id: 'document_1',
      filename: 'fixture.txt',
      kind: 'text',
      sectionId: 'section_1',
      title: 'Fixture',
      text,
    },
  });
}

describe('@agonist/document-editor lossless text revisions', () => {
  it('preserves CRLF and surrounding whitespace when replacing a block', () => {
    const original = '  Alpha  \r\n\r\n\tBeta \r\n';
    const state = stateFor(original);

    expect(state.revision.content).toBe(original);
    expect(state.revision.blocks.map((block) => ({ id: block.id, text: block.text, range: block.range }))).toEqual([
      { id: 'section_1:0', text: 'Alpha', range: { start: 2, end: 7 } },
      { id: 'section_1:1', text: 'Beta', range: { start: 14, end: 18 } },
    ]);

    const result = applyDocumentEditorCommand(state, {
      type: 'block.replace',
      commandId: 'command_replace_alpha',
      baseRevisionId: 'document_1:rev_1',
      revisionId: 'document_1:rev_1',
      blockId: 'section_1:0',
      nextText: 'New heading',
      nextRevisionId: 'document_1:rev_2',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected replacement to succeed');
    expect(result.state.revision.content).toBe('  New heading  \r\n\r\n\tBeta \r\n');
    expect(result.state.revision.blocks.map((block) => ({ id: block.id, range: block.range }))).toEqual([
      { id: 'section_1:0', range: { start: 2, end: 13 } },
      { id: 'section_1:1', range: { start: 20, end: 24 } },
    ]);
  });

  it('reports the original separator without normalizing CRLF', () => {
    expect(splitDocumentText('A\r\n\r\nB')).toEqual({ blocks: ['A', 'B'], separator: '\r\n\r\n' });
  });

  it('keeps compatibility helpers deterministic', () => {
    expect(updateBlockText(['one', 'two'], 1, 'changed', '\n\n')).toBe('one\n\nchanged');
    expect(
      buildPatchNote(
        { title: 'Claim drift', text: '**Rewrite** introduced a new claim.' },
        { label: 'Editor revision', maxBodyLength: 20 },
      ),
    ).toBe('[Editor revision: Claim drift - Rewrite introduced a]');
  });
});
