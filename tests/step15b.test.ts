import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { AttackConfig, AttackType, ServiceGraphData } from '../src/types/graph';
import { subsetGraph, getAllAvailableProtections } from '../src/engine/graph';
import { computeCascade, rankFixes } from '../src/engine/cascade';
import { generateAttackSpecificExplanation } from '../src/engine/explainerTemplates';
import { buildExplainPayload } from '../src/utils/aiClient';
import { CascadeHeader } from '../src/components/CascadeHeader';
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

const ATTACKS: AttackType[] = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];

function buildExplainerForSet(ids: string[], attackType: AttackType, accountPossessive: 'these' | 'your') {
  const graph = subsetGraph(fullGraph, ids);
  const attack: AttackConfig =
    attackType === 'password_leaked'
      ? { type: 'password_leaked', targetServiceId: ids.includes('facebook') ? 'facebook' : ids[0] }
      : { type: attackType };
  const cascade = computeCascade(graph, attack, []);
  const ranked = rankFixes(graph, attack, []);
  const exposedNames = cascade.fallen
    .filter((id) => id !== 'phone_number')
    .map((id) => graph.nodes.find((n) => n.id === id)?.name || id);
  const payload = buildExplainPayload(
    {
      attackType,
      accountsFallen: cascade.blastRadius.accountsFallen,
      accountsTotal: cascade.blastRadius.accountsTotal,
      accountsPartial: cascade.blastRadius.accountsPartial,
      exposedAppNames: exposedNames,
      topFixNames: ranked.greedySequence.slice(0, 3),
    },
    'en'
  );
  return generateAttackSpecificExplanation({ ...payload, accountPossessive });
}

describe('Step 15b: First-time visitor copy, explainer hygiene, and speed callout', () => {
  it('1. all 4 attacks on Quick demo, Teacher, and Select all have clean explainer text with no internal ids, punctuation glitches, or banned words', () => {
    const sets: { name: string; ids: string[]; poss: 'these' | 'your' }[] = [
      { name: 'Quick demo', ids: QUICK_DEMO_IDS, poss: 'these' },
      { name: 'Teacher', ids: TEACHER_IDS, poss: 'your' },
      { name: 'Select all', ids: ALL_SELECTABLE_IDS, poss: 'your' },
    ];

    console.log('\n=== STEP 15b: 8 ENGLISH EXPLAINERS (QUICK DEMO & TEACHER) ===');
    for (const s of sets) {
      for (const atk of ATTACKS) {
        const text = buildExplainerForSet(s.ids, atk, s.poss);
        if (s.name !== 'Select all') {
          console.log(`[${s.name} | ${atk}] ${text}`);
        }
        expect(text).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
        expect(text).not.toContain('.,');
        expect(text).not.toContain(' .');
        expect(text).not.toMatch(/[.!?][A-Za-z]/);

        const withoutAllowedDisclaimer = text.replace(/This does not mean (?:these|your) accounts are safe\./g, '');
        expect(withoutAllowedDisclaimer.toLowerCase()).not.toMatch(/\b(protects|ensures|saves|safe)\b/);
        expect(withoutAllowedDisclaimer.toLowerCase()).not.toContain('protect ');
      }
    }
  });

  it('2. uses "these accounts" by default and "your accounts" after customization, and uses "Only fast action helps for these"', () => {
    const graph = subsetGraph(fullGraph, QUICK_DEMO_IDS);
    const attack: AttackConfig = { type: 'sim_swap' };
    const cascade = computeCascade(graph, attack, []);
    const ranked = rankFixes(graph, attack, []);

    const defaultHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade,
        attack,
        enabledProtections: new Set<string>(),
        aiMode: false,
        graph,
        hasCustomizedSelection: false,
      })
    );
    expect(defaultHtml).toContain('of these');

    const customHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade,
        attack,
        enabledProtections: new Set<string>(),
        aiMode: false,
        graph,
        hasCustomizedSelection: true,
      })
    );
    expect(customHtml).toContain('of your');

    const fixHtml = renderToStaticMarkup(
      React.createElement(FixPanel, {
        graph,
        cascade,
        attack,
        rankedFixes: ranked,
        bundles: [],
        allProtections: getAllAvailableProtections(graph),
        enabledProtections: new Set<string>(),
        onToggleProtection: () => {},
        onApplyBundle: () => {},
        whatsappRecovery: 'other_or_none',
        onChangeWhatsappRecovery: () => {},
      })
    );
    expect(fixHtml).toContain('Only fast action helps for these');
    expect(fixHtml).not.toContain('Only speed can save these');
  });
});
