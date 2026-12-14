import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import servicesData from '../src/data/services.json';
import { AttackType, ServiceGraphData } from '../src/types/graph';
import { DefendTheChainGame, QUICK_DEMO_PRESET_IDS } from '../src/components/DefendTheChainGame';
import { buildRoundQuiz } from '../src/utils/gameQuiz';
import { Header } from '../src/components/Header';
import { CascadeHeader } from '../src/components/CascadeHeader';
import { AppPicker } from '../src/components/AppPicker';
import { MethodologyModal } from '../src/components/MethodologyModal';
import { getModelVerificationOverview } from '../src/utils/verification';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade } from '../src/engine/cascade';
import { DEFAULT_PROFILE_SETTINGS, applyProfileToGraph } from '../src/engine/profileGraph';

const fullGraph = servicesData as ServiceGraphData;

const BANNED_COPY_WORDS = [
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
];

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

describe('Step 45: Tabletop Domino game board, round quiz, and badge consolidation', () => {
  it('renders full-bleed dark arcade opening scene with rule, integrated 4 attack triggers, and no arrows', () => {
    const html = renderToStaticMarkup(
      React.createElement(DefendTheChainGame, {
        baseGraph: fullGraph,
        onExitGame: () => {},
      })
    );

    expect(html).toContain('domino-arcade-stage');
    expect(html).toContain('domino-tabletop');
    expect(html).toContain('data-game-state="opening"');
    expect(html).toContain('data-game-opening-scene="true"');
    expect(html).toContain('Defend the chain');
    expect(html).toContain('Ten accounts. Three moves. How many can you keep standing?');
    expect(html).toContain('data-game-attack="sim_swap"');
    expect(html).toContain('data-game-attack="phone_stolen"');
    expect(html).toContain('data-game-attack="email_hacked"');
    expect(html).toContain('data-game-attack="password_leaked"');
    expect(QUICK_DEMO_PRESET_IDS).toHaveLength(9);

    // No invented arrows on the board
    expect(html).not.toContain('marker-end');

    const methodSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/MethodologyModal.tsx'),
      'utf8'
    );
    expect(methodSrc).not.toContain('text-xs');
  });

  it('builds valid, copy-clean 2-question quizzes covering all 4 attacks, zero-impact moves, and 1-move victories', () => {
    const attacks: AttackType[] = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];
    const q2Positions = new Set<number>();

    for (const atk of attacks) {
      const zeroQuiz = buildRoundQuiz(
        atk,
        [
          {
            turn: 1,
            bundleId: 'strong_2fa_everywhere',
            bundleLabel: 'Strong 2FA Everywhere',
            prevCount: 10,
            newCount: 3,
            delta: 7,
          },
          {
            turn: 2,
            bundleId: 'separate_email_everywhere',
            bundleLabel: 'Separate Email Everywhere',
            prevCount: 3,
            newCount: 3,
            delta: 0,
          },
        ],
        10
      );

      expect(zeroQuiz).toHaveLength(2);
      for (const q of zeroQuiz) {
        expect(q.choices).toHaveLength(3);
        expect(new Set(q.choices).size).toBe(3);
        expect([0, 1, 2]).toContain(q.correctIndex);
        const joined = `${q.prompt} ${q.choices.join(' ')} ${q.feedback}`.toLowerCase();
        for (const banned of BANNED_COPY_WORDS) {
          expect(joined).not.toContain(banned);
        }
        expect(joined.replace(/\bnot verified\b|\bunverified\b/g, '')).not.toMatch(/\bverified\b/i);
      }

      // Highlight zero-impact move when present
      expect(zeroQuiz[1].prompt).toBe('What happened when you played Separate Email Everywhere?');
      expect(zeroQuiz[1].choices[zeroQuiz[1].correctIndex]).toContain('stayed at 3');
      q2Positions.add(zeroQuiz[1].correctIndex);
    }

    // Password leaked Q1 exact phrasing check
    const pwdQuiz = buildRoundQuiz(
      'password_leaked',
      [
        {
          turn: 1,
          bundleId: 'unique_passwords_everywhere',
          bundleLabel: 'Unique Passwords Everywhere',
          prevCount: 4,
          newCount: 0,
          delta: 4,
        },
      ],
      10
    );
    expect(pwdQuiz[0].prompt).toBe('Why can one leaked password affect a second account?');
    expect(pwdQuiz[0].choices[pwdQuiz[0].correctIndex]).toBe('The same password was reused there');

    // One-move victory Q2 check (Stolen phone + Phone Theft Basics -> 10 to 0)
    const oneMoveQuiz = buildRoundQuiz(
      'phone_stolen',
      [
        {
          turn: 1,
          bundleId: 'phone_theft_basics',
          bundleLabel: 'Phone Theft Basics',
          prevCount: 10,
          newCount: 0,
          delta: 10,
        },
      ],
      10
    );
    expect(oneMoveQuiz[1].prompt).toBe('What happened when you played Phone Theft Basics?');
    expect(oneMoveQuiz[1].choices[oneMoveQuiz[1].correctIndex]).toContain('10 to 0');
    q2Positions.add(oneMoveQuiz[1].correctIndex);

    expect(q2Positions.size).toBeGreaterThanOrEqual(2);
  });

  it('removes repeated Partly checked and Model estimate badges from Header, CascadeHeader, and AppPicker and exposes How the model works', () => {
    const quickGraph = subsetGraph(
      applyProfileToGraph(fullGraph, QUICK_DEMO_PRESET_IDS, DEFAULT_PROFILE_SETTINGS),
      QUICK_DEMO_PRESET_IDS
    );
    const cascade = computeCascade(quickGraph, { type: 'sim_swap' }, new Set());

    const headerText = stripHtml(
      renderToStaticMarkup(
        React.createElement(Header, {
          selectedCount: 9,
          selectedIds: QUICK_DEMO_PRESET_IDS,
          totalAvailable: 30,
          activeView: 'simulation',
          onViewChange: () => {},
          onOpenEmergency: () => {},
          onOpenMethodology: () => {},
          aiMode: false,
          onToggleAiMode: () => {},
          showAiNotice: false,
          onDismissAiNotice: () => {},
        })
      )
    );
    expect(headerText).toContain('How the model works');
    expect(headerText).not.toContain('Partly checked');
    expect(headerText).not.toContain('Model estimate');

    const cascadeHeaderText = stripHtml(
      renderToStaticMarkup(
        React.createElement(CascadeHeader, {
          cascade,
          attack: { type: 'sim_swap' },
          enabledProtections: new Set<string>(),
          aiMode: false,
          graph: quickGraph,
          hideActions: true,
        })
      )
    );
    expect(cascadeHeaderText).not.toContain('Partly checked');
    expect(cascadeHeaderText).not.toContain('Model estimate');

    const pickerText = stripHtml(
      renderToStaticMarkup(
        React.createElement(AppPicker, {
          allNodes: fullGraph.nodes,
          selectedIds: QUICK_DEMO_PRESET_IDS,
          onToggleService: () => {},
          onApplyPreset: () => {},
          onProceedToSim: () => {},
          onAddCustomApp: () => {},
          aiMode: false,
          profile: DEFAULT_PROFILE_SETTINGS,
          onChangeProfile: () => {},
        })
      )
    );
    expect(pickerText).not.toContain('Partly checked');
    expect(pickerText).not.toContain('Model estimate');

    const overview = getModelVerificationOverview(fullGraph.nodes);
    expect(overview.totalServices).toBe(32);
    expect(overview.checkedCount).toBe(0);
    expect(overview.partialCount).toBe(8);
    expect(overview.estimateCount).toBe(24);

    const modalHtml = renderToStaticMarkup(
      React.createElement(MethodologyModal, {
        isOpen: true,
        onClose: () => {},
        nodes: fullGraph.nodes,
      })
    );
    const modalText = stripHtml(modalHtml);
    expect(modalText).toContain('Domino is a teaching model, not a scan of your real accounts.');
    expect(modalText).toContain('0 of 32');
    expect(modalText).toContain('8 of 32');
    expect(modalText).toContain('24 of 32');
    expect(modalText).toContain('WhatsApp');
    expect(modalText).toContain('PhonePe');
    expect(modalText.replace(/\bnot verified\b|\bunverified\b/gi, '')).not.toMatch(/\bverified\b/i);
  });
});
