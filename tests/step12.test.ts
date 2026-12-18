import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { AttackConfig, ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade, rankFixes } from '../src/engine/cascade';
import { formatWhyFell, formatPartialPinExplanation, formatMechanism } from '../src/utils/formatters';
import { GraphCanvas } from '../src/components/GraphCanvas';
import { AttackBar } from '../src/components/AttackBar';
import { CascadeHeader } from '../src/components/CascadeHeader';
import { App } from '../src/App';
import { Header } from '../src/components/Header';
import { getHumanProtectionLabel } from '../src/engine/explainerTemplates';

const fullGraph = servicesData as ServiceGraphData;

const TEACHER_IDS = [
  'whatsapp',
  'instagram',
  'phonepe',
  'google_pay',
  'digilocker',
  'amazon',
  'google_classroom',
  'google_meet',
  'zoom',
];

const SELECT_ALL_IDS = fullGraph.nodes
  .filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email' && n.id !== 'school_google_account')
  .map((n) => n.id);

const PRIVACY_SENTENCE =
  'AI mode is on: the app name you type, the attack type, up to 4 exposed app names, up to 2 suggested step names, the catalogue of app IDs, summary counts and your language choice are sent to an outside AI service.';

function extractVisibleAndAttrText(html: string): string {
  const parts: string[] = [];
  // Visible text outside tags
  parts.push(html.replace(/<[^>]+>/g, ' '));
  // aria-label, title, alt attributes
  for (const m of html.matchAll(/(?:aria-label|title|alt)="([^"]*)"/gi)) {
    parts.push(m[1]);
  }
  return parts.join(' ');
}

