import { describe, expect, it } from 'vitest';
import contactsData from '../src/data/contacts.json';
import servicesData from '../src/data/services.json';
import { validateAppDraft } from '../src/engine/appValidator';
import { computeCascade } from '../src/engine/cascade';
import { resolveNodeId, subsetGraph } from '../src/engine/graph';
import { getSimSwapSpeedOnlyAccounts } from '../src/utils/simSwapAccounts';
import { ServiceGraphData, ServiceNode } from '../src/types/graph';

const ORIGINAL_26_IDS = [
  'phone_number',
  'primary_email',
  'whatsapp',
  'instagram',
  'facebook',
  'phonepe',
  'google_pay',
  'paytm',
  'bank_mobile_app',
  'net_banking',
  'digilocker',
  'maadhaar',
  'amazon',
  'flipkart',
  'swiggy',
  'zomato',
  'ola_uber',
  'linkedin',
  'x',
  'telegram',
  'apple_id',
  'microsoft_account',
  'google_drive',
  'irctc',
  'epfo',
  'netflix',
];

const NEW_TEACHER_SERVICE_IDS = [
  'google_classroom',
  'google_meet',
  'zoom',
  'school_portal',
  'diksha',
  'microsoft_teams',
];

describe('services.json Data Integrity & Schema Checks', () => {
  const fullGraph: ServiceGraphData = servicesData as ServiceGraphData;
  const nodes: ServiceNode[] = fullGraph.nodes;

  it('contains 32 nodes (2 core + 24 original services + 6 teacher services)', () => {
    expect(nodes).toHaveLength(32);

    const ids = nodes.map((n) => n.id);
    expect(ids).toContain('phone_number');
    expect(ids).toContain('primary_email');

    for (const origId of ORIGINAL_26_IDS) {
      expect(ids).toContain(origId);
    }
    for (const newId of NEW_TEACHER_SERVICE_IDS) {
      expect(ids).toContain(newId);
    }

    // Exactly 30 selectable services
    const services = nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email');
    expect(services).toHaveLength(30);
  });

  it('strictly sets verified=false and sourceNote="" for every single entry', () => {
    for (const node of nodes) {
      expect(node.verified).toBe(false);
      expect(node.sourceNote).toBe('');
    }
  });

  it('has boolean loggedInOnPhone for every node', () => {
    for (const node of nodes) {
      expect(typeof node.loggedInOnPhone).toBe('boolean');
    }
  });

  it('has secondSecret boolean on every node, true on the 5 financial nodes and false on others', () => {
    const expectedSecondSecret = new Set([
      'phonepe',
      'google_pay',
      'paytm',
      'bank_mobile_app',
      'net_banking',
    ]);

    for (const node of nodes) {
      expect(typeof node.secondSecret).toBe('boolean');
      if (expectedSecondSecret.has(node.id)) {
        expect(node.secondSecret).toBe(true);
      } else {
        expect(node.secondSecret).toBe(false);
      }
    }
  });

  it('does not contain device_biometric_lock in per-service supportedProtections (it is global)', () => {
    for (const node of nodes) {
      expect(node.supportedProtections).not.toContain('device_biometric_lock');
    }
  });

  it('ensures all other_account:<id> dependencies point to valid nodes in the graph', () => {
    const nodeIds = new Set(nodes.map((n) => n.id));

    for (const node of nodes) {
      for (const mechanism of node.resetVia) {
        if (mechanism.startsWith('other_account:')) {
          const rawDep = mechanism.slice('other_account:'.length);
          const resolvedDep = resolveNodeId(rawDep);
          expect(nodeIds.has(resolvedDep)).toBe(true);
        }
      }
    }
  });

  it('validates contacts.json structure and zero-invented-data constraints', () => {
    const keys = Object.keys(contactsData);
    expect(keys).toEqual([
      'national_cybercrime_helpline',
      'cybercrime_portal',
      'phone_block_portal',
      'bank_helpline_note',
    ]);

    const verifiedKeys = ['national_cybercrime_helpline', 'cybercrime_portal', 'phone_block_portal'];
    for (const key of keys) {
      const entry = (contactsData as Record<
        string,
        { name: string; value: string; verified: boolean; verifiedOn?: string; source?: string }
      >)[key];
      expect(typeof entry.name).toBe('string');
      expect(typeof entry.value).toBe('string');
      if (verifiedKeys.includes(key)) {
        expect(entry.verified).toBe(true);
        expect(entry.verifiedOn).toBe('2026-11-26');
        expect(typeof entry.source).toBe('string');
        expect(entry.source?.startsWith('https://')).toBe(true);
      } else {
        expect(entry.verified).toBe(false);
      }
    }

    expect((contactsData as any).bank_helpline_note.value).toBe(
      'Use the number printed on your card or passbook'
    );
    expect((contactsData as any).national_cybercrime_helpline.value).toBe('1930');
    expect((contactsData as any).cybercrime_portal.value).toBe('https://cybercrime.gov.in');
    expect((contactsData as any).phone_block_portal.value).toBe('https://sancharsaathi.gov.in');
  });

  it('every new teacher service passes the validator, has no dangling other_account ids, and appears in at least one cascade', () => {
    const allNodeIds = nodes.map((n) => n.id);
    const allNodeIdSet = new Set(allNodeIds);

    const baselineSimSwap = computeCascade(fullGraph, { type: 'sim_swap' }, []);
    const baselinePhoneStolen = computeCascade(fullGraph, { type: 'phone_stolen' }, []);
    const baselineEmailHacked = computeCascade(fullGraph, { type: 'email_hacked' }, []);
    const baselinePwdLeak = computeCascade(
      fullGraph,
      { type: 'password_leaked', targetServiceId: 'facebook' },
      []
    );

    for (const newId of NEW_TEACHER_SERVICE_IDS) {
      const node = nodes.find((n) => n.id === newId);
      expect(node, `Missing new service ${newId}`).toBeDefined();
      if (!node) continue;

      // 1. No dangling other_account ids
      for (const mech of node.resetVia) {
        if (mech.startsWith('other_account:')) {
          const target = resolveNodeId(mech.slice('other_account:'.length));
          expect(
            allNodeIdSet.has(target),
            `Dangling other_account id "${target}" in ${newId}`
          ).toBe(true);
        }
      }

      // 2. Passes appValidator (excluding its own id from collision check)
      const otherIds = allNodeIds.filter((id) => id !== node.id);
      const validation = validateAppDraft(
        {
          id: node.id,
          name: node.name,
          category: node.category,
          resetVia: node.resetVia,
          supportedProtections: node.supportedProtections,
          secondSecret: Boolean(node.secondSecret),
          loggedInOnPhone: node.loggedInOnPhone,
          source: 'manual',
        },
        otherIds
      );
      expect(
        validation.success,
        `Validator failed for ${newId}: ${validation.error}`
      ).toBe(true);

      // 3. Appears in at least one baseline cascade
      const appearsInCascade =
        baselineSimSwap.fallen.includes(newId) ||
        baselinePhoneStolen.fallen.includes(newId) ||
        baselineEmailHacked.fallen.includes(newId) ||
        baselinePwdLeak.fallen.includes(newId);

      expect(
        appearsInCascade,
        `New service ${newId} did not fall in any baseline cascade`
      ).toBe(true);
    }
  });

  it('sim_swap "only speed can save these" excludes phone_number and returns 3 accounts on Teacher preset (without school_portal)', () => {
    const teacherServiceIds = [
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
    const teacherGraph = subsetGraph(fullGraph, teacherServiceIds);
    const speedOnly = getSimSwapSpeedOnlyAccounts(teacherGraph);
    const speedIds = speedOnly.map((n) => n.id);

    expect(speedIds).not.toContain('phone_number');
    expect(speedIds).toHaveLength(3);
    expect(speedIds).toEqual(
      expect.arrayContaining(['phonepe', 'google_pay', 'digilocker'])
    );
  });
});
