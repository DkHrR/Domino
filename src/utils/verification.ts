import rawVerificationData from '../data/verification.json';
import { ServiceNode, VerificationCheckLevel, VerificationData, VerificationEntry } from '../types/graph';

const verificationData: VerificationData = rawVerificationData as VerificationData;

export interface ResolvedVerification {
  checkLevel: VerificationCheckLevel;
  label: 'Checked' | 'Partly checked' | 'Model estimate';
  checkedOn: string;
  sources: string[];
  confirmed: string[];
  notConfirmed: string[];
  hasEntry: boolean;
}

export function getCheckLevelLabel(
  level: VerificationCheckLevel
): 'Checked' | 'Partly checked' | 'Model estimate' {
  switch (level) {
    case 'verified':
      return 'Checked';
    case 'partial':
      return 'Partly checked';
    case 'estimate':
    default:
      return 'Model estimate';
  }
}

const VERIFICATION_ALIAS: Record<string, string> = {
  school_google_account: 'google_classroom',
};

/**
 * Looks up a service verification record by ID.
 * Any ID without an entry defaults to checkLevel: "estimate".
 */
export function getVerificationEntry(serviceId: string): ResolvedVerification {
  const canonicalId = VERIFICATION_ALIAS[serviceId] ?? serviceId;
  const entry: VerificationEntry | undefined = verificationData.entries[canonicalId];
  if (!entry) {
    return {
      checkLevel: 'estimate',
      label: 'Model estimate',
      checkedOn: verificationData.checkedOn,
      sources: [],
      confirmed: [],
      notConfirmed: ['No official help page checked for this service yet.'],
      hasEntry: false,
    };
  }

  return {
    checkLevel: entry.checkLevel,
    label: getCheckLevelLabel(entry.checkLevel),
    checkedOn: verificationData.checkedOn,
    sources: entry.sources ?? [],
    confirmed: entry.confirmed ?? [],
    notConfirmed: entry.notConfirmed ?? [],
    hasEntry: true,
  };
}

/**
 * Summarizes verification status across a list of active service IDs
 * (for summary badges in Header / CascadeHeader).
 */
export function getAggregateVerification(serviceIds: string[]): ResolvedVerification {
  if (serviceIds.length === 0) {
    return getVerificationEntry('__none__');
  }

  const entries = serviceIds.map((id) => getVerificationEntry(id));
  const verifiedCount = entries.filter((e) => e.checkLevel === 'verified').length;
  const partialCount = entries.filter((e) => e.checkLevel === 'partial').length;
  const estimateCount = entries.filter((e) => e.checkLevel === 'estimate').length;

  let level: VerificationCheckLevel = 'estimate';
  if (verifiedCount === entries.length) {
    level = 'verified';
  } else if (partialCount > 0 || verifiedCount > 0) {
    level = 'partial';
  }

  const allSources = Array.from(new Set(entries.flatMap((e) => e.sources)));
  const confirmed: string[] = [];
  const notConfirmed: string[] = [];

  if (verifiedCount > 0 || partialCount > 0) {
    confirmed.push(
      `${verifiedCount + partialCount} of ${entries.length} selected apps have documented recovery checks from official help pages.`
    );
  }
  if (verificationData.note) {
    notConfirmed.push(verificationData.note);
  }
  if (estimateCount > 0) {
    notConfirmed.push(
      `${estimateCount} selected app${estimateCount === 1 ? '' : 's'} remain unverified model estimates.`
    );
  }

  return {
    checkLevel: level,
    label: getCheckLevelLabel(level),
    checkedOn: verificationData.checkedOn,
    sources: allSources.slice(0, 6),
    confirmed,
    notConfirmed,
    hasEntry: true,
  };
}

export interface ServiceEvidenceItem {
  id: string;
  name: string;
  category: string;
  resolved: ResolvedVerification;
}

export interface ModelVerificationOverview {
  checkedOn: string;
  note: string;
  totalServices: number;
  checkedCount: number;
  partialCount: number;
  estimateCount: number;
  entries: ServiceEvidenceItem[];
}

/**
 * Returns dynamic verification counts and full per-service evidence from verification.json
 * across the given modelled services.
 */
export function getModelVerificationOverview(
  nodes: ServiceNode[]
): ModelVerificationOverview {
  const entries: ServiceEvidenceItem[] = nodes.map((node) => ({
    id: node.id,
    name: node.name,
    category: node.category,
    resolved: getVerificationEntry(node.id),
  }));

  const checkedCount = entries.filter((e) => e.resolved.checkLevel === 'verified').length;
  const partialCount = entries.filter((e) => e.resolved.checkLevel === 'partial').length;
  const estimateCount = entries.filter((e) => e.resolved.checkLevel === 'estimate').length;

  return {
    checkedOn: verificationData.checkedOn,
    note: verificationData.note ?? '',
    totalServices: entries.length,
    checkedCount,
    partialCount,
    estimateCount,
    entries,
  };
}
