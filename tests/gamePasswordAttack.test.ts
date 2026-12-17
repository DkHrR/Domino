import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import { computeCascade, rankBundles } from '../src/engine/cascade';
import { subsetGraph } from '../src/engine/graph';
import { ServiceGraphData } from '../src/types/graph';
import {
  buildGameAttackConfig,
  QUICK_DEMO_PRESET_IDS,
} from '../src/components/DefendTheChainGame';

const fullGraph = servicesData as ServiceGraphData;
const quickDemoGraph = subsetGraph(fullGraph, QUICK_DEMO_PRESET_IDS);

describe('Defend the chain buildGameAttackConfig', () => {
  it('excludes phone_number and primary_email from password_leaked and starts at 4 of 10, dropping to 2 of 10 after Unique Passwords Everywhere', () => {
    const atk = buildGameAttackConfig('password_leaked', quickDemoGraph.nodes);
    expect(atk.type).toBe('password_leaked');
    expect(atk.targetServiceId).not.toBe('phone_number');
    expect(atk.targetServiceId).not.toBe('primary_email');
    expect(atk.reusedOn ?? []).not.toContain('phone_number');
    expect(atk.reusedOn ?? []).not.toContain('primary_email');

    const baseline = computeCascade(quickDemoGraph, atk, new Set());
    expect(baseline.blastRadius.accountsFallen).toBe(4);
    expect(baseline.blastRadius.accountsTotal).toBe(10);

    const uniquePwdBundle = rankBundles(quickDemoGraph, atk, []).find(
      (b) => b.id === 'unique_passwords_everywhere'
    );
    expect(uniquePwdBundle).toBeDefined();

    const afterUnique = computeCascade(
      quickDemoGraph,
      atk,
      new Set(uniquePwdBundle!.protections)
    );
    expect(afterUnique.blastRadius.accountsFallen).toBe(2);
    expect(afterUnique.blastRadius.accountsTotal).toBe(10);
  });

  it('keeps the same starting numbers for sim_swap (10), phone_stolen (10), and email_hacked (7)', () => {
    const sim = computeCascade(
      quickDemoGraph,
      buildGameAttackConfig('sim_swap', quickDemoGraph.nodes),
      new Set()
    );
    const phone = computeCascade(
      quickDemoGraph,
      buildGameAttackConfig('phone_stolen', quickDemoGraph.nodes),
      new Set()
    );
    const email = computeCascade(
      quickDemoGraph,
      buildGameAttackConfig('email_hacked', quickDemoGraph.nodes),
      new Set()
    );

    expect(sim.blastRadius.accountsFallen).toBe(10);
    expect(phone.blastRadius.accountsFallen).toBe(10);
    expect(email.blastRadius.accountsFallen).toBe(7);
  });
});
