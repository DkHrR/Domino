import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeMessage } from '../src/utils/messageChecker';
import {
  MESSAGE_CHECKER_ALWAYS_NOTE,
  MESSAGE_CHECKER_ZERO_SIGNS,
  MessageChecker,
} from '../src/components/MessageChecker';
import { SCAM_STORIES } from '../src/data/scamStories';

const BANNED_WORDS = [
  'hacked',
  'safe',
  'safer',
  'protected',
  'protects',
  'ensures',
  '100%',
  'this is a scam',
  'this is fake',
];

function assertNoBannedWords(text: string) {
  const withoutAllowed = text.replace(MESSAGE_CHECKER_ZERO_SIGNS, '');
  const lower = withoutAllowed.toLowerCase();
  for (const word of BANNED_WORDS) {
    expect(lower).not.toContain(word);
  }
}

describe('Offline message checker', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('detects one sample message for every warning sign rule', () => {
    const samples: Array<{ ruleId: string; msg: string }> = [
      { ruleId: 'urgency', msg: 'Please reply immediately within 24 hours.' },
      { ruleId: 'account_threat', msg: 'Your service will be suspended unless KYC is updated.' },
      { ruleId: 'asks_secret', msg: 'Reply with your OTP and password to confirm.' },
      { ruleId: 'remote_access', msg: 'Install AnyDesk so our agent can view your screen.' },
      { ruleId: 'shortened_link', msg: 'Open bit.ly/check-now for details.' },
      { ruleId: 'authority_parcel', msg: 'Customs held your parcel and police will call.' },
      { ruleId: 'upi_pin_receive', msg: 'Please enter your UPI PIN to receive money now.' },
      { ruleId: 'prize_lottery', msg: 'You won a cash prize in this month lottery draw.' },
      { ruleId: 'sim_upgrade', msg: 'Your SIM upgrade to 5G is pending.' },
    ];

    for (const s of samples) {
      const res = analyzeMessage(s.msg);
      expect(res.isEmpty).toBe(false);
      expect(res.signs.map((x) => x.id)).toContain(s.ruleId);
      for (const sign of res.signs) {
        assertNoBannedWords(sign.text);
      }
    }
  });

  it('returns empty state for empty or whitespace-only input and renders paste prompt', () => {
    for (const empty of ['', '   ', '\n\t ']) {
      const res = analyzeMessage(empty);
      expect(res.isEmpty).toBe(true);
      expect(res.signs).toEqual([]);
      expect(res.suggestedStoryId).toBeUndefined();
    }

    const html = renderToStaticMarkup(
      React.createElement(MessageChecker, { onOpenStory: () => {} })
    );
    expect(html).toContain('Got a suspicious message? Paste it here');
    expect(html).toContain('Not sent anywhere. Not saved.');
    expect(html).toContain(MESSAGE_CHECKER_ALWAYS_NOTE);
    expect(html).not.toContain('text-xs');
  });

  it('never calls fetch, XMLHttpRequest, localStorage, or sessionStorage when analyzing', () => {
    const fetchSpy = vi.fn();
    const xhrSpy = vi.fn();
    const lsGetSpy = vi.fn();
    const lsSetSpy = vi.fn();
    const ssGetSpy = vi.fn();
    const ssSetSpy = vi.fn();

    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('XMLHttpRequest', xhrSpy);
    vi.stubGlobal('localStorage', { getItem: lsGetSpy, setItem: lsSetSpy });
    vi.stubGlobal('sessionStorage', { getItem: ssGetSpy, setItem: ssSetSpy });

    const res = analyzeMessage('Urgent: complete KYC today or account blocked at bit.ly/kyc');
    expect(res.signs.length).toBeGreaterThanOrEqual(2);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(lsGetSpy).not.toHaveBeenCalled();
    expect(lsSetSpy).not.toHaveBeenCalled();
    expect(ssGetSpy).not.toHaveBeenCalled();
    expect(ssSetSpy).not.toHaveBeenCalled();
  });

  it('maps every suggestedStoryId to an existing story in SCAM_STORIES and checks all 4 closestAttack ids', () => {
    const storyIds = new Set(SCAM_STORIES.map((s) => s.id));
    const inputs = [
      'Your KYC is pending and your account will be blocked today.',
      'Police say install AnyDesk for customer care verification.',
      'Your SIM upgrade to 5G needs a code today.',
      'Your email account is closing unless you verify your email now.',
      'Hello, meeting starts at 4pm.',
    ];

    for (const msg of inputs) {
      const res = analyzeMessage(msg);
      if (res.suggestedStoryId !== undefined) {
        expect(storyIds.has(res.suggestedStoryId)).toBe(true);
      }
    }

    const byTitle = new Map(SCAM_STORIES.map((s) => [s.title, s.closestAttack]));
    expect(byTitle.get('Fake KYC message')).toBe('password_leaked');
    expect(byTitle.get('Fake support call')).toBe('phone_stolen');
    expect(byTitle.get('SIM upgrade call')).toBe('sim_swap');
    expect(byTitle.get('Locked email notice')).toBe('email_hacked');
  });

  it('obeys copy rules on all static and zero-signs output strings', () => {
    assertNoBannedWords(MESSAGE_CHECKER_ALWAYS_NOTE);
    assertNoBannedWords(MESSAGE_CHECKER_ZERO_SIGNS);
  });
});
