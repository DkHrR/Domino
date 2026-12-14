import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import { AttackConfig, AttackType, ServiceGraphData } from '../src/types/graph';
import { computeCascade, rankBundles } from '../src/engine/cascade';
import { DEFAULT_PROFILE_SETTINGS, applyProfileToGraph } from '../src/engine/profileGraph';
import { subsetGraph } from '../src/engine/graph';
import { buildDefaultPasswordLeakedConfig } from '../src/components/AttackBar';
import { DefendTheChainGame, QUICK_DEMO_PRESET_IDS } from '../src/components/DefendTheChainGame';
import { computeBestGameMoves } from '../src/utils/gameBestMoves';

describe('Defend the chain best-moves calculation and simulator isolation', () => {
  const baseGraph = servicesData as ServiceGraphData;
  const quickGraph = subsetGraph(
    applyProfileToGraph(baseGraph, QUICK_DEMO_PRESET_IDS, DEFAULT_PROFILE_SETTINGS),
    QUICK_DEMO_PRESET_IDS
  );

  const buildAttack = (type: AttackType): AttackConfig =>
    type === 'password_leaked'
      ? buildDefaultPasswordLeakedConfig(quickGraph.nodes)
      : { type };

  it('computes optimal <=3 move outcomes via computeCascade across all 4 Quick demo attacks', () => {
    const attacks: AttackType[] = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];
    const observedY: Record<string, number> = {};

    for (const atkType of attacks) {
      const attack = buildAttack(atkType);
      const bundles = rankBundles(quickGraph, attack, []);
      const result = computeBestGameMoves(quickGraph, attack, bundles, 3);
      observedY[atkType] = result.bestExposedCount;

      expect(result.bestMoves.length).toBeGreaterThanOrEqual(1);
      expect(result.bestMoves.length).toBeLessThanOrEqual(3);
      expect(result.bestExposedCount).toBeLessThanOrEqual(result.baselineExposedCount);

      // Verify no <=3-bundle combination produces fewer exposed accounts
      let minBrute = result.baselineExposedCount;
      for (let i = 0; i < bundles.length; i++) {
        const s1 = new Set(bundles[i].protections);
        minBrute = Math.min(minBrute, computeCascade(quickGraph, attack, s1).blastRadius.accountsFallen);
        for (let j = i + 1; j < bundles.length; j++) {
          const s2 = new Set([...s1, ...bundles[j].protections]);
          minBrute = Math.min(minBrute, computeCascade(quickGraph, attack, s2).blastRadius.accountsFallen);
          for (let k = j + 1; k < bundles.length; k++) {
            const s3 = new Set([...s2, ...bundles[k].protections]);
            minBrute = Math.min(minBrute, computeCascade(quickGraph, attack, s3).blastRadius.accountsFallen);
          }
        }
      }
      expect(result.bestExposedCount).toBe(minBrute);
    }

    console.log('[GAME BEST MOVES Y]', JSON.stringify(observedY));
  });

  it('keeps game moves isolated from Simulator protections and obeys wording/copy rules', () => {
    const openingHtml = renderToStaticMarkup(
      React.createElement(DefendTheChainGame, {
        baseGraph,
        onExitGame: () => {},
      })
    );

    expect(openingHtml).toContain('Practice round · 10 accounts');
    expect(openingHtml).toContain('Ten accounts. Three moves. How many can you keep standing?');
    expect(openingHtml).toContain('Pick what goes wrong, then choose up to three fixes.');
    expect(openingHtml).toContain('data-game-tile="primary_email"');
    expect(openingHtml).toContain('data-game-tile="whatsapp"');
    expect(openingHtml).toContain('data-game-tile="instagram"');

    // App.tsx passes only baseGraph and onExitGame — never simulator protections or setters
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const gameJsxMatch = appSrc.match(/<DefendTheChainGame[\s\S]*?\/>/);
    expect(gameJsxMatch).not.toBeNull();
    expect(gameJsxMatch![0]).not.toContain('enabledProtections');
    expect(gameJsxMatch![0]).not.toContain('setEnabledProtections');

    const gameSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DefendTheChainGame.tsx'),
      'utf8'
    );
    const bestSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/utils/gameBestMoves.ts'),
      'utf8'
    );
    const visibleText = openingHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    for (const banned of ['safe', 'protected', 'hacked', '100%']) {
      expect(visibleText).not.toContain(banned);
    }
    expect(gameSrc).not.toMatch(/\bfetch\s*\(/);
    expect(bestSrc).not.toMatch(/\bfetch\s*\(/);
  });
});
