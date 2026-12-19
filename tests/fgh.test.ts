import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { getAllAvailableProtections, subsetGraph } from '../src/engine/graph';
import { computeCascade, makeEmergencyOrder, rankBundles, rankFixes } from '../src/engine/cascade';
import { applyProfileToGraph } from '../src/engine/profileGraph';
import { FixPanel } from '../src/components/FixPanel';
import { GraphCanvas } from '../src/components/GraphCanvas';

const fullGraph = servicesData as ServiceGraphData;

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

const EXPECTED_WHATSAPP_EMERGENCY =
  "Register WhatsApp again on your own phone with your number; this signs out whoever else is using it. Check the app's linked devices for any you do not recognise. Turn on two-step verification and, if you add a recovery email, use one that is not your main email. If WhatsApp asks for a PIN you did not set, someone else may have turned on two-step verification; follow the help shown in the app.";

describe('F, G, H: WhatsApp UI Clarity, Emergency Copy, and Banned-Phrase Scan Coverage', () => {
  it('F1 & F2: shows separate-recovery confirmation when separate_recovery_email:whatsapp is ON and shows dependency note when strong_2fa:whatsapp is OFF', () => {
    const waMainGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        schoolGoogleMode: 'personal_gmail',
        schoolRecovery: 'admin_only',
        whatsappRecovery: 'main_email',
      }),
      TEACHER_IDS
    );
    const attack = { type: 'sim_swap' as const };
    const allProts = getAllAvailableProtections(waMainGraph);

    // State 1: two-step OFF + main_email -> shows "This only matters if two-step verification is on." under Separate recovery email
    const protsOff = new Set<string>();
    const htmlOff = renderToStaticMarkup(
      React.createElement(FixPanel, {
        graph: waMainGraph,
        attack,
        cascade: computeCascade(waMainGraph, attack, protsOff),
        bundles: rankBundles(waMainGraph, attack, Array.from(protsOff)),
        rankedFixes: rankFixes(waMainGraph, attack, Array.from(protsOff)),
        allProtections: allProts,
        enabledProtections: protsOff,
        onToggleProtection: () => {},
        onApplyBundle: () => {},
        whatsappRecovery: 'main_email',
        onChangeWhatsappRecovery: () => {},
        defaultShowDetailed: true,
        showAdvancedSettings: true,
      })
    );
    expect(htmlOff).toContain('This only matters if two-step verification is on.');
    expect(htmlOff).not.toContain('data-whatsapp-recovery-question="true"');

    // State 2: two-step ON + main_email + separate_recovery_email:whatsapp ON -> hides question, shows one 14px+ line
    const protsBothOn = new Set<string>(['strong_2fa:whatsapp', 'separate_recovery_email:whatsapp']);
    const htmlBothOn = renderToStaticMarkup(
      React.createElement(FixPanel, {
        graph: waMainGraph,
        attack,
        cascade: computeCascade(waMainGraph, attack, protsBothOn),
        bundles: rankBundles(waMainGraph, attack, Array.from(protsBothOn)),
        rankedFixes: rankFixes(waMainGraph, attack, Array.from(protsBothOn)),
        allProtections: allProts,
        enabledProtections: protsBothOn,
        onToggleProtection: () => {},
        onApplyBundle: () => {},
        whatsappRecovery: 'main_email',
        onChangeWhatsappRecovery: () => {},
        defaultShowDetailed: true,
        showAdvancedSettings: true,
      })
    );
    expect(htmlBothOn).not.toContain('data-whatsapp-recovery-question="true"');
    expect(htmlBothOn).toContain('Recovery email: a separate one (you turned this on).');
    expect(htmlBothOn).not.toContain('This only matters if two-step verification is on.');
  });

  it('G1 & G2: uses exact updated WhatsApp emergency text for sim_swap and phone_stolen with no menu paths or email-ends-sessions claim', () => {
    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);

    console.log('\n=== ITEM G2: WhatsApp Emergency Step Text ===');
    for (const atk of ['sim_swap', 'phone_stolen'] as const) {
      const order = makeEmergencyOrder(teacherGraph, { type: atk });
      const waStep = order.find((s) => s.targetId === 'whatsapp');
      expect(waStep).toBeDefined();
      console.log(`${atk}: Step ${waStep!.step} [${waStep!.kind}] ${waStep!.name}: ${waStep!.instruction}`);
      expect(waStep!.instruction).toBe(EXPECTED_WHATSAPP_EMERGENCY);
      expect(waStep!.instruction.toLowerCase()).not.toContain('terminate rogue sessions');
      expect(waStep!.instruction).not.toContain('>');
    }
  });

  it('H1: GraphCanvas aria-label for not-reached WhatsApp node omits "Safer" and passes A5 attribute scan', () => {
    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);
    const attack = { type: 'email_hacked' as const };
    const cascade = computeCascade(teacherGraph, attack, []);

    const html = renderToStaticMarkup(
      React.createElement(GraphCanvas, {
        graph: teacherGraph,
        cascade,
        attack,
        enabledProtections: new Set<string>(),
        animationKey: 1,
      })
    );

    expect(html).toContain('aria-label="WhatsApp: Not reached"');
    expect(html).not.toContain('WhatsApp: Safer');

    const ariaMatches = Array.from(html.matchAll(/aria-label="([^"]*)"/g)).map((m) => m[1]);
    const titleMatches = Array.from(html.matchAll(/title="([^"]*)"/g)).map((m) => m[1]);
    const altMatches = Array.from(html.matchAll(/alt="([^"]*)"/g)).map((m) => m[1]);
    const bannedInAttrs = ['100%', 'completely safe', 'totally safe', 'hacked', 'hacker', 'hacking', 'hack', 'safer'];

    for (const val of [...ariaMatches, ...titleMatches, ...altMatches]) {
      const lower = val.toLowerCase();
      for (const phrase of bannedInAttrs) {
        expect(lower, `Found "${phrase}" in "${val}"`).not.toContain(phrase);
      }
    }
  });
});
