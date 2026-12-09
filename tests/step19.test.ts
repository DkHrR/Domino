import { describe, it, expect } from 'vitest';
import { getShareCardTexts } from '../src/utils/shareCard';

describe('Step 19: share card empty-steps wording', () => {
  it('uses honest non-overclaiming sentences when no further steps are listed', () => {
    const stillExposed = getShareCardTexts({
      attackName: 'Sim swap fraud',
      accountsFallen: 3,
      accountsTotal: 10,
      accountsTakeover: 1,
      accountsPartial: 2,
      topFixes: [],
    });
    expect(stillExposed.stepsEmpty).toBe("• No further steps from this model's list change this result.");

    const noneReached = getShareCardTexts({
      attackName: 'Stolen phone',
      accountsFallen: 0,
      accountsTotal: 10,
      accountsTakeover: 0,
      accountsPartial: 0,
      topFixes: [],
    });
    expect(noneReached.stepsEmpty).toBe('• No accounts are reached in this model.');
  });

  it('never contains "verified" or "safe" in share card empty/recommended steps text', () => {
    const cases = [
      { accountsFallen: 3, accountsTotal: 10, accountsTakeover: 1, accountsPartial: 2, topFixes: [] },
      { accountsFallen: 0, accountsTotal: 10, accountsTakeover: 0, accountsPartial: 0, topFixes: [] },
      { accountsFallen: 10, accountsTotal: 10, accountsTakeover: 8, accountsPartial: 2, topFixes: ['Strong 2FA'] },
    ];
    for (const c of cases) {
      const texts = getShareCardTexts({
        attackName: 'Sim swap fraud',
        ...c,
      });
      const stepText = `${texts.stepsHeading} ${texts.stepsEmpty} ${texts.topSteps.join(' ')}`;
      expect(stepText).not.toMatch(/\bverified\b/i);
      expect(stepText).not.toMatch(/\bsafe\b/i);
      if (c.accountsFallen > 0) {
        const allText = Object.values(texts).flat().join(' ');
        expect(allText).not.toMatch(/\bverified\b/i);
        expect(allText).not.toMatch(/\bsafe\b/i);
      }
    }
  });
});
