import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { servicesData, subsetGraph, getAllAvailableProtections } from '../src/engine/graph';
import { DEFAULT_PROFILE_SETTINGS, applyProfileToGraph } from '../src/engine/profileGraph';
import { computeCascade } from '../src/engine/cascade';
import {
  PERSONAL_QUESTIONS,
  getProtectionIdsForQuestion,
  computePersonalResult,
} from '../src/utils/personalResult';
import { PersonalResultPanel } from '../src/components/PersonalResultPanel';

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

const BANNED_WORDS_RE = /\b(hacked|safe|safer|protected|protects|ensures|saves)\b|100%/i;
const INTERNAL_ID_RE =
  /\b(sim_pin|device_biometric_lock|strong_2fa|separate_recovery_email|unique_password|primary_email|sim_swap|phone_stolen|email_hacked|password_leaked)\b/;

describe('Step 29: Personalise my result', () => {
  const base = subsetGraph(servicesData, QUICK_DEMO_IDS);
  const graph = applyProfileToGraph(base, QUICK_DEMO_IDS, DEFAULT_PROFILE_SETTINGS);
  const selectedNodes = graph.nodes.filter((n) => QUICK_DEMO_IDS.includes(n.id));
  const allProtections = getAllAvailableProtections(graph);

  it('maps each of the 5 questions to its exact existing protection IDs', () => {
    expect(PERSONAL_QUESTIONS).toHaveLength(5);
    const byId = Object.fromEntries(
      PERSONAL_QUESTIONS.map((q) => [q.id, getProtectionIdsForQuestion(q, allProtections)])
    );
    expect(byId.sim_pin).toEqual(['sim_pin']);
    expect(byId.device_biometric_lock).toEqual(['device_biometric_lock']);
    expect(byId.strong_2fa_primary_email).toEqual(['strong_2fa:primary_email']);
    expect(byId.separate_recovery_email_primary).toEqual([
      'separate_recovery_email:primary_email',
    ]);
    expect(byId.unique_passwords.length).toBeGreaterThan(0);
    expect(byId.unique_passwords.every((id) => id.startsWith('unique_password:'))).toBe(true);
  });

  it('weakest-link count equals headline cascade count and top 3 fixes are in descending reduction order', () => {
    const emptyRes = computePersonalResult(graph, selectedNodes, new Set());
    const headlineCascadeEmpty = computeCascade(
      graph,
      emptyRes.primaryWeakestAttack,
      new Set()
    );
    expect(emptyRes.maxFallen).toBe(headlineCascadeEmpty.blastRadius.accountsFallen);
    expect(emptyRes.top3Fixes.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < emptyRes.top3Fixes.length; i++) {
      expect(emptyRes.top3Fixes[i - 1].reduction).toBeGreaterThanOrEqual(
        emptyRes.top3Fixes[i].reduction
      );
    }

    const allYesSet = new Set<string>();
    for (const q of PERSONAL_QUESTIONS) {
      for (const id of getProtectionIdsForQuestion(q, allProtections)) {
        allYesSet.add(id);
      }
    }
    const allYesRes = computePersonalResult(graph, selectedNodes, allYesSet);
    const headlineCascadeYes = computeCascade(
      graph,
      allYesRes.primaryWeakestAttack,
      allYesSet
    );
    expect(allYesRes.maxFallen).toBe(headlineCascadeYes.blastRadius.accountsFallen);
    for (let i = 1; i < allYesRes.top3Fixes.length; i++) {
      expect(allYesRes.top3Fixes[i - 1].reduction).toBeGreaterThanOrEqual(
        allYesRes.top3Fixes[i].reduction
      );
    }
    console.log('[STEP30 FIXES ALL NO]', JSON.stringify(emptyRes.top3Fixes.map((f) => f.text)));
    console.log('[STEP30 FIXES ALL YES]', JSON.stringify(allYesRes.top3Fixes.map((f) => f.text)));

    const mixedSet = new Set<string>(['sim_pin', 'device_biometric_lock']);
    const mixedRes = computePersonalResult(graph, selectedNodes, mixedSet);
    console.log('[STEP30 FIXES MIXED 1&2 YES]', JSON.stringify(mixedRes.top3Fixes.map((f) => f.text)));
    expect(mixedRes.top3Fixes.length).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < mixedRes.top3Fixes.length; i++) {
      expect(mixedRes.top3Fixes[i - 1].reduction).toBeGreaterThanOrEqual(
        mixedRes.top3Fixes[i].reduction
      );
    }

    const q34Set = new Set<string>([
      'strong_2fa:primary_email',
      'separate_recovery_email:primary_email',
    ]);
    const q34Res = computePersonalResult(graph, selectedNodes, q34Set);
    for (const res of [emptyRes, allYesRes, mixedRes, q34Res]) {
      for (const fix of res.top3Fixes) {
        expect(fix.reduction).toBeLessThanOrEqual(res.accountsTotal);
        if (fix.reduction === 1) {
          expect(fix.text).toContain('1 fewer account exposed in this model');
        } else {
          expect(fix.text).toContain(`${fix.reduction} fewer accounts exposed in this model`);
        }
      }
    }
  });

  it('contains no banned copy-rule words and no internal IDs in visible text', () => {
    const html = renderToStaticMarkup(
      React.createElement(PersonalResultPanel, {
        graph,
        selectedNodes,
        allProtections,
        enabledProtections: new Set<string>(),
        onSetProtections: () => {},
        onOpenPersonalCard: () => {},
        onClose: () => {},
      })
    );
    const visibleText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(visibleText).toContain('Your personal result');
    expect(visibleText).toContain('Answer 5 quick questions. Nothing is stored or sent.');
    expect(visibleText).toContain('Not sure counts as No.');
    expect(visibleText).toContain('Clear my answers');
    expect(visibleText).toContain('Your weakest link in this model');
    expect(visibleText).toMatch(/Start with (this fix|these [23] fixes)/);
    expect(visibleText).toContain('Open my personal card');
    expect(visibleText).toContain(
      'Turn on Strong 2FA for each app to reduce this further. These 5 answers cover your phone and main email only.'
    );
    expect(visibleText).toContain('A teaching model, not a score of how likely an attack is.');
    expect(visibleText).not.toMatch(BANNED_WORDS_RE);
    expect(visibleText).not.toMatch(INTERNAL_ID_RE);
  });
});
