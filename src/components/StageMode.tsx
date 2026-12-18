import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  FastForward,
  Phone,
  PhoneIncoming,
  PhoneOff,
  RotateCcw,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { QR_BASE_URL } from '../data/siteLinks';
import { buildQrUrl } from '../utils/qrLink';
import { getStageKeyAction } from '../utils/stageKeys';

export { getStageKeyAction };
import { AttackType, ProfileSettings, ServiceGraphData, ServiceNode } from '../types/graph';
import { CascadeResult, ProtectionBundle } from '../types/engine';
import { subsetGraph } from '../engine/graph';
import { applyProfileToGraph } from '../engine/profileGraph';
import { computeCascade, rankBundles } from '../engine/cascade';
import {
  formatAttackerReachedLine,
  formatExtraCheckLine,
  formatFakeClock,
  formatVictimNotificationLine,
  formatVictimRewoundLine,
  getFallOrderIds,
  getFallSchedule,
  getRingtoneSchedule,
  STAGE_CALLER_LINES,
  STAGE_CHOICES,
  STAGE_FEWER_EXPOSED_SENTENCE,
  STAGE_GOOD_CALL_LINE,
  STAGE_RISKY_ATTACK,
  STAGE_SIM_SWAP_OPENING_LOGS,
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
  attackType: AttackType = STAGE_RISKY_ATTACK,
  protections: readonly string[] = []
): CascadeResult {
  const withCoreIds = Array.from(new Set([...chosenAppIds, 'phone_number', 'primary_email']));
  const profiled = applyProfileToGraph(masterGraph, withCoreIds, profile);
  const sub = subsetGraph(profiled, withCoreIds);
  return computeCascade(sub, { type: attackType }, new Set<string>(protections));
}

export function getStageStrong2faBundle(
  masterGraph: ServiceGraphData,
  chosenAppIds: readonly string[],
  profile: ProfileSettings,
  attackType: AttackType = STAGE_RISKY_ATTACK
): ProtectionBundle | null {
  const withCoreIds = Array.from(new Set([...chosenAppIds, 'phone_number', 'primary_email']));
  const profiled = applyProfileToGraph(masterGraph, withCoreIds, profile);
  const sub = subsetGraph(profiled, withCoreIds);
  const bundles = rankBundles(sub, { type: attackType }, []);
  return bundles.find((b) => b.id === 'strong_2fa_everywhere') ?? null;
}

function prefersReducedMotionEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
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

  // Theatre state (local to Stage Mode, never stored)
  const [fallenTileIds, setFallenTileIds] = useState<string[]>([]);
  const [fallDone, setFallDone] = useState(false);
  const [appliedBundle, setAppliedBundle] = useState(false);
  const [rewoundIds, setRewoundIds] = useState<string[]>([]);
  const [rewindDone, setRewindDone] = useState(false);
  const [warningOpen, setWarningOpen] = useState(false);
  const [isDesktopLayout, setIsDesktopLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktopLayout(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, []);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeNodesRef = useRef<OscillatorNode[]>([]);
  const theatreTimersRef = useRef<number[]>([]);
  const qrBlockRef = useRef<HTMLDivElement | null>(null);
  const warningOverlayRef = useRef<HTMLDivElement | null>(null);
  const warningOpenerRef = useRef<HTMLElement | null>(null);
  const wasWarningOpenRef = useRef(false);

  const selectableServices: ServiceNode[] = useMemo(
    () => masterGraph.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email'),
    [masterGraph.nodes]
  );

  const clearTheatreTimers = useCallback(() => {
    for (const id of theatreTimersRef.current) {
      window.clearTimeout(id);
    }
    theatreTimersRef.current = [];
  }, []);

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
    clearTheatreTimers();
    stopActiveNotes();
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
    }
  }, [clearTheatreTimers, stopActiveNotes]);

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

  const playClickSound = useCallback(
    (frequencyHz: number) => {
      if (!soundEnabled) return;
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      try {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(frequencyHz, now);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.07);
      } catch {
        // ignore audio errors
      }
    },
    [soundEnabled]
  );

  // Cleanup audio & timers on unmount
  useEffect(() => {
    return () => {
      closeAudioContext();
    };
  }, [closeAudioContext]);

  // Theatre account list (chosen apps + primary_email, same set as part 1)
  const theatreAccounts: ServiceNode[] = useMemo(() => {
    const withEmail = Array.from(new Set([...chosenAppIds, 'primary_email']));
    return withEmail
      .map((id) => masterGraph.nodes.find((n) => n.id === id))
      .filter((n): n is ServiceNode => Boolean(n));
  }, [chosenAppIds, masterGraph.nodes]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of theatreAccounts) {
      map.set(node.id, node.name);
    }
    return map;
  }, [theatreAccounts]);

  const initialCascade = useMemo(() => {
    if (screen !== 'result' || outcome !== 'risky') return null;
    return computeStageCascadeResult(masterGraph, chosenAppIds, profile, STAGE_RISKY_ATTACK);
  }, [screen, outcome, masterGraph, chosenAppIds, profile]);

  const fallOrderIds = useMemo(() => {
    if (!initialCascade) return [];
    return getFallOrderIds(
      initialCascade,
      theatreAccounts.map((a) => a.id)
    );
  }, [initialCascade, theatreAccounts]);

  const strong2faBundle = useMemo(() => {
    if (screen !== 'result' || outcome !== 'risky') return null;
    return getStageStrong2faBundle(masterGraph, chosenAppIds, profile, STAGE_RISKY_ATTACK);
  }, [screen, outcome, masterGraph, chosenAppIds, profile]);

  const afterApplyCascade = useMemo(() => {
    if (!appliedBundle || !strong2faBundle) return null;
    return computeStageCascadeResult(
      masterGraph,
      chosenAppIds,
      profile,
      STAGE_RISKY_ATTACK,
      strong2faBundle.protections
    );
  }, [appliedBundle, strong2faBundle, masterGraph, chosenAppIds, profile]);

  const handleSkipTheatre = useCallback(() => {
    clearTheatreTimers();
    setFallenTileIds(fallOrderIds);
    setFallDone(true);
  }, [clearTheatreTimers, fallOrderIds]);

  const playWarningTone = useCallback(() => {
    if (!soundEnabled) return;
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    } catch {
      // continue silently if Web Audio is unavailable
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (warningOpen && !wasWarningOpenRef.current) {
      warningOpenerRef.current = document.activeElement as HTMLElement | null;
      wasWarningOpenRef.current = true;
      unlockAudio();
      playWarningTone();
      window.requestAnimationFrame(() => {
        warningOverlayRef.current?.focus();
      });
    } else if (!warningOpen && wasWarningOpenRef.current) {
      wasWarningOpenRef.current = false;
      const opener = warningOpenerRef.current;
      warningOpenerRef.current = null;
      if (opener && typeof opener.focus === 'function') {
        opener.focus();
      }
    }
  }, [warningOpen, unlockAudio, playWarningTone]);

  // W toggles warning; Escape closes warning or exits Stage Mode; S skips fall animation on theatre screen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = getStageKeyAction(
        e.key,
        warningOpen,
        screen === 'result' && outcome === 'risky' && !fallDone
      );
      if (action === 'toggle_warning') {
        e.preventDefault();
        setWarningOpen((prev) => !prev);
        return;
      }
      if (action === 'close_warning') {
        e.preventDefault();
        setWarningOpen(false);
        return;
      }
      if (action === 'exit') {
        e.preventDefault();
        closeAudioContext();
        onExit();
        return;
      }
      if (action === 'skip') {
        e.preventDefault();
        handleSkipTheatre();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeAudioContext, onExit, screen, outcome, fallDone, warningOpen, handleSkipTheatre]);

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

    if (prefersReducedMotionEnabled()) {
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

  // Run domino fall sequence in Theatre when risky outcome is chosen
  useEffect(() => {
    if (screen !== 'result' || outcome !== 'risky') return;

    clearTheatreTimers();
    setAppliedBundle(false);
    setRewoundIds([]);
    setRewindDone(false);

    if (fallOrderIds.length === 0 || prefersReducedMotionEnabled()) {
      setFallenTileIds(fallOrderIds);
      setFallDone(true);
      return;
    }

    setFallenTileIds([]);
    setFallDone(false);
    const schedule = getFallSchedule(fallOrderIds.length);
    schedule.forEach((step, idx) => {
      const tid = window.setTimeout(() => {
        const targetId = fallOrderIds[idx];
        setFallenTileIds((prev) => (prev.includes(targetId) ? prev : [...prev, targetId]));
        playClickSound(step.frequencyHz);
        if (idx === schedule.length - 1) {
          setFallDone(true);
        }
      }, step.offsetMs);
      theatreTimersRef.current.push(tid);
    });

    return () => clearTheatreTimers();
  }, [screen, outcome, fallOrderIds, clearTheatreTimers, playClickSound]);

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

  const handleApplyStrong2fa = () => {
    if (!strong2faBundle || appliedBundle) return;
    clearTheatreTimers();
    setFallenTileIds(fallOrderIds);
    setFallDone(true);
    setAppliedBundle(true);

    const nextCascade = computeStageCascadeResult(
      masterGraph,
      chosenAppIds,
      profile,
      STAGE_RISKY_ATTACK,
      strong2faBundle.protections
    );
    const nextExposedSet = new Set(nextCascade.exposed);
    const risingOrder = [...fallOrderIds].reverse().filter((id) => !nextExposedSet.has(id));

    if (risingOrder.length === 0 || prefersReducedMotionEnabled()) {
      setRewoundIds(risingOrder);
      setRewindDone(true);
      return;
    }

    setRewoundIds([]);
    setRewindDone(false);
    risingOrder.forEach((id, idx) => {
      const tid = window.setTimeout(() => {
        setRewoundIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        playClickSound(440 + idx * 35);
        if (idx === risingOrder.length - 1) {
          setRewindDone(true);
        }
      }, 220 * (idx + 1));
      theatreTimersRef.current.push(tid);
    });
  };

  const handleRunAgain = () => {
    clearTheatreTimers();
    stopActiveNotes();
    setOutcome(null);
    setVisibleLinesCount(0);
    setFallenTileIds([]);
    setFallDone(false);
    setAppliedBundle(false);
    setRewoundIds([]);
    setRewindDone(false);
    setScreen('apps');
  };

  const handleExitClick = () => {
    closeAudioContext();
    onExit();
  };

  const canStart = chosenAppIds.length >= STAGE_MIN_APPS;
  const allLinesShown = visibleLinesCount >= STAGE_CALLER_LINES.length;

  const fallenSet = useMemo(() => new Set(fallenTileIds), [fallenTileIds]);
  const rewoundSet = useMemo(() => new Set(rewoundIds), [rewoundIds]);
  const currentlyExposedTileSet = useMemo(() => {
    const next = new Set<string>();
    for (const id of fallenSet) {
      if (!rewoundSet.has(id)) next.add(id);
    }
    return next;
  }, [fallenSet, rewoundSet]);

  const activeCascade = appliedBundle && afterApplyCascade && rewindDone
    ? afterApplyCascade
    : initialCascade;

  const partialTileSet = useMemo(
    () => new Set(activeCascade?.partial ?? []),
    [activeCascade]
  );

  const accountsTotal =
    afterApplyCascade?.blastRadius.accountsTotal ??
    initialCascade?.blastRadius.accountsTotal ??
    theatreAccounts.length;

  const displayedExposedCount = appliedBundle && afterApplyCascade && rewindDone
    ? afterApplyCascade.blastRadius.accountsFallen
    : currentlyExposedTileSet.size;

  const qrUrl = useMemo(
    () => buildQrUrl(QR_BASE_URL, STAGE_RISKY_ATTACK, chosenAppIds),
    [chosenAppIds]
  );

  const qrHost = useMemo(() => {
    try {
      return new URL(QR_BASE_URL).host;
    } catch {
      return QR_BASE_URL;
    }
  }, []);

  const showQrBlock = Boolean(
    qrUrl &&
      ((screen === 'result' && outcome !== 'risky') ||
        (screen === 'result' && outcome === 'risky' && appliedBundle && rewindDone))
  );

  useEffect(() => {
    if (!showQrBlock) return;
    if (outcome === 'risky' && isDesktopLayout) return;
    const rafId = window.requestAnimationFrame(() => {
      if (qrBlockRef.current && typeof qrBlockRef.current.scrollIntoView === 'function') {
        qrBlockRef.current.scrollIntoView({ block: 'center' });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showQrBlock, outcome, isDesktopLayout]);

  const renderTakeHomeQr = (layout: 'row' | 'stacked' = 'row') => {
    if (!qrUrl) return null;
    const isStacked = layout === 'stacked';
    return (
      <div
        ref={qrBlockRef}
        data-stage-qr-block="true"
        className={
          isStacked
            ? 'rounded-2xl border border-white/20 bg-white/10 p-4 flex flex-col items-center gap-3 text-center'
            : 'rounded-2xl border border-white/20 bg-white/10 p-5 flex flex-col sm:flex-row items-center gap-5'
        }
      >
        <div
          data-stage-qr-box="true"
          className={
            isStacked
              ? 'inline-block bg-[#FFFFFF] p-2.5 rounded-xl shrink-0'
              : 'inline-block bg-[#FFFFFF] p-3 rounded-xl shrink-0'
          }
        >
          <QRCodeSVG
            value={qrUrl}
            size={220}
            level="M"
            bgColor="#FFFFFF"
            fgColor="#000000"
            marginSize={4}
            className={
              isStacked
                ? 'w-[208px] h-[208px] block'
                : 'w-[184px] h-[184px] sm:w-[220px] sm:h-[220px] block'
            }
          />
        </div>
        <div className={isStacked ? 'space-y-1.5 text-center' : 'space-y-2 text-center sm:text-left'}>
          <h2 className="text-lg sm:text-xl font-display font-bold text-[#FAF7F2]">
            Take your card with you
          </h2>
          <p className="text-sm sm:text-base text-[#D7E6EC] leading-relaxed">
            Scan with your phone camera. Opens an emergency card for the apps you chose, in this model.
          </p>
          <p data-stage-qr-host="true" className="text-sm font-mono text-[#9BC0CE]">
            {qrHost}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div
      data-stage-mode="true"
      className="min-h-screen bg-[#0D212B] text-[#FAF7F2] flex flex-col justify-between p-4 sm:p-6 lg:py-5 lg:px-8"
    >
      {/* Top bar: SIMULATION badge + Sound toggle (when ringing/theatre) + Exit button */}
      <header className="w-full max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            data-stage-badge="true"
            className="px-2.5 py-1 rounded-full border border-[#F2C97D]/60 bg-[#F2C97D]/15 text-[#FDE6B1] text-xs font-bold tracking-wider uppercase"
          >
            SIMULATION
          </span>
          {(screen === 'ringing' || screen === 'call' || (screen === 'result' && outcome === 'risky')) && (
            <button
              type="button"
              data-stage-sound-btn="true"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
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
          )}
        </div>

        <button
          type="button"
          data-stage-exit="true"
          onClick={handleExitClick}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
        >
          <X className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Exit</span>
        </button>
      </header>

      {/* Main Stage Content */}
      <main className="w-full max-w-6xl mx-auto my-auto py-5">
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
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left text-sm sm:text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${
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
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
              >
                Use sample apps
              </button>

              <div className="flex flex-wrap items-center gap-3">
                {!canStart && (
                  <p data-stage-start-cue="true" className="text-sm text-[#D7E6EC]">
                    Pick at least 3 apps, or tap Use sample apps
                  </p>
                )}
                <button
                  type="button"
                  data-stage-start-btn="true"
                  disabled={!canStart}
                  onClick={handleStart}
                  className="min-h-[44px] px-6 py-3 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-45 disabled:cursor-not-allowed text-[#062312] text-base font-bold focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
                >
                  START
                </button>
              </div>
            </div>
            <p className="text-sm text-[#D7E6EC]">
              Presenter: press W to show the SIM signal warning.
            </p>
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
                className="inline-flex items-center gap-2 min-h-[44px] px-7 py-3.5 rounded-full bg-[#22C55E] hover:bg-[#16A34A] text-[#062312] text-base font-bold focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              >
                <Phone className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Answer</span>
              </button>

              <button
                type="button"
                data-stage-decline-btn="true"
                onClick={handleDecline}
                className="inline-flex items-center gap-2 min-h-[44px] px-7 py-3.5 rounded-full bg-[#EF4444] hover:bg-[#DC2626] text-white text-base font-bold focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              >
                <PhoneOff className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Decline</span>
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
                    className="w-full min-h-[44px] text-left px-5 py-3.5 rounded-xl border border-white/25 bg-[#133847] hover:bg-[#0F6E8C] text-white text-base font-bold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {screen === 'result' && outcome !== 'risky' && (
          <section
            data-stage-screen="result"
            className="max-w-2xl mx-auto rounded-2xl border border-white/20 bg-white/10 p-6 sm:p-8 space-y-5"
          >
            <p
              data-stage-good-call="true"
              className="text-lg sm:text-2xl font-display font-bold text-[#86EFAC] leading-relaxed"
            >
              {STAGE_GOOD_CALL_LINE}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-stage-run-again="true"
                onClick={handleRunAgain}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-[#0D212B] hover:bg-[#FAF7F2] text-sm sm:text-base font-bold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Run again</span>
              </button>
              <button
                type="button"
                data-stage-see-risky-btn="true"
                onClick={() => setOutcome('risky')}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 text-white text-sm sm:text-base font-bold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
              >
                See what happens if someone shares the code →
              </button>
            </div>
            {renderTakeHomeQr()}
          </section>
        )}

        {screen === 'result' && outcome === 'risky' && (
          <section data-stage-screen="theatre" className="space-y-5">
            {/* Theatre Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p
                  data-stage-match-line="true"
                  className="text-sm sm:text-base font-semibold text-[#7DD3FC]"
                >
                  Closest match in this model: {getAttackDisplayName(STAGE_RISKY_ATTACK)}
                </p>
                <h1
                  data-stage-result-headline="true"
                  className="font-display font-bold text-2xl sm:text-3xl text-white font-numeric"
                >
                  {appliedBundle && rewindDone
                    ? `${displayedExposedCount} of ${accountsTotal} accounts still exposed in this model`
                    : `${displayedExposedCount} of ${accountsTotal} accounts exposed in this model`}
                </h1>
              </div>

              {!fallDone && (
                <button
                  type="button"
                  data-stage-skip-btn="true"
                  onClick={handleSkipTheatre}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 text-white text-sm font-bold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
                >
                  <FastForward className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Skip (S)</span>
                </button>
              )}
            </div>

            {/* Three Panels: Desktop side-by-side (lg:grid-cols-3), Phone stacked (tiles, log, notifications) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              {/* 1. Tiles Panel */}
              <div
                data-stage-panel="tiles"
                className="rounded-2xl border border-white/20 bg-white/10 p-4 space-y-3"
              >
                <h2 className="font-display font-bold text-base text-white">
                  Your chosen accounts
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
                  {theatreAccounts.map((acct) => {
                    const isExposed = currentlyExposedTileSet.has(acct.id);
                    const isPartial = isExposed && partialTileSet.has(acct.id);
                    return (
                      <div
                        key={acct.id}
                        data-stage-tile={acct.id}
                        data-stage-tile-state={isExposed ? (isPartial ? 'partial' : 'exposed') : 'not_reached'}
                        className={`domino-tile rounded-xl border p-3 transition-all duration-300 motion-reduce:transition-none ${
                          isPartial
                            ? 'domino-tile-partial border-[#F6B45E] bg-[#FFF5E2] text-[#7A4B00]'
                            : isExposed
                            ? 'domino-tile-exposed border-[#F2B5AE] bg-[#FEF0EE] text-[#841A10]'
                            : 'domino-tile-standing border-[#9CD9BA] bg-[#EAF7F0] text-[#0C472B]'
                        }`}
                      >
                        <div className="font-bold text-sm leading-snug break-words">
                          {acct.name}
                        </div>
                        <div className="mt-1.5 flex items-center gap-1 text-sm font-semibold">
                          {isPartial ? (
                            <>
                              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>PIN is the last barrier</span>
                            </>
                          ) : isExposed ? (
                            <>
                              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Exposed</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Not reached</span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. Middle Column: QR card on desktop after rewind, otherwise Attacker Log */}
              {isDesktopLayout && appliedBundle && rewindDone ? (
                renderTakeHomeQr('stacked')
              ) : (
                <div
                  data-stage-panel="log"
                  className="rounded-2xl border border-white/20 bg-[#07151C] p-4 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-[#7DD3FC] shrink-0" aria-hidden="true" />
                    <h2 className="font-display font-bold text-base text-white">
                      What the attacker sees (simulated)
                    </h2>
                  </div>
                  <ul data-stage-attacker-log="true" className="space-y-1.5 text-sm text-[#E2EEF3]">
                    {STAGE_SIM_SWAP_OPENING_LOGS.map((line, idx) => (
                      <li key={`open-${idx}`} className="leading-relaxed">
                        <span className="font-numeric text-[#7DD3FC] mr-1.5">
                          {formatFakeClock(idx)}
                        </span>
                        <span>{line}</span>
                      </li>
                    ))}
                    {fallenTileIds.map((id, idx) => (
                      <li key={`fall-${id}`} className="leading-relaxed text-[#FCA5A5]">
                        <span className="font-numeric text-[#7DD3FC] mr-1.5">
                          {formatFakeClock(STAGE_SIM_SWAP_OPENING_LOGS.length + idx)}
                        </span>
                        <span>{formatAttackerReachedLine(accountNameById.get(id) ?? id)}</span>
                      </li>
                    ))}
                    {rewoundIds.map((id, idx) => (
                      <li key={`rise-${id}`} className="leading-relaxed text-[#86EFAC]">
                        <span className="font-numeric text-[#7DD3FC] mr-1.5">
                          {formatFakeClock(
                            STAGE_SIM_SWAP_OPENING_LOGS.length + fallenTileIds.length + idx
                          )}
                        </span>
                        <span>{formatExtraCheckLine(accountNameById.get(id) ?? id)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 3. Notifications Panel */}
              <div
                data-stage-panel="notifications"
                className="rounded-2xl border border-white/20 bg-white/10 p-4 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#FDE6B1] shrink-0" aria-hidden="true" />
                  <h2 className="font-display font-bold text-base text-white">
                    What the victim sees (simulated)
                  </h2>
                </div>
                {fallenTileIds.length === 0 ? (
                  <p className="text-sm text-[#C9D8DF]">No sign-in alerts yet.</p>
                ) : (
                  <ul data-stage-victim-alerts="true" className="space-y-2 text-sm text-white">
                    {fallenTileIds.map((id) => {
                      const name = accountNameById.get(id) ?? id;
                      const isStillExposed = currentlyExposedTileSet.has(id);
                      return (
                        <li
                          key={`notif-${id}`}
                          className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 leading-snug"
                        >
                          {isStillExposed
                            ? formatVictimNotificationLine(name)
                            : formatVictimRewoundLine(name)}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            {/* Action Bar after fall finishes: Apply bundle + Fewer exposed sentence + Run again */}
            {fallDone && (
              <div
                data-stage-theatre-actions="true"
                className="rounded-2xl border border-white/20 bg-white/10 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex flex-wrap items-center gap-3">
                  {strong2faBundle && !appliedBundle && (
                    <button
                      type="button"
                      data-stage-apply-btn="true"
                      onClick={handleApplyStrong2fa}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-[#062312] text-sm sm:text-base font-bold focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
                    >
                      Apply: {strong2faBundle.label}
                    </button>
                  )}

                  {appliedBundle && rewindDone && (
                    <p
                      data-stage-fewer-sentence="true"
                      className="text-sm sm:text-base font-semibold text-[#86EFAC]"
                    >
                      {STAGE_FEWER_EXPOSED_SENTENCE}
                    </p>
                  )}
                </div>

                {(!appliedBundle || rewindDone) && (
                  <button
                    type="button"
                    data-stage-run-again="true"
                    onClick={handleRunAgain}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-[#0D212B] hover:bg-[#FAF7F2] text-sm sm:text-base font-bold focus-visible:outline-2 focus-visible:outline-[#38BDF8] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Run again</span>
                  </button>
                )}
              </div>
            )}

            {!isDesktopLayout && appliedBundle && rewindDone && renderTakeHomeQr('row')}
          </section>
        )}
      </main>

      <footer className="w-full max-w-6xl mx-auto text-sm text-[#9BC0CE]">
        Teaching simulation · No sound or text is recorded or sent anywhere.
      </footer>

      {warningOpen && (
        <div
          ref={warningOverlayRef}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="stage-warning-title"
          tabIndex={-1}
          data-stage-warning-overlay="true"
          onClick={() => setWarningOpen(false)}
          className="fixed inset-0 z-50 bg-[#7F1D1D] text-white flex flex-col justify-between p-6 sm:p-10 cursor-pointer outline-none"
        >
          <div>
            <span className="inline-block px-2.5 py-1 rounded-full border border-[#F2C97D]/60 bg-[#F2C97D]/15 text-[#FDE6B1] text-xs font-bold tracking-wider uppercase">
              SIMULATION
            </span>
          </div>

          <div className="max-w-3xl mx-auto text-center space-y-5">
            <h2
              id="stage-warning-title"
              className="font-display font-bold text-3xl sm:text-5xl text-white leading-tight"
            >
              SIM SIGNAL LOST — possible warning sign
            </h2>
            <p className="text-base sm:text-xl text-white/95 leading-relaxed">
              This is a warning sign, not proof of a SIM swap. If you did not cause it, call your mobile company and 1930.
            </p>
          </div>

          <div className="text-center text-sm text-white/80">
            Click anywhere, press W, or press Escape to close
          </div>
        </div>
      )}
    </div>
  );
};
