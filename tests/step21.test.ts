import { describe, it, expect } from 'vitest';
import { buildEnglishStepsSentence, generateAttackSpecificExplanation } from '../src/engine/explainerTemplates';
import { getShareCardTexts } from '../src/utils/shareCard';

describe('Step 21: plain-words fallback & share card protections count', () => {
  it('uses honest fallback sentences when no remaining modelled steps exist', () => {
    for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'] as const) {
      expect(buildEnglishStepsSentence(atk, [], 3)).toBe(
        "In this model, no further steps from this model's list change this result."
      );
      expect(buildEnglishStepsSentence(atk, [], 0)).toBe('In this model, no accounts are reached.');
    }

    // Real steps remain unchanged
    expect(buildEnglishStepsSentence('sim_swap', ['strong_2fa:primary_email'], 10)).toBe(
      'In this model, turning on an extra sign-in step on your primary email would close some of these paths and leave fewer accounts exposed.'
    );

    // Feeds generateAttackSpecificExplanation too
    const exp = generateAttackSpecificExplanation({
      attackType: 'sim_swap',
      accountsFallen: 3,
      accountsTotal: 10,
      accountsPartial: 2,
      exposedAppNames: ['PhonePe', 'Google Pay', 'Netflix'],
      topFixNames: [],
      language: 'en',
    });
    expect(exp).toContain("In this model, no further steps from this model's list change this result.");
  });

  it('adds protections count line to share card only when at least 1 protection is on', () => {
    const zero = getShareCardTexts({
      attackName: 'Sim swap fraud',
      accountsFallen: 10,
      accountsTotal: 10,
      accountsTakeover: 8,
      accountsPartial: 2,
      topFixes: ['primary_email_2fa'],
      activeProtectionsCount: 0,
    });
    expect(zero.protectionsNote).toBeNull();

    const one = getShareCardTexts({
      attackName: 'Sim swap fraud',
      accountsFallen: 5,
      accountsTotal: 10,
      accountsTakeover: 3,
      accountsPartial: 2,
      topFixes: [],
      activeProtectionsCount: 1,
    });
    expect(one.protectionsNote).toBe('With 1 protection turned on in this model');
    expect(one.protectionsNote).not.toMatch(/\b(safe|protected|verified)\b/i);

    const many = getShareCardTexts({
      attackName: 'Sim swap fraud',
      accountsFallen: 3,
      accountsTotal: 10,
      accountsTakeover: 1,
      accountsPartial: 2,
      topFixes: [],
      activeProtectionsCount: 4,
    });
    expect(many.protectionsNote).toBe('With 4 protections turned on in this model');
    expect(many.protectionsNote).not.toMatch(/\b(safe|protected|verified)\b/i);
  });
});
