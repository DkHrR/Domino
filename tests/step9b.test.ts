import { describe, it, expect } from 'vitest';
import servicesData from '../src/data/services.json';
import { ProfileSettings, ServiceGraphData } from '../src/types/graph';
import { getAllAvailableProtections, subsetGraph } from '../src/engine/graph';
import { computeCascade, makeEmergencyOrder } from '../src/engine/cascade';
import {
  applyProfileToGraph,
  DEFAULT_PROFILE_SETTINGS,
  sanitizeProfileForSelection,
} from '../src/engine/profileGraph';
import { getVerificationEntry } from '../src/utils/verification';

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

const ORIGINAL_26_IDS = [
  'whatsapp',
  'telegram',
  'facebook',
  'instagram',
  'x',
  'linkedin',
  'phonepe',
  'google_pay',
  'paytm',
  'bank_mobile_app',
  'net_banking',
  'amazon',
  'flipkart',
  'swiggy',
  'zomato',
  'ola_uber',
  'netflix',
  'apple_id',
  'microsoft_account',
  'google_drive',
  'digilocker',
  'maadhaar',
  'irctc',
  'epfo',
];

const SUBSET_11_IDS = [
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

const TEACHER_ATTACKS = [
  { name: 'sim_swap', config: { type: 'sim_swap' as const } },
  { name: 'phone_stolen', config: { type: 'phone_stolen' as const } },
  { name: 'email_hacked', config: { type: 'email_hacked' as const } },
  {
    name: 'password_leaked',
    config: {
      type: 'password_leaked' as const,
      targetServiceId: 'instagram',
      reusedOn: ['amazon', 'zoom'],
    },
  },
];

describe('Step 9b: Profile Questions, Conditional Paths, and Default Invariants', () => {
  it('keeps 26-node, 11-node subset, and Teacher default numbers bit-for-bit identical under default profile', () => {
    for (const [label, ids] of [
      ['26-node', ORIGINAL_26_IDS],
      ['11-node', SUBSET_11_IDS],
      ['Teacher', TEACHER_IDS],
    ] as const) {
      const base = subsetGraph(fullGraph, [...ids]);
      const profiled = subsetGraph(
        applyProfileToGraph(fullGraph, [...ids], DEFAULT_PROFILE_SETTINGS),
        [...ids]
      );
      expect(profiled.nodes.map((n) => n.id), label).toEqual(base.nodes.map((n) => n.id));
      for (const { config } of TEACHER_ATTACKS) {
        expect(computeCascade(profiled, config, []).blastRadius).toEqual(
          computeCascade(base, config, []).blastRadius
        );
      }
    }
  });

  it('handles school_google_account across admin_only, phone, email, and not_sure recovery modes', () => {
    const adminProfile: ProfileSettings = {
      schoolGoogleMode: 'school_account',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'other_or_none',
    };
    const adminGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, adminProfile),
      TEACHER_IDS
    );

    // Zero user protections on school_google_account
    const schoolProts = getAllAvailableProtections(adminGraph).filter(
      (p) => p.targetNodeId === 'school_google_account'
    );
    expect(schoolProts).toHaveLength(0);

    // admin_only: NOT exposed by sim_swap or email_hacked
    const simSwapAdmin = computeCascade(adminGraph, { type: 'sim_swap' }, []);
    expect(simSwapAdmin.fallen).not.toContain('school_google_account');
    expect(simSwapAdmin.fallen).not.toContain('google_classroom');
    expect(simSwapAdmin.fallen).not.toContain('google_meet');

    const emailAdmin = computeCascade(adminGraph, { type: 'email_hacked' }, []);
    expect(emailAdmin.fallen).not.toContain('school_google_account');
    expect(emailAdmin.fallen).not.toContain('google_classroom');
    expect(emailAdmin.fallen).not.toContain('google_meet');

    // admin_only: IS exposed by unlocked phone_stolen and cascades to Classroom & Meet
    const phoneStolenAdmin = computeCascade(adminGraph, { type: 'phone_stolen' }, []);
    expect(phoneStolenAdmin.fallen).toContain('school_google_account');
    expect(phoneStolenAdmin.fallen).toContain('google_classroom');
    expect(phoneStolenAdmin.fallen).toContain('google_meet');

    // phone recovery: exposed by sim_swap, not email_hacked
    const phoneGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        ...adminProfile,
        schoolRecovery: 'phone',
      }),
      TEACHER_IDS
    );
    expect(computeCascade(phoneGraph, { type: 'sim_swap' }, []).fallen).toContain('google_classroom');
    expect(computeCascade(phoneGraph, { type: 'email_hacked' }, []).fallen).not.toContain('google_classroom');

    // email recovery: exposed by email_hacked (and sim_swap via primary_email wave 1 -> school wave 2 -> classroom wave 3)
    const emailGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        ...adminProfile,
        schoolRecovery: 'email',
      }),
      TEACHER_IDS
    );
    expect(computeCascade(emailGraph, { type: 'email_hacked' }, []).fallen).toContain('google_classroom');

    // not_sure: both phone and email
    const notSureGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        ...adminProfile,
        schoolRecovery: 'not_sure',
      }),
      TEACHER_IDS
    );
    const schoolNode = notSureGraph.nodes.find((n) => n.id === 'school_google_account');
    expect(schoolNode?.resetVia).toEqual(['phone_otp', 'email_link']);

    // Extra test (a): reusedOn containing google_classroom still exposes it under password_leaked for every school recovery mode
    for (const mode of ['admin_only', 'phone', 'email', 'not_sure'] as const) {
      const g = subsetGraph(
        applyProfileToGraph(fullGraph, TEACHER_IDS, {
          ...adminProfile,
          schoolRecovery: mode,
        }),
        TEACHER_IDS
      );
      const res = computeCascade(
        g,
        {
          type: 'password_leaked',
          targetServiceId: 'instagram',
          reusedOn: ['google_classroom'],
        },
        []
      );
      expect(res.fallen, `mode=${mode}`).toContain('google_classroom');
    }

    // Verification badge uses google_classroom entry
    expect(getVerificationEntry('school_google_account').checkLevel).toBe(
      getVerificationEntry('google_classroom').checkLevel
    );
    expect(getVerificationEntry('school_google_account').sources).toEqual(
      getVerificationEntry('google_classroom').sources
    );
  });

  it('activates WhatsApp conditional SIM+email gate only while strong_2fa:whatsapp is ON, keeps Gmail before WhatsApp, and cuts it with separate_recovery_email or primary_email 2FA', () => {
    const waMainProfile: ProfileSettings = {
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'main_email',
    };
    const waGraph = subsetGraph(applyProfileToGraph(fullGraph, TEACHER_IDS, waMainProfile), TEACHER_IDS);

    // Without strong_2fa:whatsapp -> falls via phone_otp (wave 1)
    const baseline = computeCascade(waGraph, { type: 'sim_swap' }, []);
    expect(baseline.trace.find((t) => t.id === 'whatsapp')?.via).toBe('phone_otp');

    // With strong_2fa:whatsapp ON -> phone_otp requires both SIM and primary_email (Wave 2, after Gmail Wave 1)
    const withPin = computeCascade(waGraph, { type: 'sim_swap' }, ['strong_2fa:whatsapp']);
    expect(withPin.fallen).toContain('whatsapp');
    const waTrace = withPin.trace.find((t) => t.id === 'whatsapp');
    const emailTrace = withPin.trace.find((t) => t.id === 'primary_email');
    expect(waTrace?.via).toBe('phone_otp');
    expect(waTrace?.wave).toBeGreaterThan(emailTrace?.wave ?? 0);

    // Email alone (without SIM) keeps WhatsApp safe
    const emailOnly = computeCascade(waGraph, { type: 'email_hacked' }, ['strong_2fa:whatsapp']);
    expect(emailOnly.fallen).not.toContain('whatsapp');

    // Saved by strong_2fa:primary_email
    const withEmail2FA = computeCascade(waGraph, { type: 'sim_swap' }, [
      'strong_2fa:whatsapp',
      'strong_2fa:primary_email',
    ]);
    expect(withEmail2FA.fallen).not.toContain('whatsapp');

    // Saved by separate_recovery_email:whatsapp
    const withSepEmail = computeCascade(waGraph, { type: 'sim_swap' }, [
      'strong_2fa:whatsapp',
      'separate_recovery_email:whatsapp',
    ]);
    expect(withSepEmail.fallen).not.toContain('whatsapp');
  });

  it('maintains emergency length invariant and resets profile answers cleanly when apps are deselected', () => {
    const schoolPhoneProfile: ProfileSettings = {
      schoolGoogleMode: 'school_account',
      schoolRecovery: 'phone',
      whatsappRecovery: 'other_or_none',
    };
    const schoolGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, schoolPhoneProfile),
      TEACHER_IDS
    );

    for (const { config } of TEACHER_ATTACKS) {
      const cascade = computeCascade(schoolGraph, config, []);
      const emergency = makeEmergencyOrder(schoolGraph, config);
      const acct = emergency.filter((e) => e.kind === 'ACCOUNT');
      const dev = emergency.filter((e) => e.kind === 'DEVICE');
      const rep = emergency.filter((e) => e.kind === 'REPORT');
      expect(acct.length).toBe(cascade.fallen.length);
      expect(new Set(acct.map((a) => a.targetId)).size).toBe(cascade.fallen.length);
      expect(emergency.length).toBe(cascade.fallen.length + dev.length + rep.length);
    }

    // Extra test (b): deselecting Classroom+Meet resets school answers; deselecting WhatsApp resets WhatsApp answer
    const fullProfile: ProfileSettings = {
      schoolGoogleMode: 'school_account',
      schoolRecovery: 'not_sure',
      whatsappRecovery: 'main_email',
    };
    const withoutClassroomMeet = sanitizeProfileForSelection(fullProfile, ['whatsapp', 'zoom']);
    expect(withoutClassroomMeet.schoolGoogleMode).toBe('personal_gmail');
    expect(withoutClassroomMeet.schoolRecovery).toBe('admin_only');
    expect(withoutClassroomMeet.whatsappRecovery).toBe('main_email');

    const withoutWa = sanitizeProfileForSelection(fullProfile, ['google_classroom', 'zoom']);
    expect(withoutWa.schoolGoogleMode).toBe('school_account');
    expect(withoutWa.schoolRecovery).toBe('not_sure');
    expect(withoutWa.whatsappRecovery).toBe('other_or_none');
  });

  it('prints Teacher-preset scenario matrix and Teacher+sim_swap school=phone emergency list', () => {
    const printMatrix = (label: string, profile: ProfileSettings, enabledProtections: string[] = []) => {
      const g = subsetGraph(applyProfileToGraph(fullGraph, TEACHER_IDS, profile), TEACHER_IDS);
      console.log(`\n--- ${label} ---`);
      for (const { name, config } of TEACHER_ATTACKS) {
        const res = computeCascade(g, config, enabledProtections);
        const names = res.fallen
          .filter((id) => id !== 'phone_number')
          .map((id) => g.nodes.find((n) => n.id === id)?.name || id);
        console.log(
          `${name}: ${res.blastRadius.accountsFallen}/${res.blastRadius.accountsTotal} exposed (Exposed=${res.blastRadius.accountsTakeover}, PIN_barrier=${res.blastRadius.accountsPartial}) -> [${names.join(', ')}]`
        );
      }
    };

    console.log('\n=== STEP 9b TEACHER PRESET PRINT MATRIX ===');
    printMatrix('Default (Personal Gmail, WA PIN off)', DEFAULT_PROFILE_SETTINGS, []);
    for (const mode of ['admin_only', 'phone', 'email', 'not_sure'] as const) {
      printMatrix(`School account (${mode})`, {
        schoolGoogleMode: 'school_account',
        schoolRecovery: mode,
        whatsappRecovery: 'other_or_none',
      });
    }
    for (const waMode of ['other_or_none', 'main_email', 'not_sure'] as const) {
      printMatrix(
        `WhatsApp 2FA ON (recovery=${waMode})`,
        {
          schoolGoogleMode: 'personal_gmail',
          schoolRecovery: 'admin_only',
          whatsappRecovery: waMode,
        },
        ['strong_2fa:whatsapp']
      );
    }

    const schoolPhoneGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        schoolGoogleMode: 'school_account',
        schoolRecovery: 'phone',
        whatsappRecovery: 'other_or_none',
      }),
      TEACHER_IDS
    );
    const simSwapSchoolOrder = makeEmergencyOrder(schoolPhoneGraph, { type: 'sim_swap' });
    console.log('\n=== STEP 9b EMERGENCY LIST (Teacher + sim_swap, school=phone) ===');
    for (const step of simSwapSchoolOrder) {
      console.log(`Step ${step.step} [${step.kind}] ${step.name}: ${step.instruction}`);
    }
  });
});
