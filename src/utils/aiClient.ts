import type { ValidatedAppDraft } from '../engine/appValidator';
import type { AttackType } from '../types/graph';
import {
  generateAttackSpecificExplanation,
  SupportedLanguage,
  getHumanProtectionLabel,
} from '../engine/explainerTemplates';
import { validateExplainerOutput } from '../engine/explainerValidator';

export type { SupportedLanguage };

export const AI_PRIVACY_SENTENCE =
  'AI mode is on: the app name you type, the attack type, up to 4 exposed app names, up to 2 suggested step names, the catalogue of app IDs, summary counts and your language choice are sent to an outside AI service.';

export interface ExplainRequestData {
  attackType: AttackType;
  accountsFallen: number;
  accountsTotal: number;
  accountsPartial: number;
  exposedAppNames: string[];
  topFixNames: string[];
}

interface ExplainResponse {
  success: boolean;
  explanation: string;
  source: 'ai' | 'gemini' | 'builtin';
}

interface DraftAppResponse {
  success: boolean;
  draft?: ValidatedAppDraft;
  reason?: 'ai_unavailable' | 'validation_failed' | 'invalid_input';
  error?: string;
  source?: 'ai' | 'manual';
}

export interface SelfTestResult {
  ok: boolean;
  httpStatus: number;
  model: string;
  errorMessage?: string;
  errorStatus?: string;
  errorReason?: string;
  diagnosis?: string;
}

/**
 * Returns the plain-English one-line "what to do" diagnosis for an outside AI service self-test result.
 */
export function getAiDiagnosis(res: SelfTestResult | null): string {
  if (!res) return '';
  if (res.diagnosis) return res.diagnosis;
  if (res.ok || res.httpStatus === 200) return 'OK.';

  const reason = (res.errorReason || '').toUpperCase();
  const status = (res.errorStatus || '').toUpperCase();
  const msg = (res.errorMessage || '').toLowerCase();

  if (
    reason === 'API_KEY_INVALID' ||
    reason === 'API_KEY_EXPIRED' ||
    status === 'UNAUTHENTICATED' ||
    /api[ _-]?key.*not valid|invalid api key|api_key_invalid|api key expired/.test(msg)
  ) {
    return 'Key rejected: create a new key in an outside AI service, paste it with no quotes or spaces as NVIDIA_API_KEY=, restart.';
  }

  if (res.httpStatus === 403 || status === 'PERMISSION_DENIED') {
    return 'Key restricted, or the API is not enabled for its project.';
  }

  if (res.httpStatus === 404 || reason === 'MODEL_NOT_FOUND' || status === 'NOT_FOUND') {
    return 'Model not available to this key: use one of the IDs listed above in NVIDIA_MODEL.';
  }

  if (res.httpStatus === 429 || status === 'RESOURCE_EXHAUSTED' || reason === 'RATE_LIMIT_EXCEEDED') {
    return 'Quota or rate limit reached: wait and retry.';
  }

  if (res.httpStatus === 0) {
    return 'No reply: network, firewall or proxy. Try a phone hotspot.';
  }

  return `The outside AI service error (HTTP ${res.httpStatus}).`;
}

/**
 * Formats an outside AI service self-test result into a plain user-facing status message,
 * classifying failures from the error status/reason in the response body
 * rather than HTTP status code alone. Uses "not reachable" strictly for
 * timeouts or network failures. Never exposes API keys.
 */
export function formatSelfTestStatus(
  res: SelfTestResult | null,
  isTesting = false
): string {
  if (isTesting) return 'Checking an outside AI service connection...';
  if (!res) return 'Checking...';
  if (res.ok) return 'An outside AI service connected';
  if (res.errorMessage === 'AI is not available right now') return 'AI is not available right now';
  if (res.errorMessage === 'No key configured') return 'No key configured';

  const reason = (res.errorReason || '').toUpperCase();
  const status = (res.errorStatus || '').toUpperCase();
  const msg = (res.errorMessage || '').toLowerCase();

  // 1. Key rejection from explicit reason/status
  if (
    reason === 'API_KEY_INVALID' ||
    reason === 'API_KEY_EXPIRED' ||
    status === 'UNAUTHENTICATED' ||
    /api[ _-]?key.*not valid|invalid api key|api_key_invalid|api key expired/.test(msg)
  ) {
    return 'The outside AI service rejected the key';
  }

  // 2. Quota / rate limit from body reason/status or 429
  if (
    res.httpStatus === 429 ||
    status === 'RESOURCE_EXHAUSTED' ||
    reason === 'RATE_LIMIT_EXCEEDED'
  ) {
    return 'Rate limited by an outside AI service';
  }

  // 3. Model unavailable from body reason/status or 404
  if (
    res.httpStatus === 404 ||
    reason === 'MODEL_NOT_FOUND' ||
    (status === 'NOT_FOUND' && msg.includes('model'))
  ) {
    return 'Model unavailable';
  }

  // 4. Fallback permission/auth errors (only if not classified as rate-limit/model above)
  if (res.httpStatus === 401 || res.httpStatus === 403) {
    return 'The outside AI service rejected the key';
  }

  // Timeout or network failure (not reachable ONLY here)
  if (res.httpStatus === 0) {
    if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('abort')) {
      return 'No reply in time (an outside AI service not reachable)';
    }
    return 'The outside AI service not reachable';
  }

  // 400 or other error NOT about the API key
  if (res.httpStatus === 400 || status === 'INVALID_ARGUMENT') {
    return `The outside AI service request rejected (${res.errorStatus || 'HTTP 400'})`;
  }

  return `The outside AI service error (HTTP ${res.httpStatus})`;
}

