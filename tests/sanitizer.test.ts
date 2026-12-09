import { describe, it, expect } from 'vitest';
import {
  sanitizeDraftAppInput,
  sanitizeExplainInput,
} from '../src/engine/inputSanitizer';
import {
  validateExplainerOutput,
  countSentences,
} from '../src/engine/explainerValidator';
import {
  generateAttackSpecificExplanation,
} from '../src/engine/explainerTemplates';

describe('Server Input Hygiene & Sanitizer Tests (Step 3b)', () => {
  it('accepts valid appName within 40 chars containing letters, digits, space, and . - &', () => {
    const res = sanitizeDraftAppInput({
      appName: 'Zerodha Kite & Co. - Trade',
      existingNodeIds: ['whatsapp', 'phonepe'],
    });
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.data.appName).toBe('Zerodha Kite & Co. - Trade');
      expect(res.data.existingNodeIds).toEqual(['whatsapp', 'phonepe']);
    }
  });

  it('rejects appName exceeding 40 characters', () => {
    const longName = 'This Application Name Is Definitely Far Too Long Because It Exceeds 40 Chars';
    const res = sanitizeDraftAppInput({ appName: longName });
    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.error).toContain('must not exceed 40 characters');
    }
  });

  it('rejects appName containing unauthorized characters or injection symbols', () => {
    const res = sanitizeDraftAppInput({ appName: '<script>alert(1)</script>' });
    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.error).toContain('only contain letters, digits, spaces, and the characters . - &');
    }

    const res2 = sanitizeDraftAppInput({ appName: 'My$App;DROP TABLE;' });
    expect(res2.valid).toBe(false);
  });

  it('accepts valid explain input and rejects unknown attack types', () => {
    const valid = sanitizeExplainInput({
      attackType: 'sim_swap',
      accountsFallen: 5,
      accountsTotal: 10,
      accountsPartial: 2,
      exposedAppNames: ['WhatsApp', 'Instagram'],
      topFixNames: ['Biometric screen lock'],
      language: 'hi',
    });
    expect(valid.valid).toBe(true);
    if (valid.valid) {
      expect(valid.data.attackType).toBe('sim_swap');
      expect(valid.data.language).toBe('hi');
    }

    const invalid = sanitizeExplainInput({
      attackType: 'ddos_satellite_downlink_invalid',
    });
    expect(invalid.valid).toBe(false);
    if (!invalid.valid) {
      expect(invalid.error).toContain('Invalid attackType');
    }
  });

  it('rejects exposedAppNames or topFixNames exceeding 10 items or 40 chars', () => {
    const over10Apps = Array.from({ length: 11 }, (_, i) => `App ${i}`);
    const res1 = sanitizeExplainInput({
      attackType: 'phone_stolen',
      exposedAppNames: over10Apps,
    });
    expect(res1.valid).toBe(false);
    if (!res1.valid) {
      expect(res1.error).toContain('exceeds maximum limit of 10 items');
    }

    const res2 = sanitizeExplainInput({
      attackType: 'phone_stolen',
      exposedAppNames: ['This App Name Is Far Longer Than Forty Characters In Total Length Absolutely'],
    });
    expect(res2.valid).toBe(false);
    if (!res2.valid) {
      expect(res2.error).toContain('must be a string <= 40 chars');
    }
  });
});

describe('Explainer Validator & Attack-Specific Templates (Step 3b)', () => {
  it('rejects text containing banned phrase "100%" or "completely safe"', () => {
    const badText =
      'First sentence here. You are now 100% safe. This is totally safe. Everything is resolved.';
    const res = validateExplainerOutput(badText, 'en');
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('Contains banned phrase: "100%"');
  });

  it('rejects text containing banned word "hacked" / "hack"', () => {
    const badText =
      'Your account was hacked yesterday. The attacker changed credentials. We must reset passwords. Take these actions.';
    const res = validateExplainerOutput(badText, 'en');
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('Contains banned phrase: "hacked"');
  });

  it('rejects Hindi text containing "पूरी तरह सुरक्षित" or "हैक"', () => {
    const badHindi =
      'यह पहला वाक्य है। आपके खाते अब पूरी तरह सुरक्षित हैं। तीसरा वाक्य यहां है। चौथा वाक्य समाप्त होता है।';
    const res = validateExplainerOutput(badHindi, 'hi');
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('पूरी तरह सुरक्षित');
  });

  it('rejects Marathi text containing "पूर्णपणे सुरक्षित" or "हॅक"', () => {
    const badMarathi =
      'हे पहिले वाक्य आहे. तुमची खाती पूर्णपणे सुरक्षित आहेत. तिसरे वाक्य येथे आहे. चौथे वाक्य संपले.';
    const res = validateExplainerOutput(badMarathi, 'mr');
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('पूर्णपणे सुरक्षित');
  });

  it('rejects text with sentence count outside 4 to 6 range', () => {
    const tooFew = 'Only one sentence. Only second sentence.';
    expect(countSentences(tooFew)).toBe(2);
    expect(validateExplainerOutput(tooFew, 'en').valid).toBe(false);

    const tooMany =
      'Sentence one. Sentence two. Sentence three. Sentence four. Sentence five. Sentence six. Sentence seven is one too many.';
    expect(countSentences(tooMany)).toBe(7);
    expect(validateExplainerOutput(tooMany, 'en').valid).toBe(false);
  });

  it('verifies that all 4 attack templates in all 3 languages produce valid 4-6 sentence texts with no banned phrases', () => {
    const attacks = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'] as const;
    const langs = ['en', 'hi', 'mr'] as const;

    for (const attack of attacks) {
      for (const lang of langs) {
        // Test with partial > 0 and fixes
        const textWithPartial = generateAttackSpecificExplanation({
          attackType: attack,
          accountsFallen: 7,
          accountsTotal: 10,
          accountsPartial: 2,
          exposedAppNames: ['WhatsApp', 'Instagram', 'Amazon'],
          topFixNames: ['strong_2fa:primary_email', 'device_biometric_lock'],
          language: lang,
        });

        const check1 = validateExplainerOutput(textWithPartial, lang);
        expect(
          check1.valid,
          `Failed on attack=${attack}, lang=${lang}: ${check1.reason} | text: "${textWithPartial}"`
        ).toBe(true);
        expect(check1.sentenceCount).toBeGreaterThanOrEqual(4);
        expect(check1.sentenceCount).toBeLessThanOrEqual(6);

        // Test with accountsPartial = 0 and empty fixes
        const textZeroPartial = generateAttackSpecificExplanation({
          attackType: attack,
          accountsFallen: 5,
          accountsTotal: 10,
          accountsPartial: 0,
          exposedAppNames: ['WhatsApp'],
          topFixNames: [],
          language: lang,
        });

        const check2 = validateExplainerOutput(textZeroPartial, lang);
        expect(
          check2.valid,
          `Failed on attack=${attack}, lang=${lang} (zero partial): ${check2.reason}`
        ).toBe(true);
        expect(check2.sentenceCount).toBeGreaterThanOrEqual(4);
        expect(check2.sentenceCount).toBeLessThanOrEqual(6);
      }
    }
  });
});
