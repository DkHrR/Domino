import { ServiceNode } from '../types/graph';

const KNOWN_SHORTHAND_ALIASES: Record<string, string[]> = {
  google_pay: ['gpay', 'googlepay', 'tez'],
  primary_email: ['gmail', 'googlemail', 'email'],
  phone_number: ['sim', 'mobile', 'mobilenumber', 'phonenumber'],
  whatsapp: ['wa', 'wapp'],
  instagram: ['ig', 'insta'],
  facebook: ['fb'],
  x: ['twitter', 'xtwitter'],
  microsoft_account: ['outlook', 'hotmail', 'live', 'msaccount'],
  microsoft_teams: ['msteams', 'teams'],
  google_meet: ['gmeet', 'meet'],
  google_classroom: ['gclassroom', 'classroom'],
  ola_uber: ['ola', 'uber'],
  epfo: ['uan', 'epf'],
  maadhaar: ['aadhaar', 'aadhar'],
};

/**
 * Normalizes an app name or alias by lowercasing and removing spaces/punctuation.
 */
function normalizeAppKey(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Returns the first existing ServiceNode whose name, id, aliases, or known
 * shorthand aliases match the typed query (ignoring case, spaces, and punctuation).
 */
export function findDuplicateService(
  query: string,
  nodes: ServiceNode[]
): ServiceNode | undefined {
  const normalizedQuery = normalizeAppKey(query);
  if (!normalizedQuery) return undefined;

  for (const node of nodes) {
    const candidates = [
      node.name,
      node.id,
      ...(node.aliases ?? []),
      ...(KNOWN_SHORTHAND_ALIASES[node.id] ?? []),
    ];
    if (candidates.some((c) => normalizeAppKey(c) === normalizedQuery)) {
      return node;
    }
  }
  return undefined;
}
