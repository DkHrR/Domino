import React, { useEffect, useRef, useState } from 'react';
import { Volume2, Square, BookOpen } from 'lucide-react';
import { DominoMotif } from './DominoMotif';
import { PlainResult } from '../engine/explainerTemplates';
import {
  getSpeechSynthesisApi,
  resolveNarratorControlState,
  selectLocalEnglishVoice,
  VOICE_LOAD_TIMEOUT_MS,
} from '../utils/narrator';

interface PlainResultBlockProps {
  result: PlainResult;
  onOpenEmergency: () => void;
}

export const PlainResultBlock: React.FC<PlainResultBlockProps> = ({
  result,
  onOpenEmergency,
}) => {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [voicesSettled, setVoicesSettled] = useState<boolean>(() => getSpeechSynthesisApi() === null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const visibleExplanationText = [
    result.attackerLine,
    result.countSentence,
    result.stepsSentence,
    result.honestyLine,
  ]
    .filter(Boolean)
    .join(' ');

  // Discover local English voices initially and on voiceschanged (or settle after 2s)
  useEffect(() => {
    const synth = getSpeechSynthesisApi();
    if (!synth) {
      setVoice(null);
      setVoicesSettled(true);
      return;
    }

    let settledTimer: number | null = window.setTimeout(() => {
      setVoicesSettled(true);
    }, VOICE_LOAD_TIMEOUT_MS);

    const clearTimer = () => {
      if (settledTimer !== null) {
        window.clearTimeout(settledTimer);
        settledTimer = null;
      }
    };

    const applyVoices = (markSettledIfEmpty: boolean) => {
      try {
        const list = synth.getVoices();
        const chosen = selectLocalEnglishVoice(list);
        setVoice(chosen);
        if (chosen || list.length > 0 || markSettledIfEmpty) {
          clearTimer();
          setVoicesSettled(true);
        }
      } catch {
        setVoice(null);
        clearTimer();
        setVoicesSettled(true);
      }
    };

    applyVoices(false);
    const onVoicesChanged = () => applyVoices(true);

    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', onVoicesChanged);
      return () => {
        clearTimer();
        synth.removeEventListener('voiceschanged', onVoicesChanged);
      };
    }

    const prevHandler = synth.onvoiceschanged;
    synth.onvoiceschanged = onVoicesChanged;
    return () => {
      clearTimer();
      if (synth.onvoiceschanged === onVoicesChanged) {
        synth.onvoiceschanged = prevHandler ?? null;
      }
    };
  }, []);

  // Stop active speech immediately whenever the visible explanation changes or on unmount
  useEffect(() => {
    setIsSpeaking(false);
    utteranceRef.current = null;
    const synth = getSpeechSynthesisApi();
    if (synth && typeof synth.cancel === 'function') {
      synth.cancel();
    }
    return () => {
      const s = getSpeechSynthesisApi();
      if (s && typeof s.cancel === 'function') {
        s.cancel();
      }
    };
  }, [visibleExplanationText]);

  const handleToggleNarrator = () => {
    const synth = getSpeechSynthesisApi();
    if (!synth || !voice) return;

    if (isSpeaking) {
      synth.cancel();
      utteranceRef.current = null;
      setIsSpeaking(false);
      return;
    }

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(visibleExplanationText);
    utterance.voice = voice;
    utterance.lang = voice.lang || 'en-US';
    utterance.onend = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
        setIsSpeaking(false);
      }
    };
    utterance.onerror = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
        setIsSpeaking(false);
      }
    };

    utteranceRef.current = utterance;
    setIsSpeaking(true);
    synth.speak(utterance);
  };

  return (
    <div
      data-plain-result-block="true"
      className="coach-card px-3.5 py-2 space-y-1 bg-[#FAF3E6] border-[#E6DFD5]"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display font-bold text-base text-[#1B2540] leading-tight flex items-center gap-2">
          <DominoMotif className="w-4 h-4 shrink-0" />
          <BookOpen className="w-4 h-4 text-[#0F6E8C] shrink-0" />
          <span>In plain words</span>
        </h3>
        {(() => {
          const narratorState = resolveNarratorControlState({
            apiAvailable: getSpeechSynthesisApi() !== null,
            voice,
            voicesSettled,
          });
          if (narratorState === 'ready') {
            return (
              <button
                type="button"
                data-narrator-btn="true"
                onClick={handleToggleNarrator}
                className={`coach-btn inline-flex items-center gap-1.5 px-2.5 py-0 text-sm leading-tight font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  isSpeaking
                    ? 'border-[#0F6E8C] bg-[#0F6E8C] text-white'
                    : 'border-[#D3C9BC] bg-[#FAF7F2] hover:border-[#0F6E8C] text-[#1B2540]'
                }`}
              >
                {isSpeaking ? (
                  <>
                    <Square className="w-3.5 h-3.5 shrink-0" />
                    <span>Stop reading</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#0F6E8C] shrink-0" />
                    <span>Read aloud</span>
                  </>
                )}
              </button>
            );
          }
          if (narratorState === 'loading') {
            return (
              <button
                type="button"
                data-narrator-btn="true"
                disabled
                aria-disabled="true"
                className="coach-btn inline-flex items-center gap-1.5 px-2.5 py-0 text-sm leading-tight font-semibold border border-[#D3C9BC] bg-[#FAF7F2] text-[#5E687B] opacity-70 cursor-not-allowed shrink-0 whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#5E687B] shrink-0" />
                <span>Read aloud</span>
              </button>
            );
          }
          return (
            <span
              data-narrator-status="unavailable"
              className="text-sm font-semibold text-[#5E687B] whitespace-nowrap"
            >
              Voice unavailable
            </span>
          );
        })()}
      </div>

      <p className="text-sm text-[#1B2540] leading-[1.4]">
        {result.attackerLine}
      </p>
      <p className="text-sm text-[#1B2540] leading-[1.4]">
        {result.countSentence}
      </p>
      <p className="text-sm text-[#1B2540] leading-[1.4]">
        {result.stepsSentence}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenEmergency}
          className="coach-btn px-3 py-1 rounded-xl border border-[#0B566E] bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] hover:from-[#0D617C] hover:to-[#09475C] text-white text-sm font-bold shadow-sm transition-colors cursor-pointer shrink-0"
        >
          Open emergency card
        </button>
        <p className="text-sm text-[#4B5568] leading-[1.4]">
          {result.honestyLine}
        </p>
      </div>
    </div>
  );
};
