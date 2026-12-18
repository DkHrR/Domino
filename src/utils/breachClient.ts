export const BREACH_CHECK_PRIVACY_SENTENCE =
  'The email you type is sent to XposedOrNot through this server. This server does not store it.';

export const BREACH_NOT_FOUND_SENTENCE =
  'No known breach found. This does not mean your accounts are safe.';

export const XPOSEDORNOT_OFFICIAL_HOME_URL = 'https://xposedornot.com/';

export interface BreachSummaryItem {
  company: string;
  date: string;
  dataExposed: string[];
}

export interface BreachCheckSuccess {
  ok: true;
  found: boolean;
  breachCount: number;
  breaches: BreachSummaryItem[];
  pasteCount: number;
  riskScore: number | null;
  riskLabel: string | null;
}

export interface BreachCheckFailure {
  ok: false;
  error: string;
}

export type BreachCheckResult = BreachCheckSuccess | BreachCheckFailure;

export interface HealthCapabilities {
  online: boolean;
  serverReachable: boolean;
  serverOffline: boolean;
  breachConfigured: boolean;
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

export function isPlausibleEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_RE.test(trimmed);
}

/**
 * Checks /api/health to see whether the app is running online, whether the local
 * backend is reachable, whether --offline mode is active, and whether
 * the optional XposedOrNot email breach check is enabled on the server.
 */
export async function fetchHealthCapabilities(): Promise<HealthCapabilities> {
  const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  try {
    const res = await fetch('/api/health', {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      return {
        online: navOnline,
        serverReachable: false,
        serverOffline: false,
        breachConfigured: false,
      };
    }
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        online: navOnline,
        serverReachable: false,
        serverOffline: false,
        breachConfigured: false,
      };
    }
    const data = await res.json();
    const serverOffline = Boolean(data && data.offline === true);
    return {
      online: !serverOffline && navOnline,
      serverReachable: true,
      serverOffline,
      breachConfigured: Boolean(data && data.breachConfigured === true && !serverOffline),
    };
  } catch {
    return {
      online: navOnline,
      serverReachable: false,
      serverOffline: false,
      breachConfigured: false,
    };
  }
}

export async function fetchBreachConfigured(): Promise<boolean> {
  const caps = await fetchHealthCapabilities();
  return caps.breachConfigured;
}

/**
 * Calls POST /api/breach-check with an 8.5s timeout and maps responses cleanly.
 */
export async function checkEmailBreach(
  email: string,
  confirmOwn: boolean
): Promise<BreachCheckResult> {
  if (!confirmOwn) {
    return { ok: false, error: 'Please confirm that this is your own email address.' };
  }
  const trimmed = email.trim();
  if (!isPlausibleEmail(trimmed)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  try {
    const res = await fetch('/api/breach-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: trimmed, confirmOwn: true }),
      signal: AbortSignal.timeout(30000),
    });

    const ct = res.headers.get('content-type') || '';
    const isJson = ct.includes('application/json');
    const payload = isJson ? await res.json().catch(() => null) : null;

    if (!res.ok) {
      return {
        ok: false,
        error:
          (payload && typeof payload.error === 'string' && payload.error) ||
          'Breach check is unavailable right now. Please try again later.',
      };
    }

    return {
      ok: true,
      found: Boolean(payload?.found),
      breachCount: Number(payload?.breachCount || 0),
      breaches: Array.isArray(payload?.breaches) ? payload.breaches : [],
      pasteCount: Number(payload?.pasteCount || 0),
      riskScore:
        typeof payload?.riskScore === 'number' && Number.isFinite(payload.riskScore)
          ? payload.riskScore
          : null,
      riskLabel:
        typeof payload?.riskLabel === 'string' && payload.riskLabel.trim()
          ? payload.riskLabel.trim()
          : null,
    };
  } catch {
    return {
      ok: false,
      error: 'Could not reach the server to run the breach check right now.',
    };
  }
}
