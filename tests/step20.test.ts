import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from '../src/App';
import { FixPanel } from '../src/components/FixPanel';
import { CascadeExplainActions } from '../src/components/CascadeExplainActions';
import { getShareCardTexts } from '../src/utils/shareCard';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph, getAllAvailableProtections } from '../src/engine/graph';
import { computeCascade, rankBundles, rankFixes } from '../src/engine/cascade';

const fullGraph = servicesData as ServiceGraphData;

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

function assertNoDisallowedVerified(text: string) {
  const cleaned = text.replace(/\b(unverified|not verified)\b/gi, '');
  expect(cleaned).not.toMatch(/\bverified\b/i);
}

describe('Step 20: wording fixes and verified-word guard', () => {
  it('uses singular "Top 1 step that helps most" and plural "Top N steps that help most" and updated footer', () => {
    const one = getShareCardTexts({
      attackName: 'Leaked password',
      accountsFallen: 3,
      accountsTotal: 10,
      accountsTakeover: 3,
      accountsPartial: 0,
      topFixes: ['Unique password on Netflix'],
    });
    expect(one.stepsHeading).toBe('Top 1 step that helps most');
    expect(one.footerBrand).toBe('Domino · Digital safety coach');

    const two = getShareCardTexts({
      attackName: 'Stolen phone',
      accountsFallen: 10,
      accountsTotal: 10,
      accountsTakeover: 8,
      accountsPartial: 2,
      topFixes: ['Biometric screen lock', 'SIM card PIN'],
    });
    expect(two.stepsHeading).toBe('Top 2 steps that help most');
  });

  it('contains no disallowed "verified" in App, FixPanel, CascadeExplainActions, or ShareCard text', () => {
    assertNoDisallowedVerified(stripHtml(renderToStaticMarkup(React.createElement(App))));

    const sub = subsetGraph(fullGraph, ['primary_email', 'whatsapp', 'instagram', 'facebook', 'phonepe']);
    const attack = { type: 'sim_swap' as const };
    const bundles = rankBundles(sub, attack, new Set());
    const enabled = new Set(bundles[0]?.protections ?? []);
    const cascade = computeCascade(sub, attack, enabled);
    const fixes = rankFixes(sub, attack, enabled);

    const fixHtml = renderToStaticMarkup(
      React.createElement(FixPanel, {
        graph: sub,
        attack,
        cascade,
        bundles: rankBundles(sub, attack, enabled),
        rankedFixes: fixes,
        allProtections: getAllAvailableProtections(sub),
        enabledProtections: enabled,
        onToggleProtection: () => {},
        onApplyBundle: () => {},
        whatsappRecovery: 'other_or_none',
        onChangeWhatsappRecovery: () => {},
      })
    );
    expect(fixHtml).toContain("No more bundles in this model&#x27;s list reduce exposure for this scenario.");
    assertNoDisallowedVerified(stripHtml(fixHtml));

    const explainHtml = renderToStaticMarkup(
      React.createElement(CascadeExplainActions, {
        cascade,
        attack,
        aiMode: false,
        graph: sub,
        initialExplanation: { show: true, lang: 'en', text: 'Sample text', source: 'builtin' },
      })
    );
    expect(explainHtml).toContain('Offline template');
    assertNoDisallowedVerified(stripHtml(explainHtml));

    const share = getShareCardTexts({
      attackName: 'Sim swap fraud',
      accountsFallen: cascade.blastRadius.accountsFallen,
      accountsTotal: cascade.blastRadius.accountsTotal,
      accountsTakeover: cascade.blastRadius.accountsTakeover,
      accountsPartial: cascade.blastRadius.accountsPartial,
      topFixes: [],
    });
    assertNoDisallowedVerified(Object.values(share).flat().join(' '));
  });
});
