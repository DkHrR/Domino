import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CascadeExplainActions,
  getResetExplanationState,
} from '../src/components/CascadeExplainActions';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';
import { computeCascade } from '../src/engine/cascade';

const fullGraph = servicesData as ServiceGraphData;

describe('Step 16e: explanation reset on protection/model changes & translation flag', () => {
  it('closes explanation and clears text when resetKey changes (apply bundle, toggle setting, apps, school, leaked password) but keeps open when unchanged (language switch)', () => {
    const baseKey = JSON.stringify({
      attack: { type: 'sim_swap' },
      enabled: [],
      selected: ['whatsapp', 'instagram'],
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'not_sure',
      whatsappRecovery: 'phone',
    });

    // Unchanged key (e.g. language switch only) -> returns null (stays open)
    expect(getResetExplanationState(baseKey, baseKey)).toBeNull();

    // After applying a bundle or toggling an individual setting
    const afterApplyKey = JSON.stringify({
      attack: { type: 'sim_swap' },
      enabled: ['sim_lock_pin', 'primary_email_2fa'],
      selected: ['whatsapp', 'instagram'],
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'not_sure',
      whatsappRecovery: 'phone',
    });
    expect(getResetExplanationState(baseKey, afterApplyKey)).toEqual({
      showExplanation: false,
      explanationText: '',
    });

    const afterSingleToggleKey = JSON.stringify({
      attack: { type: 'sim_swap' },
      enabled: ['whatsapp_2fa'],
      selected: ['whatsapp', 'instagram'],
      schoolGoogleMode: 'personal_gmail',
      schoolRecovery: 'not_sure',
      whatsappRecovery: 'phone',
    });
    expect(getResetExplanationState(baseKey, afterSingleToggleKey)).toEqual({
      showExplanation: false,
      explanationText: '',
    });

    // After changing school option
    const afterSchoolKey = JSON.stringify({
      attack: { type: 'sim_swap' },
      enabled: [],
      selected: ['whatsapp', 'instagram'],
      schoolGoogleMode: 'school_account',
      schoolRecovery: 'admin_only',
      whatsappRecovery: 'phone',
    });
    expect(getResetExplanationState(baseKey, afterSchoolKey)).toEqual({
      showExplanation: false,
      explanationText: '',
    });
  });

  it('hides Hindi and Marathi buttons when showTranslations is false, and shows them when true', () => {
    const sub = subsetGraph(fullGraph, ['whatsapp', 'instagram', 'facebook']);
    const attack = { type: 'sim_swap' as const };
    const cascade = computeCascade(sub, attack, new Set());

    const hiddenHtml = renderToStaticMarkup(
      React.createElement(CascadeExplainActions, {
        cascade,
        attack,
        aiMode: false,
        graph: sub,
        showTranslationsOverride: false,
        initialExplanation: {
          show: true,
          lang: 'en',
          text: 'Test explanation',
          source: 'builtin',
        },
      })
    );
    expect(hiddenHtml).toContain('English');
    expect(hiddenHtml).not.toContain('हिंदी');
    expect(hiddenHtml).not.toContain('मराठी');

    const shownHtml = renderToStaticMarkup(
      React.createElement(CascadeExplainActions, {
        cascade,
        attack,
        aiMode: false,
        graph: sub,
        showTranslationsOverride: true,
        initialExplanation: {
          show: true,
          lang: 'en',
          text: 'Test explanation',
          source: 'builtin',
        },
      })
    );
    expect(shownHtml).toContain('English');
    expect(shownHtml).toContain('हिंदी');
    expect(shownHtml).toContain('मराठी');
  });
});
