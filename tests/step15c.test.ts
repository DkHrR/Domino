import { describe, it, expect } from 'vitest';
import servicesData from '../src/data/services.json';
import { AttackConfig, AttackType, ServiceGraphData } from '../src/types/graph';
import { subsetGraph, getAllAvailableProtections } from '../src/engine/graph';
import { computeCascade, rankFixes, rankBundles } from '../src/engine/cascade';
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

describe('Step 15c: Exact N/K counts, sentenceName, and UI-matched 12-case explainer checks', () => {
  it('1. matches N and K in explainer text to headline accountsFallen across all 12 UI-matched cases', async () => {
    const sets: { name: string; ids: string[]; poss: 'these' | 'your' }[] = [
      { name: 'Quick demo', ids: QUICK_DEMO_IDS, poss: 'these' },
      { name: 'Teacher', ids: TEACHER_IDS, poss: 'your' },
      { name: 'Select all', ids: ALL_SELECTABLE_IDS, poss: 'your' },
    ];

    console.log('\n=== STEP 15c: 12 UI-MATCHED EXPLAINER CASES ===');
    for (const s of sets) {
      const graph = subsetGraph(fullGraph, s.ids);
      for (const atk of ATTACKS) {
        const attack = buildUiAttackConfig(graph, atk);
        const cascade = computeCascade(graph, attack, []);
        const ranked = rankFixes(graph, attack, []);
        const exposedNames = cascade.fallen
          .filter((id) => id !== 'phone_number')
          .map((id) => graph.nodes.find((n) => n.id === id)?.name || id);

        const res = await explainCascadeWithAI(
          {
            attackType: atk,
            accountsFallen: cascade.blastRadius.accountsFallen,
            accountsTotal: cascade.blastRadius.accountsTotal,
            accountsPartial: cascade.blastRadius.accountsPartial,
            exposedAppNames: exposedNames,
            topFixNames: ranked.greedySequence.slice(0, 3),
          },
          'en',
          false,
          s.poss
        );

        const text = res.explanation;
        const N = cascade.blastRadius.accountsFallen;
        const M = cascade.blastRadius.accountsTotal;
        const shown = Math.min(3, exposedNames.length);
        const expectedK = N - shown;
        const verb = N === 1 ? 'is' : 'are';

        console.log(`[${s.name} | ${atk}] config=${JSON.stringify(attack)}`);
        console.log(`  full: ${text}`);

        expect(text).toContain(`${N} of ${s.poss} ${M} accounts ${verb} exposed in this model`);
        if (expectedK > 0) {
          expect(text).toContain(`and ${expectedK} more.`);
        } else {
          expect(text).not.toMatch(/and \d+ more/);
        }
        expect(text).not.toMatch(/recovery cascade links|physical entry doors|essential habits|master key/i);
      }
    }
  });

  it('2. populates sentenceName on every protection and prints Quick demo + sim_swap bundle numbers (5a)', () => {
    const graph = subsetGraph(fullGraph, QUICK_DEMO_IDS);
    const prots = getAllAvailableProtections(graph);
    for (const p of prots) {
      expect(typeof p.sentenceName).toBe('string');
      expect(p.sentenceName.length).toBeGreaterThan(0);
    }

    const base = computeCascade(graph, { type: 'sim_swap' }, []);
    const bundles = rankBundles(graph, { type: 'sim_swap' }, []);
    const strong2fa = bundles.find((b) => b.id === 'strong_2fa_everywhere')!;
    const withBundle = computeCascade(graph, { type: 'sim_swap' }, strong2fa.protections);
    console.log('\n=== STEP 15c ITEM 5a: Quick demo + sim_swap Strong 2FA Everywhere ===');
    console.log(
      JSON.stringify({
        withoutBundle: { fallen: base.blastRadius.fallen, accountsFallen: base.blastRadius.accountsFallen },
        withBundle: { fallen: withBundle.blastRadius.fallen, accountsFallen: withBundle.blastRadius.accountsFallen },
        bundle: {
          label: strong2fa.label,
          reduction: strong2fa.reduction,
          newFallenCount: strong2fa.newFallenCount,
          protectionsCount: strong2fa.protections.length,
        },
      })
    );
  });
});
