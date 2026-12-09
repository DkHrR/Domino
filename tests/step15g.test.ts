import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { AttackConfig, AttackType, ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade, rankFixes } from '../src/engine/cascade';
import { buildPlainResult, generateAttackSpecificExplanation } from '../src/engine/explainerTemplates';
import { buildDefaultPasswordLeakedConfig } from '../src/components/AttackBar';
import { PlainResultBlock } from '../src/components/PlainResultBlock';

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

const ATTACKS: AttackType[] = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];

describe('Step 15g: In plain words result block', () => {
  it('1. matches buildPlainResult and explainer count/steps sentences across Quick demo and Teacher x 4 attacks', () => {
    for (const [name, ids, poss] of [
      ['Quick demo', QUICK_DEMO_IDS, 'these'],
      ['Teacher', TEACHER_IDS, 'your'],
    ] as const) {
      const g = subsetGraph(fullGraph, [...ids]);
      const sel = g.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email');

      for (const atk of ATTACKS) {
        const cfg: AttackConfig =
          atk === 'password_leaked' ? buildDefaultPasswordLeakedConfig(sel) : { type: atk };
        const cascade = computeCascade(g, cfg, []);
        const ranked = rankFixes(g, cfg, []);
        const exposedNames = cascade.fallen
          .filter((id) => id !== 'phone_number')
          .map((id) => g.nodes.find((n) => n.id === id)?.name || id);
        const topFixes = ranked.greedySequence.slice(0, 3);
        const leakedNode = cfg.targetServiceId
          ? g.nodes.find((n) => n.id === cfg.targetServiceId)
          : undefined;

        const plain = buildPlainResult({
          attackType: atk,
          accountsFallen: cascade.blastRadius.accountsFallen,
          accountsTotal: cascade.blastRadius.accountsTotal,
          exposedAppNames: exposedNames,
          topFixNames: topFixes,
          accountPossessive: poss,
          leakedAppName: leakedNode?.name ?? 'this app',
          reusedCount: cfg.reusedOn?.length ?? 0,
        });

        const fullExplainer = generateAttackSpecificExplanation({
          attackType: atk,
          accountsFallen: cascade.blastRadius.accountsFallen,
          accountsTotal: cascade.blastRadius.accountsTotal,
          accountsPartial: cascade.blastRadius.accountsPartial,
          exposedAppNames: exposedNames,
          topFixNames: topFixes,
          language: 'en',
          accountPossessive: poss,
        });

        expect(fullExplainer).toContain(plain.countSentence);
        expect(fullExplainer).toContain(plain.stepsSentence);

        const html = renderToStaticMarkup(
          React.createElement(PlainResultBlock, {
            result: plain,
            onOpenEmergency: () => {},
          })
        );
        expect(html).toContain('In plain words');
        expect(html).toContain(plain.attackerLine);
        expect(html).toContain(plain.countSentence);
        expect(html).toContain(plain.stepsSentence);
        expect(html).toContain('Open emergency card');
        expect(html).toContain(plain.honestyLine);

        const joined = `${plain.attackerLine} ${plain.countSentence} ${plain.stepsSentence} ${plain.honestyLine}`;
        expect(joined).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
        expect(joined).not.toContain('.,');
        expect(joined).not.toContain(' .');
        expect(joined.toLowerCase()).not.toMatch(/\b(hacked|safe|safer|protected|saves|ensures)\b/);
        expect(joined).not.toContain('100%');
        expect(name.length).toBeGreaterThan(0);
      }
    }
  });

  it('2. handles N=0 and N=1 password_leaked attackerLine phrasing', () => {
    const r0 = buildPlainResult({
      attackType: 'password_leaked',
      accountsFallen: 1,
      accountsTotal: 10,
      exposedAppNames: ['Facebook'],
      topFixNames: [],
      leakedAppName: 'Facebook',
      reusedCount: 0,
    });
    expect(r0.attackerLine).toBe(
      'In this model, your Facebook password leaks. It was not reused on the other selected apps.'
    );

    const r1 = buildPlainResult({
      attackType: 'password_leaked',
      accountsFallen: 2,
      accountsTotal: 10,
      exposedAppNames: ['Facebook', 'Instagram'],
      topFixNames: [],
      leakedAppName: 'Facebook',
      reusedCount: 1,
    });
    expect(r1.attackerLine).toBe(
      'In this model, your Facebook password leaks, and the same password was also used on 1 other app.'
    );
  });
});
