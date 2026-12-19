import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import {
  AttackType,
  ProfileSettings,
  ServiceGraphData,
} from '../src/types/graph';
import { getAllAvailableProtections, subsetGraph } from '../src/engine/graph';
import {
  computeCascade,
  makeEmergencyOrder,
  rankBundles,
  rankFixes,
} from '../src/engine/cascade';
import {
  applyProfileToGraph,
  DEFAULT_PROFILE_SETTINGS,
} from '../src/engine/profileGraph';
import {
  generateAttackSpecificExplanation,
  getHumanProtectionLabel,
  SupportedLanguage,
} from '../src/engine/explainerTemplates';
import {
  formatMechanism,
  formatPartialPinExplanation,
  formatWhyFell,
} from '../src/utils/formatters';
import { getShareCardTexts } from '../src/utils/shareCard';
import { AppPicker } from '../src/components/AppPicker';
import { AttackBar } from '../src/components/AttackBar';
import { CascadeHeader } from '../src/components/CascadeHeader';
import { FixPanel } from '../src/components/FixPanel';
import { GraphCanvas } from '../src/components/GraphCanvas';
import { Header } from '../src/components/Header';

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

const ALLOW_LIST = [
  'this does not mean your accounts are safe',
  'इसका मतलब यह नहीं है कि आपके खाते सुरक्षित हैं।',
  'याचा अर्थ तुमची खाती सुरक्षित आहेत असा होत नाही.',
];

function stripAllowed(text: string): string {
  let out = text.toLowerCase();
  for (const allowed of ALLOW_LIST) {
    out = out.split(allowed).join(' ');
  }
  return out;
}

const BANNED_EN_PHRASES = [
  'hacked',
  '100%',
  'completely safe',
  'totally safe',
  'you are safe',
  "you're safe",
  'accounts remain protected',
  'accounts are protected',
  'protected accounts',
];

