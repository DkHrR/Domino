import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph, getAllAvailableProtections } from '../src/engine/graph';
import { DEFAULT_PROFILE_SETTINGS, applyProfileToGraph } from '../src/engine/profileGraph';
import { computeCascade, rankBundles, rankFixes } from '../src/engine/cascade';
import { FixPanel } from '../src/components/FixPanel';
import { GraphCanvas } from '../src/components/GraphCanvas';
import {
  ADDRESS_ONLY_EXPOSED_SENTENCE,
  NOT_FOUND_FLOWCHART_HEADING,
  NOT_FOUND_SCENARIO_SENTENCE,
  PASSWORDS_EXPOSED_SENTENCE,
  PHONE_EXPOSED_SENTENCE,
  mapBreachToScenario,
} from '../src/utils/breachToScenario';
import { BreachCheckSuccess } from '../src/utils/breachClient';

const QUICK_IDS = [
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

function makeSuccess(overrides: Partial<BreachCheckSuccess> = {}): BreachCheckSuccess {
  return {
    ok: true,
    found: true,
    breachCount: 1,
    breaches: [],
    pasteCount: 0,
    riskScore: 40,
    riskLabel: 'Medium',
    ...overrides,
  };
}

describe('breachToScenario mapping and Simulator integration', () => {
  it('maps exposed passwords (case-insensitive) to Leaked password and puts Unique passwords first in FixPanel', () => {
    const mapped = mapBreachToScenario(
      makeSuccess({
        breachCount: 2,
        breaches: [
          {
            company: 'BetaShop',
            date: '2024',
            dataExposed: ['email addresses', 'passwords', 'usernames'],
          },
          {
            company: 'AlphaForum',
            date: '2023',
            dataExposed: ['Email addresses', 'Unknown strange token'],
          },
        ],
      })
    );

    expect(mapped.found).toBe(true);
    expect(mapped.breachCount).toBe(2);
    expect(mapped.recommendedAttackType).toBe('password_leaked');
    expect(mapped.prioritizeUniquePasswords).toBe(true);
    expect(mapped.primarySentence).toBe(PASSWORDS_EXPOSED_SENTENCE);
    expect(mapped.extraLines).toEqual([]);
    expect(mapped.flowchartHeadingOverride).toBeNull();
    expect(mapped.topDataKinds).toHaveLength(3);
    expect(mapped.topDataKinds[0]).toBe('email addresses');

    // Verify FixPanel puts Unique passwords first when prioritizeUniquePasswords is true
    const full = servicesData as ServiceGraphData;
    const subGraph = subsetGraph(
      applyProfileToGraph(full, QUICK_IDS, DEFAULT_PROFILE_SETTINGS),
      QUICK_IDS
    );
    const pwdAttack = {
      type: 'password_leaked' as const,
      targetServiceId: 'facebook',
      reusedOn: ['instagram', 'amazon', 'linkedin'],
    };
    const cascade = computeCascade(subGraph, pwdAttack, new Set());
    const bundles = rankBundles(subGraph, pwdAttack, []);
    const rankedFixes = rankFixes(subGraph, pwdAttack, []);
    const allProtections = getAllAvailableProtections(subGraph);

    const html = renderToStaticMarkup(
      React.createElement(FixPanel, {
        graph: subGraph,
        attack: pwdAttack,
        cascade,
        bundles,
        rankedFixes,
        allProtections,
        enabledProtections: new Set<string>(),
        onToggleProtection: () => {},
        onApplyBundle: () => {},
        whatsappRecovery: DEFAULT_PROFILE_SETTINGS.whatsappRecovery,
        onChangeWhatsappRecovery: () => {},
        prioritizeUniquePasswords: true,
      })
    );

    const firstBundleIdx = html.indexOf('Unique Passwords Everywhere');
    expect(firstBundleIdx).toBeGreaterThan(-1);
    const step1Match = html.match(/Step 1[\s\S]*?<h4[^>]*>([\s\S]*?)<\/h4>/);
    expect(step1Match).not.toBeNull();
    expect(step1Match![1].toLowerCase()).toContain('unique password');
  });

  it('adds SIM PIN sentence when phone numbers are exposed (both alone and with passwords)', () => {
    const phoneOnly = mapBreachToScenario(
      makeSuccess({
        breachCount: 1,
        breaches: [
          {
            company: 'TeleDirectory',
            date: '2025',
            dataExposed: ['EMAIL ADDRESSES', 'PHONE NUMBERS'],
          },
        ],
      })
    );
    expect(phoneOnly.recommendedAttackType).toBe('email_hacked');
    expect(phoneOnly.prioritizeUniquePasswords).toBe(false);
    expect(phoneOnly.primarySentence).toBe(PHONE_EXPOSED_SENTENCE);
    expect(phoneOnly.extraLines).toEqual([]);

    const both = mapBreachToScenario(
      makeSuccess({
        breachCount: 1,
        breaches: [
          {
            company: 'CombinedLeak',
            date: '2025',
            dataExposed: ['Passwords', 'Phone Numbers'],
          },
        ],
      })
    );
    expect(both.recommendedAttackType).toBe('password_leaked');
    expect(both.prioritizeUniquePasswords).toBe(true);
    expect(both.primarySentence).toBe(PASSWORDS_EXPOSED_SENTENCE);
    expect(both.extraLines).toEqual([PHONE_EXPOSED_SENTENCE]);
  });

  it('maps found without passwords or phone numbers (ignoring unknown kinds) to two-step verification advice', () => {
    const mapped = mapBreachToScenario(
      makeSuccess({
        breachCount: 3,
        breaches: [
          {
            company: 'NewsletterCorp',
            date: '2022',
            dataExposed: ['Email addresses', 'Custom Telemetry XYZ', 'Browser user agents', 'Names'],
          },
          {
            company: 'ShopB',
            date: '2021',
            dataExposed: ['Email addresses', 'Names'],
          },
        ],
      })
    );

    expect(mapped.found).toBe(true);
    expect(mapped.recommendedAttackType).toBe('email_hacked');
    expect(mapped.prioritizeUniquePasswords).toBe(false);
    expect(mapped.primarySentence).toBe(ADDRESS_ONLY_EXPOSED_SENTENCE);
    expect(mapped.extraLines).toEqual([]);
    expect(mapped.flowchartHeadingOverride).toBeNull();
    expect(mapped.topDataKinds).toEqual(['Email addresses', 'Names', 'Custom Telemetry XYZ']);
  });

  it('maps not found to safe caveat and overrides GraphCanvas flowchart heading', () => {
    const mapped = mapBreachToScenario(
      makeSuccess({
        found: false,
        breachCount: 0,
        breaches: [],
        pasteCount: 0,
        riskScore: null,
        riskLabel: null,
      })
    );

    expect(mapped.found).toBe(false);
    expect(mapped.breachCount).toBe(0);
    expect(mapped.topDataKinds).toEqual([]);
    expect(mapped.recommendedAttackType).toBe('email_hacked');
    expect(mapped.primarySentence).toBe(NOT_FOUND_SCENARIO_SENTENCE);
    expect(mapped.flowchartHeadingOverride).toBe(NOT_FOUND_FLOWCHART_HEADING);

    const full = servicesData as ServiceGraphData;
    const subGraph = subsetGraph(
      applyProfileToGraph(full, QUICK_IDS, DEFAULT_PROFILE_SETTINGS),
      QUICK_IDS
    );
    const emailAttack = { type: 'email_hacked' as const };
    const cascade = computeCascade(subGraph, emailAttack, new Set());
    const graphHtml = renderToStaticMarkup(
      React.createElement(GraphCanvas, {
        graph: subGraph,
        cascade,
        attack: emailAttack,
        animationKey: 1,
        headingOverride: mapped.flowchartHeadingOverride,
      })
    );
    expect(graphHtml).toContain(NOT_FOUND_FLOWCHART_HEADING);
  });

  it('obeys copy rules and stores nothing in browser storage', () => {
    const sentences = [
      PASSWORDS_EXPOSED_SENTENCE,
      PHONE_EXPOSED_SENTENCE,
      ADDRESS_ONLY_EXPOSED_SENTENCE,
      NOT_FOUND_SCENARIO_SENTENCE,
      NOT_FOUND_FLOWCHART_HEADING,
    ]
      .join('\n')
      .replace(NOT_FOUND_SCENARIO_SENTENCE, '');

    for (const banned of ['hacked', 'safe', 'protected', '100%']) {
      expect(sentences.toLowerCase()).not.toContain(banned);
    }

    const utilSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/utils/breachToScenario.ts'),
      'utf8'
    );
    expect(utilSrc).not.toMatch(/localStorage|sessionStorage/);

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).not.toMatch(/localStorage|sessionStorage/);
    expect(appSrc).toContain("window.addEventListener('pagehide'");
    expect(appSrc).toContain('Clear result');
  });
});
