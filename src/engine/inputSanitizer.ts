import type { AttackType } from '../types/graph';
import type { SupportedLanguage } from './explainerTemplates';

const ALLOWED_ATTACK_TYPES: AttackType[] = [
  'sim_swap',
  'phone_stolen',
  'email_hacked',
  'password_leaked',
];

const ALLOWED_LANGUAGES: SupportedLanguage[] = ['en', 'hi', 'mr'];

const APP_NAME_REGEX = /^[a-zA-Z0-9\s.\-&]+$/;

interface SanitizedDraftAppPayload {
  appName: string;
  existingNodeIds: string[];
}

interface SanitizedExplainPayload {
  attackType: AttackType;
  accountsFallen: number;
  accountsTotal: number;
  accountsPartial: number;
  exposedAppNames: string[];
  topFixNames: string[];
  language: SupportedLanguage;
}

/**
 * Validates /api/draft-app payload:
 * - appName: max 40 chars, letters/digits/space and . - & only.
 */
export function sanitizeDraftAppInput(
  raw: unknown
): { valid: true; data: SanitizedDraftAppPayload } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Invalid request body' };
  }

  const { appName, existingNodeIds } = raw as Record<string, unknown>;

  if (typeof appName !== 'string') {
    return { valid: false, error: 'appName is required and must be a string' };
  }

  const trimmedName = appName.trim();
  if (trimmedName.length === 0) {
    return { valid: false, error: 'appName cannot be empty' };
  }

  if (trimmedName.length > 40) {
    return { valid: false, error: 'appName must not exceed 40 characters' };
  }

  if (!APP_NAME_REGEX.test(trimmedName)) {
    return {
      valid: false,
      error: 'appName may only contain letters, digits, spaces, and the characters . - &',
    };
  }

  const cleanIds: string[] = [];
  if (Array.isArray(existingNodeIds)) {
    for (const id of existingNodeIds) {
      if (typeof id === 'string' && id.trim().length > 0 && id.trim().length <= 40) {
        cleanIds.push(id.trim());
      }
    }
  }

  return {
    valid: true,
    data: {
      appName: trimmedName,
      existingNodeIds: cleanIds.slice(0, 50),
    },
  };
}

/**
 * Validates /api/explain payload:
 * - attackType: one of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']
 * - exposedAppNames: max 10 items, max 40 chars each
 * - topFixNames: max 10 items, max 40 chars each
 * - language: 'en' | 'hi' | 'mr'
 */
export function sanitizeExplainInput(
  raw: unknown
): { valid: true; data: SanitizedExplainPayload } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Invalid request body' };
  }

  const payload = raw as Record<string, unknown>;
  const attackType = (payload.attackType || payload.attackName) as AttackType;

  if (!ALLOWED_ATTACK_TYPES.includes(attackType)) {
    return {
      valid: false,
      error: `Invalid attackType: must be one of [${ALLOWED_ATTACK_TYPES.join(', ')}]`,
    };
  }

  const accountsFallen =
    typeof payload.accountsFallen === 'number' && payload.accountsFallen >= 0
      ? Math.floor(payload.accountsFallen)
      : 0;

  const accountsTotal =
    typeof payload.accountsTotal === 'number' && payload.accountsTotal >= 0
      ? Math.floor(payload.accountsTotal)
      : 0;

  const accountsPartial =
    typeof payload.accountsPartial === 'number' && payload.accountsPartial >= 0
      ? Math.floor(payload.accountsPartial)
      : 0;

  // exposedAppNames: max 10 items, max 40 chars each
  const exposedAppNames: string[] = [];
  if (Array.isArray(payload.exposedAppNames)) {
    if (payload.exposedAppNames.length > 10) {
      return { valid: false, error: 'exposedAppNames exceeds maximum limit of 10 items' };
    }
    for (const item of payload.exposedAppNames) {
      if (typeof item !== 'string' || item.length > 40) {
        return { valid: false, error: 'Each exposed app name must be a string <= 40 chars' };
      }
      exposedAppNames.push(item.trim());
    }
  }

  // topFixNames: max 10 items, max 40 chars each
  const topFixNames: string[] = [];
  if (Array.isArray(payload.topFixNames)) {
    if (payload.topFixNames.length > 10) {
      return { valid: false, error: 'topFixNames exceeds maximum limit of 10 items' };
    }
    for (const item of payload.topFixNames) {
      if (typeof item !== 'string' || item.length > 40) {
        return { valid: false, error: 'Each top fix name must be a string <= 40 chars' };
      }
      topFixNames.push(item.trim());
    }
  }

  const lang = (payload.language as SupportedLanguage) || 'en';
  const language = ALLOWED_LANGUAGES.includes(lang) ? lang : 'en';

  return {
    valid: true,
    data: {
      attackType,
      accountsFallen,
      accountsTotal,
      accountsPartial,
      exposedAppNames,
      topFixNames,
      language,
    },
  };
}