describe('Step 10a: Honesty UI, Two-Step Labels, G3, and A5 Banned-Phrase Scan', () => {
  it('A1-A4: renders About these numbers, AppPicker note, AttackBar model result, zero-exposed copy, and phone_stolen previews note', () => {
    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);
    const allProts = getAllAvailableProtections(teacherGraph);

    const pickerHtml = renderToStaticMarkup(
      React.createElement(AppPicker, {
        allNodes: fullGraph.nodes,
        selectedIds: TEACHER_IDS,
        onToggleService: () => {},
        onApplyPreset: () => {},
        onProceedToSim: () => {},
        onAddCustomApp: () => {},
        aiMode: false,
        profile: DEFAULT_PROFILE_SETTINGS,
        onChangeProfile: () => {},
      })
    );
    expect(pickerHtml).toContain('A teaching model. It never looks at your real accounts.');

    const attackBarHtml = renderToStaticMarkup(
      React.createElement(AttackBar, {
        currentAttack: { type: 'sim_swap' },
        selectedServices: teacherGraph.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email'),
        onSelectAttack: () => {},
        onReplayCascade: () => {},
        isAnimating: false,
      })
    );
    expect(attackBarHtml).toContain('Model result');

    // phone_stolen with 0 exposed
    const zeroProts = new Set(['device_biometric_lock', 'sim_pin']);
    const zeroCascade = computeCascade(teacherGraph, { type: 'phone_stolen' }, zeroProts);
    const zeroHeaderHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade: zeroCascade,
        attack: { type: 'phone_stolen' },
        enabledProtections: zeroProts,
        aiMode: false,
        graph: teacherGraph,
        topFixNames: [],
      })
    );
    expect(zeroHeaderHtml).toContain('About these numbers');
    expect(zeroHeaderHtml).toContain('No path found in this model');
    expect(zeroHeaderHtml).toContain('This does not mean these accounts are safe.');
    expect(zeroHeaderHtml).toContain('Not reached');
    expect(zeroHeaderHtml).toContain(
      'Not modelled: if message previews are on, codes can appear on a locked screen. Turn previews off.'
    );
    expect(zeroHeaderHtml).not.toContain('Safer');

    const shareTexts = getShareCardTexts({
      attackName: 'Stolen phone',
      accountsFallen: 0,
      accountsTotal: 10,
      accountsTakeover: 0,
      accountsPartial: 0,
      topFixes: allProts.slice(0, 2).map((p) => p.label),
    });
    expect(shareTexts.title).toBe('Domino: model result');
    expect(shareTexts.reachLabel).toBe('Reach in this model');
    expect(shareTexts.notReachedLabel).toBe('Not reached');
    expect(shareTexts.headlineNumber).toBe('No path found');
    expect(shareTexts.headlineSub).toContain('This does not mean your accounts are safe');
  });

  it('E1 & E2: uses updated strong_2fa labels in FixPanel, explainer templates (en/hi/mr), and graph meta description', () => {
    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);
    const allProts = getAllAvailableProtections(teacherGraph);

    const emailMeta = allProts.find((p) => p.id === 'strong_2fa:primary_email');
    expect(emailMeta?.description).not.toContain('cloud/two-step PIN');

    const html = renderToStaticMarkup(
      React.createElement(FixPanel, {
        graph: teacherGraph,
        attack: { type: 'sim_swap' },
        cascade: computeCascade(teacherGraph, { type: 'sim_swap' }, []),
        bundles: rankBundles(teacherGraph, { type: 'sim_swap' }, []),
        rankedFixes: rankFixes(teacherGraph, { type: 'sim_swap' }, []),
        allProtections: allProts,
        enabledProtections: new Set<string>(),
        onToggleProtection: () => {},
        onApplyBundle: () => {},
        whatsappRecovery: 'other_or_none',
        onChangeWhatsappRecovery: () => {},
        defaultShowDetailed: true,
        showAdvancedSettings: true,
      })
    );

    expect(html).toContain('Passkey, authenticator app or phone prompt');
    expect(html).toContain('Authenticator app or passkey');
    expect(html).toContain('Two-step verification PIN');
    expect(html).toContain(
      'A second step that is not a text-message code, if the app offers it (for example an authenticator app or a passkey)'
    );

    expect(getHumanProtectionLabel('strong_2fa:instagram', 'en')).toBe(
      'An extra sign-in step (not a text code) on Instagram'
    );
    expect(getHumanProtectionLabel('strong_2fa:whatsapp', 'en')).toBe(
      'Two-step verification PIN on WhatsApp'
    );
  });

  it('G3: prints WhatsApp emergency step for sim_swap with PIN-already-set guidance', () => {
    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);
    const order = makeEmergencyOrder(teacherGraph, { type: 'sim_swap' });
    const waStep = order.find((s) => s.targetId === 'whatsapp');
    expect(waStep).toBeDefined();
    console.log('\n=== STEP 10a G3: WhatsApp sim_swap emergency step ===');
    console.log(`Step ${waStep!.step} [${waStep!.kind}] ${waStep!.name}: ${waStep!.instruction}`);
    expect(waStep!.instruction).toContain(
      'If WhatsApp asks for a PIN you did not set, someone else may have turned on two-step verification; follow the help shown in the app.'
    );
  });

  it('A5: scans all UI strings, share card text, templates (en/hi/mr), aria/title/alt, and tooltip builders', () => {
    const teacherGraph = subsetGraph(fullGraph, TEACHER_IDS);
    const waProfileGraph = subsetGraph(
      applyProfileToGraph(fullGraph, TEACHER_IDS, {
        schoolGoogleMode: 'personal_gmail',
        schoolRecovery: 'admin_only',
        whatsappRecovery: 'main_email',
      } satisfies ProfileSettings),
      TEACHER_IDS
    );
    const allProts = getAllAvailableProtections(teacherGraph);

    // 1. UI HTML (Header, AppPicker, AttackBar, CascadeHeader, FixPanel, GraphCanvas)
    const uiBlocks = [
      renderToStaticMarkup(
        React.createElement(Header, {
          selectedCount: 9,
          selectedIds: TEACHER_IDS,
          totalAvailable: 30,
          activeView: 'simulation',
          onViewChange: () => {},
          onOpenEmergency: () => {},
          aiMode: false,
          onToggleAiMode: () => {},
          showAiNotice: false,
          onDismissAiNotice: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(AppPicker, {
          allNodes: fullGraph.nodes,
          selectedIds: TEACHER_IDS,
          onToggleService: () => {},
          onApplyPreset: () => {},
          onProceedToSim: () => {},
          onAddCustomApp: () => {},
          aiMode: false,
          profile: DEFAULT_PROFILE_SETTINGS,
          onChangeProfile: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(AttackBar, {
          currentAttack: { type: 'sim_swap' },
          selectedServices: teacherGraph.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email'),
          onSelectAttack: () => {},
          onReplayCascade: () => {},
          isAnimating: false,
        })
      ),
      renderToStaticMarkup(
        React.createElement(CascadeHeader, {
          cascade: computeCascade(teacherGraph, { type: 'phone_stolen' }, []),
          attack: { type: 'phone_stolen' },
          enabledProtections: new Set<string>(),
          aiMode: false,
          graph: teacherGraph,
          topFixNames: ['strong_2fa:primary_email'],
        })
      ),
      renderToStaticMarkup(
        React.createElement(FixPanel, {
          graph: teacherGraph,
          attack: { type: 'sim_swap' },
          cascade: computeCascade(teacherGraph, { type: 'sim_swap' }, []),
          bundles: rankBundles(teacherGraph, { type: 'sim_swap' }, []),
          rankedFixes: rankFixes(teacherGraph, { type: 'sim_swap' }, []),
          allProtections: allProts,
          enabledProtections: new Set<string>(),
          onToggleProtection: () => {},
          onApplyBundle: () => {},
          whatsappRecovery: 'other_or_none',
          onChangeWhatsappRecovery: () => {},
          defaultShowDetailed: true,
        })
      ),
      renderToStaticMarkup(
        React.createElement(GraphCanvas, {
          graph: teacherGraph,
          cascade: computeCascade(teacherGraph, { type: 'email_hacked' }, []),
          attack: { type: 'email_hacked' },
          enabledProtections: new Set<string>(),
          animationKey: 1,
        })
      ),
    ];

    for (const html of uiBlocks) {
      const attrs = [
        ...Array.from(html.matchAll(/aria-label="([^"]*)"/g)).map((m) => m[1]),
        ...Array.from(html.matchAll(/title="([^"]*)"/g)).map((m) => m[1]),
        ...Array.from(html.matchAll(/alt="([^"]*)"/g)).map((m) => m[1]),
      ];
      const textOnly = html.replace(/<[^>]+>/g, ' ');
      for (const sample of [textOnly, ...attrs]) {
        const clean = stripAllowed(sample);
        for (const phrase of BANNED_EN_PHRASES) {
          expect(clean, `Found "${phrase}" in UI`).not.toContain(phrase);
        }
      }
    }

    // 2. Share card texts (both >0 and 0 exposed)
    for (const fallen of [0, 8]) {
      const st = getShareCardTexts({
        attackName: 'Sim swap fraud',
        accountsFallen: fallen,
        accountsTotal: 10,
        accountsTakeover: fallen,
        accountsPartial: 0,
        topFixes: ['strong_2fa:primary_email'],
      });
      const joined = stripAllowed(Object.values(st).flat().join(' '));
      for (const phrase of [...BANNED_EN_PHRASES, 'safer', 'much safer']) {
        expect(joined, `Share card hit "${phrase}"`).not.toContain(phrase);
      }
    }

    // 3. Explainer templates (en, hi, mr) across all 4 attacks + 0 exposed
    const attacks: AttackType[] = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];
    const langs: SupportedLanguage[] = ['en', 'hi', 'mr'];
    for (const lang of langs) {
      for (const atk of attacks) {
        for (const fallen of [0, 5]) {
          const text = generateAttackSpecificExplanation({
            attackType: atk,
            accountsFallen: fallen,
            accountsTotal: 10,
            accountsPartial: fallen > 0 ? 2 : 0,
            exposedAppNames: ['WhatsApp', 'Instagram'],
            topFixNames: ['strong_2fa:primary_email', 'strong_2fa:whatsapp'],
            language: lang,
          });
          const clean = stripAllowed(text);
          for (const phrase of [...BANNED_EN_PHRASES, 'much safer']) {
            expect(clean, `Template(${lang}, ${atk}, ${fallen}) hit "${phrase}"`).not.toContain(phrase);
          }
          if (lang === 'hi' || lang === 'mr') {
            expect(clean, `Template(${lang}, ${atk}, ${fallen}) hit "सुरक्षित"`).not.toContain('सुरक्षित');
            expect(clean, `Template(${lang}, ${atk}, ${fallen}) hit "जोखिम में"`).not.toContain('जोखिम में');
            expect(clean, `Template(${lang}, ${atk}, ${fallen}) hit "धोक्यात"`).not.toContain('धोक्यात');
          }
        }
      }
    }

    // 4. Tooltip text builders (formatWhyFell, formatPartialPinExplanation, formatMechanism) across every via & attack
    const waNode = waProfileGraph.nodes.find((n) => n.id === 'whatsapp');
    const igNode = teacherGraph.nodes.find((n) => n.id === 'instagram');
    const vias = [
      'root',
      'unlocked_device',
      'password_reuse',
      'phone_otp',
      'email_link',
      'other_account:primary_email',
      'other_account:facebook',
    ];
    const tooltipOutputs: string[] = [];
    for (const atk of attacks) {
      for (const via of vias) {
        tooltipOutputs.push(
          formatWhyFell({ id: 'instagram', wave: via === 'root' ? 0 : 1, via }, igNode, atk, 'facebook')
        );
        tooltipOutputs.push(formatPartialPinExplanation(via));
        tooltipOutputs.push(formatMechanism(via));
      }
    }
    // Also conditional WhatsApp AND-gate tooltip
    tooltipOutputs.push(
      formatWhyFell(
        { id: 'whatsapp', wave: 2, via: 'phone_otp' },
        waNode,
        'sim_swap',
        undefined,
        new Set(['strong_2fa:whatsapp'])
      )
    );
    for (const tip of tooltipOutputs) {
      const clean = stripAllowed(tip);
      for (const phrase of [...BANNED_EN_PHRASES, 'safer']) {
        expect(clean, `Tooltip builder hit "${phrase}" in "${tip}"`).not.toContain(phrase);
      }
    }
  });
});
