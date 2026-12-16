import { AttackType } from '../types/graph';
import { buildCardLink, parseCardHash } from './cardLink';

/**
 * Build a full take-home URL for the QR code by combining `baseUrl` (with
 * exactly one trailing slash) and `buildCardLink(attack, appIds)`.
 * Returns `null` if `buildCardLink` does not produce a valid card link.
 */
export function buildQrUrl(
  baseUrl: string,
  attack: AttackType,
  appIds: readonly string[],
): string | null {
  const trimmed = baseUrl.trim();
  if (!trimmed) return null;

  const hash = buildCardLink(attack, appIds);
  if (!parseCardHash(hash)) {
    return null;
  }

  const normalizedBase = trimmed.replace(/\/+$/, '') + '/';
  return `${normalizedBase}${hash}`;
}
