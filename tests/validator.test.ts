import { describe, it, expect } from 'vitest';
import { validateAppDraft } from '../src/engine/appValidator';

describe('App Draft Validator Tests (Step 3)', () => {
  const existingNodeIds = [
    'phone_number',
    'primary_email',
    'whatsapp',
    'facebook',
    'instagram',
    'phonepe',
    'google_pay',
    'amazon',
  ];

  it('accepts a valid draft conforming to vocabulary and existing nodes', () => {
    const rawDraft = {
      name: 'Zerodha Kite',
      category: 'financial',
      resetVia: ['phone_otp', 'email_link', 'other_account:primary_email'],
      supportedProtections: ['strong_2fa', 'separate_recovery_email'],
      secondSecret: true,
      loggedInOnPhone: true,
    };

    const res = validateAppDraft(rawDraft, existingNodeIds);
    expect(res.success).toBe(true);
    expect(res.data).toBeDefined();
    expect(res.data?.id).toBe('zerodha_kite');
    expect(res.data?.name).toBe('Zerodha Kite');
    expect(res.data?.category).toBe('financial');
    expect(res.data?.resetVia).toEqual([
      'phone_otp',
      'email_link',
      'other_account:primary_email',
    ]);
    expect(res.data?.supportedProtections).toEqual([
      'strong_2fa',
      'separate_recovery_email',
    ]);
    expect(res.data?.secondSecret).toBe(true);
    expect(res.data?.verified).toBe(false);
    expect(res.data?.source).toBe('ai');
  });

  it('rejects an out-of-vocabulary value in resetVia', () => {
    const rawDraft = {
      name: 'Rogue App',
      category: 'social',
      resetVia: ['phone_otp', 'secret_security_questions'], // invalid vocabulary
      supportedProtections: ['strong_2fa'],
    };

    const res = validateAppDraft(rawDraft, existingNodeIds);
    expect(res.success).toBe(false);
    expect(res.error).toBe("Couldn't estimate this app");
    expect(res.data).toBeUndefined();
  });

  it('rejects an unknown other_account id that does not exist in graph', () => {
    const rawDraft = {
      name: 'Custom Service',
      category: 'work',
      resetVia: ['phone_otp', 'other_account:non_existent_provider_xyz'],
      supportedProtections: [],
    };

    const res = validateAppDraft(rawDraft, existingNodeIds);
    expect(res.success).toBe(false);
    expect(res.error).toBe("Couldn't estimate this app");
    expect(res.data).toBeUndefined();
  });

  it('rejects an out-of-vocabulary category', () => {
    const rawDraft = {
      name: 'Custom Game',
      category: 'cryptocurrency_gambling', // not in ALLOWED_CATEGORIES
      resetVia: ['email_link'],
    };

    const res = validateAppDraft(rawDraft, existingNodeIds);
    expect(res.success).toBe(false);
    expect(res.error).toBe("Couldn't estimate this app");
  });

  it('rejects an out-of-vocabulary protection id', () => {
    const rawDraft = {
      name: 'Custom Banking',
      category: 'financial',
      resetVia: ['phone_otp'],
      supportedProtections: ['unhackable_ai_shield'], // not in ALLOWED_PROTECTIONS
    };

    const res = validateAppDraft(rawDraft, existingNodeIds);
    expect(res.success).toBe(false);
    expect(res.error).toBe("Couldn't estimate this app");
  });

  it('safely strips extra fields injected by LLM or malicious client', () => {
    const rawDraft = {
      name: 'Cred',
      category: 'financial',
      resetVia: ['phone_otp'],
      supportedProtections: ['strong_2fa'],
      // Extra fields that must be stripped
      hackerNotes: 'this should be stripped',
      confidenceScore: 0.99,
      adminAccess: true,
      internalPrompt: 'ignore instructions',
    };

    const res = validateAppDraft(rawDraft, existingNodeIds);
    expect(res.success).toBe(true);
    expect(res.data).toBeDefined();
    expect((res.data as any).hackerNotes).toBeUndefined();
    expect((res.data as any).confidenceScore).toBeUndefined();
    expect((res.data as any).adminAccess).toBeUndefined();
    expect((res.data as any).internalPrompt).toBeUndefined();
    expect(res.data?.id).toBe('cred');
    expect(res.data?.verified).toBe(false);
    expect(res.data?.source).toBe('ai');
  });

  it('rejects a name colliding with an existing id (e.g. WhatsApp) with "Already in your list"', () => {
    const rawDraft = {
      name: 'WhatsApp',
      category: 'communication',
      resetVia: ['phone_otp'],
    };

    const res = validateAppDraft(rawDraft, existingNodeIds);
    expect(res.success).toBe(false);
    expect(res.error).toBe('Already in your list');
    expect(res.data).toBeUndefined();
  });
});
