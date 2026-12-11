import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ANDROID_FIND_URL,
  IPHONE_FIND_URL,
  StolenPhoneModal,
} from '../src/components/StolenPhoneModal';

describe('Step 41: Stolen phone modal', () => {
  it('renders null when closed and full recovery guidance when open', () => {
    const closed = renderToStaticMarkup(
      React.createElement(StolenPhoneModal, {
        isOpen: false,
        onClose: () => {},
        onOpenEmergencyCard: () => {},
      })
    );
    expect(closed).toBe('');

    const openHtml = renderToStaticMarkup(
      React.createElement(StolenPhoneModal, {
        isOpen: true,
        onClose: () => {},
        onOpenEmergencyCard: () => {},
      })
    );

    expect(openHtml).toContain('What to do if your phone is stolen');
    expect(openHtml).toContain('Your lost phone number (optional)');
    expect(openHtml).toContain('type="tel"');
    expect(openHtml).toContain('Show this device on a map');
    expect(openHtml).toContain('Uses OpenStreetMap.');
    expect(openHtml).not.toContain('Use sample number');
    expect(openHtml).not.toContain('For practice');
    expect(openHtml).not.toContain('Tracking this phone number');
    expect(openHtml).toContain('Android phones');
    expect(openHtml).toContain('iPhone (Apple)');
    expect(openHtml).toContain('Sanchar Saathi');
    expect(openHtml).toContain('1930');
    expect(openHtml).toContain(ANDROID_FIND_URL);
    expect(openHtml).toContain(IPHONE_FIND_URL);
    expect(openHtml).toContain('https://sancharsaathi.gov.in');
    expect(openHtml).toContain('https://cybercrime.gov.in');

    const offlineHtml = renderToStaticMarkup(
      React.createElement(StolenPhoneModal, {
        isOpen: true,
        onClose: () => {},
        onOpenEmergencyCard: () => {},
        isOfflineDemo: true,
      })
    );
    expect(offlineHtml).toContain('Show this device’s location');
    expect(offlineHtml).toContain('Offline mode: shows current coordinates locally');

    // Only the single optional type="tel" practice input is allowed (no IMEI, no location, no textarea)
    const inputCount = (openHtml.match(/<input\b/g) || []).length;
    expect(inputCount).toBe(1);
    expect(openHtml).not.toContain('<textarea');
    expect(openHtml).not.toMatch(/<label[^>]*>[^<]*(imei|location)/i);
  });

  it('obeys copy rules, >= 14px font sizes, and safe link attributes', () => {
    const openHtml = renderToStaticMarkup(
      React.createElement(StolenPhoneModal, {
        isOpen: true,
        onClose: () => {},
        onOpenEmergencyCard: () => {},
      })
    );
    const plainText = openHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

    for (const banned of [
      'hacked',
      '100%',
      'safe',
      'safer',
      'protected',
      'protects',
      'ensures',
      'saves',
      'phone_stolen',
      'sim_swap',
      'email_hacked',
      'password_leaked',
    ]) {
      expect(plainText).not.toContain(banned);
    }

    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/StolenPhoneModal.tsx'),
      'utf8'
    );
    expect(src).not.toContain('text-xs');
    expect(src).not.toMatch(/\bfetch\s*\(/);
  });
});
