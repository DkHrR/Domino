import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BreachCheckModal } from '../src/components/BreachCheckModal';
import { LOCATION_FETCH_DELAY_MS } from '../src/components/StolenPhoneModal';

describe('Step 46: XposedOrNot Email breach check, Stolen phone map, and arcade game invariants', () => {
  it('removes 4-second delay from BreachCheckModal in favor of normal Checking... state and 5-breach Show all UI', () => {
    expect(LOCATION_FETCH_DELAY_MS).toBe(4000);

    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/BreachCheckModal.tsx'),
      'utf8'
    );
    expect(modalSrc).not.toContain('EMAIL_CHECK_DELAY_MS');
    expect(modalSrc).not.toContain('4000');
    expect(modalSrc).not.toContain('setTimeout');
    expect(modalSrc).toContain('<span>Checking...</span>');

    const html = renderToStaticMarkup(
      React.createElement(BreachCheckModal, {
        isOpen: true,
        onClose: () => {},
        isOfflineMode: false,
      })
    );
    expect(html).toContain('Email breach check');
    expect(html).toContain('The email you type is sent to XposedOrNot through this server. This server does not store it.');
    expect(html).toContain('Your email address');
    expect(html).toContain('This is my own email address');
    expect(html).toContain('Check my email');
    expect(html).toContain('XposedOrNot');

    const sampleBreaches = Array.from({ length: 8 }, (_, idx) => ({
      company: `Service-${idx + 1}`,
      date: `202${idx % 7}`,
      dataExposed: ['Email addresses'],
    }));
    const resultHtml = renderToStaticMarkup(
      React.createElement(BreachCheckModal, {
        isOpen: true,
        onClose: () => {},
        isOfflineMode: false,
        initialResult: {
          ok: true,
          found: true,
          breachCount: 8,
          breaches: sampleBreaches,
          pasteCount: 0,
          riskScore: 65,
          riskLabel: 'Medium',
        },
      })
    );
    expect(resultHtml).toContain('Service-1');
    expect(resultHtml).toContain('Service-5');
    expect(resultHtml).not.toContain('Service-6');
    expect(resultHtml).toContain('and 3 more');
    expect(resultHtml).toContain('Show all');
  });

  it('wires Breached email click in App.tsx and calls XposedOrNot endpoint on server', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain("newConfig.type === 'email_hacked'");
    expect(appSrc).toContain('setIsBreachModalOpen(!isOfflineDemo)');

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/index.js'), 'utf8');
    expect(serverSrc).toContain("envConfig.xposedOrNotApiBaseUrl || 'https://api.xposedornot.com'");
    expect(serverSrc).toContain('/v1/breach-analytics?email=');
  });

  it('uses local condensed display styling without text-xs or fetch in game component', () => {
    const gameSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DefendTheChainGame.tsx'),
      'utf8'
    );
    expect(gameSrc).toContain('domino-arcade-stage');
    expect(gameSrc).toContain('font-arcade');
    expect(gameSrc).toContain('The best three moves in this model leave');
    expect(gameSrc).not.toContain('text-xs');
    expect(gameSrc).not.toMatch(/\bfetch\s*\(/);
  });
});