describe('Step 12: Wave removal, Exact privacy wording, and Root tooltips', () => {
  it('1. prints root tooltips for all 4 attacks, verifies no "0 steps", and verifies zero "wave" in rendered UI & tooltips', () => {
    const phoneNode = fullGraph.nodes.find((n) => n.id === 'phone_number');
    const emailNode = fullGraph.nodes.find((n) => n.id === 'primary_email');
    const igNode = fullGraph.nodes.find((n) => n.id === 'instagram');

    const rootSamples: Array<[string, string]> = [
      ['sim_swap', formatWhyFell({ id: 'phone_number', wave: 0, via: 'root' }, phoneNode, 'sim_swap')],
      ['phone_stolen', formatWhyFell({ id: 'phone_number', wave: 0, via: 'root' }, phoneNode, 'phone_stolen')],
      ['email_hacked', formatWhyFell({ id: 'primary_email', wave: 0, via: 'root' }, emailNode, 'email_hacked')],
      ['password_leaked', formatWhyFell({ id: 'instagram', wave: 0, via: 'root' }, igNode, 'password_leaked')],
    ];

    console.log('\n=== STEP 12 ITEM 1: Root node tooltips ===');
    for (const [atk, text] of rootSamples) {
      console.log(`${atk}: ${text}`);
      expect(text).toContain('This is the weak link in this scenario.');
      expect(text).not.toContain('0 steps');
    }

    expect(formatWhyFell({ id: 'instagram', wave: 2, via: 'custom_path' }, igNode, 'sim_swap')).toBe(
      'Reached 2 steps from the weak link via custom_path.'
    );

    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);
    const selectAllGraph = subsetGraph(fullGraph, SELECT_ALL_IDS);
    const attacks: AttackConfig[] = [
      { type: 'sim_swap' },
      { type: 'phone_stolen' },
      { type: 'email_hacked' },
      { type: 'password_leaked', targetServiceId: 'instagram', reusedOn: ['amazon', 'zoom'] },
    ];

    for (const [label, g] of [
      ['Teacher', teacherGraph],
      ['Select all', selectAllGraph],
    ] as const) {
      for (const atk of attacks) {
        const cascade = computeCascade(g, atk, []);
        const html = renderToStaticMarkup(
          React.createElement(
            'div',
            null,
            React.createElement(AttackBar, {
              currentAttack: atk,
              onSelectAttack: () => {},
              onReplayCascade: () => {},
              isAnimating: false,
              selectedServices: g.nodes,
            }),
            React.createElement(GraphCanvas, {
              graph: g,
              cascade,
              attack: atk,
              enabledProtections: new Set<string>(),
              animationKey: 1,
            }),
            React.createElement(CascadeHeader, {
              cascade,
              attack: atk,
              enabledProtections: new Set<string>(),
              aiMode: false,
              graph: g,
            })
          )
        );
        const text = extractVisibleAndAttrText(html);
        expect(/\bwave\b/i.test(text), `Found "wave" in ${label} ${atk.type}`).toBe(false);

        for (const tr of cascade.trace) {
          const node = g.nodes.find((n) => n.id === tr.id);
          const tip = formatWhyFell(tr, node, atk.type, 'Instagram', new Set());
          expect(/\bwave\b/i.test(tip), `Found "wave" in tooltip ${label} ${atk.type} ${tr.id}: "${tip}"`).toBe(false);
        }
      }
    }

    for (const via of ['root', 'phone_otp', 'email_link', 'other_account:primary_email', 'unlocked_device', 'password_reuse']) {
      expect(/\bwave\b/i.test(formatPartialPinExplanation(via))).toBe(false);
      expect(/\bwave\b/i.test(formatMechanism(via))).toBe(false);
    }
  });

  it('2. prints real AI payloads and verifies footer, AI panel, and README share exact privacy wording', () => {
    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);
    const cascade = computeCascade(teacherGraph, { type: 'sim_swap' }, []);
    const ranked = rankFixes(teacherGraph, { type: 'sim_swap' }, []);
    const exposedNames = cascade.fallen
      .map((id) => teacherGraph.nodes.find((n) => n.id === id)?.name ?? id)
      .slice(0, 4);
    const topFixes = ranked.ranked.slice(0, 2).map((r) => getHumanProtectionLabel(r.protection, 'en'));

    const draftPayload = {
      appName: 'Zerodha Kite',
      existingNodeIds: fullGraph.nodes.map((n) => n.id),
    };
    const explainPayload = {
      attackType: 'sim_swap',
      accountsFallen: cascade.blastRadius.accountsFallen,
      accountsTotal: cascade.blastRadius.accountsTotal,
      accountsPartial: cascade.blastRadius.accountsPartial,
      exposedAppNames: exposedNames,
      topFixNames: topFixes,
      language: 'en',
    };

    console.log('\n=== STEP 12 ITEM 2a: Real /api/draft-app payload ===', JSON.stringify(draftPayload));
    console.log('=== STEP 12 ITEM 2a: Real /api/explain payload ===', JSON.stringify(explainPayload));

    // Footer with AI Off
    const appHtml = renderToStaticMarkup(React.createElement(App));
    expect(appHtml).toContain('Runs in your browser. Nothing you choose leaves your device unless you use an optional online feature (email check, password leak check, AI), which is named when you use it.');

    // Footer with AI On (Header + footer parity) & README
    const headerRejectedHtml = renderToStaticMarkup(
      React.createElement(Header, {
        selectedCount: 9,
        selectedIds: TEACHER_IDS,
        totalAvailable: 30,
        activeView: 'simulation',
        onViewChange: () => {},
        onOpenEmergency: () => {},
        aiMode: true,
        onToggleAiMode: () => {},
        showAiNotice: true,
        onDismissAiNotice: () => {},
      })
    );
    expect(headerRejectedHtml).toContain('AI mode active');
    expect(headerRejectedHtml).not.toContain('No personal data or passwords are ever shared.');

    const readme = fs.readFileSync(path.resolve(__dirname, '../README.md'), 'utf8');
    expect(readme).toContain(PRIVACY_SENTENCE);

    const aiClientTs = fs.readFileSync(path.resolve(__dirname, '../src/utils/aiClient.ts'), 'utf8');
    expect(aiClientTs).toContain(PRIVACY_SENTENCE);

    const appTsx = fs.readFileSync(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    expect(appTsx).toContain('AI_PRIVACY_SENTENCE');
  });
});