/**
 * Performs a live self-test check against the local outside AI service proxy.
 */
export async function checkAiSelfTest(): Promise<SelfTestResult> {
  try {
    const res = await fetch('/api/selftest', {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return {
        ok: false,
        httpStatus: res.status,
        model: 'unknown',
        errorMessage: `HTTP ${res.status}`,
      };
    }
    return await res.json();
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: 0,
      model: 'unknown',
      errorMessage: err?.message || 'Server unreachable',
    };
  }
}

export function buildDraftAppPayload(appName: string, existingNodeIds: string[]) {
  return {
    appName,
    existingNodeIds,
  };
}

export function buildExplainPayload(
  data: ExplainRequestData,
  language: SupportedLanguage = 'en'
) {
  const humanFixes = data.topFixNames
    .slice(0, 2)
    .map((id) => getHumanProtectionLabel(id, language));

  return {
    attackType: data.attackType,
    accountsFallen: data.accountsFallen,
    accountsTotal: data.accountsTotal,
    accountsPartial: data.accountsPartial,
    exposedAppNames: data.exposedAppNames.slice(0, 4),
    topFixNames: humanFixes,
    language,
  };
}

/**
 * Calls /api/draft-app with strict 8s timeout.
 * Returns source: "ai" ONLY when the outside AI service answered and passed validation.
 * If the AI service is unavailable or fails, returns { success: false, reason: "ai_unavailable" }
 * so the user can use the clean manual form.
 */
export async function draftAppWithAI(
  appName: string,
  existingNodeIds: string[],
  aiMode: boolean
): Promise<DraftAppResponse> {
  if (!aiMode) {
    return {
      success: false,
      reason: 'ai_unavailable',
      error: 'AI mode is off',
    };
  }

  try {
    const res = await fetch('/api/draft-app', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildDraftAppPayload(appName, existingNodeIds)),
      signal: AbortSignal.timeout(8000), // Strict 8s client-side timeout
    });

    if (!res.ok) {
      return {
        success: false,
        reason: 'ai_unavailable',
        error: "Couldn't estimate this app",
      };
    }

    const json = await res.json();
    if (json.success && json.draft) {
      return {
        success: true,
        draft: json.draft,
        source: 'ai',
      };
    }

    return {
      success: false,
      reason: json.reason || 'ai_unavailable',
      error: json.error || 'AI unavailable',
    };
  } catch (err) {
    console.warn('AI draft-app request failed or timed out:', err);
    return {
      success: false,
      reason: 'ai_unavailable',
      error: 'AI unavailable',
    };
  }
}

/**
 * Calls /api/explain with 8s timeout and attack-specific fallback.
 * Maps machine IDs to human labels before sending or generating templates.
 * Post-checks AI outputs to ensure no banned words and 4-6 sentences.
 */
export async function explainCascadeWithAI(
  data: ExplainRequestData,
  language: SupportedLanguage = 'en',
  aiMode: boolean,
  accountPossessive: 'these' | 'your' = 'these'
): Promise<ExplainResponse> {
  const cleanPayload = buildExplainPayload(data, language);

  // If AI mode is off, return built-in attack-specific explanation directly
  if (!aiMode) {
    const text = generateAttackSpecificExplanation({
      ...cleanPayload,
      exposedAppNames: data.exposedAppNames,
      accountPossessive,
    });
    return {
      success: true,
      explanation: text,
      source: 'builtin',
    };
  }

  try {
    const res = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanPayload),
      signal: AbortSignal.timeout(8000), // Strict 8s client-side timeout
    });

    if (res.ok) {
      const json = await res.json();
      if (json.success && json.explanation) {
        // Client-side post check on AI output
        const check = validateExplainerOutput(json.explanation, language);
        if (check.valid) {
          return {
            success: true,
            explanation: json.explanation,
            source: json.source === 'ai' || json.source === 'gemini' ? 'ai' : 'builtin',
          };
        }
      }
    }
  } catch (err) {
    console.warn('AI explain request failed or timed out:', err);
  }

  // Fallback to attack-specific template
  const fallbackText = generateAttackSpecificExplanation({
    ...cleanPayload,
    exposedAppNames: data.exposedAppNames,
    accountPossessive,
  });
  return {
    success: true,
    explanation: fallbackText,
    source: 'builtin',
  };
}
