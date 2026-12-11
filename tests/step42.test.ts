import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { computeCascade, rankBundles } from '../src/engine/cascade';
import { DEFAULT_PROFILE_SETTINGS, applyProfileToGraph } from '../src/engine/profileGraph';
import { subsetGraph } from '../src/engine/graph';
import { DefendTheChainGame, QUICK_DEMO_PRESET_IDS } from '../src/components/DefendTheChainGame';

describe('Step 42: Defend the chain offline game', () => {
  const baseGraph = servicesData as ServiceGraphData;
  const quickGraph = subsetGraph(
    applyProfileToGraph(baseGraph, QUICK_DEMO_PRESET_IDS, DEFAULT_PROFILE_SETTINGS),
    QUICK_DEMO_PRESET_IDS
  );

  it('renders Defend the chain entry screen cleanly with 4 attacks and copy-rule compliance', () => {
    const html = renderToStaticMarkup(
      React.createElement(DefendTheChainGame, {
        baseGraph,
        onExitGame: () => {},
      })
    );

    expect(html).toContain('Defend the chain');
    expect(html).toContain('Sim swap fraud');
    expect(html).toContain('Stolen phone');
    expect(html).toContain('Breached email');
    expect(html).toContain('Leaked password');
    expect(html).toContain('Back to simulator');

    const textOnly = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    for (const banned of [
      'hacked',
      '100%',
      'safe',
      'safer',
      'protected',
      'protects',
      'ensures',
      'saves',
      'sim_swap',
      'phone_stolen',
      'email_hacked',
      'password_leaked',
    ]) {
      expect(textOnly).not.toContain(banned);
    }

    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DefendTheChainGame.tsx'),
      'utf8'
    );
    expect(src).not.toContain('text-xs');
    expect(src).not.toMatch(/\bfetch\s*\(/);
  });

  it('produces exact Quick demo benchmark counts using existing rankBundles and computeCascade', () => {
    // 1. Sim swap + Strong 2FA Everywhere -> 10 to 3
    const simBundles = rankBundles(quickGraph, { type: 'sim_swap' }, []);
    const strong2fa = simBundles.find((b) => b.id === 'strong_2fa_everywhere')!;
    const sepEmail = simBundles.find((b) => b.id === 'separate_email_everywhere')!;
    expect(computeCascade(quickGraph, { type: 'sim_swap' }, new Set()).blastRadius.accountsFallen).toBe(10);
    const afterStrong = computeCascade(quickGraph, { type: 'sim_swap' }, new Set(strong2fa.protections));
    expect(afterStrong.blastRadius.accountsFallen).toBe(3);

    // Zero-impact second pick stays at 3
    const afterZero = computeCascade(
      quickGraph,
      { type: 'sim_swap' },
      new Set([...strong2fa.protections, ...sepEmail.protections])
    );
    expect(afterZero.blastRadius.accountsFallen).toBe(3);

    // 2. Stolen phone + Phone Theft Basics -> 10 to 0
    const stolenBundles = rankBundles(quickGraph, { type: 'phone_stolen' }, []);
    const theftBasics = stolenBundles.find((b) => b.id === 'phone_theft_basics')!;
    expect(computeCascade(quickGraph, { type: 'phone_stolen' }, new Set()).blastRadius.accountsFallen).toBe(10);
    expect(computeCascade(quickGraph, { type: 'phone_stolen' }, new Set(theftBasics.protections)).blastRadius.accountsFallen).toBe(0);
  });
});
