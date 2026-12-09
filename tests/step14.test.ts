import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { rankFixes } from '../src/engine/cascade';
import { CascadeResult } from '../src/types/engine';
import { GraphCanvas } from '../src/components/GraphCanvas';
import { CascadeHeader } from '../src/components/CascadeHeader';
import { FixPanel } from '../src/components/FixPanel';
import { Header } from '../src/components/Header';

const fullGraph = servicesData as ServiceGraphData;
const teacherGraph = subsetGraph(fullGraph, [
  'whatsapp',
  'instagram',
  'phonepe',
  'google_pay',
  'digilocker',
  'amazon',
  'google_classroom',
  'google_meet',
  'zoom',
]);

function makeNeutralCascade(graph: ServiceGraphData): CascadeResult {
  const total = graph.nodes.length;
  return {
    waves: [],
    fallen: [],
    exposed: [],
    partial: [],
    openRootPaths: [],
    trace: [],
    blastRadius: {
      fallen: 0,
      exposed: 0,
      takeover: 0,
      partial: 0,
      accountsFallen: 0,
      accountsTotal: Math.max(0, total - 1),
      accountsTakeover: 0,
      accountsPartial: 0,
      total,
    },
    financialExposure: {
      atRiskFinancialAccounts: [],
      isHighRisk: false,
      mitigatedByUpiLimit: false,
    },
  };
}

describe('Step 14: Neutral state, General-audience labels, and Collapsed AI banner', () => {
  it('1. neutral state shows "Not tested yet", hides counts chips and Quick protection bundles', () => {
    const neutralCascade = makeNeutralCascade(teacherGraph);
    const graphHtml = renderToStaticMarkup(
      React.createElement(GraphCanvas, {
        graph: teacherGraph,
        cascade: neutralCascade,
        attack: null,
        enabledProtections: new Set<string>(),
        animationKey: 0,
      })
    );
    expect(graphHtml).toContain('Not tested yet');
    expect(graphHtml).not.toContain('aria-label="WhatsApp: Not reached"');

    const chHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade: neutralCascade,
        attack: null,
        enabledProtections: new Set<string>(),
        aiMode: false,
        graph: teacherGraph,
      })
    );
    expect(chHtml).toContain('Choose something above to see how far it could spread.');
    expect(chHtml).not.toContain('PIN is the last barrier');

    const ranked = rankFixes(teacherGraph, { type: 'sim_swap' }, []);
    const fixNeutralHtml = renderToStaticMarkup(
      React.createElement(FixPanel, {
        graph: teacherGraph,
        cascade: neutralCascade,
        attack: null,
        rankedFixes: ranked,
        bundles: [],
        allProtections: [],
        enabledProtections: new Set<string>(),
        onToggleProtection: () => {},
        onApplyBundle: () => {},
        whatsappRecovery: 'other_or_none',
        onChangeWhatsappRecovery: () => {},
      })
    );
    expect(fixNeutralHtml).not.toContain('Quick protection bundles');
  });

  it('2. uses general-audience tagline, graph labels, and "Your phone number (SIM)"', () => {
    const headerHtml = renderToStaticMarkup(
      React.createElement(Header, {
        selectedCount: 9,
        selectedIds: ['whatsapp'],
        totalAvailable: 30,
        activeView: 'simulation',
        onViewChange: () => {},
        onOpenEmergency: () => {},
        aiMode: false,
        onToggleAiMode: () => {},
        showAiNotice: false,
        onDismissAiNotice: () => {},
      })
    );
    expect(headerHtml).toContain('See how one weak link can reach your other accounts.');
    expect(headerHtml).not.toContain('cyber-safety tool for teachers');

    const neutralCascade = makeNeutralCascade(teacherGraph);
    const graphHtml = renderToStaticMarkup(
      React.createElement(GraphCanvas, {
        graph: teacherGraph,
        cascade: neutralCascade,
        attack: null,
        enabledProtections: new Set<string>(),
        animationKey: 0,
      })
    );
    expect(graphHtml).toContain('How it spreads');
    expect(graphHtml).toContain('What your accounts depend on');
    expect(graphHtml).toContain('Reset with your phone or email');
    expect(graphHtml).toContain('Reset through another app');

    const simNode = fullGraph.nodes.find((n) => n.id === 'phone_number');
    expect(simNode?.name).toBe('Your phone number (SIM)');
  });
});
