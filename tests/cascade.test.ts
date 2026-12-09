import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import { computeCascade, makeEmergencyOrder, rankBundles, rankFixes } from '../src/engine/cascade';
import { getAllAvailableProtections, getNode, resolveNodeId, subsetGraph } from '../src/engine/graph';
import { ServiceGraphData } from '../src/types/graph';

const ORIGINAL_24_SERVICE_IDS = [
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

describe('Domino Cascade Engine Tests', () => {
  const graph = subsetGraph(servicesData as ServiceGraphData, ORIGINAL_24_SERVICE_IDS);

  // --------------------------------------------------------------------------
  // TEST A: Email compromise cascades to every service that resets via email_link
  // --------------------------------------------------------------------------
  it('(A) email_hacked cascades to every service that resets via email_link without hardcoded gmail checks', () => {
    const result = computeCascade(graph, { type: 'email_hacked' }, []);

    // primary_email must be in wave 0
    expect(result.waves[0]).toEqual(['primary_email']);
    expect(result.fallen).toContain('primary_email');

    // Find all services in the graph whose resetVia includes email_link
    const emailDependentServices = graph.nodes.filter((node) =>
      node.resetVia.includes('email_link')
    );

    expect(emailDependentServices.length).toBeGreaterThan(0);

    for (const service of emailDependentServices) {
      expect(
        result.fallen,
        `Service ${service.id} resets via email_link but was not fallen`
      ).toContain(service.id);
    }
  });

  // --------------------------------------------------------------------------
  // TEST B: Enabling strong_2fa on primary_email shrinks the blast radius
  // --------------------------------------------------------------------------
  it('(B) enabling strong_2fa on primary_email shrinks the blast radius in sim_swap', () => {
    const unprotected = computeCascade(graph, { type: 'sim_swap' }, []);
    expect(unprotected.fallen).toContain('primary_email');

    const protectedWith2FA = computeCascade(graph, { type: 'sim_swap' }, [
      'strong_2fa:primary_email',
    ]);

    // primary_email and google_drive should NOT have fallen
    expect(protectedWith2FA.fallen).not.toContain('primary_email');
    expect(protectedWith2FA.fallen).not.toContain('google_drive');

    // Blast radius must shrink
    expect(protectedWith2FA.blastRadius.fallen).toBeLessThan(
      unprotected.blastRadius.fallen
    );

    const savedCount =
      unprotected.blastRadius.fallen - protectedWith2FA.blastRadius.fallen;
    expect(savedCount).toBeGreaterThan(0);
    expect(savedCount).toBe(2); // primary_email + google_drive (which relies on primary_email)
  });

  // --------------------------------------------------------------------------
  // TEST C: rankFixes returns the biggest reducer first
  // --------------------------------------------------------------------------
  it('(C) rankFixes returns candidate protections sorted by reduction then paths cut', () => {
    const { ranked } = rankFixes(graph, { type: 'sim_swap' }, []);

    expect(ranked.length).toBeGreaterThan(0);

    // Verify sorted descending by reduction, then pathsCut
    for (let i = 0; i < ranked.length - 1; i++) {
      if (ranked[i].reduction === ranked[i + 1].reduction) {
        expect(ranked[i].pathsCut).toBeGreaterThanOrEqual(ranked[i + 1].pathsCut);
      } else {
        expect(ranked[i].reduction).toBeGreaterThan(ranked[i + 1].reduction);
      }
    }

    // In sim_swap, strong_2fa:primary_email is the single biggest verified-available reducer
    expect(ranked[0].protection).toBe('strong_2fa:primary_email');
    expect(ranked[0].reduction).toBeGreaterThan(0);
  });

  // --------------------------------------------------------------------------
  // TEST D: Split SIM Protections (sim_pin vs carrier_swap_protection)
  // --------------------------------------------------------------------------
  it('(D) sim_pin protects against physical phone_stolen only; carrier_swap_protection protects against sim_swap only', () => {
    // 1. phone_stolen scenario:
    // With device_biometric_lock ON, phone_number falls via SIM extraction if sim_pin is OFF
    const stolenWithoutSimPin = computeCascade(graph, { type: 'phone_stolen' }, [
      'device_biometric_lock',
    ]);
    expect(stolenWithoutSimPin.fallen).toContain('phone_number');

    // With device_biometric_lock ON AND sim_pin ON: phone_number is protected
    const stolenWithSimPin = computeCascade(graph, { type: 'phone_stolen' }, [
      'device_biometric_lock',
      'sim_pin',
    ]);
    expect(stolenWithSimPin.fallen).not.toContain('phone_number');
    expect(stolenWithSimPin.blastRadius.fallen).toBe(0);

    // 2. sim_swap scenario:
    // sim_pin does NOT protect against remote sim_swap (reduction = 0)
    const swapUnprotected = computeCascade(graph, { type: 'sim_swap' }, []);
    const swapWithSimPin = computeCascade(graph, { type: 'sim_swap' }, ['sim_pin']);
    expect(swapWithSimPin.blastRadius.fallen).toBe(swapUnprotected.blastRadius.fallen);

    // carrier_swap_protection DOES protect against remote sim_swap
    const swapWithCarrier = computeCascade(graph, { type: 'sim_swap' }, [
      'carrier_swap_protection',
    ]);
    expect(swapWithCarrier.fallen).not.toContain('phone_number');
    expect(swapWithCarrier.blastRadius.fallen).toBe(0);

    // carrier_swap_protection does NOT protect against physical phone_stolen
    const stolenWithCarrier = computeCascade(graph, { type: 'phone_stolen' }, [
      'device_biometric_lock',
      'carrier_swap_protection',
    ]);
    expect(stolenWithCarrier.fallen).toContain('phone_number');
  });

  // --------------------------------------------------------------------------
  // TEST E: Fixpoint Termination and Cycle Safety
  // --------------------------------------------------------------------------
  it('(E) terminates safely on cyclic dependency graphs without infinite loops', () => {
    const cyclicGraph: ServiceGraphData = {
      nodes: [
        {
          id: 'phone_number',
          name: 'SIM',
          category: 'core',
          resetVia: [],
          supportedProtections: [],
          loggedInOnPhone: false,
          verified: false,
          sourceNote: '',
        },
        {
          id: 'service_a',
          name: 'Service A',
          category: 'social',
          resetVia: ['other_account:service_b'],
          supportedProtections: [],
          loggedInOnPhone: false,
          verified: false,
          sourceNote: '',
        },
        {
          id: 'service_b',
          name: 'Service B',
          category: 'social',
          resetVia: ['other_account:service_a'],
          supportedProtections: [],
          loggedInOnPhone: false,
          verified: false,
          sourceNote: '',
        },
      ],
    };

    // Neither falls initially
    const res1 = computeCascade(cyclicGraph, { type: 'sim_swap' }, []);
    expect(res1.fallen).toEqual(['phone_number']);

    // If service_a leaks password, both fall and algorithm terminates at fixpoint
    const res2 = computeCascade(
      cyclicGraph,
      { type: 'password_leaked', targetServiceId: 'service_a' },
      []
    );
    expect(res2.waves).toHaveLength(2);
    expect(res2.waves[0]).toEqual(['service_a']);
    expect(res2.waves[1]).toEqual(['service_b']);
    expect(res2.fallen).toEqual(['service_a', 'service_b']);
  });

  // --------------------------------------------------------------------------
  // TEST F: Topological / Wave Ordering Invariant
  // --------------------------------------------------------------------------
  it('(F) a node never falls in an earlier wave than a node it depends on', () => {
    const attacks: Array<{ type: 'sim_swap' | 'phone_stolen' | 'email_hacked' }> = [
      { type: 'sim_swap' },
      { type: 'phone_stolen' },
      { type: 'email_hacked' },
    ];

    for (const attack of attacks) {
      const result = computeCascade(graph, attack, ['device_biometric_lock']);

      // Build wave index map: nodeId -> wave index
      const waveMap = new Map<string, number>();
      result.waves.forEach((wave, idx) => {
        for (const id of wave) {
          waveMap.set(id, idx);
        }
      });

      for (const [nodeId, waveIdx] of waveMap.entries()) {
        const node = getNode(graph, nodeId);
        if (!node) continue;

        // If this node was in wave 0 (initial attack root), it has no earlier dependencies
        if (waveIdx === 0) continue;

        // At least one valid dependency must have fallen in an EARLIER wave (< waveIdx)
        let hasSatisfiedPredecessor = false;

        for (const mechanism of node.resetVia) {
          if (mechanism === 'phone_otp') {
            const phoneWave = waveMap.get('phone_number');
            if (phoneWave !== undefined && phoneWave < waveIdx) {
              hasSatisfiedPredecessor = true;
              break;
            }
          } else if (mechanism === 'email_link') {
            const emailWave = waveMap.get('primary_email');
            if (emailWave !== undefined && emailWave < waveIdx) {
              hasSatisfiedPredecessor = true;
              break;
            }
          } else if (mechanism.startsWith('other_account:')) {
            const depId = resolveNodeId(mechanism.slice('other_account:'.length));
            const depWave = waveMap.get(depId);
            if (depWave !== undefined && depWave < waveIdx) {
              hasSatisfiedPredecessor = true;
              break;
            }
          }
        }

        expect(
          hasSatisfiedPredecessor,
          `Node ${nodeId} in wave ${waveIdx} fell without a strictly earlier dependency in ${attack.type}`
        ).toBe(true);
      }
    }
  });

  // --------------------------------------------------------------------------
  // TEST G: Unfixable Floor Across All Four Attacks with Exact Assertions & Raw Output
  // --------------------------------------------------------------------------
  it('(G) prints raw output (baseline, floor, full greedySequence) and locks floor sizes with assertions for all four attacks', () => {
    const verifiedProtections = getAllAvailableProtections(graph)
      .filter((p) => p.availability === 'verified-available' && p.type !== 'upi_daily_limit')
      .map((p) => p.id);

    const attackConfigs = [
      { name: 'sim_swap', config: { type: 'sim_swap' as const }, expectedFloor: 15 },
      { name: 'phone_stolen', config: { type: 'phone_stolen' as const }, expectedFloor: 0 },
      { name: 'email_hacked', config: { type: 'email_hacked' as const }, expectedFloor: 5 },
      {
        name: 'password_leaked:facebook',
        config: { type: 'password_leaked' as const, targetServiceId: 'facebook' },
        expectedFloor: 2,
      },
    ];

    console.log('\n================================================================');
    console.log('RAW ATTACK REPORT: BASELINE, FLOOR, AND GREEDY SEQUENCE');
    console.log('================================================================');

    for (const { name, config, expectedFloor } of attackConfigs) {
      // 1. Baseline with no protections
      const baseline = computeCascade(graph, config, []);

      // 2. Floor with all verified-available protections
      const floor = computeCascade(graph, config, verifiedProtections);

      // 3. Greedy sequence calculation
      const { greedySequence } = rankFixes(graph, config, []);

      // Compute incremental fallen count along the greedy sequence
      const sequenceTrace: { step: number; protection: string; fallen: number }[] = [];
      const currentApplied: string[] = [];
      greedySequence.forEach((protId, idx) => {
        currentApplied.push(protId);
        const res = computeCascade(graph, config, currentApplied);
        sequenceTrace.push({ step: idx + 1, protection: protId, fallen: res.blastRadius.fallen });
      });

      console.log(`\n=== ATTACK: ${name} ===`);
      console.log(`Baseline Wave Sizes: [${baseline.waves.map((w) => w.length).join(', ')}]`);
      console.log(`Baseline blastRadius: ${JSON.stringify(baseline.blastRadius)}`);
      console.log(`Baseline openRootPaths: [${baseline.openRootPaths.join(', ')}]`);
      console.log(`Baseline Fallen: ${baseline.blastRadius.fallen}`);
      console.log(`Floor Wave Sizes: [${floor.waves.map((w) => w.length).join(', ')}]`);
      console.log(`Floor blastRadius: ${JSON.stringify(floor.blastRadius)}`);
      console.log(`Floor openRootPaths: [${floor.openRootPaths.join(', ')}]`);
      console.log(`Floor Fallen (verified-available protections): ${floor.blastRadius.fallen}`);
      console.log(`greedySequence (${sequenceTrace.length} steps):`);
      if (sequenceTrace.length === 0) {
        console.log('  (no reduction steps possible with verified-available protections)');
      } else {
        for (const trace of sequenceTrace) {
          console.log(`  Step ${trace.step}: ${trace.protection} -> fallen: ${trace.fallen}`);
        }
      }

      console.log('Unfixable Floor Services & Reasons:');
      if (floor.fallen.length === 0) {
        console.log('  (None: completely mitigated by verified-available defenses)');
      } else {
        for (const id of floor.fallen) {
          const node = getNode(graph, id);
          if (!node) continue;
          const reasons: string[] = [];

          if (id === 'phone_number') {
            reasons.push(
              'Root telecom node. In sim_swap, carrier_swap_protection is not verified as available from Indian operators as a citizen toggle.'
            );
          } else if (id === 'primary_email' && config.type === 'email_hacked') {
            reasons.push('Root target of email_hacked attack.');
          } else if (id === 'facebook' && config.type === 'password_leaked') {
            reasons.push('Direct credential leak on the target service.');
          } else {
            const phoneOtpVulnerable =
              node.resetVia.includes('phone_otp') &&
              floor.fallen.includes('phone_number') &&
              !verifiedProtections.includes(`strong_2fa:${node.id}`);
            if (phoneOtpVulnerable) {
              reasons.push(
                'Lacks verified-available non-SMS strong 2FA; falls to compromised SIM via phone_otp.'
              );
            }

            const otherAccountLinks = node.resetVia.filter((m) =>
              m.startsWith('other_account:')
            );
            for (const link of otherAccountLinks) {
              const target = resolveNodeId(link.slice('other_account:'.length));
              if (floor.fallen.includes(target)) {
                reasons.push(
                  `Falls via Single Sign-On link [${link}] from compromised parent account '${target}'. Note: separate_recovery_email cannot cut other_account SSO dependencies.`
                );
              }
            }
          }

          console.log(`  * ${node.name} (${node.id}):`);
          for (const r of reasons) {
            console.log(`      - ${r}`);
          }
        }
      }

      // Exact floor size assertions (locking the baseline so corrections to services.json are visible)
      expect(
        floor.blastRadius.fallen,
        `Floor for ${name} changed from expected ${expectedFloor}`
      ).toBe(expectedFloor);
    }
    console.log('================================================================\n');
  });

  // --------------------------------------------------------------------------
  // TEST H: Irrelevant Protections Yield Reduction = 0
  // --------------------------------------------------------------------------
  it('(H) an irrelevant protection gives reduction 0', () => {
    // 1. sim_pin in email_hacked
    const emailRanked = rankFixes(graph, { type: 'email_hacked' }, [], {
      includeUncertain: true,
    });
    const simPinInEmail = emailRanked.ranked.find((p) => p.protection === 'sim_pin');
    expect(simPinInEmail).toBeDefined();
    expect(simPinInEmail?.reduction).toBe(0);

    // 2. device_biometric_lock in sim_swap
    const swapRanked = rankFixes(graph, { type: 'sim_swap' }, [], {
      includeUncertain: true,
    });
    const bioInSwap = swapRanked.ranked.find(
      (p) => p.protection === 'device_biometric_lock'
    );
    expect(bioInSwap).toBeDefined();
    expect(bioInSwap?.reduction).toBe(0);

    // 3. separate_recovery_email on an unaffected account (e.g. netflix in password_leaked:facebook)
    const fbLeakRanked = rankFixes(
      graph,
      { type: 'password_leaked', targetServiceId: 'facebook' },
      [],
      { includeUncertain: true }
    );
    const netflixFix = fbLeakRanked.ranked.find(
      (p) => p.protection === 'separate_recovery_email:netflix'
    );
    expect(netflixFix).toBeDefined();
    expect(netflixFix?.reduction).toBe(0);
  });

  // --------------------------------------------------------------------------
  // TEST I: Multi-path node appears in greedySequence after upstream fix
  // --------------------------------------------------------------------------
  it('(I) multi-path node (amazon: phone_otp + email_link) appears in greedySequence even though initial step reduction is 0', () => {
    const { ranked, greedySequence } = rankFixes(graph, { type: 'sim_swap' }, []);

    const amazonRanked = ranked.find((p) => p.protection === 'strong_2fa:amazon');
    expect(amazonRanked).toBeDefined();
    expect(amazonRanked?.reduction).toBe(0); // Single-step reduction from initial state is 0!
    expect(amazonRanked?.pathsCut).toBe(1); // But it cuts an active path

    expect(greedySequence).toContain('strong_2fa:primary_email');
    expect(greedySequence).toContain('strong_2fa:amazon');

    const emailIdx = greedySequence.indexOf('strong_2fa:primary_email');
    const amazonIdx = greedySequence.indexOf('strong_2fa:amazon');
    expect(amazonIdx).toBeGreaterThan(emailIdx);
  });

  // --------------------------------------------------------------------------
  // TEST J: Emergency Order Prioritization Hierarchy
  // --------------------------------------------------------------------------
  it('(J) makeEmergencyOrder prioritizes SIM containment first (then REPORT, financial freeze, DEVICE) in sim_swap/phone_stolen, and root first in email_hacked', () => {
    // sim_swap: SIM/operator containment goes first, followed by REPORT when financial apps are exposed, then financial freeze
    const swapActions = makeEmergencyOrder(graph, { type: 'sim_swap' });
    expect(swapActions.length).toBeGreaterThan(2);
    expect(swapActions[0].tier).toBe('root_containment');
    expect(swapActions[0].targetId).toBe('phone_number');
    expect(swapActions[1].kind).toBe('REPORT');
    expect(swapActions[2].tier).toBe('critical_financial');
    expect(swapActions[0].stepsVerified).toBe(false);
    expect(swapActions[0].note).toBe("Steps change often; check each app's help page.");

    // email_hacked: Attacker does not hold phone/SIM; primary_email goes first, followed by REPORT when financial apps are exposed
    const emailActions = makeEmergencyOrder(graph, { type: 'email_hacked' });
    expect(emailActions.length).toBeGreaterThan(1);
    expect(emailActions[0].tier).toBe('root_containment');
    expect(emailActions[0].targetId).toBe('primary_email');
    expect(emailActions[1].kind).toBe('REPORT');
    expect(emailActions[0].stepsVerified).toBe(false);
    expect(emailActions[0].note).toBe("Steps change often; check each app's help page.");
  });

  // --------------------------------------------------------------------------
  // TEST K-N: Password Reuse Scenarios
  // --------------------------------------------------------------------------
  describe('Password Reuse Engine Tests', () => {
    const reusedList = ['amazon', 'netflix', 'swiggy', 'zomato', 'linkedin'];

    it('(K) password reuse on 5 accounts causes all 5 to fall without protections', () => {
      const res = computeCascade(
        graph,
        {
          type: 'password_leaked',
          targetServiceId: 'facebook',
          reusedOn: reusedList,
        },
        []
      );

      // Target falls
      expect(res.fallen).toContain('facebook');
      // Dependent via SSO falls
      expect(res.fallen).toContain('instagram');

      // All 5 reused accounts must fall
      for (const accountId of reusedList) {
        expect(res.fallen, `Reused account ${accountId} did not fall`).toContain(accountId);
      }
    });

    it('(L) strong_2fa on one reused account saves it from credential stuffing', () => {
      const res = computeCascade(
        graph,
        {
          type: 'password_leaked',
          targetServiceId: 'facebook',
          reusedOn: reusedList,
        },
        ['strong_2fa:amazon']
      );

      // Amazon is protected by strong_2fa
      expect(res.fallen).not.toContain('amazon');

      // The other 4 reused accounts still fall
      expect(res.fallen).toContain('netflix');
      expect(res.fallen).toContain('swiggy');
      expect(res.fallen).toContain('zomato');
      expect(res.fallen).toContain('linkedin');
    });

    it('(M) unique_password on one reused account saves it from credential stuffing', () => {
      const res = computeCascade(
        graph,
        {
          type: 'password_leaked',
          targetServiceId: 'facebook',
          reusedOn: reusedList,
        },
        ['unique_password:netflix']
      );

      // Netflix is saved by unique_password
      expect(res.fallen).not.toContain('netflix');

      // The other 4 reused accounts still fall
      expect(res.fallen).toContain('amazon');
      expect(res.fallen).toContain('swiggy');
      expect(res.fallen).toContain('zomato');
      expect(res.fallen).toContain('linkedin');
    });

    it('(N) rankFixes includes unique_password candidates and returns reduction > 0 for reused accounts', () => {
      const { ranked, greedySequence } = rankFixes(
        graph,
        {
          type: 'password_leaked',
          targetServiceId: 'facebook',
          reusedOn: reusedList,
        },
        []
      );

      // unique_password candidates must be present
      const uniqueNetflix = ranked.find((p) => p.protection === 'unique_password:netflix');
      expect(uniqueNetflix).toBeDefined();
      expect(uniqueNetflix?.reduction).toBeGreaterThan(0);

      // Greedy sequence contains unique password or 2FA protections for the reused accounts
      expect(greedySequence.length).toBeGreaterThan(0);
      const hasReusedProtection = greedySequence.some(
        (id) => id.includes('netflix') || id.includes('amazon') || id.includes('swiggy')
      );
      expect(hasReusedProtection).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // TEST O: Exposure Levels (Takeover vs Partial with secondSecret)
  // --------------------------------------------------------------------------
  it('(O) calculates partial, blastRadius.takeover, and blastRadius.partial correctly', () => {
    // In sim_swap unprotected, all 26 nodes fall
    const res = computeCascade(graph, { type: 'sim_swap' }, []);

    expect(res.blastRadius.fallen).toBe(26);
    expect(res.blastRadius.exposed).toBe(26);

    // 5 accounts require a second secret: phonepe, google_pay, paytm, bank_mobile_app, net_banking
    expect(res.partial).toHaveLength(5);
    expect(res.partial).toContain('phonepe');
    expect(res.partial).toContain('google_pay');
    expect(res.partial).toContain('paytm');
    expect(res.partial).toContain('bank_mobile_app');
    expect(res.partial).toContain('net_banking');

    expect(res.blastRadius.partial).toBe(5);
    expect(res.blastRadius.takeover).toBe(21); // 26 - 5 = 21
    expect(res.blastRadius.takeover + res.blastRadius.partial).toBe(res.blastRadius.fallen);
  });

  // --------------------------------------------------------------------------
  // TEST P: CascadeResult.openRootPaths Attacker Entry Vectors
  // --------------------------------------------------------------------------
  it('(P) calculates openRootPaths correctly and shows 1 entry for phone_stolen with device_biometric_lock ON', () => {
    // phone_stolen with no protections: both unlocked_device and sim_extraction are open
    const unprot = computeCascade(graph, { type: 'phone_stolen' }, []);
    expect(unprot.openRootPaths).toEqual(['sim_extraction', 'unlocked_device']);

    // phone_stolen with only device_biometric_lock: unlocked_device is closed, sim_extraction remains open
    const bioOnly = computeCascade(graph, { type: 'phone_stolen' }, ['device_biometric_lock']);
    expect(bioOnly.openRootPaths).toEqual(['sim_extraction']);
    expect(bioOnly.openRootPaths).toHaveLength(1);
    expect(bioOnly.blastRadius.fallen).toBe(26); // SIM extraction still takes down all 26 nodes

    // sim_swap: sim_duplicate is open unless carrier_swap_protection is active
    const simSwapUnprot = computeCascade(graph, { type: 'sim_swap' }, []);
    expect(simSwapUnprot.openRootPaths).toEqual(['sim_duplicate']);

    const simSwapProt = computeCascade(graph, { type: 'sim_swap' }, ['carrier_swap_protection']);
    expect(simSwapProt.openRootPaths).toEqual([]);

    // email_hacked and password_leaked have no open root paths (roots already compromised)
    const emailRes = computeCascade(graph, { type: 'email_hacked' }, []);
    expect(emailRes.openRootPaths).toEqual([]);

    const pwdRes = computeCascade(
      graph,
      { type: 'password_leaked', targetServiceId: 'facebook' },
      []
    );
    expect(pwdRes.openRootPaths).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // TEST Q: rankBundles Holistic Protection Packages
  // --------------------------------------------------------------------------
  it('(Q) rankBundles reduces blast radius according to holistic bundle definitions', () => {
    // 1. email_hacked + separate_email_everywhere: 17 -> 5
    const emailBundles = rankBundles(graph, { type: 'email_hacked' }, []);
    const emailBundle = emailBundles.find((b) => b.id === 'separate_email_everywhere');
    expect(emailBundle).toBeDefined();
    expect(emailBundle?.newFallenCount).toBe(5);
    expect(emailBundle?.reduction).toBe(12); // 17 - 5 = 12

    // 2. phone_stolen + phone_theft_basics: 26 -> 0
    const stolenBundles = rankBundles(graph, { type: 'phone_stolen' }, []);
    const theftBundle = stolenBundles.find((b) => b.id === 'phone_theft_basics');
    expect(theftBundle).toBeDefined();
    expect(theftBundle?.newFallenCount).toBe(0);
    expect(theftBundle?.reduction).toBe(26); // 26 - 0 = 26

    // 3. sim_swap + strong_2fa_everywhere: 26 -> 15
    const swapBundles = rankBundles(graph, { type: 'sim_swap' }, []);
    const swapBundle = swapBundles.find((b) => b.id === 'strong_2fa_everywhere');
    expect(swapBundle).toBeDefined();
    expect(swapBundle?.newFallenCount).toBe(15);
    expect(swapBundle?.reduction).toBe(11); // 26 - 15 = 11
  });

  // --------------------------------------------------------------------------
  // TEST R: New password_leaked scenario with 5 reused accounts
  // --------------------------------------------------------------------------
  it('(R) prints and asserts new password_leaked scenario: facebook + reusedOn 5 accounts', () => {
    const attack = {
      type: 'password_leaked' as const,
      targetServiceId: 'facebook',
      reusedOn: ['instagram', 'amazon', 'flipkart', 'netflix', 'x'],
    };

    const verifiedProtections = getAllAvailableProtections(graph)
      .filter((p) => p.availability === 'verified-available' && p.type !== 'upi_daily_limit')
      .map((p) => p.id);

    const baseline = computeCascade(graph, attack, []);
    const floor = computeCascade(graph, attack, verifiedProtections);
    const { greedySequence } = rankFixes(graph, attack, []);
    const bundles = rankBundles(graph, attack, []);
    const uniqueBundle = bundles.find((b) => b.id === 'unique_passwords_everywhere');

    console.log('\n================================================================');
    console.log('NEW SCENARIO: password_leaked (facebook) + 5 reused accounts');
    console.log('================================================================');
    console.log(`Reused on: [${attack.reusedOn.join(', ')}]`);
    console.log(`Baseline Wave Sizes: [${baseline.waves.map((w) => w.length).join(', ')}]`);
    console.log(`Baseline blastRadius: ${JSON.stringify(baseline.blastRadius)}`);
    console.log(`Baseline Fallen: ${baseline.blastRadius.fallen} (${baseline.fallen.join(', ')})`);
    console.log(`Floor Wave Sizes: [${floor.waves.map((w) => w.length).join(', ')}]`);
    console.log(`Floor blastRadius: ${JSON.stringify(floor.blastRadius)}`);
    console.log(`Floor Fallen: ${floor.blastRadius.fallen} (${floor.fallen.join(', ')})`);
    console.log(`greedySequence (${greedySequence.length} steps):`);
    const currentApplied: string[] = [];
    greedySequence.forEach((protId, idx) => {
      currentApplied.push(protId);
      const res = computeCascade(graph, attack, currentApplied);
      console.log(`  Step ${idx + 1}: ${protId} -> fallen: ${res.blastRadius.fallen}`);
    });
    console.log(`unique_passwords_everywhere bundle result:`);
    console.log(`  Protections: [${uniqueBundle?.protections.join(', ')}]`);
    console.log(`  Fallen after bundle: ${uniqueBundle?.newFallenCount}`);
    console.log(`  Reduction: ${uniqueBundle?.reduction}`);
    console.log('================================================================\n');

    // Assertions
    expect(baseline.blastRadius.fallen).toBe(6); // facebook + instagram + amazon + flipkart + netflix + x
    expect(floor.blastRadius.fallen).toBe(2); // facebook + instagram (via other_account:facebook SSO)
    expect(uniqueBundle?.newFallenCount).toBe(2);
    expect(uniqueBundle?.reduction).toBe(4); // Saves 4 reused accounts (amazon, flipkart, netflix, x)
  });

  // --------------------------------------------------------------------------
  // TEST S: Subset Graphs & Subgraph Cascade Engine
  // --------------------------------------------------------------------------
  describe('Subset Graphs & Subgraph Cascades', () => {
    it('(S1) [instagram, whatsapp, phonepe] under sim_swap: no crash, dangling facebook path dropped, total = 5', () => {
      const subset = subsetGraph(graph, ['instagram', 'whatsapp', 'phonepe']);

      // Core nodes (phone_number, primary_email) + 3 services = 5 nodes total
      expect(subset.nodes).toHaveLength(5);
      const nodeIds = subset.nodes.map((n) => n.id);
      expect(nodeIds).toEqual(
        expect.arrayContaining(['phone_number', 'primary_email', 'instagram', 'whatsapp', 'phonepe'])
      );

      // Verify dangling other_account:facebook is dropped from instagram's resetVia
      const igNode = getNode(subset, 'instagram');
      expect(igNode).toBeDefined();
      expect(igNode?.resetVia).not.toContain('other_account:facebook');
      expect(igNode?.resetVia).toEqual(expect.arrayContaining(['phone_otp', 'email_link']));

      // Execute cascade without crash
      const res = computeCascade(subset, { type: 'sim_swap' }, []);
      expect(res.blastRadius.total).toBe(5);
      expect(res.fallen).toContain('phone_number');
      expect(res.fallen).toContain('whatsapp');
      expect(res.fallen).toContain('phonepe');
      expect(res.fallen).toContain('instagram');
      expect(res.fallen).toContain('primary_email');
    });

    it('(S2) selecting all services reproduces the existing 26-node results exactly', () => {
      const allServiceIds = graph.nodes
        .filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email')
        .map((n) => n.id);

      const subset = subsetGraph(graph, allServiceIds);
      expect(subset.nodes).toHaveLength(26);

      const fullRes = computeCascade(graph, { type: 'sim_swap' }, []);
      const subRes = computeCascade(subset, { type: 'sim_swap' }, []);

      expect(subRes.blastRadius.total).toBe(fullRes.blastRadius.total);
      expect(subRes.blastRadius.fallen).toBe(fullRes.blastRadius.fallen);
      expect(subRes.fallen).toEqual(fullRes.fallen);
      expect(subRes.waves).toEqual(fullRes.waves);
    });

    it('(S3) [instagram, facebook] with password_leaked:facebook still cascades facebook -> instagram', () => {
      const subset = subsetGraph(graph, ['instagram', 'facebook']);
      expect(subset.nodes).toHaveLength(4); // phone_number, primary_email, instagram, facebook

      const igNode = getNode(subset, 'instagram');
      expect(igNode?.resetVia).toContain('other_account:facebook');

      const res = computeCascade(
        subset,
        { type: 'password_leaked', targetServiceId: 'facebook' },
        []
      );

      expect(res.waves).toHaveLength(2);
      expect(res.waves[0]).toEqual(['facebook']);
      expect(res.waves[1]).toEqual(['instagram']);
      expect(res.fallen).toEqual(['facebook', 'instagram']);
      expect(res.blastRadius.fallen).toBe(2);
      expect(res.blastRadius.total).toBe(4);
    });

    it('(S4 & S5) prints raw attack reports and emergency orders on 9-service sample subset', () => {
      const sampleServiceIds = [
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

      const sampleSubset = subsetGraph(graph, sampleServiceIds);
      expect(sampleSubset.nodes).toHaveLength(11); // 2 core + 9 services

      const verifiedProtections = getAllAvailableProtections(sampleSubset)
        .filter((p) => p.availability === 'verified-available' && p.type !== 'upi_daily_limit')
        .map((p) => p.id);

      const attacks = [
        { name: 'sim_swap', config: { type: 'sim_swap' as const } },
        { name: 'phone_stolen', config: { type: 'phone_stolen' as const } },
        { name: 'email_hacked', config: { type: 'email_hacked' as const } },
        {
          name: 'password_leaked:facebook (reusedOn [instagram, amazon])',
          config: {
            type: 'password_leaked' as const,
            targetServiceId: 'facebook',
            reusedOn: ['instagram', 'amazon'],
          },
        },
      ];

      console.log('\n================================================================');
      console.log('SAMPLE SUBSET ANALYSIS (11 Nodes: 2 Core + 9 Popular Services)');
      console.log('================================================================');
      console.log(`Subset Services: [${sampleServiceIds.join(', ')}]`);
      console.log(`Total Subset Nodes: ${sampleSubset.nodes.length}`);

      for (const { name, config } of attacks) {
        const baseline = computeCascade(sampleSubset, config, []);
        const floor = computeCascade(sampleSubset, config, verifiedProtections);
        const bundles = rankBundles(sampleSubset, config, []);

        console.log(`\n--- ATTACK ON SUBSET: ${name} ---`);
        console.log(`Wave Sizes: [${baseline.waves.map((w) => w.length).join(', ')}]`);
        console.log(`blastRadius: ${JSON.stringify(baseline.blastRadius)}`);
        console.log(`Floor Fallen Count: ${floor.blastRadius.fallen} (${floor.fallen.join(', ')})`);

        // Print detailed trace for sim_swap and email_hacked
        if (config.type === 'sim_swap' || config.type === 'email_hacked') {
          console.log(`Trace (why each node fell):`);
          for (const item of baseline.trace) {
            console.log(`  * Wave ${item.wave}: ${item.id} (via: ${item.via})`);
          }
        }

        console.log(`rankBundles Output:`);
        for (const b of bundles) {
          console.log(
            `  * ${b.id} (${b.label}): newFallen=${b.newFallenCount}, reduction=${b.reduction} [${b.protections.join(', ')}]`
          );
        }
      }

      console.log('\n----------------------------------------------------------------');
      console.log('MAKE EMERGENCY ORDER ON SUBSET');
      console.log('----------------------------------------------------------------');

      const emergencyAttacks: Array<{ name: string; config: { type: 'phone_stolen' | 'email_hacked' } }> = [
        { name: 'phone_stolen', config: { type: 'phone_stolen' } },
        { name: 'email_hacked', config: { type: 'email_hacked' } },
      ];

      for (const { name, config } of emergencyAttacks) {
        console.log(`\n=== EMERGENCY LOCKDOWN ORDER: ${name} (Subset) ===`);
        const order = makeEmergencyOrder(sampleSubset, config);
        for (const act of order) {
          console.log(`Step ${act.step}: [${act.tier.toUpperCase()}] ${act.name} (${act.targetId})`);
          console.log(`  Action: ${act.instruction}`);
          console.log(`  Why:    ${act.rationale}`);
        }
      }
      console.log('================================================================\n');

      expect(sampleSubset.nodes).toHaveLength(11);
    });

    // --------------------------------------------------------------------------
    // TEST T: Invariant - makeEmergencyOrder length and structure
    // --------------------------------------------------------------------------
    it('(T) INVARIANT: every fallen node appears exactly once as kind: ACCOUNT, and DEVICE steps are extra (kind: DEVICE)', () => {
      const testGraphs = [
        { name: 'full 26-node graph', g: graph },
        {
          name: '11-node sample subset',
          g: subsetGraph(graph, [
            'whatsapp',
            'instagram',
            'facebook',
            'phonepe',
            'google_pay',
            'amazon',
            'netflix',
            'linkedin',
            'telegram',
          ]),
        },
      ];

      const testAttacks = [
        { name: 'sim_swap', config: { type: 'sim_swap' as const } },
        { name: 'phone_stolen', config: { type: 'phone_stolen' as const } },
        { name: 'email_hacked', config: { type: 'email_hacked' as const } },
        {
          name: 'password_leaked:facebook',
          config: { type: 'password_leaked' as const, targetServiceId: 'facebook' },
        },
        {
          name: 'password_leaked:facebook with reuse',
          config: {
            type: 'password_leaked' as const,
            targetServiceId: 'facebook',
            reusedOn: ['instagram', 'amazon'],
          },
        },
      ];

      for (const { name: graphName, g } of testGraphs) {
        for (const { name: attackName, config } of testAttacks) {
          const cascade = computeCascade(g, config, []);
          const emergency = makeEmergencyOrder(g, config);

          const accountActions = emergency.filter((a) => a.kind === 'ACCOUNT');
          const deviceActions = emergency.filter((a) => a.kind === 'DEVICE');
          const reportActions = emergency.filter((a) => a.kind === 'REPORT');

          // Every fallen node appears exactly once as kind: 'ACCOUNT'
          expect(
            accountActions.length,
            `Account actions count (${accountActions.length}) !== fallen count (${cascade.fallen.length}) for ${attackName} on ${graphName}`
          ).toBe(cascade.fallen.length);

          const accountTargetIds = accountActions.map((a) => a.targetId);
          expect(new Set(accountTargetIds).size).toBe(cascade.fallen.length);
          for (const fallenId of cascade.fallen) {
            expect(accountTargetIds).toContain(fallenId);
          }

          const hasExposedFinancial = ['phonepe', 'google_pay', 'paytm', 'bank_mobile_app', 'net_banking'].some(
            (id) => cascade.fallen.includes(id)
          );
          expect(reportActions.length).toBe(hasExposedFinancial ? 1 : 0);
          if (hasExposedFinancial && emergency.length > 1) {
            expect(emergency[1].kind).toBe('REPORT');
          }

          // DEVICE and REPORT steps are extra to the exposed ACCOUNT node count
          if (config.type === 'phone_stolen') {
            expect(deviceActions.length).toBe(1);
            expect(emergency.length).toBe(cascade.fallen.length + 1 + reportActions.length);
            const simIdx = emergency.findIndex((a) => a.targetId === 'phone_number');
            const devIdx = emergency.findIndex((a) => a.kind === 'DEVICE');
            const finIndices = emergency
              .map((a, idx) => (a.tier === 'critical_financial' && a.kind === 'ACCOUNT' ? idx : -1))
              .filter((idx) => idx !== -1);
            expect(simIdx).toBe(0);
            for (const fIdx of finIndices) {
              expect(fIdx).toBeGreaterThan(simIdx);
              expect(fIdx).toBeLessThan(devIdx);
            }
          } else {
            expect(deviceActions.length).toBe(0);
            expect(emergency.length).toBe(cascade.fallen.length + reportActions.length);
          }

          // Verify every action adheres to the schema constraints
          emergency.forEach((action, idx) => {
            expect(action.step).toBe(idx + 1);
            expect(action.stepsVerified).toBe(false);
            expect(action.note).toBe("Steps change often; check each app's help page.");
            expect(typeof action.instruction).toBe('string');
            expect(typeof action.rationale).toBe('string');
            expect(action.instruction.length).toBeGreaterThan(10);
            expect(action.rationale.length).toBeGreaterThan(10);
          });
        }
      }
    });

    // --------------------------------------------------------------------------
    // TEST U: Regression test locking 11-node subset results for all 4 attacks
    // --------------------------------------------------------------------------
    it('(U) REGRESSION: locks 11-node subset results for all 4 attacks (wave sizes, blastRadius, floor count, bundle reductions)', () => {
      const sampleServiceIds = [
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
      const sampleSubset = subsetGraph(graph, sampleServiceIds);
      expect(sampleSubset.nodes).toHaveLength(11);

      const verifiedProtections = getAllAvailableProtections(sampleSubset)
        .filter((p) => p.availability === 'verified-available' && p.type !== 'upi_daily_limit')
        .map((p) => p.id);

      // 1. sim_swap on subset
      {
        const cfg = { type: 'sim_swap' as const };
        const baseline = computeCascade(sampleSubset, cfg, []);
        const floor = computeCascade(sampleSubset, cfg, verifiedProtections);
        const bundles = rankBundles(sampleSubset, cfg, []);

        expect(baseline.waves.map((w) => w.length)).toEqual([1, 10]);
        expect(baseline.blastRadius).toEqual({
          fallen: 11,
          exposed: 11,
          takeover: 9,
          partial: 2,
          accountsFallen: 10,
          accountsTotal: 10,
          accountsTakeover: 8,
          accountsPartial: 2,
          total: 11,
        });
        expect(floor.blastRadius.fallen).toBe(4);
        expect(floor.fallen).toEqual(['phone_number', 'phonepe', 'google_pay', 'netflix']);

        const strong2faBundle = bundles.find((b) => b.id === 'strong_2fa_everywhere');
        expect(strong2faBundle?.reduction).toBe(7);
        expect(strong2faBundle?.newFallenCount).toBe(4);
      }

      // 2. phone_stolen on subset
      {
        const cfg = { type: 'phone_stolen' as const };
        const baseline = computeCascade(sampleSubset, cfg, []);
        const floor = computeCascade(sampleSubset, cfg, verifiedProtections);
        const bundles = rankBundles(sampleSubset, cfg, []);

        expect(baseline.waves.map((w) => w.length)).toEqual([11]);
        expect(baseline.blastRadius).toEqual({
          fallen: 11,
          exposed: 11,
          takeover: 9,
          partial: 2,
          accountsFallen: 10,
          accountsTotal: 10,
          accountsTakeover: 8,
          accountsPartial: 2,
          total: 11,
        });
        expect(floor.blastRadius.fallen).toBe(0);

        const phoneTheftBundle = bundles.find((b) => b.id === 'phone_theft_basics');
        expect(phoneTheftBundle?.reduction).toBe(11);
        expect(phoneTheftBundle?.newFallenCount).toBe(0);
      }

      // 3. email_hacked on subset
      {
        const cfg = { type: 'email_hacked' as const };
        const baseline = computeCascade(sampleSubset, cfg, []);
        const floor = computeCascade(sampleSubset, cfg, verifiedProtections);
        const bundles = rankBundles(sampleSubset, cfg, []);

        expect(baseline.waves.map((w) => w.length)).toEqual([1, 6]);
        expect(baseline.blastRadius).toEqual({
          fallen: 7,
          exposed: 7,
          takeover: 6,
          partial: 1,
          accountsFallen: 7,
          accountsTotal: 10,
          accountsTakeover: 6,
          accountsPartial: 1,
          total: 11,
        });
        expect(floor.blastRadius.fallen).toBe(2);
        expect(floor.fallen).toEqual(['primary_email', 'google_pay']);

        const sepEmailBundle = bundles.find((b) => b.id === 'separate_email_everywhere');
        expect(sepEmailBundle?.reduction).toBe(5);
        expect(sepEmailBundle?.newFallenCount).toBe(2);
      }

      // 4. password_leaked:facebook (reusedOn [instagram, amazon]) on subset
      {
        const cfg = {
          type: 'password_leaked' as const,
          targetServiceId: 'facebook',
          reusedOn: ['instagram', 'amazon'],
        };
        const baseline = computeCascade(sampleSubset, cfg, []);
        const floor = computeCascade(sampleSubset, cfg, verifiedProtections);
        const bundles = rankBundles(sampleSubset, cfg, []);

        expect(baseline.waves.map((w) => w.length)).toEqual([3]);
        expect(baseline.blastRadius).toEqual({
          fallen: 3,
          exposed: 3,
          takeover: 3,
          partial: 0,
          accountsFallen: 3,
          accountsTotal: 10,
          accountsTakeover: 3,
          accountsPartial: 0,
          total: 11,
        });
        expect(floor.blastRadius.fallen).toBe(2);
        expect(floor.fallen).toEqual(['facebook', 'instagram']);

        const uniqueBundle = bundles.find((b) => b.id === 'unique_passwords_everywhere');
        expect(uniqueBundle?.reduction).toBe(1);
        expect(uniqueBundle?.newFallenCount).toBe(2);
      }
    });

    // --------------------------------------------------------------------------
    // TEST V: Invariant - accountsTakeover + accountsPartial === accountsFallen
    // --------------------------------------------------------------------------
    it('(V) INVARIANT: accountsTakeover + accountsPartial === accountsFallen for all 4 attacks on 11-node subset and 26-node graph', () => {
      const testGraphs = [
        { name: 'full 26-node graph', g: graph },
        {
          name: '11-node sample subset',
          g: subsetGraph(graph, [
            'whatsapp',
            'instagram',
            'facebook',
            'phonepe',
            'google_pay',
            'amazon',
            'netflix',
            'linkedin',
            'telegram',
          ]),
        },
      ];

      const testAttacks = [
        { name: 'sim_swap', config: { type: 'sim_swap' as const } },
        { name: 'phone_stolen', config: { type: 'phone_stolen' as const } },
        { name: 'email_hacked', config: { type: 'email_hacked' as const } },
        {
          name: 'password_leaked:facebook with reuse',
          config: {
            type: 'password_leaked' as const,
            targetServiceId: 'facebook',
            reusedOn: ['instagram', 'amazon'],
          },
        },
      ];

      for (const { name: graphName, g } of testGraphs) {
        for (const { name: attackName, config } of testAttacks) {
          const res = computeCascade(g, config, []);
          const { accountsTakeover, accountsPartial, accountsFallen } = res.blastRadius;
          expect(
            accountsTakeover + accountsPartial,
            `Sum of accountsTakeover (${accountsTakeover}) and accountsPartial (${accountsPartial}) !== accountsFallen (${accountsFallen}) for ${attackName} on ${graphName}`
          ).toBe(accountsFallen);
        }
      }
    });
  });
});
