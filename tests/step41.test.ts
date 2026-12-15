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
  it('renders null when closed and shows A/B/C recovery guidance with no phone box, map, or delay when open', () => {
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
    // Section A
    expect(openHtml).toContain('Find it from a computer, now');
    expect(openHtml).toContain('Open Google Find Hub');
    expect(openHtml).toContain(
      'Sign in with the Google account that was on the phone. If Find Hub was on, it shows the phone and lets you play a sound, lock it or erase it.'
    );
    expect(openHtml).toContain('Open Find My');
    expect(openHtml).toContain(ANDROID_FIND_URL);
    expect(openHtml).toContain(IPHONE_FIND_URL);
    expect(openHtml).toContain('rel="noopener"');

    // Section B
    expect(openHtml).toContain('Do this today, before any phone is lost');
    expect(openHtml).toContain('0 of 5 done');
    expect(openHtml).toContain('Location is on');
    expect(openHtml).toContain('Find Hub (Find My Device) is on');
    expect(openHtml).toContain('Find-offline setting is on');
    expect(openHtml).toContain('A screen lock is set');
    expect(openHtml).toContain('A SIM PIN is set');
    expect(openHtml).toContain('This app cannot switch these on for you. Only you can.');

    // Section C
    expect(openHtml).toContain('Block the handset by IMEI on Sanchar Saathi');
    expect(openHtml).toContain('Call your mobile company');
    expect(openHtml).toContain('Change your email password');
    expect(openHtml).toContain('1930');
    expect(openHtml).toContain('https://sancharsaathi.gov.in');
    expect(openHtml).toContain('https://cybercrime.gov.in');

    // Removed phone number box, sample UI, map, and geolocation
    expect(openHtml).not.toContain('type="tel"');
    expect(openHtml).not.toContain('Your lost phone number');
    expect(openHtml).not.toContain('Show this device');
    expect(openHtml).not.toContain('OpenStreetMap');
    expect(openHtml).not.toContain('Use sample number');
    expect(openHtml).not.toContain('<textarea');

    // Only the 5 checklist checkboxes are inputs (no typing inputs)
    const inputs = openHtml.match(/<input\b[^>]*>/g) || [];
    expect(inputs.length).toBe(5);
    for (const inp of inputs) {
      expect(inp).toContain('type="checkbox"');
    }

    // Offline mode renders A, B, and C cleanly as text with no external requests
    const offlineHtml = renderToStaticMarkup(
      React.createElement(StolenPhoneModal, {
        isOpen: true,
        onClose: () => {},
        onOpenEmergencyCard: () => {},
        isOfflineDemo: true,
      })
    );
    expect(offlineHtml).toContain('Offline guide. External links open only when clicked.');
    expect(offlineHtml).toContain('Find it from a computer, now');
    expect(offlineHtml).toContain('Do this today, before any phone is lost');
    expect(offlineHtml).toContain('Block the handset by IMEI on Sanchar Saathi');
  });

  it('obeys copy rules, >= 14px font sizes, and uses no leaflet, geolocation, or wait delay', () => {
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
    expect(src).not.toContain('leaflet');
    expect(src).not.toContain('geolocation');
    expect(src).not.toContain('LOCATION_FETCH_DELAY_MS');
    expect(src).not.toMatch(/\bfetch\s*\(/);
  });
});
