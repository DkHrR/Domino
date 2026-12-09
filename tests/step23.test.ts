import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AttackBar } from '../src/components/AttackBar';
import servicesData from '../src/data/services.json';
import { ServiceGraphData } from '../src/types/graph';
import { subsetGraph } from '../src/engine/graph';

const fullGraph = servicesData as ServiceGraphData;
const services = subsetGraph(fullGraph, ['primary_email', 'whatsapp', 'instagram', 'facebook', 'netflix']).nodes.filter(
  (n) => n.id !== 'phone_number' && n.id !== 'primary_email'
);

describe('Step 23: Leaked password "How would you find out?" note', () => {
  it('renders the block only for password_leaked, never for neutral or the other 3 attacks', () => {
    const neutralHtml = renderToStaticMarkup(
      React.createElement(AttackBar, {
        currentAttack: null,
        selectedServices: services,
        onSelectAttack: () => {},
        onReplayCascade: () => {},
        isAnimating: false,
      })
    );
    expect(neutralHtml).not.toContain('How would you find out?');

    for (const type of ['sim_swap', 'phone_stolen', 'email_hacked'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(AttackBar, {
          currentAttack: { type },
          selectedServices: services,
          onSelectAttack: () => {},
          onReplayCascade: () => {},
          isAnimating: false,
        })
      );
      expect(html).not.toContain('How would you find out?');
    }

    const leakedHtml = renderToStaticMarkup(
      React.createElement(AttackBar, {
        currentAttack: { type: 'password_leaked', targetServiceId: 'facebook', reusedOn: ['instagram', 'netflix'] },
        selectedServices: services,
        onSelectAttack: () => {},
        onReplayCascade: () => {},
        isAnimating: false,
      })
    );
    expect(leakedHtml).toContain('How would you find out?');
    expect(leakedHtml).toContain('data-leaked-find-out="true"');
    expect(leakedHtml).toContain('haveibeenpwned.com');
    expect(leakedHtml).not.toContain('<a ');

    const blockMatch = leakedHtml.match(/data-leaked-find-out="true"[\s\S]*?<\/div>/);
    const blockText = (blockMatch?.[0] ?? '').replace(/<[^>]+>/g, ' ');
    expect(blockText).not.toMatch(/\b(safe|safer|protected|hacked|verified|secure|guaranteed)\b/i);
  });
});
