import { describe, it, expect } from 'vitest';
import servicesData from '../src/data/services.json';
import {
  AttackConfig,
  ProfileSettings,
  ServiceGraphData,
} from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import {
  computeCascade,
  makeEmergencyOrder,
  rankFixes,
} from '../src/engine/cascade';
import { applyProfileToGraph } from '../src/engine/profileGraph';
import { formatWhyFell } from '../src/utils/formatters';

const fullGraph = servicesData as ServiceGraphData;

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

const SELECT_ALL_IDS = fullGraph.nodes
  .filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email')
  .map((n) => n.id);

const PROFILE_VARIANTS: Array<{ label: string; profile: ProfileSettings }> = [
  ...(['other_or_none', 'main_email', 'not_sure'] as const).map((wa) => ({
    label: `personal_gmail|wa=${wa}`,
    profile: {
      schoolGoogleMode: 'personal_gmail' as const,
      schoolRecovery: 'admin_only' as const,
      whatsappRecovery: wa,
    },
  })),
  ...(['admin_only', 'phone', 'email', 'not_sure'] as const).flatMap((sr) =>
    (['other_or_none', 'main_email', 'not_sure'] as const).map((wa) => ({
      label: `school=${sr}|wa=${wa}`,
      profile: {
        schoolGoogleMode: 'school_account' as const,
        schoolRecovery: sr,
        whatsappRecovery: wa,
      },
    }))
  ),
];

const ALL_ATTACKS: Array<{ name: string; config: AttackConfig }> = [
  { name: 'sim_swap', config: { type: 'sim_swap' } },
  { name: 'phone_stolen', config: { type: 'phone_stolen' } },
  { name: 'email_hacked', config: { type: 'email_hacked' } },
  {
    name: 'password_leaked',
    config: {
      type: 'password_leaked',
      targetServiceId: 'instagram',
      reusedOn: ['amazon', 'google_classroom'],
    },
  },
];

