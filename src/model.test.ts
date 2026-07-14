import { describe, expect, it } from 'vitest';
import { buildDocumentEditorModel, buildDocumentEditorState, type ReviewFindingInput } from './index.js';

describe('@agonist/document-editor canonical model compatibility', () => {
  it('maps findings to the strongest matching block and counts severities', () => {
    const findings: ReviewFindingInput[] = [
      {
        critic_id: 'FIRE',
        title: 'Fire exits missing',
        pd_section: 'Safety',
        norm_refs: ['SP 1'],
        verdict: 'FAIL',
        text: 'Fire exit width is not documented.',
      },
      {
        criticId: 'VOICE',
        title: 'Tone is too generic',
        section: 'Editorial',
        normRefs: [],
        verdict: 'WARN',
        text: 'The text uses generic language.',
      },
    ];

    const model = buildDocumentEditorModel({
      scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
      document: {
        filename: 'section.pdf',
        kind: 'pdf',
        sectionId: 'section_1',
        title: 'Preamble',
        text: 'Fire exit width is documented here.\n\nThis paragraph is generic.',
      },
      findings,
    });

    expect(model.blocks[0]?.findingIds).toEqual(['FIRE']);
    expect(model.blocks[0]?.severity).toBe('FAIL');
    expect(model.blocks[1]?.findingIds).toEqual(['VOICE']);
    expect(model.counts).toMatchObject({ FAIL: 1, WARN: 1, PASS: 0, INFO: 0 });
  });

  it('binds normalized finding anchors to the canonical document and revision', () => {
    const state = buildDocumentEditorState({
      scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
      revisionId: 'document_1:rev_1',
      document: {
        id: 'document_1',
        filename: 'section.pdf',
        kind: 'pdf',
        sectionId: 'section_1',
        title: 'Section',
        text: 'Fire exit width is documented here.',
      },
      findings: [
        {
          critic_id: 'FIRE',
          title: 'Fire exits missing',
          verdict: 'FAIL',
          text: 'Fire exit width is not documented.',
          text_span: { start: 0, end: 15 },
          source_quote: 'Fire exit width',
          suggested_replacement: 'Add fire exit width.',
          confidence: 0.91,
        },
      ],
    });

    expect(state.annotations[0]?.anchor).toMatchObject({
      kind: 'text_range',
      revisionId: 'document_1:rev_1',
      documentId: 'document_1',
      quote: 'Fire exit width',
    });
    expect(state.suggestions[0]).toMatchObject({ replacement: 'Add fire exit width.', confidence: 0.91 });
  });

  it('retains relevant PASS evidence in the canonical model and state', () => {
    const input = {
      scope: { workspaceId: 'workspace_1', productId: 'neutral', projectId: 'project_1' },
      document: {
        id: 'document_1',
        filename: 'section.txt',
        kind: 'text' as const,
        sectionId: 'section_1',
        title: 'Section',
        text: 'The checked requirement is satisfied.',
      },
      findings: [
        {
          id: 'finding_pass',
          title: 'Requirement satisfied',
          verdict: 'PASS' as const,
          text: 'The checked requirement is satisfied.',
        },
      ],
    };

    const model = buildDocumentEditorModel(input);
    const state = buildDocumentEditorState(input);

    expect(model.findings.map((finding) => finding.id)).toEqual(['finding_pass']);
    expect(model.counts.PASS).toBe(1);
    expect(state.findings.map((finding) => finding.id)).toEqual(['finding_pass']);
    expect(state.annotations[0]).toMatchObject({ findingId: 'finding_pass', verdict: 'PASS' });
  });
});
