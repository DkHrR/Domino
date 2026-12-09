import { ServiceGraphData, ServiceNode } from '../types/graph';
import { getAllAvailableProtections } from '../engine/graph';
import { computeCascade } from '../engine/cascade';

/**
 * Returns the accounts (excluding phone_number) that still fall in sim_swap
 * even when all verified-available protections are enabled.
 * For these accounts, only speed (blocking the SIM / contacting the bank) can save them.
 */
export function getSimSwapSpeedOnlyAccounts(graph: ServiceGraphData): ServiceNode[] {
  const verifiedProtections = getAllAvailableProtections(graph)
    .filter((p) => p.availability === 'verified-available' && p.type !== 'upi_daily_limit')
    .map((p) => p.id);

  const floor = computeCascade(graph, { type: 'sim_swap' }, verifiedProtections);
  const fallenAccounts = new Set(floor.fallen.filter((id) => id !== 'phone_number'));

  return graph.nodes.filter((n) => fallenAccounts.has(n.id));
}
