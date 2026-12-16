import servicesData from '../data/services.json';
import { SCAM_STORIES } from '../data/scamStories';
import { AttackType, ServiceGraphData } from '../types/graph';

export const MAX_CARD_HASH_LENGTH = 400;

const VALID_ATTACK_TYPES: readonly AttackType[] = Array.from(
  new Set(SCAM_STORIES.map((s) => s.closestAttack))
);
const VALID_ATTACK_SET = new Set<string>(VALID_ATTACK_TYPES);

const VALID_SERVICE_IDS: readonly string[] = (servicesData as ServiceGraphData).nodes
  .filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email')
  .map((n) => n.id);
const VALID_SERVICE_SET = new Set<string>(VALID_SERVICE_IDS);

export interface ParsedCardHash {
  attack: AttackType;
  appIds: string[];
}

export function parseCardHash(hash: string): ParsedCardHash | null {
  if (typeof hash !== 'string' || hash.length === 0 || hash.length > MAX_CARD_HASH_LENGTH) {
    return null;
  }
  if (!hash.startsWith('#card?')) {
    return null;
  }

  const query = hash.slice('#card?'.length);
  if (!query) return null;

  let rawAttack: string | null = null;
  let rawApps: string | null = null;

  for (const part of query.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const rawKey = eqIdx >= 0 ? part.slice(0, eqIdx) : part;
    const rawVal = eqIdx >= 0 ? part.slice(eqIdx + 1) : '';
    let key: string;
    let val: string;
    try {
      key = decodeURIComponent(rawKey);
      val = decodeURIComponent(rawVal);
    } catch {
      return null;
    }
    if (key === 'attack') rawAttack = val;
    if (key === 'apps') rawApps = val;
  }

  if (!rawAttack || !VALID_ATTACK_SET.has(rawAttack)) {
    return null;
  }
  if (!rawApps) {
    return null;
  }

  const seen = new Set<string>();
  const appIds: string[] = [];
  for (const token of rawApps.split(',')) {
    const trimmed = token.trim();
    if (!trimmed || !VALID_SERVICE_SET.has(trimmed) || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    appIds.push(trimmed);
  }

  if (appIds.length === 0) {
    return null;
  }

  return {
    attack: rawAttack as AttackType,
    appIds,
  };
}

export function buildCardLink(attack: AttackType, appIds: readonly string[]): string {
  const seen = new Set<string>();
  const validApps: string[] = [];
  for (const id of appIds) {
    if (VALID_SERVICE_SET.has(id) && !seen.has(id)) {
      seen.add(id);
      validApps.push(id);
    }
  }
  return `#card?attack=${encodeURIComponent(attack)}&apps=${validApps
    .map((id) => encodeURIComponent(id))
    .join(',')}`;
}