describe('Step 9d: WhatsApp SIM + Main Email AND-gate, Wave Order, and Monotonicity', () => {
  it('1. prints and verifies Teacher matrix for sim_swap and email_hacked under recovery=main_email and recovery=not_sure across cases (a)-(d)', () => {
    const formatRes = (g: ServiceGraphData, res: ReturnType<typeof computeCascade>) => {
      const names = res.fallen
        .filter((id) => id !== 'phone_number')
        .map((id) => g.nodes.find((n) => n.id === id)?.name || id);
      return `${res.blastRadius.accountsFallen}/${res.blastRadius.accountsTotal} exposed (Exposed=${res.blastRadius.accountsTakeover}, PIN_barrier=${res.blastRadius.accountsPartial}) -> [${names.join(', ')}]`;
    };

    console.log('\n=== STEP 9d ITEM 1: Teacher WhatsApp Matrix (sim_swap & email_hacked) ===');
    for (const waMode of ['main_email', 'not_sure'] as const) {
      const gMain = subsetGraph(
        applyProfileToGraph(fullGraph, TEACHER_IDS, {
          schoolGoogleMode: 'personal_gmail',
          schoolRecovery: 'admin_only',
          whatsappRecovery: waMode,
        }),
        TEACHER_IDS
      );
      const gOther = subsetGraph(
        applyProfileToGraph(fullGraph, TEACHER_IDS, {
          schoolGoogleMode: 'personal_gmail',
          schoolRecovery: 'admin_only',
          whatsappRecovery: 'other_or_none',
        }),
        TEACHER_IDS
      );

      const matrixCases = [
        { label: `(a) two-step only (${waMode})`, graph: gMain, prots: ['strong_2fa:whatsapp'] },
        {
          label: `(b) + strong_2fa:primary_email (${waMode})`,
          graph: gMain,
          prots: ['strong_2fa:whatsapp', 'strong_2fa:primary_email'],
        },
        {
          label: `(c) + separate_recovery_email:whatsapp (${waMode})`,
          graph: gMain,
          prots: ['strong_2fa:whatsapp', 'separate_recovery_email:whatsapp'],
        },
        { label: '(d) recovery=other_or_none', graph: gOther, prots: ['strong_2fa:whatsapp'] },
      ];

      for (const c of matrixCases) {
        for (const atk of ['sim_swap', 'email_hacked'] as const) {
          const res = computeCascade(c.graph, { type: atk }, c.prots);
          console.log(`${c.label} | ${atk}: ${formatRes(c.graph, res)}`);
        }
      }

      // Locked expectations
      expect(computeCascade(gMain, { type: 'sim_swap' }, ['strong_2fa:whatsapp']).blastRadius.accountsFallen).toBe(10);
      expect(computeCascade(gMain, { type: 'email_hacked' }, ['strong_2fa:whatsapp']).blastRadius.accountsFallen).toBe(7);
      expect(computeCascade(gMain, { type: 'email_hacked' }, ['strong_2fa:whatsapp']).fallen).not.toContain('whatsapp');

      expect(
        computeCascade(gMain, { type: 'sim_swap' }, ['strong_2fa:whatsapp', 'strong_2fa:primary_email']).blastRadius.accountsFallen
      ).toBe(5);
      expect(
        computeCascade(gMain, { type: 'email_hacked' }, ['strong_2fa:whatsapp', 'strong_2fa:primary_email']).blastRadius.accountsFallen
      ).toBe(7);
      expect(
        computeCascade(gMain, { type: 'email_hacked' }, ['strong_2fa:whatsapp', 'strong_2fa:primary_email']).fallen
      ).not.toContain('whatsapp');

      expect(
        computeCascade(gMain, { type: 'sim_swap' }, ['strong_2fa:whatsapp', 'separate_recovery_email:whatsapp']).blastRadius.accountsFallen
      ).toBe(9);
      expect(
        computeCascade(gMain, { type: 'email_hacked' }, ['strong_2fa:whatsapp', 'separate_recovery_email:whatsapp']).blastRadius.accountsFallen
      ).toBe(7);

      expect(computeCascade(gOther, { type: 'sim_swap' }, ['strong_2fa:whatsapp']).blastRadius.accountsFallen).toBe(9);
      expect(computeCascade(gOther, { type: 'email_hacked' }, ['strong_2fa:whatsapp']).blastRadius.accountsFallen).toBe(7);
    }

    // Unlocked phone_stolen stays unchanged regardless of WhatsApp recovery mode
    const gMain = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        schoolGoogleMode: 'personal_gmail',
        schoolRecovery: 'admin_only',
        whatsappRecovery: 'main_email',
      }),
      TEACHER_IDS
    );
    const phoneStolen = computeCascade(gMain, { type: 'phone_stolen' }, ['strong_2fa:whatsapp']);
    expect(phoneStolen.fallen).toContain('whatsapp');
    expect(phoneStolen.trace.find((t) => t.id === 'whatsapp')?.via).toBe('unlocked_device');
  });

  it('2. prints rankFixes entries for strong_2fa:whatsapp, separate_recovery_email:whatsapp, strong_2fa:primary_email under sim_swap & email_hacked (main_email)', () => {
    const gMain = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        schoolGoogleMode: 'personal_gmail',
        schoolRecovery: 'admin_only',
        whatsappRecovery: 'main_email',
      }),
      TEACHER_IDS
    );

    console.log('\n=== STEP 9d ITEM 2: rankFixes entries (main_email recovery) ===');
    for (const atk of ['sim_swap', 'email_hacked'] as const) {
      const rf = rankFixes(gMain, { type: atk }, []);
      for (const pid of [
        'strong_2fa:whatsapp',
        'separate_recovery_email:whatsapp',
        'strong_2fa:primary_email',
      ]) {
        const entry = rf.ranked.find((r) => r.protection === pid);
        console.log(`${atk} | ${pid} -> ${JSON.stringify(entry)}`);
        expect(entry).toBeDefined();
        expect(entry!.reduction).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('3. verifies no protection yields a negative reduction across every attack, preset (Teacher & Select all), and profile variant', () => {
    const negatives: Array<{
      preset: string;
      profile: string;
      attack: string;
      protection: string;
      reduction: number;
    }> = [];

    for (const [presetName, ids] of [
      ['Teacher', TEACHER_IDS],
      ['Select all', SELECT_ALL_IDS],
    ] as const) {
      for (const variant of PROFILE_VARIANTS) {
        const g = subsetGraph(
          applyProfileToGraph(fullGraph, [...ids], variant.profile),
          [...ids]
        );
        for (const atk of ALL_ATTACKS) {
          const rf = rankFixes(g, atk.config, [], { includeUncertain: true });
          for (const entry of rf.ranked) {
            if (entry.reduction < 0) {
              negatives.push({
                preset: presetName,
                profile: variant.label,
                attack: atk.name,
                protection: entry.protection,
                reduction: entry.reduction,
              });
            }
          }
          const base = computeCascade(g, atk.config, []).blastRadius.fallen;
          const withUpi = computeCascade(g, atk.config, ['upi_daily_limit']).blastRadius.fallen;
          if (base - withUpi < 0) {
            negatives.push({
              preset: presetName,
              profile: variant.label,
              attack: atk.name,
              protection: 'upi_daily_limit',
              reduction: base - withUpi,
            });
          }
        }
      }
    }

    expect(negatives).toEqual([]);
  }, 60000);

  it('4. prints WhatsApp trace/tooltip sentence in sim_swap (main_email) and Teacher sim_swap emergency list with Gmail before WhatsApp', () => {
    const gMain = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        schoolGoogleMode: 'personal_gmail',
        schoolRecovery: 'admin_only',
        whatsappRecovery: 'main_email',
      }),
      TEACHER_IDS
    );

    const activeProts = new Set(['strong_2fa:whatsapp']);
    const simCascade = computeCascade(gMain, { type: 'sim_swap' }, activeProts);
    const waNode = gMain.nodes.find((n) => n.id === 'whatsapp');
    const waTrace = simCascade.trace.find((t) => t.id === 'whatsapp');
    const emailTrace = simCascade.trace.find((t) => t.id === 'primary_email');

    expect(waTrace?.wave).toBe(2);
    expect(emailTrace?.wave).toBe(1);
    expect(waTrace!.wave).toBeGreaterThan(emailTrace!.wave);

    const tooltipSentence = formatWhyFell(waTrace, waNode, 'sim_swap', undefined, activeProts);
    console.log('\n=== STEP 9d ITEM 4: WhatsApp sim_swap (main_email) Trace & Tooltip ===');
    console.log('WhatsApp trace:', JSON.stringify(waTrace));
    console.log('Gmail trace:   ', JSON.stringify(emailTrace));
    console.log('Tooltip sentence:', tooltipSentence);
    expect(tooltipSentence.toLowerCase()).toContain('model estimate');

    const emergencyList = makeEmergencyOrder(gMain, { type: 'sim_swap' });
    console.log('\n=== STEP 9d ITEM 4: Teacher sim_swap Emergency List ===');
    for (const s of emergencyList) {
      console.log(`Step ${s.step} [${s.kind}] ${s.name}: ${s.instruction}`);
    }

    const gmailIdx = emergencyList.findIndex((s) => s.targetId === 'primary_email');
    const waIdx = emergencyList.findIndex((s) => s.targetId === 'whatsapp');
    expect(gmailIdx).toBeGreaterThan(-1);
    expect(waIdx).toBeGreaterThan(gmailIdx);
  });
});
