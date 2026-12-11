import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BreachCheckModal, EMAIL_CHECK_DELAY_MS } from '../src/components/BreachCheckModal';
import { LOCATION_FETCH_DELAY_MS } from '../src/components/StolenPhoneModal';

describe('Step 46: Email security check modal (no HIBP UI section), Stolen phone map, and arcade game invariants', () => {
  it('enforces 4-second fetching delay constants and clean Email security check UI', () => {
    expect(LOCATION_FETCH_DELAY_MS).toBe(4000);
    expect(EMAIL_CHECK_DELAY_MS).toBe(4000);
    const html = renderToStaticMarkup(
      React.createElement(BreachCheckModal, {
        isOpen: true,
        onClose: () => {},
      })
    );
    expect(html).toContain('Email security check');
    expect(html).toContain('Simulated account');
    expect(html).toContain('Email address');
    expect(html).toContain('name@example.com');
    expect(html).toContain('View result');
    expect(html).toContain('Your entry stays on this device.');
    expect(html).not.toContain('Check my own email with HIBP');
    expect(html).not.toContain('Use HIBP test address');
  });

  it('wires Breached email click in App.tsx and keeps official HIBP endpoint on server', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain("newConfig.type === 'email_hacked'");
    expect(appSrc).toContain('setIsBreachModalOpen(true)');

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/index.js'), 'utf8');
    expect(serverSrc).toContain("envConfig.hibpApiBaseUrl || 'https://haveibeenpwned.com'");
    expect(serverSrc).toContain('/api/v3/breachedaccount/');
  });

  it('uses local condensed display styling without text-xs or fetch in game component', () => {
    const gameSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DefendTheChainGame.tsx'),
      'utf8'
    );
    expect(gameSrc).toContain('domino-arcade-stage');
    expect(gameSrc).toContain('font-arcade');
    expect(gameSrc).toContain('still exposed in this model');
    expect(gameSrc).not.toContain('text-xs');
    expect(gameSrc).not.toMatch(/\bfetch\s*\(/);
  });
});
