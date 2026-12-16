import { describe, it, expect } from 'vitest';
import { AI_PRIVACY_SENTENCE } from '../src/utils/aiClient';
import { GRAPH_SCROLL_HINT } from '../src/components/GraphCanvas';

describe('Step 16c: pinned AI privacy sentence & graph scroll hint', () => {
  it('pins the exact AI_PRIVACY_SENTENCE literal', () => {
    const EXPECTED_PRIVACY_SENTENCE =
      'AI mode is on: the app name you type, the attack type, up to 4 exposed app names, up to 2 suggested step names, the catalogue of app IDs, summary counts and your language choice are sent to an outside AI service.';
    expect(AI_PRIVACY_SENTENCE).toBe(EXPECTED_PRIVACY_SENTENCE);
  });

  it('uses clean wording in GRAPH_SCROLL_HINT with zero forbidden hits', () => {
    expect(GRAPH_SCROLL_HINT).toBe('Scroll sideways to see all steps');
    expect(GRAPH_SCROLL_HINT).not.toMatch(/\b(hacked|100%|safe|safer|protected|protects|ensures|saves|wave)\b/i);
    expect(GRAPH_SCROLL_HINT).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
    expect(GRAPH_SCROLL_HINT).not.toContain('.,');
    expect(GRAPH_SCROLL_HINT).not.toContain(' .');
  });
});
