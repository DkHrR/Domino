export const BREACH_CHECK_PRIVACY_SENTENCE =
  'Breach check is optional: the email you type is sent to Have I Been Pwned through this server and is not stored.';

export const BREACH_OWNERSHIP_STATEMENT =
  "By selecting 'Check my email', I confirm this is my address and agree to send it to Have I Been Pwned through Domino.";

export const BREACH_NOT_FOUND_SENTENCE =
  'No known breach found for this address. This does not mean your accounts are safe.';

export const HIBP_OFFICIAL_HOME_URL = 'https://haveibeenpwned.com/';
export const HIBP_INTEGRATION_TEST_EMAIL = 'account-exists@hibp-integration-tests.com';

export interface BreachSummaryItem {
  title: string;
  year: number | null;
  breachDate?: string | null;
  dataClasses: string[];
}

export interface BreachCheckSuccess {
  ok: true;
  found: boolean;
  count: number;
  breaches: BreachSummaryItem[];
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
 * the optional HIBP email breach check is configured on the server.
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
      signal: AbortSignal.timeout(8500),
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
      count: Number(payload?.count || 0),
      breaches: Array.isArray(payload?.breaches) ? payload.breaches : [],
    };
  } catch {
    return {
      ok: false,
      error: 'Could not reach the server to run the breach check right now.',
    };
  }
}
