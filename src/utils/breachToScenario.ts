import { AttackType } from '../types/graph';
import { BreachCheckSuccess } from './breachClient';

export interface MappedBreachScenario {
  found: boolean;
  breachCount: number;
  topDataKinds: string[];
  recommendedAttackType: AttackType;
  prioritizeUniquePasswords: boolean;
  primarySentence: string;
  extraLines: string[];
  flowchartHeadingOverride: string | null;
}

export const PASSWORDS_EXPOSED_SENTENCE =
  'Passwords appeared in these leaks. Reusing one of them on other apps is how this spreads.';

export const PHONE_EXPOSED_SENTENCE =
  'Your phone number may be known to scammers. A SIM PIN matters more in this model.';

export const ADDRESS_ONLY_EXPOSED_SENTENCE =
  'Your address appeared in leaks. Expect fake messages that use it. Two-step verification on this email matters most in this model.';

export const NOT_FOUND_SCENARIO_SENTENCE =
  'No known breach found for this address. This does not mean your accounts are safe.';

export const NOT_FOUND_FLOWCHART_HEADING =
  'What if this email were ever taken over?';

function isPasswordKind(normalized: string): boolean {
  return (
    normalized === 'password' ||
    normalized === 'passwords' ||
    normalized === 'password hashes' ||
    normalized === 'password hash' ||
    normalized === 'plaintext passwords'
  );
}

function isPhoneNumberKind(normalized: string): boolean {
  return (
    normalized === 'phone' ||
    normalized === 'phones' ||
    normalized === 'phone number' ||
    normalized === 'phone numbers' ||
    normalized === 'mobile number' ||
    normalized === 'mobile numbers'
  );
}

export function extractTopDataKinds(
  breaches: BreachCheckSuccess['breaches'],
  limit = 3
): string[] {
  const counts = new Map<string, { label: string; count: number; order: number }>();
  let orderCounter = 0;

  for (const breach of breaches) {
    if (!Array.isArray(breach.dataExposed)) continue;
    for (const rawKind of breach.dataExposed) {
      const trimmed = String(rawKind ?? '').trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { label: trimmed, count: 1, order: orderCounter++ });
      }
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.order - b.order))
    .slice(0, limit)
    .map((entry) => entry.label);
}

/**
 * Maps a real XposedOrNot response to existing Simulator attack & fix priorities.
 * Unknown kinds of data are ignored for scenario selection.
 */
export function mapBreachToScenario(result: BreachCheckSuccess): MappedBreachScenario {
  const topDataKinds = extractTopDataKinds(result.breaches, 3);

  let passwordsExposed = false;
  let phoneNumbersExposed = false;

  for (const breach of result.breaches) {
    if (!Array.isArray(breach.dataExposed)) continue;
    for (const rawKind of breach.dataExposed) {
      const normalized = String(rawKind ?? '').trim().toLowerCase();
      if (!normalized) continue;
      if (isPasswordKind(normalized)) {
        passwordsExposed = true;
      } else if (isPhoneNumberKind(normalized)) {
        phoneNumbersExposed = true;
      }
    }
  }

  if (!result.found) {
    return {
      found: false,
      breachCount: result.breachCount,
      topDataKinds: [],
      recommendedAttackType: 'email_hacked',
      prioritizeUniquePasswords: false,
      primarySentence: NOT_FOUND_SCENARIO_SENTENCE,
      extraLines: [],
      flowchartHeadingOverride: NOT_FOUND_FLOWCHART_HEADING,
    };
  }

  if (passwordsExposed) {
    return {
      found: true,
      breachCount: result.breachCount,
      topDataKinds,
      recommendedAttackType: 'password_leaked',
      prioritizeUniquePasswords: true,
      primarySentence: PASSWORDS_EXPOSED_SENTENCE,
      extraLines: phoneNumbersExposed ? [PHONE_EXPOSED_SENTENCE] : [],
      flowchartHeadingOverride: null,
    };
  }

  if (phoneNumbersExposed) {
    return {
      found: true,
      breachCount: result.breachCount,
      topDataKinds,
      recommendedAttackType: 'email_hacked',
      prioritizeUniquePasswords: false,
      primarySentence: PHONE_EXPOSED_SENTENCE,
      extraLines: [],
      flowchartHeadingOverride: null,
    };
  }

  return {
    found: true,
    breachCount: result.breachCount,
    topDataKinds,
    recommendedAttackType: 'email_hacked',
    prioritizeUniquePasswords: false,
    primarySentence: ADDRESS_ONLY_EXPOSED_SENTENCE,
    extraLines: [],
    flowchartHeadingOverride: null,
  };
}
