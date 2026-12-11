export const PWNED_PASSWORDS_RANGE_URL = 'https://api.pwnedpasswords.com/range';
export const PASSWORD_DEMO_NOTICE =
  'For a demonstration, use a made-up password. Domino sends only a five-character hash prefix to Have I Been Pwned.';

export type PasswordCheckStatus =
  | { status: 'found' }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

export const PASSWORD_FOUND_MESSAGE = 'This password appears in known breach data.';
export const PASSWORD_NOT_FOUND_MESSAGE = 'No match found in the current dataset.';
export const PASSWORD_ERROR_MESSAGE = 'Couldn’t complete the check.';

/**
 * Computes uppercase hexadecimal SHA-1 digest of the exact UTF-8 bytes of `password`.
 * Case, leading/trailing spaces, and Unicode are preserved without normalization.
 */
export async function sha1HexUpper(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

const RANGE_LINE_RE = /^([0-9A-Fa-f]{35}):(\d+)$/;

/**
 * Parses a Pwned Passwords range API response and checks for `suffix` locally.
 * Zero-count padding lines (e.g. `:0`) are ignored. Returns null if malformed.
 */
export function parsePwnedRangeResponse(
  bodyText: string,
  targetSuffixUpper: string
): boolean | null {
  if (typeof bodyText !== 'string') return null;
  const lines = bodyText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return null;

  let foundPositiveMatch = false;
  for (const line of lines) {
    const m = RANGE_LINE_RE.exec(line);
    if (!m) {
      return null;
    }
    const lineSuffix = m[1].toUpperCase();
    const count = Number.parseInt(m[2], 10);
    if (!Number.isFinite(count) || count < 0) {
      return null;
    }
    if (lineSuffix === targetSuffixUpper && count > 0) {
      foundPositiveMatch = true;
    }
  }

  return foundPositiveMatch;
}

/**
 * Performs an anonymous HIBP Pwned Passwords k-anonymity range check.
 * Sends ONLY the 5-char SHA-1 prefix in the URL, Add-Padding: true, omit credentials, no-store cache.
 */
export async function checkPasswordPwned(
  password: string,
  externalSignal?: AbortSignal
): Promise<PasswordCheckStatus> {
  if (password.length === 0) {
    return { status: 'error', message: PASSWORD_ERROR_MESSAGE };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 8000);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      globalThis.clearTimeout(timeoutId);
      return { status: 'error', message: PASSWORD_ERROR_MESSAGE };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const fullHex = await sha1HexUpper(password);
    const prefix = fullHex.slice(0, 5);
    const suffix = fullHex.slice(5);

    const res = await fetch(`${PWNED_PASSWORDS_RANGE_URL}/${prefix}`, {
      method: 'GET',
      headers: {
        'Add-Padding': 'true',
      },
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!res.ok) {
      return { status: 'error', message: PASSWORD_ERROR_MESSAGE };
    }

    const bodyText = await res.text();
    const matched = parsePwnedRangeResponse(bodyText, suffix);
    if (matched === null) {
      return { status: 'error', message: PASSWORD_ERROR_MESSAGE };
    }

    return matched ? { status: 'found' } : { status: 'not-found' };
  } catch {
    return { status: 'error', message: PASSWORD_ERROR_MESSAGE };
  } finally {
    globalThis.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
