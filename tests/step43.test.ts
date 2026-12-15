import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resolveNarratorControlState,
  selectLocalEnglishVoice,
  VOICE_LOAD_TIMEOUT_MS,
} from '../src/utils/narrator';
import { PlainResultBlock } from '../src/components/PlainResultBlock';

describe('Step 43: English narrator utility and PlainResultBlock', () => {
  it('selects only localService English voices and ignores remote or non-English voices', () => {
    const remoteEn = { name: 'Google US English', lang: 'en-US', localService: false, default: true } as SpeechSynthesisVoice;
    const localHi = { name: 'Hindi', lang: 'hi-IN', localService: true, default: false } as SpeechSynthesisVoice;
    const localEnUs = { name: 'Local US', lang: 'en-US', localService: true, default: false } as SpeechSynthesisVoice;
    const localEnIn = { name: 'Local IN', lang: 'en-IN', localService: true, default: false } as SpeechSynthesisVoice;

    expect(selectLocalEnglishVoice([remoteEn, localHi])).toBeNull();
    expect(selectLocalEnglishVoice([remoteEn, localHi, localEnUs])?.name).toBe('Local US');
    expect(selectLocalEnglishVoice([localEnUs, localEnIn])?.name).toBe('Local IN');
    expect(selectLocalEnglishVoice([])).toBeNull();
  });

  it('renders Voice unavailable cleanly alongside In plain words when speechSynthesis is unavailable in SSR', () => {
    const html = renderToStaticMarkup(
      React.createElement(PlainResultBlock, {
        result: {
          attackerLine: 'In this model, someone moves your phone number to a SIM they control.',
          countSentence: '10 of these 10 accounts are exposed in this model.',
          stepsSentence: 'Turning on an extra sign-in step closes some paths.',
          honestyLine: 'A teaching model, not a score of how likely an attack is.',
        },
        onOpenEmergency: () => {},
      })
    );
    expect(html).toContain('In plain words');
    expect(html).toContain('Voice unavailable');
    expect(html).not.toContain('98000');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not show Voice unavailable while speechSynthesis voices are still loading (renders disabled Read aloud until voiceschanged or 2s)', () => {
    expect(VOICE_LOAD_TIMEOUT_MS).toBe(2000);
    expect(
      resolveNarratorControlState({ apiAvailable: true, voice: null, voicesSettled: false })
    ).toBe('loading');
    expect(
      resolveNarratorControlState({ apiAvailable: true, voice: null, voicesSettled: true })
    ).toBe('unavailable');
    expect(
      resolveNarratorControlState({
        apiAvailable: true,
        voice: { name: 'Local US', lang: 'en-US', localService: true, default: true } as SpeechSynthesisVoice,
        voicesSettled: true,
      })
    ).toBe('ready');

    vi.stubGlobal('window', {
      speechSynthesis: { getVoices: () => [] },
      SpeechSynthesisUtterance: function () {},
    });

    const loadingHtml = renderToStaticMarkup(
      React.createElement(PlainResultBlock, {
        result: {
          attackerLine: 'In this model, someone moves your phone number to a SIM they control.',
          countSentence: '10 of these 10 accounts are exposed in this model.',
          stepsSentence: 'Turning on an extra sign-in step closes some paths.',
          honestyLine: 'A teaching model, not a score of how likely an attack is.',
        },
        onOpenEmergency: () => {},
      })
    );
    expect(loadingHtml).toContain('Read aloud');
    expect(loadingHtml).toContain('disabled');
    expect(loadingHtml).not.toContain('Voice unavailable');
  });
});
