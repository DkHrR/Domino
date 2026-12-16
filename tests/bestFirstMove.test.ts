import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import { computeCascade, rankBundles } from '../src/engine/cascade';
import { subsetGraph } from '../src/engine/graph';
import { AttackConfig, ServiceGraphData } from '../src/types/graph';
import { QUICK_DEMO_PRESET_IDS } from '../src/components/DefendTheChainGame';
import { bestFirstMove } from '../src/utils/bestFirstMove';

const fullGraph = servicesData as ServiceGraphData;
const quickDemoGraph = subsetGraph(fullGraph, QUICK_DEMO_PRESET_IDS);

const ATTACKS: AttackConfig[] = [
  { type: 'sim_swap' },
  { type: 'phone_stolen' },
  { type: 'email_hacked' },
  {
    type: 'password_leaked',
    targetServiceId: 'instagram',
    reusedOn: ['instagram', 'facebook', 'amazon', 'netflix', 'linkedin'],
  },
];

describe('bestFirstMove', () => {
  it('picks the single move leaving the fewest accounts exposed across all 4 attacks on Quick demo', () => {
    for (const attack of ATTACKS) {
      const result = bestFirstMove({ graph: quickDemoGraph, attack });
      const baseline = computeCascade(quickDemoGraph, attack, new Set());
      const bundles = rankBundles(quickDemoGraph, attack, []);

      let minAfter = baseline.blastRadius.accountsFallen;
      for (const bundle of bundles) {
        const next = computeCascade(quickDemoGraph, attack, new Set(bundle.protections));
        if (next.blastRadius.accountsFallen < minAfter) {
          minAfter = next.blastRadius.accountsFallen;
        }
      }

      if (minAfter < baseline.blastRadius.accountsFallen) {
        expect(result).not.toBeNull();
        expect(result!.after).toBe(minAfter);
        expect(result!.after).toBeLessThanOrEqual(result!.before);
        expect(result!.before).toBe(baseline.blastRadius.accountsFallen);
        expect(result!.total).toBe(baseline.blastRadius.accountsTotal);
        expect(result!.moveName.length).toBeGreaterThan(0);
      } else {
        expect(result).toBeNull();
      }
    }
  });

  it('returns null when no accounts are exposed or no single move helps', () => {
    const allPhoneStolenProtections = new Set<string>();
    for (const b of rankBundles(quickDemoGraph, { type: 'phone_stolen' }, [])) {
      for (const p of b.protections) {
        allPhoneStolenProtections.add(p);
      }
    }
    const baseline = computeCascade(
      quickDemoGraph,
      { type: 'phone_stolen' },
      allPhoneStolenProtections
    );
    expect(baseline.blastRadius.accountsFallen).toBe(0);

    const noHelpResult = bestFirstMove({
      graph: quickDemoGraph,
      attack: { type: 'phone_stolen' },
      currentProtections: allPhoneStolenProtections,
    });
    expect(noHelpResult).toBeNull();
    expect(bestFirstMove({ graph: quickDemoGraph, attack: null })).toBeNull();
  });
});
