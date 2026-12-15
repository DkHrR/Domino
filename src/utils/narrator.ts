export const VOICE_LOAD_TIMEOUT_MS = 2000;

export type NarratorControlState = 'ready' | 'loading' | 'unavailable';

export function resolveNarratorControlState(params: {
  apiAvailable: boolean;
  voice: SpeechSynthesisVoice | null;
  voicesSettled: boolean;
}): NarratorControlState {
  if (!params.apiAvailable) return 'unavailable';
  if (params.voice) return 'ready';
  return params.voicesSettled ? 'unavailable' : 'loading';
}

export function selectLocalEnglishVoice(
  voices: readonly SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const localEnglish = voices.filter(
    (v) => v && v.localService === true && /^en(?:$|[-_])/i.test(String(v.lang || ''))
  );
  if (localEnglish.length === 0) return null;

  const preferredLangs = ['en-in', 'en-gb', 'en-us'];
  for (const target of preferredLangs) {
    const match = localEnglish.find((v) => v.lang.toLowerCase() === target);
    if (match) return match;
  }

  return localEnglish.find((v) => v.default) || localEnglish[0];
}

export function getSpeechSynthesisApi(): SpeechSynthesis | null {
  if (typeof window === 'undefined') return null;
  if (typeof window.speechSynthesis === 'undefined') return null;
  if (typeof window.SpeechSynthesisUtterance === 'undefined') return null;
  return window.speechSynthesis;
}
