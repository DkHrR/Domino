import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Phone, PhoneIncoming, PhoneOff, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { AttackType, ProfileSettings, ServiceGraphData, ServiceNode } from '../types/graph';
import { CascadeResult } from '../types/engine';
import { subsetGraph } from '../engine/graph';
import { applyProfileToGraph } from '../engine/profileGraph';
import { computeCascade } from '../engine/cascade';
import {
  getRingtoneSchedule,
  STAGE_CALLER_LINES,
  STAGE_CHOICES,
  STAGE_GOOD_CALL_LINE,
  STAGE_RISKY_ATTACK,
  StageChoice,
} from '../data/stageScript';

export const STAGE_MIN_APPS = 3;
export const STAGE_MAX_APPS = 5;

export function toggleStageAppSelection(current: readonly string[], appId: string): string[] {
  if (current.includes(appId)) {
    return current.filter((id) => id !== appId);
  }
  if (current.length >= STAGE_MAX_APPS) {
    return [...current];
  }
  return [...current, appId];
}

export function computeStageCascadeResult(
  masterGraph: ServiceGraphData,
  chosenAppIds: readonly string[],
  profile: ProfileSettings,
  attackType: AttackType = STAGE_RISKY_ATTACK
): CascadeResult {
  const withCoreIds = Array.from(new Set([...chosenAppIds, 'phone_number', 'primary_email']));
  const profiled = applyProfileToGraph(masterGraph, withCoreIds, profile);
  const sub = subsetGraph(profiled, withCoreIds);
  return computeCascade(sub, { type: attackType }, new Set<string>());
}

type StageScreen = 'apps' | 'ringing' | 'call' | 'result';

interface StageModeProps {
  masterGraph: ServiceGraphData;
  sampleAppIds: readonly string[];
  profile: ProfileSettings;
  getAttackDisplayName: (type?: AttackType) => string;
  onExit: () => void;
}

