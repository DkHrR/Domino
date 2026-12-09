import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'fs';
import path from 'path';
import { AI_PRIVACY_SENTENCE } from '../src/utils/aiClient';
import { Header } from '../src/components/Header';
import { FixPanel } from '../src/components/FixPanel';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph, getAllAvailableProtections } from '../src/engine/graph';
import { computeCascade, rankBundles, rankFixes } from '../src/engine/cascade';

const fullGraph = servicesData as ServiceGraphData;

describe('Step 16b: privacy sentence consistency and updated bundle subtitle', () => {
  it('uses the identical AI_PRIVACY_SENTENCE across Header Details, App (AI-on bar & footer), README.md, and step12 test without repeating it in the active top notice', () => {
    const activeHeaderHtml = renderToStaticMarkup(
      React.createElement(Header, {
        selectedCount: 9,
        selectedIds: ['whatsapp', 'instagram', 'facebook'],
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
    expect(activeHeaderHtml).toContain('AI mode active');
    expect(activeHeaderHtml).not.toContain(AI_PRIVACY_SENTENCE);
    expect(activeHeaderHtml).not.toContain('No personal data or passwords are ever shared.');

    const headerSource = fs.readFileSync(path.resolve('src/components/Header.tsx'), 'utf8');
    expect(headerSource).toContain('data-ai-details="true"');
    expect(headerSource).toContain(
      '{AI_PRIVACY_SENTENCE}'
    );
    expect(headerSource).not.toContain('No personal data or passwords are ever shared.');

    const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    expect(appSource).toContain('data-ai-privacy-bar="true"');
    // Import + AI-on bar + footer all reference AI_PRIVACY_SENTENCE
    expect(appSource.split('AI_PRIVACY_SENTENCE').length - 1).toBeGreaterThanOrEqual(3);

    const readme = fs.readFileSync(path.resolve('README.md'), 'utf8');
    expect(readme).toContain(AI_PRIVACY_SENTENCE);

    const step12Test = fs.readFileSync(path.resolve('tests/step12.test.ts'), 'utf8');
    expect(step12Test).toContain(AI_PRIVACY_SENTENCE);
  });

  it('renders "Ranked by fewer accounts exposed in this model" on Quick protection bundles', () => {
    const sub = subsetGraph(fullGraph, ['whatsapp', 'instagram', 'facebook', 'phonepe', 'google_pay']);
    const attack = { type: 'sim_swap' as const };
    const cascade = computeCascade(sub, attack, new Set());
    const bundles = rankBundles(sub, attack, new Set());
    const fixes = rankFixes(sub, attack, new Set());
    const allProt = getAllAvailableProtections(sub);

    const html = renderToStaticMarkup(
      React.createElement(FixPanel, {
        graph: sub,
        attack,
        cascade,
        bundles,
        rankedFixes: fixes,
        allProtections: allProt,
        enabledProtections: new Set<string>(),
        onToggleProtection: () => {},
        onApplyBundle: () => {},
        whatsappRecovery: 'not_sure' as const,
        onChangeWhatsappRecovery: () => {},
      })
    );
    expect(html).toContain('Ranked by fewer accounts exposed in this model');
    expect(html).not.toContain('Ranked by accounts saved');
  });
});
