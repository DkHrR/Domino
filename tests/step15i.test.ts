import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getResetExplanationState } from '../src/components/CascadeExplainActions';
import { AttackBar, formatLeakedPasswordSummary } from '../src/components/AttackBar';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';

const fullGraph = servicesData as ServiceGraphData;

describe('Step 15i: explainer reset on attack change & leaked-password summary', () => {
  it('closes the explanation panel and clears its text when the attack changes', () => {
    const simAttack = { type: 'sim_swap' as const };
    const emailAttack = { type: 'email_hacked' as const };
    const pwdAttack = { type: 'password_leaked' as const, targetServiceId: 'facebook', reusedOn: ['instagram'] };

    expect(getResetExplanationState(simAttack, simAttack)).toBeNull();
    expect(getResetExplanationState(simAttack, emailAttack)).toEqual({
      showExplanation: false,
      explanationText: '',
    });
    expect(getResetExplanationState(simAttack, pwdAttack)).toEqual({
      showExplanation: false,
      explanationText: '',
    });
    expect(getResetExplanationState(simAttack, null)).toEqual({
      showExplanation: false,
      explanationText: '',
    });
  });

  it('formats the collapsed leaked-password summary line for N = 1 and N = 3', () => {
    expect(formatLeakedPasswordSummary('Facebook', 1)).toBe('Facebook leaked, reused on 1 app');
    expect(formatLeakedPasswordSummary('Facebook', 3)).toBe('Facebook leaked, reused on 3 apps');

    const sub = subsetGraph(fullGraph, ['whatsapp', 'instagram', 'facebook', 'amazon', 'netflix']);
    const services = sub.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email');

    const html1 = renderToStaticMarkup(
      React.createElement(AttackBar, {
        currentAttack: { type: 'password_leaked', targetServiceId: 'facebook', reusedOn: ['instagram'] },
        selectedServices: services,
        onSelectAttack: () => {},
        onReplayCascade: () => {},
        isAnimating: false,
      })
    );
    expect(html1).toContain('Facebook leaked, reused on 1 app');

    const html3 = renderToStaticMarkup(
      React.createElement(AttackBar, {
        currentAttack: { type: 'password_leaked', targetServiceId: 'facebook', reusedOn: ['instagram', 'amazon', 'netflix'] },
        selectedServices: services,
        onSelectAttack: () => {},
        onReplayCascade: () => {},
        isAnimating: false,
      })
    );
    expect(html3).toContain('Facebook leaked, reused on 3 apps');
  });
});
