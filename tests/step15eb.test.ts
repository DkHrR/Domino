import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph, getAllAvailableProtections } from '../src/engine/graph';
import { computeCascade, rankBundles, rankFixes } from '../src/engine/cascade';
import { buildDefaultPasswordLeakedConfig } from '../src/components/AttackBar';
import { FixPanel } from '../src/components/FixPanel';

const fullGraph = servicesData as ServiceGraphData;

const QUICK_DEMO_IDS = [
  'whatsapp',
  'instagram',
  'facebook',
  'phonepe',
  'google_pay',
  'amazon',
  'netflix',
  'linkedin',
  'telegram',
];

const TEACHER_IDS = [
  'whatsapp',
  'google_classroom',
  'google_meet',
  'zoom',
  'phonepe',
  'google_pay',
  'digilocker',
  'amazon',
  'instagram',
];

const ALL_SELECTABLE_IDS = fullGraph.nodes
  .filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email' && n.id !== 'school_google_account')
  .map((n) => n.id);

describe('Step 15e-b: Individual settings UI filter and category-aware password_leaked defaults', () => {
  it('1. hides unique_password toggles for usesPassword===false in FixPanel UI without changing engine protections or bundle counts', () => {
    for (const [name, ids] of [
      ['Quick demo', QUICK_DEMO_IDS],
      ['Teacher', TEACHER_IDS],
    ] as const) {
      const g = subsetGraph(fullGraph, [...ids]);
      const sel = g.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email');
      const attack = buildDefaultPasswordLeakedConfig(sel);
      const cascade = computeCascade(g, attack, []);
      const ranked = rankFixes(g, attack, []);
      const bundles = rankBundles(g, attack, []);
      const allProts = getAllAvailableProtections(g);
      const beforeUiCount = allProts.filter((p) => p.type !== 'upi_daily_limit').length;
      const hiddenCount = allProts.filter((p) => {
        if (p.type !== 'unique_password' || !p.targetNodeId) return false;
        const n = g.nodes.find((x) => x.id === p.targetNodeId);
        return n?.usesPassword === false;
      }).length;

      const html = renderToStaticMarkup(
        React.createElement(FixPanel, {
          graph: g,
          cascade,
          attack,
          rankedFixes: ranked,
          bundles,
          allProtections: allProts,
          enabledProtections: new Set<string>(),
          onToggleProtection: () => {},
          onApplyBundle: () => {},
          whatsappRecovery: 'other_or_none',
          onChangeWhatsappRecovery: () => {},
          defaultShowDetailed: true,
          showAdvancedSettings: true,
        })
      );

      const expectedAfter = beforeUiCount - hiddenCount;
      expect(html).toContain(`All individual settings (${expectedAfter})`);
      console.log(`[ITEM 3 ${name}] allProtections=${allProts.length}, shownBefore=${beforeUiCount}, shownAfter=${expectedAfter}`);
    }
  });

  it('2. skips financial and identity categories in default reusedOn picks and prints AFTER defaults', () => {
    console.log('\n=== STEP 15e-b ITEM 4: AFTER DEFAULTS ===');
    for (const [name, ids] of [
      ['Quick demo', QUICK_DEMO_IDS],
      ['Teacher', TEACHER_IDS],
      ['Select all', ALL_SELECTABLE_IDS],
    ] as const) {
      const g = subsetGraph(fullGraph, [...ids]);
      const sel = g.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email');
      const cfg = buildDefaultPasswordLeakedConfig(sel);
      for (const r of cfg.reusedOn || []) {
        const node = g.nodes.find((n) => n.id === r);
        expect(node?.usesPassword).not.toBe(false);
        expect(['financial', 'identity']).not.toContain(node?.category);
      }
      const c = computeCascade(g, cfg, []);
      const exp = c.fallen.filter((id) => id !== 'phone_number').map((id) => g.nodes.find((n) => n.id === id)?.name || id);
      console.log(`${name} | target=${cfg.targetServiceId} | reusedOn=${JSON.stringify(cfg.reusedOn)} | exposed=${c.blastRadius.accountsFallen}/${c.blastRadius.accountsTotal} ${JSON.stringify(exp)}`);
    }

    // Locked numbers check
    const tg = subsetGraph(fullGraph, TEACHER_IDS);
    const locked = computeCascade(tg, { type: 'password_leaked', targetServiceId: 'instagram', reusedOn: ['amazon', 'zoom'] }, []);
    expect(locked.blastRadius.accountsFallen).toBe(3);
    expect(locked.blastRadius.accountsTotal).toBe(10);
    expect(locked.blastRadius.fallen).toBe(3);
  });
});