export const StageMode: React.FC<StageModeProps> = ({
  masterGraph,
  sampleAppIds,
  profile,
  getAttackDisplayName,
  onExit,
}) => {
  const [screen, setScreen] = useState<StageScreen>('apps');
  const [chosenAppIds, setChosenAppIds] = useState<string[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [visibleLinesCount, setVisibleLinesCount] = useState(0);
  const [outcome, setOutcome] = useState<'risky' | 'good_call' | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeNodesRef = useRef<OscillatorNode[]>([]);

  const selectableServices: ServiceNode[] = useMemo(
    () => masterGraph.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email'),
    [masterGraph.nodes]
  );

  const stopActiveNotes = useCallback(() => {
    for (const osc of activeNodesRef.current) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // already stopped
      }
    }
    activeNodesRef.current = [];
  }, []);

  const closeAudioContext = useCallback(() => {
    stopActiveNotes();
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
    }
  }, [stopActiveNotes]);

  const unlockAudio = useCallback(() => {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
    } catch {
      // continue silently if AudioContext is unavailable
    }
  }, []);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      closeAudioContext();
    };
  }, [closeAudioContext]);

  // Escape key exits Stage Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAudioContext();
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeAudioContext, onExit]);

  // Synthesized two-tone ringtone while on the ringing screen with sound enabled
  useEffect(() => {
    if (screen !== 'ringing' || !soundEnabled) {
      stopActiveNotes();
      return;
    }

    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const schedule = getRingtoneSchedule();
    const playCycle = () => {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const baseTime = ctx.currentTime + 0.03;
      for (const note of schedule.notes) {
        try {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(note.frequencyHz, baseTime + note.startSec);
          gain.gain.setValueAtTime(0.0001, baseTime + note.startSec);
          gain.gain.exponentialRampToValueAtTime(0.12, baseTime + note.startSec + 0.02);
          gain.gain.exponentialRampToValueAtTime(
            0.0001,
            baseTime + note.startSec + note.durationSec
          );
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(baseTime + note.startSec);
          osc.stop(baseTime + note.startSec + note.durationSec + 0.02);
          activeNodesRef.current.push(osc);
          osc.onended = () => {
            activeNodesRef.current = activeNodesRef.current.filter((n) => n !== osc);
          };
        } catch {
          // ignore oscillator scheduling errors
        }
      }
    };

    playCycle();
    const intervalId = window.setInterval(playCycle, schedule.cycleDurationSec * 1000);
    return () => {
      window.clearInterval(intervalId);
      stopActiveNotes();
    };
  }, [screen, soundEnabled, stopActiveNotes]);

  // Reveal caller lines one every 2 seconds (or all at once if prefers-reduced-motion)
  useEffect(() => {
    if (screen !== 'call') return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setVisibleLinesCount(STAGE_CALLER_LINES.length);
      return;
    }

    setVisibleLinesCount(1);
    let shown = 1;
    const timer = window.setInterval(() => {
      shown += 1;
      setVisibleLinesCount(shown);
      if (shown >= STAGE_CALLER_LINES.length) {
        window.clearInterval(timer);
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [screen]);

  const cascadeResult = useMemo(() => {
    if (screen !== 'result' || outcome !== 'risky') return null;
    return computeStageCascadeResult(masterGraph, chosenAppIds, profile, STAGE_RISKY_ATTACK);
  }, [screen, outcome, masterGraph, chosenAppIds, profile]);

  const handleToggleApp = (appId: string) => {
    setChosenAppIds((prev) => toggleStageAppSelection(prev, appId));
  };

  const handleUseSampleApps = () => {
    setChosenAppIds(sampleAppIds.slice(0, STAGE_MAX_APPS));
  };

  const handleStart = () => {
    if (chosenAppIds.length < STAGE_MIN_APPS) return;
    unlockAudio();
    setOutcome(null);
    setScreen('ringing');
  };

  const handleAnswer = () => {
    stopActiveNotes();
    setScreen('call');
  };

  const handleDecline = () => {
    stopActiveNotes();
    setOutcome('good_call');
    setScreen('result');
  };

  const handleChoose = (choice: StageChoice) => {
    setOutcome(choice.isRisky ? 'risky' : 'good_call');
    setScreen('result');
  };

  const handleRunAgain = () => {
    stopActiveNotes();
    setOutcome(null);
    setVisibleLinesCount(0);
    setScreen('apps');
  };

  const handleExitClick = () => {
    closeAudioContext();
    onExit();
  };

  const canStart = chosenAppIds.length >= STAGE_MIN_APPS;
  const allLinesShown = visibleLinesCount >= STAGE_CALLER_LINES.length;

  return (
    <div
      data-stage-mode="true"
      className="min-h-screen bg-[#0D212B] text-[#FAF7F2] flex flex-col justify-between p-4 sm:p-8"
    >
      {/* Top bar: SIMULATION badge + Exit button */}
      <header className="w-full max-w-4xl mx-auto flex items-center justify-between gap-3">
        <span
          data-stage-badge="true"
          className="px-2.5 py-1 rounded-full border border-[#F2C97D]/60 bg-[#F2C97D]/15 text-[#FDE6B1] text-xs font-bold tracking-wider uppercase"
        >
          SIMULATION
        </span>

        <button
          type="button"
          data-stage-exit="true"
          onClick={handleExitClick}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
        >
          <X className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Exit</span>
        </button>
      </header>

      {/* Main Stage Content */}
      <main className="w-full max-w-4xl mx-auto my-auto py-6">
        {screen === 'apps' && (
          <section data-stage-screen="apps" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display font-bold text-2xl sm:text-3xl text-white">
                  Tap up to 5 apps you use
                </h1>
                <p className="text-sm sm:text-base text-[#C9D8DF] mt-1">
                  Your phone number (SIM) and primary email are always included.
                </p>
              </div>
              <span
                data-stage-app-counter="true"
                className="px-3.5 py-1.5 rounded-full bg-[#133847] border border-[#2D687D] text-sm font-bold text-white font-numeric"
              >
                {chosenAppIds.length} of {STAGE_MAX_APPS} chosen
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {selectableServices.map((svc) => {
                const selected = chosenAppIds.includes(svc.id);
                const disabled = !selected && chosenAppIds.length >= STAGE_MAX_APPS;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    data-stage-app-btn={svc.id}
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => handleToggleApp(svc.id)}
                    className={`min-h-[52px] px-3.5 py-2.5 rounded-xl border text-left text-sm sm:text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${
                      selected
                        ? 'border-[#38BDF8] bg-[#0F6E8C] text-white cursor-pointer'
                        : disabled
                        ? 'border-white/10 bg-white/5 text-white/45 cursor-not-allowed'
                        : 'border-white/20 bg-white/10 hover:bg-white/15 text-white cursor-pointer'
                    }`}
                  >
                    {svc.name}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                data-stage-sample-btn="true"
                onClick={handleUseSampleApps}
                className="px-4 py-2.5 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
              >
                Use sample apps
              </button>

              <button
                type="button"
                data-stage-start-btn="true"
                disabled={!canStart}
                onClick={handleStart}
                className="px-6 py-3 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-45 disabled:cursor-not-allowed text-[#062312] text-base font-bold focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              >
                START
              </button>
            </div>
          </section>
        )}

        {screen === 'ringing' && (
          <section
            data-stage-screen="ringing"
            className="text-center space-y-8 max-w-xl mx-auto py-8"
          >
            <div className="w-20 h-20 rounded-full bg-[#0F6E8C]/35 border-2 border-[#38BDF8] flex items-center justify-center mx-auto animate-pulse motion-reduce:animate-none">
              <PhoneIncoming className="w-9 h-9 text-[#7DD3FC]" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <p className="text-sm uppercase tracking-wider text-[#9BC0CE] font-semibold">
                Incoming call
              </p>
              <h1 className="font-display font-bold text-3xl sm:text-5xl text-white">
                Unknown number
              </h1>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                data-stage-answer-btn="true"
                onClick={handleAnswer}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#22C55E] hover:bg-[#16A34A] text-[#062312] text-base font-bold focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              >
                <Phone className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Answer</span>
              </button>

              <button
                type="button"
                data-stage-decline-btn="true"
                onClick={handleDecline}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#EF4444] hover:bg-[#DC2626] text-white text-base font-bold focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              >
                <PhoneOff className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Decline</span>
              </button>
            </div>

            <div>
              <button
                type="button"
                data-stage-sound-btn="true"
                onClick={() => setSoundEnabled((prev) => !prev)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Sound on</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Sound off</span>
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {screen === 'call' && (
          <section data-stage-screen="call" className="space-y-6 max-w-3xl mx-auto">
            <div className="space-y-4">
              {STAGE_CALLER_LINES.slice(0, visibleLinesCount).map((line, idx) => (
                <p
                  key={idx}
                  data-stage-caller-line={idx}
                  className="rounded-2xl border border-white/15 bg-white/10 p-5 font-display font-bold text-[20px] sm:text-[28px] leading-snug text-white"
                >
                  &ldquo;{line}&rdquo;
                </p>
              ))}
            </div>

            {allLinesShown && (
              <div data-stage-choices="true" className="space-y-3 pt-2">
                {STAGE_CHOICES.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    data-stage-choice-btn={choice.id}
                    onClick={() => handleChoose(choice)}
                    className="w-full text-left px-5 py-3.5 rounded-xl border border-white/25 bg-[#133847] hover:bg-[#0F6E8C] text-white text-base font-bold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {screen === 'result' && (
          <section
            data-stage-screen="result"
            className="max-w-2xl mx-auto rounded-2xl border border-white/20 bg-white/10 p-6 sm:p-8 space-y-5"
          >
            {outcome === 'risky' && cascadeResult ? (
              <div className="space-y-3">
                <p
                  data-stage-match-line="true"
                  className="text-base sm:text-lg font-semibold text-[#7DD3FC]"
                >
                  Closest match in this model: {getAttackDisplayName(STAGE_RISKY_ATTACK)}
                </p>
                <h1
                  data-stage-result-headline="true"
                  className="font-display font-bold text-2xl sm:text-4xl text-white font-numeric"
                >
                  {cascadeResult.blastRadius.accountsFallen} of {cascadeResult.blastRadius.accountsTotal} accounts exposed in this model
                </h1>
              </div>
            ) : (
              <p
                data-stage-good-call="true"
                className="text-lg sm:text-2xl font-display font-bold text-[#86EFAC] leading-relaxed"
              >
                {STAGE_GOOD_CALL_LINE}
              </p>
            )}

            <div>
              <button
                type="button"
                data-stage-run-again="true"
                onClick={handleRunAgain}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-[#0D212B] hover:bg-[#FAF7F2] text-sm sm:text-base font-bold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Run again</span>
              </button>
            </div>
          </section>
        )}
      </main>

      <footer className="w-full max-w-4xl mx-auto text-sm text-[#9BC0CE]">
        Teaching simulation · No sound or text is recorded or sent anywhere.
      </footer>
    </div>
  );
};
