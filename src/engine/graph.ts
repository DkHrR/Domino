import rawData from '../data/services.json';
import {
  ProtectionMetadata,
  ServiceGraphData,
  ServiceNode,
} from '../types/graph';

export const servicesData: ServiceGraphData = rawData as ServiceGraphData;

/**
 * Map of alias -> canonical nodeId (e.g. 'gmail' -> 'primary_email').
 */
const aliasMap: Record<string, string> = {};
for (const node of servicesData.nodes) {
  if (node.aliases) {
    for (const alias of node.aliases) {
      aliasMap[alias.toLowerCase()] = node.id;
    }
  }
}

/**
 * Resolves an ID or alias to the canonical node ID.
 */
export function resolveNodeId(idOrAlias: string): string {
  const normalized = idOrAlias.toLowerCase();
  return aliasMap[normalized] || normalized;
}

/**
 * Lookup a node by ID or alias.
 */
export function getNode(graph: ServiceGraphData, idOrAlias: string): ServiceNode | undefined {
  const canonical = resolveNodeId(idOrAlias);
  return graph.nodes.find((n) => n.id === canonical);
}

/**
 * Creates a subgraph containing phone_number, primary_email, and only the selected services.
 * Dangling other_account:<id> paths pointing to unselected nodes are dropped, not errors.
 */
export function subsetGraph(
  graph: ServiceGraphData,
  selectedIds: string[]
): ServiceGraphData {
  const selectedCanonical = new Set(selectedIds.map(resolveNodeId));
  // Core nodes are always included
  selectedCanonical.add('phone_number');
  selectedCanonical.add('primary_email');

  // If selected services rely on the synthetic school_google_account node, include it
  for (const node of graph.nodes) {
    if (
      selectedCanonical.has(node.id) &&
      node.resetVia.includes('other_account:school_google_account') &&
      graph.nodes.some((n) => n.id === 'school_google_account')
    ) {
      selectedCanonical.add('school_google_account');
    }
  }

  // Filter nodes present in graph matching the canonical set
  const filteredNodes = graph.nodes.filter((node) => selectedCanonical.has(node.id));
  const includedIds = new Set(filteredNodes.map((n) => n.id));

  // Clean resetVia: drop any other_account:<id> that points to an unselected node
  const cleanNodes = filteredNodes.map((node) => {
    const cleanResetVia = node.resetVia.filter((mechanism) => {
      if (mechanism.startsWith('other_account:')) {
        const rawTarget = mechanism.slice('other_account:'.length);
        const targetId = resolveNodeId(rawTarget);
        return includedIds.has(targetId);
      }
      return true;
    });

    return {
      ...node,
      resetVia: cleanResetVia,
    };
  });

  return {
    nodes: cleanNodes,
  };
}

/**
 * Known availability status for specific service protections.
 * Where unsure (banks, UPI, EPFO, mAadhaar, etc.), defaults to 'uncertain'.
 */
const VERIFIED_AVAILABLE_STRONG_2FA = new Set<string>([
  'primary_email',
  'whatsapp',
  'telegram',
  'facebook',
  'instagram',
  'linkedin',
  'x',
  'apple_id',
  'microsoft_account',
  'amazon',
  'google_drive',
]);

/**
 * Global and per-service protections registry with explicit availability markers.
 */
export function getAllAvailableProtections(graph: ServiceGraphData): ProtectionMetadata[] {
  const protections: ProtectionMetadata[] = [
    {
      id: 'sim_pin',
      type: 'sim_pin',
      label: 'SIM Card PIN Lock',
      sentenceName: 'a SIM PIN',
      description: 'Blocks reuse of a physically stolen SIM in another device. Only mitigates phone_stolen.',
      availability: 'verified-available',
      isGlobal: true,
    },
    {
      id: 'carrier_swap_protection',
      type: 'carrier_swap_protection',
      label: 'Carrier SIM Swap Freeze',
      sentenceName: 'carrier swap protection',
      description:
        'Prevents unauthorized duplicate SIM re-issuance at telecom level. Marked uncertain as not verified as available from Indian telecom operators as citizen toggles.',
      availability: 'uncertain',
      isGlobal: true,
    },
    {
      id: 'device_biometric_lock',
      type: 'device_biometric_lock',
      label: 'Device Biometric & Passcode Lock',
      sentenceName: 'a screen lock on the phone',
      description: 'Protects on-device logged-in applications from being opened when handset is stolen.',
      availability: 'verified-available',
      isGlobal: true,
    },
    {
      id: 'upi_daily_limit',
      type: 'upi_daily_limit',
      label: 'UPI Daily Limit',
      sentenceName: 'a daily UPI payment limit',
      description: 'Limits monetary transfer ceiling per day. Mitigates monetary loss without changing account exposure.',
      availability: 'verified-available',
      isGlobal: true,
    },
  ];

  for (const node of graph.nodes) {
    // Unique password protection is available for user-controlled accounts (not carrier SIM or admin-controlled school Google)
    if (node.id !== 'phone_number' && node.id !== 'school_google_account') {
      protections.push({
        id: `unique_password:${node.id}`,
        type: 'unique_password',
        targetNodeId: node.id,
        label: `Unique Password on ${node.name}`,
        sentenceName: `a unique password on ${node.name}`,
        description: `Using a unique, unshared password on ${node.name} protects it from credential stuffing when other passwords leak.`,
        availability: 'verified-available',
        isGlobal: false,
      });
    }

    if (node.supportedProtections.includes('strong_2fa')) {
      const isVerified = VERIFIED_AVAILABLE_STRONG_2FA.has(node.id);
      const isWhatsapp = node.id === 'whatsapp';
      protections.push({
        id: `strong_2fa:${node.id}`,
        type: 'strong_2fa',
        targetNodeId: node.id,
        label: isWhatsapp ? `Two-step verification PIN on ${node.name}` : `Strong 2FA on ${node.name}`,
        sentenceName: isWhatsapp
          ? 'two-step verification on WhatsApp'
          : node.id === 'primary_email'
          ? 'turning on an extra sign-in step on your primary email'
          : `turning on an extra sign-in step on ${node.name}`,
        description: isWhatsapp
          ? 'Two-step verification PIN on WhatsApp blocking phone OTP registration.'
          : `A second sign-in step on ${node.name} (not an SMS code) blocking phone OTP reset.`,
        availability: isVerified ? 'verified-available' : 'uncertain',
        isGlobal: false,
      });
    }

    if (node.supportedProtections.includes('separate_recovery_email')) {
      protections.push({
        id: `separate_recovery_email:${node.id}`,
        type: 'separate_recovery_email',
        targetNodeId: node.id,
        label: `Separate Recovery Email on ${node.name}`,
        sentenceName: `a separate recovery email for ${node.name}`,
        description: `Unlinked secondary mailbox for ${node.name} password resets.`,
        availability: 'verified-available',
        isGlobal: false,
      });
    }
  }

  return protections;
}
