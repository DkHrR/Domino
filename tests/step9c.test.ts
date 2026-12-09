import { describe, it, expect } from 'vitest';
import servicesData from '../src/data/services.json';
import verificationData from '../src/data/verification.json';
import { ProfileSettings, ServiceGraphData } from '../src/types/graph';
import { getAllAvailableProtections, subsetGraph } from '../src/engine/graph';
import { computeCascade, makeEmergencyOrder, rankFixes } from '../src/engine/cascade';
import {
  applyProfileToGraph,
  sanitizeProfileForSelection,
} from '../src/engine/profileGraph';
import { getHumanProtectionLabel } from '../src/engine/explainerTemplates';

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

function getFixPanelStrong2FALabel(nodeId: string, nodeName: string): { serviceName: string; label: string } {
  if (nodeId === 'whatsapp') {
    return { serviceName: nodeName, label: 'Two-step verification PIN' };
  }
  return { serviceName: nodeName, label: 'Authenticator app, security PIN, or passkey' };
}

describe('Step 9c: Verification strings, dangling emergency ref fix, WhatsApp labels & matrix', () => {
  it('verifies exact notConfirmed arrays for google_classroom and google_meet in verification.json', () => {
    const entries = (verificationData as { entries: Record<string, { notConfirmed?: string[] }> }).entries;
    const classroomNotConfirmed = entries.google_classroom?.notConfirmed ?? [];
    const meetNotConfirmed = entries.google_meet?.notConfirmed ?? [];

    console.log('\n=== STEP 9c ITEM 1: verification.json notConfirmed ===');
    console.log('google_classroom.notConfirmed:', JSON.stringify(classroomNotConfirmed));
    console.log('google_meet.notConfirmed:', JSON.stringify(meetNotConfirmed));

    expect(classroomNotConfirmed).toEqual([
      "Which kind of account you use. Domino assumes a personal Google account unless you choose 'a school account' in the app.",
      'Whether your school lets teachers reset their own password is set by your school admin.',
    ]);
    expect(meetNotConfirmed).toEqual([
      'Meet-specific rules were not checked separately.',
      "Domino assumes a personal Google account unless you choose 'a school account' in the app.",
    ]);
  });

  it('prevents dangling "school IT step" reference when school_google_account is NOT exposed in password_leaked', () => {
    console.log('\n=== STEP 9c ITEM 2: Dangling reference password_leaked matrix ===');
    const schoolModes = ['admin_only', 'phone', 'email', 'not_sure'] as const;
    const attacks = [
      {
        label: 'leaked=google_classroom',
        config: { type: 'password_leaked' as const, targetServiceId: 'google_classroom', reusedOn: [] },
      },
      {
        label: 'leaked=instagram, reusedOn=[google_classroom, amazon]',
        config: {
          type: 'password_leaked' as const,
          targetServiceId: 'instagram',
          reusedOn: ['google_classroom', 'amazon'],
        },
      },
    ];

    for (const mode of schoolModes) {
      const profile: ProfileSettings = {
        schoolGoogleMode: 'school_account',
        schoolRecovery: mode,
        whatsappRecovery: 'other_or_none',
      };
      const g = subsetGraph(applyProfileToGraph(fullGraph, TEACHER_IDS, profile), TEACHER_IDS);

      for (const atk of attacks) {
        const cascade = computeCascade(g, atk.config, []);
        const exposedNames = cascade.fallen.map((id) => g.nodes.find((n) => n.id === id)?.name || id);
        const schoolExposed = cascade.fallen.includes('school_google_account');
        const emergency = makeEmergencyOrder(g, atk.config);

        console.log(`\n[mode=${mode} | ${atk.label}]`);
        console.log(`exposed: [${exposedNames.join(', ')}] | school_google_account exposed: ${schoolExposed}`);
        for (const step of emergency) {
          console.log(`  Step ${step.step} [${step.kind}] ${step.name}: ${step.instruction}`);
        }

        expect(schoolExposed).toBe(false);
        expect(cascade.fallen).toContain('google_classroom');

        const hasSchoolAccountStep = emergency.some(
          (s) => s.kind === 'ACCOUNT' && s.targetId === 'school_google_account'
        );
        for (const step of emergency) {
          if (step.instruction.includes('school IT step')) {
            expect(hasSchoolAccountStep).toBe(true);
          }
        }
      }
    }

    // Also verify school IT step IS allowed and present when school_google_account IS exposed (e.g. phone_stolen / sim_swap phone mode)
    const phoneGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        schoolGoogleMode: 'school_account',
        schoolRecovery: 'phone',
        whatsappRecovery: 'other_or_none',
      }),
      TEACHER_IDS
    );
    const simOrder = makeEmergencyOrder(phoneGraph, { type: 'sim_swap' });
    const hasSchoolStepInSim = simOrder.some(
      (s) => s.kind === 'ACCOUNT' && s.targetId === 'school_google_account'
    );
    expect(hasSchoolStepInSim).toBe(true);
    expect(simOrder.find((s) => s.targetId === 'google_classroom')?.instruction).toContain('school IT step');
  });

  it('prints all strong_2fa services and verifies WhatsApp uses "Two-step verification PIN" without "Authenticator app"', () => {
    const allProts = getAllAvailableProtections(fullGraph);
    const strong2FAProts = allProts.filter((p) => p.type === 'strong_2fa');

    console.log('\n=== STEP 9c ITEM 3: Every service supporting strong_2fa ===');
    for (const p of strong2FAProts) {
      const nodeId = p.targetNodeId || p.id.replace('strong_2fa:', '');
      const node = fullGraph.nodes.find((n) => n.id === nodeId);
      const fixPanel = getFixPanelStrong2FALabel(nodeId, node?.name || nodeId);
      const explainerEn = getHumanProtectionLabel(p.id, 'en');
      console.log(
        `${p.id} | FixPanel title="${fixPanel.serviceName}", helper="${fixPanel.label}" | Meta label="${p.label}", desc="${p.description}" | Explainer(en)="${explainerEn}"`
      );
    }

    const waProt = strong2FAProts.find((p) => p.id === 'strong_2fa:whatsapp');
    expect(waProt).toBeDefined();
    expect(waProt?.label).toContain('Two-step verification PIN');
    expect(waProt?.label.toLowerCase()).not.toContain('authenticator app');
    expect(waProt?.description.toLowerCase()).not.toContain('authenticator');

    const waFixLabel = getFixPanelStrong2FALabel('whatsapp', 'WhatsApp');
    expect(waFixLabel.label).toBe('Two-step verification PIN');
    expect(waFixLabel.label.toLowerCase()).not.toContain('authenticator app');

    expect(getHumanProtectionLabel('strong_2fa:whatsapp', 'en')).toContain('Two-step verification PIN');
    expect(getHumanProtectionLabel('strong_2fa:whatsapp', 'en').toLowerCase()).not.toContain('authenticator');
  });

  it('prints and verifies WhatsApp protections matrix and rankFixes for strong_2fa:whatsapp under email_hacked', () => {
    const profileMainEmail: ProfileSettings = {
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'main_email',
    };
    const profileOtherOrNone: ProfileSettings = {
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'other_or_none',
    };

    const gMain = subsetGraph(applyProfileToGraph(fullGraph, TEACHER_IDS, profileMainEmail), TEACHER_IDS);
    const gOther = subsetGraph(applyProfileToGraph(fullGraph, TEACHER_IDS, profileOtherOrNone), TEACHER_IDS);

    const formatExposed = (g: ServiceGraphData, res: ReturnType<typeof computeCascade>) => {
      const names = res.fallen
        .filter((id) => id !== 'phone_number')
        .map((id) => g.nodes.find((n) => n.id === id)?.name || id);
      return `${res.blastRadius.accountsFallen}/${res.blastRadius.accountsTotal} exposed (Exposed=${res.blastRadius.accountsTakeover}, PIN_barrier=${res.blastRadius.accountsPartial}) -> [${names.join(', ')}]`;
    };

    console.log('\n=== STEP 9c ITEM 4: WhatsApp protections matrix ===');
    const cases: Array<{
      label: string;
      graph: ServiceGraphData;
      attacks: Array<'sim_swap' | 'email_hacked'>;
      protections: string[];
    }> = [
      {
        label: '(a) strong_2fa:whatsapp ON, main_email, nothing else on',
        graph: gMain,
        attacks: ['sim_swap', 'email_hacked'],
        protections: ['strong_2fa:whatsapp'],
      },
      {
        label: '(b) strong_2fa:whatsapp + strong_2fa:primary_email ON (main_email)',
        graph: gMain,
        attacks: ['sim_swap', 'email_hacked'],
        protections: ['strong_2fa:whatsapp', 'strong_2fa:primary_email'],
      },
      {
        label: '(c) strong_2fa:whatsapp + separate_recovery_email:whatsapp ON (main_email)',
        graph: gMain,
        attacks: ['sim_swap', 'email_hacked'],
        protections: ['strong_2fa:whatsapp', 'separate_recovery_email:whatsapp'],
      },
      {
        label: '(d) strong_2fa:whatsapp ON, recovery=other_or_none, email_hacked',
        graph: gOther,
        attacks: ['email_hacked'],
        protections: ['strong_2fa:whatsapp'],
      },
    ];

    for (const c of cases) {
      for (const atk of c.attacks) {
        const res = computeCascade(c.graph, { type: atk }, c.protections);
        console.log(`${c.label} | ${atk}: ${formatExposed(c.graph, res)}`);
      }
    }

    // Verify expected behavior of (a)-(d)
    const aSim = computeCascade(gMain, { type: 'sim_swap' }, ['strong_2fa:whatsapp']);
    const aEmail = computeCascade(gMain, { type: 'email_hacked' }, ['strong_2fa:whatsapp']);
    expect(aSim.fallen).toContain('whatsapp'); // via SIM + primary_email AND-gate
    expect(aEmail.fallen).not.toContain('whatsapp'); // SIM is safe in email_hacked

    const bSim = computeCascade(gMain, { type: 'sim_swap' }, ['strong_2fa:whatsapp', 'strong_2fa:primary_email']);
    expect(bSim.fallen).not.toContain('whatsapp'); // primary_email protected from SIM swap

    const cSim = computeCascade(gMain, { type: 'sim_swap' }, ['strong_2fa:whatsapp', 'separate_recovery_email:whatsapp']);
    const cEmail = computeCascade(gMain, { type: 'email_hacked' }, ['strong_2fa:whatsapp', 'separate_recovery_email:whatsapp']);
    expect(cSim.fallen).not.toContain('whatsapp');
    expect(cEmail.fallen).not.toContain('whatsapp');

    const dEmail = computeCascade(gOther, { type: 'email_hacked' }, ['strong_2fa:whatsapp']);
    expect(dEmail.fallen).not.toContain('whatsapp');

    // rankFixes in email_hacked with main_email recovery (baseline = no protections)
    const rankedResult = rankFixes(gMain, { type: 'email_hacked' }, []);
    const waEntry = rankedResult.ranked.find((r) => r.protection === 'strong_2fa:whatsapp');
    console.log(
      `\nrankFixes(email_hacked, main_email recovery) strong_2fa:whatsapp -> ${JSON.stringify(waEntry)}`
    );
    expect(waEntry).toBeDefined();
    expect(waEntry?.reduction).toBe(0); // SIM not fallen in email_hacked -> WhatsApp stays out (7 -> 7)
    expect(rankedResult.greedySequence).not.toContain('strong_2fa:whatsapp');
  });

  it('resets school profile answers cleanly when Google Classroom and Google Meet are both deselected', () => {
    const startProfile: ProfileSettings = {
      schoolGoogleMode: 'school_account',
      schoolRecovery: 'email',
      whatsappRecovery: 'main_email',
    };
    const stillHasMeet = sanitizeProfileForSelection(startProfile, ['whatsapp', 'google_meet']);
    expect(stillHasMeet.schoolGoogleMode).toBe('school_account');
    expect(stillHasMeet.schoolRecovery).toBe('email');

    const deselectedBoth = sanitizeProfileForSelection(startProfile, ['whatsapp', 'zoom', 'amazon']);
    expect(deselectedBoth.schoolGoogleMode).toBe('personal_gmail');
    expect(deselectedBoth.schoolRecovery).toBe('admin_only');
    expect(deselectedBoth.whatsappRecovery).toBe('main_email');

    const resultingGraph = subsetGraph(
      applyProfileToGraph(fullGraph, ['whatsapp', 'zoom', 'amazon'], deselectedBoth),
      ['whatsapp', 'zoom', 'amazon']
    );
    expect(resultingGraph.nodes.some((n) => n.id === 'school_google_account')).toBe(false);
  });
});
