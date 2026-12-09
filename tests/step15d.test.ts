import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import servicesData from '../src/data/services.json';
import { AttackConfig, AttackType, ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade, rankBundles, rankFixes } from '../src/engine/cascade';
import { getBundleDisplayCounts } from '../src/components/FixPanel';
import { explainCascadeWithAI } from '../src/utils/aiClient';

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

const ATTACKS: AttackType[] = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];

function buildUiAttackConfig(graph: ServiceGraphData, attackType: AttackType): AttackConfig {
  if (attackType !== 'password_leaked') return { type: attackType };
  const selectedServices = graph.nodes.filter(
    (n) => n.id !== 'phone_number' && n.id !== 'primary_email'
  );
  const defaultTarget = selectedServices.some((s) => s.id === 'facebook')
    ? 'facebook'
    : selectedServices[0]?.id ?? 'facebook';
  return {
    type: 'password_leaked',
    targetServiceId: defaultTarget,
    reusedOn: selectedServices
      .filter((s) => s.id !== defaultTarget)
      .slice(0, 3)
      .map((s) => s.id),
  };
}

describe('Step 15d: CSV placeholder, bundle arrow/pill consistency, and merged step names', () => {
  it('1. translation_review.csv has 38 rows and no computed placeholder artifacts', () => {
    const csvPath = path.resolve(__dirname, '../docs/translation_review.csv');
    const lines = fs.readFileSync(csvPath, 'utf8').trim().split(/\r?\n/);
    expect(lines.length - 1).toBe(38);

    const sep = '","';
    for (const line of lines.slice(1)) {
      const idx1 = line.indexOf(',');
      const idx2 = line.indexOf(',', idx1 + 1);
      const en = line.slice(idx2 + 2, -1).split(sep)[0];
      expect(en).not.toMatch(/99\d{3,}/);
      expect(en).not.toContain('and 0 more');
      expect(en).not.toContain('and -');
    }
  });

  it('2. bundle pill equals A - B (accounts excluding phone_number) across Quick demo, Teacher, and Select all x 4 attacks', () => {
    const sets = [
      { name: 'Quick demo', ids: QUICK_DEMO_IDS },
      { name: 'Teacher', ids: TEACHER_IDS },
      { name: 'Select all', ids: ALL_SELECTABLE_IDS },
    ];

    console.log('\n=== STEP 15d ITEM 2: BUNDLE TABLE ===');
    const mismatches: string[] = [];
    for (const s of sets) {
      const graph = subsetGraph(fullGraph, s.ids);
      for (const atk of ATTACKS) {
        const attack = buildUiAttackConfig(graph, atk);
        const cascade = computeCascade(graph, attack, []);
        const bundles = rankBundles(graph, attack, []);
        const activeBundles = bundles.filter((b) => b.reduction > 0);
        for (const b of activeBundles) {
          const counts = getBundleDisplayCounts(
            graph,
            attack,
            new Set<string>(),
            b.protections,
            cascade.blastRadius.accountsFallen
          );
          const oldPill = `-${b.reduction} accounts`;
          const newPill = `-${counts.saved} accounts`;
          const oldArrow = `${cascade.blastRadius.accountsFallen} -> ${b.newFallenCount}`;
          const newArrow = `${counts.before} -> ${counts.after}`;
          const diffFlag = b.reduction !== counts.saved ? ' [OLD PILL != A-B]' : '';
          if (b.reduction !== counts.saved) {
            mismatches.push(`${s.name} | ${atk} | ${b.label}: oldPill=-${b.reduction}, A-B=${counts.saved}`);
          }
          console.log(`${s.name} | ${atk} | ${b.label} | ${oldPill} | ${newPill} | ${oldArrow} | ${newArrow}${diffFlag}`);
          expect(counts.saved).toBe(counts.before - counts.after);
        }
      }
    }
    console.log('Old pill != A - B rows:', JSON.stringify(mismatches));
  });

  it('3. merges repeated protection kinds in the English steps sentence', async () => {
    const cases: Array<{ name: string; ids: string[]; atk: AttackType; expected: string }> = [
      {
        name: 'Quick demo',
        ids: QUICK_DEMO_IDS,
        atk: 'email_hacked',
        expected: 'In this model, a separate recovery email for Facebook and Instagram would close some of these paths and leave fewer accounts exposed.',
      },
      {
        name: 'Select all',
        ids: ALL_SELECTABLE_IDS,
        atk: 'sim_swap',
        expected: 'In this model, turning on an extra sign-in step on your primary email and Microsoft Account would close some of these paths and leave fewer accounts exposed.',
      },
      {
        name: 'Select all',
        ids: ALL_SELECTABLE_IDS,
        atk: 'email_hacked',
        expected: 'In this model, a separate recovery email for Facebook and Instagram would close some of these paths and leave fewer accounts exposed.',
      },
    ];

    console.log('\n=== STEP 15d ITEM 3: MERGED STEP SENTENCES ===');
    for (const c of cases) {
      const graph = subsetGraph(fullGraph, c.ids);
      const attack = buildUiAttackConfig(graph, c.atk);
      const cascade = computeCascade(graph, attack, []);
      const ranked = rankFixes(graph, attack, []);
      const exposedNames = cascade.fallen
        .filter((id) => id !== 'phone_number')
        .map((id) => graph.nodes.find((n) => n.id === id)?.name || id);
      const res = await explainCascadeWithAI(
        {
          attackType: c.atk,
          accountsFallen: cascade.blastRadius.accountsFallen,
          accountsTotal: cascade.blastRadius.accountsTotal,
          accountsPartial: cascade.blastRadius.accountsPartial,
          exposedAppNames: exposedNames,
          topFixNames: ranked.greedySequence.slice(0, 3),
        },
        'en',
        false,
        'these'
      );
      console.log(`[${c.name} | ${c.atk}] ${res.explanation}`);
      expect(res.explanation).toContain(c.expected);
    }
  });
});
