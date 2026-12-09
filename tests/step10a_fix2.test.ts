import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import servicesData from '../src/data/services.json';
import { AttackConfig, ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade, makeEmergencyOrder } from '../src/engine/cascade';
import { applyProfileToGraph } from '../src/engine/profileGraph';
import { formatWhyFell } from '../src/utils/formatters';
import { CascadeHeader } from '../src/components/CascadeHeader';
import { Header } from '../src/components/Header';
import { EmergencyModal } from '../src/components/EmergencyModal';

const fullGraph = servicesData as ServiceGraphData;
const ALLOW_LIST: string[] = [];

describe('Step 10a-fix2: Emergency Claims, UI Titles, and Tooltip Claims', () => {
  it('2. ensures no emergency step text contains "safe", "safely", "ensures", or "guarantee" (allow-list printed)', () => {
    const attacks: AttackConfig[] = [
      { type: 'sim_swap' },
      { type: 'phone_stolen' },
      { type: 'email_hacked' },
      {
        type: 'password_leaked',
        targetServiceId: 'instagram',
        reusedOn: fullGraph.nodes
          .filter((n) => n.id !== 'phone_number' && n.id !== 'instagram')
          .map((n) => n.id),
      },
    ];

    const banned = ['safe', 'safely', 'ensures', 'guarantee'];
    console.log('\n=== STEP 10a-fix2 ITEM 2: Emergency allow-list ===', JSON.stringify(ALLOW_LIST));

    for (const atk of attacks) {
      const order = makeEmergencyOrder(fullGraph, atk);
      for (const step of order) {
        for (const text of [step.instruction, step.rationale]) {
          let lower = text.toLowerCase();
          for (const allowed of ALLOW_LIST) {
            lower = lower.split(allowed.toLowerCase()).join(' ');
          }
          for (const word of banned) {
            const rx = new RegExp(`\\b${word}\\b`, 'i');
            expect(rx.test(lower), `Found "${word}" in ${atk.type} ${step.targetId}: "${text}"`).toBe(false);
          }
        }
      }
    }
  });

  it('3. uses honest UI titles ("Model summary", "model summary image", "Recovery steps, in order, for:")', () => {
    const teacherGraph = subsetGraph(fullGraph, ['whatsapp', 'instagram', 'phonepe']);
    const headerHtml = renderToStaticMarkup(
      React.createElement(Header, {
        selectedCount: 3,
        selectedIds: ['whatsapp', 'instagram', 'phonepe'],
        totalAvailable: 30,
        activeView: 'simulation',
        onViewChange: () => {},
        onOpenEmergency: () => {},
        aiMode: false,
        onToggleAiMode: () => {},
        showAiNotice: false,
        onDismissAiNotice: () => {},
        onDownloadShareCard: () => {},
      })
    );
    expect(headerHtml).toContain('Download 1080x1080 model summary image');
    expect(headerHtml).not.toContain('safety summary image');

    const chHtml = renderToStaticMarkup(
      React.createElement(CascadeHeader, {
        cascade: computeCascade(teacherGraph, { type: 'sim_swap' }, []),
        attack: { type: 'sim_swap' },
        enabledProtections: new Set<string>(),
        aiMode: false,
        graph: teacherGraph,
      })
    );
    expect(chHtml).toContain('Save 1080x1080 model summary image');
    expect(chHtml).not.toContain('safety summary image');

    const modalHtml = renderToStaticMarkup(
      React.createElement(EmergencyModal, {
        isOpen: true,
        onClose: () => {},
        attackName: 'Sim swap fraud',
        emergencyActions: makeEmergencyOrder(teacherGraph, { type: 'sim_swap' }),
      })
    );
    expect(modalHtml).toContain('Recovery steps, in order, for:');
    expect(modalHtml).not.toContain('Recovery steps in safe order for:');
  });

  it('4. prints all via tooltip sentences and verifies none state a past event as fact ("was", "has been")', () => {
    const waMainGraph = applyProfileToGraph(fullGraph, ['whatsapp'], {
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'main_email',
    });
    const igNode = fullGraph.nodes.find((n) => n.id === 'instagram');
    const waNode = waMainGraph.nodes.find((n) => n.id === 'whatsapp');

    const samples: Array<[string, string]> = [
      ['root (sim_swap)', formatWhyFell({ id: 'phone_number', wave: 0, via: 'root' }, igNode, 'sim_swap')],
      ['root (phone_stolen)', formatWhyFell({ id: 'phone_number', wave: 0, via: 'root' }, igNode, 'phone_stolen')],
      ['root (email_hacked)', formatWhyFell({ id: 'primary_email', wave: 0, via: 'root' }, igNode, 'email_hacked')],
      ['root (password_leaked)', formatWhyFell({ id: 'instagram', wave: 0, via: 'root' }, igNode, 'password_leaked')],
      ['unlocked_device', formatWhyFell({ id: 'instagram', wave: 0, via: 'unlocked_device' }, igNode, 'phone_stolen')],
      ['password_reuse', formatWhyFell({ id: 'amazon', wave: 0, via: 'password_reuse' }, igNode, 'password_leaked', 'Instagram')],
      ['phone_otp', formatWhyFell({ id: 'instagram', wave: 1, via: 'phone_otp' }, igNode, 'sim_swap')],
      [
        'phone_otp (WhatsApp 2FA+main_email)',
        formatWhyFell({ id: 'whatsapp', wave: 2, via: 'phone_otp' }, waNode, 'sim_swap', undefined, new Set(['strong_2fa:whatsapp'])),
      ],
      ['email_link', formatWhyFell({ id: 'instagram', wave: 1, via: 'email_link' }, igNode, 'email_hacked')],
      ['other_account:primary_email', formatWhyFell({ id: 'google_classroom', wave: 1, via: 'other_account:primary_email' }, igNode, 'email_hacked')],
      ['not_reached (undefined)', formatWhyFell(undefined, igNode, 'email_hacked')],
    ];

    console.log('\n=== STEP 10a-fix2 ITEM 4: All via tooltip sentences ===');
    for (const [label, sentence] of samples) {
      console.log(`${label}: ${sentence}`);
      expect(sentence.toLowerCase()).not.toContain(' was ');
      expect(sentence.toLowerCase()).not.toContain(' has been ');
    }
  });
});
