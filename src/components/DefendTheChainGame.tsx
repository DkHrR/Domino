import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Gamepad2,
  HelpCircle,
  Inbox,
  KeyRound,
  LockKeyhole,
  RotateCcw,
  Shield,
  Smartphone,
} from 'lucide-react';
import {
  AttackConfig,
  AttackType,
  ServiceGraphData,
  ServiceNode,
} from '../types/graph';
import { computeCascade, rankBundles } from '../engine/cascade';
import { DEFAULT_PROFILE_SETTINGS, applyProfileToGraph } from '../engine/profileGraph';
import { subsetGraph } from '../engine/graph';
import { buildDefaultPasswordLeakedConfig } from './AttackBar';
import {
  buildRoundQuiz,
  GamePickRecord,
  QuizQuestion,
} from '../utils/gameQuiz';
import { computeBestGameMoves } from '../utils/gameBestMoves';

export { type GamePickRecord } from '../utils/gameQuiz';

export function buildGameAttackConfig(
  type: AttackType,
  nodes: readonly ServiceNode[]
): AttackConfig {
  if (type === 'password_leaked') {
    const selectableNodes = nodes.filter(
      (n) => n.id !== 'phone_number' && n.id !== 'primary_email'
    );
    return buildDefaultPasswordLeakedConfig(selectableNodes);
  }
  return { type };
}

export const QUICK_DEMO_PRESET_IDS = [
  'whatsapp',
  'instagram',
  'facebook',
  'phonepe',
  'google_pay',
  'amazon',
  'netflix',
  'linkedin',
  'telegram',
];

const MAX_PICKS = 3;

/**
 * Illustrated SVG silhouettes (SIM, Phone, Envelope, Key) for the four attack choices.
 */
const AttackSilhouette: React.FC<{ type: AttackType; className?: string }> = ({
  type,
  className = 'w-7 h-7',
}) => {
  switch (type) {
    case 'sim_swap':
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
          <path
            d="M8 4h11l5 5v17a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <rect
            x="10.5"
            y="14"
            width="11"
            height="9"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <line x1="16" y1="14" x2="16" y2="23" stroke="currentColor" strokeWidth="1.5" />
          <line x1="10.5" y1="18.5" x2="21.5" y2="18.5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
    case 'phone_stolen':
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
          <rect
            x="8"
            y="3.5"
            width="16"
            height="25"
            rx="3"
            stroke="currentColor"
            strokeWidth="2.1"
          />
          <line x1="13" y1="7" x2="19" y2="7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="16" cy="24.5" r="1.4" fill="currentColor" />
        </svg>
      );
    case 'email_hacked':
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
          <rect
            x="4"
            y="7"
            width="24"
            height="18"
            rx="2.5"
            stroke="currentColor"
            strokeWidth="2.1"
          />
          <path
            d="M5 8.5 16 17l11-8.5"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'password_leaked':
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
          <circle cx="11" cy="16" r="5" stroke="currentColor" strokeWidth="2.1" />
          <circle cx="10.5" cy="16" r="1.4" fill="currentColor" />
          <path
            d="M16 16h11m-4 0v4m4-4v3"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};



const GAME_ATTACKS: Array<{
  type: AttackType;
  label: string;
  summary: string;
  accentClass: string;
}> = [
  {
    type: 'sim_swap',
    label: 'Sim swap fraud',
    summary: 'A duplicate SIM captures your SMS codes.',
    accentClass: 'bg-[#124B60] text-[#8CE2F7]',
  },
  {
    type: 'phone_stolen',
    label: 'Stolen phone',
    summary: 'An unlocked handset with an active SIM is taken.',
    accentClass: 'bg-[#4E3610] text-[#FFD48A]',
  },
  {
    type: 'email_hacked',
    label: 'Breached email',
    summary: 'Your primary Gmail inbox is opened.',
    accentClass: 'bg-[#252E5B] text-[#B8C4FF]',
  },
  {
    type: 'password_leaked',
    label: 'Leaked password',
    summary: 'One reused password leaks and spreads.',
    accentClass: 'bg-[#3B2158] text-[#DFB8FF]',
  },
];

const BUNDLE_ORDER: Record<string, number> = {
  strong_2fa_everywhere: 0,
  phone_theft_basics: 1,
  separate_email_everywhere: 2,
  unique_passwords_everywhere: 3,
};

function renderBundleIcon(bundleId: string): React.ReactNode {
  switch (bundleId) {
    case 'strong_2fa_everywhere':
      return <LockKeyhole className="w-5 h-5 shrink-0" />;
    case 'phone_theft_basics':
      return <Smartphone className="w-5 h-5 shrink-0" />;
    case 'separate_email_everywhere':
      return <Inbox className="w-5 h-5 shrink-0" />;
    case 'unique_passwords_everywhere':
      return <KeyRound className="w-5 h-5 shrink-0" />;
    default:
      return <Shield className="w-5 h-5 shrink-0" />;
  }
}

function describeBundleCoverage(bundleId: string, fixCount: number): string {
  switch (bundleId) {
    case 'strong_2fa_everywhere':
      return `Adds non-SMS two-step login across ${fixCount} modelled accounts.`;
    case 'phone_theft_basics':
      return 'Adds a biometric screen lock and SIM PIN on this handset.';
    case 'separate_email_everywhere':
      return `Links ${fixCount} accounts to a separate recovery email.`;
    case 'unique_passwords_everywhere':
      return fixCount > 0
        ? `Gives distinct passwords to ${fixCount} apps sharing the leaked one.`
        : 'Replaces reused passwords when a password leak is active.';
    default:
      return `${fixCount} settings in this model.`;
  }
}

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

const DominoPips: React.FC<{ count: number; dotClass: string }> = ({
  count,
  dotClass,
}) => {
  const coords = PIP_LAYOUTS[Math.max(1, Math.min(6, count))] ?? PIP_LAYOUTS[1];
  return (
    <div
      aria-hidden="true"
      className="grid grid-cols-3 grid-rows-3 gap-1 w-9 h-9 p-1 place-items-center shrink-0"
    >
      {[0, 1, 2].map((row) =>
        [0, 1, 2].map((col) => {
          const active = coords.some(([c, r]) => c === col && r === row);
          return (
            <span
              key={`${row}-${col}`}
              className={`w-2 h-2 rounded-full ${active ? `${dotClass} domino-pip-inset` : 'bg-transparent'}`}
            />
          );
        })
      )}
    </div>
  );
};

interface InternalGamePick extends GamePickRecord {
  recoveredIds: string[];
}

interface DefendTheChainGameProps {
  baseGraph: ServiceGraphData;
  onExitGame: () => void;
}

export const DefendTheChainGame: React.FC<DefendTheChainGameProps> = ({
  baseGraph,
  onExitGame,
}) => {
  // Always isolated against the fixed 10-account Quick demo graph
  const quickDemoGraph = useMemo(() => {
    const profiled = applyProfileToGraph(
      baseGraph,
      QUICK_DEMO_PRESET_IDS,
      DEFAULT_PROFILE_SETTINGS
    );
    return subsetGraph(profiled, QUICK_DEMO_PRESET_IDS);
  }, [baseGraph]);

  const gameAccounts = useMemo(
    () => quickDemoGraph.nodes.filter((n) => n.id !== 'phone_number'),
    [quickDemoGraph.nodes]
  );

  const [selectedAttackType, setSelectedAttackType] = useState<AttackType | null>(null);
  const [enabledProtections, setEnabledProtections] = useState<Set<string>>(() => new Set());
  const [picks, setPicks] = useState<InternalGamePick[]>([]);
  const [animatedTileIds, setAnimatedTileIds] = useState<Set<string>>(() => new Set());
  const [showBestMoves, setShowBestMoves] = useState(false);

  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizFinished, setQuizFinished] = useState(false);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, []);

  const gameAttack: AttackConfig | null = useMemo(() => {
    if (!selectedAttackType) return null;
    return buildGameAttackConfig(selectedAttackType, quickDemoGraph.nodes);
  }, [selectedAttackType, quickDemoGraph.nodes]);

  const baselineCascade = useMemo(() => {
    if (!gameAttack) return null;
    return computeCascade(quickDemoGraph, gameAttack, new Set());
  }, [quickDemoGraph, gameAttack]);

  const currentCascade = useMemo(() => {
    if (!gameAttack) return null;
    return computeCascade(quickDemoGraph, gameAttack, enabledProtections);
  }, [quickDemoGraph, gameAttack, enabledProtections]);

  const availableBundles = useMemo(() => {
    if (!gameAttack) return [];
    const raw = rankBundles(quickDemoGraph, gameAttack, []);
    return [...raw].sort(
      (a, b) => (BUNDLE_ORDER[a.id] ?? 99) - (BUNDLE_ORDER[b.id] ?? 99)
    );
  }, [quickDemoGraph, gameAttack]);

  const accountNameById = useMemo(
    () => new Map(gameAccounts.map((a) => [a.id, a.name])),
    [gameAccounts]
  );

  const bestMovesResult = useMemo(() => {
    if (!gameAttack) return null;
    return computeBestGameMoves(quickDemoGraph, gameAttack, availableBundles, MAX_PICKS);
  }, [quickDemoGraph, gameAttack, availableBundles]);

  const currentExposedIds = useMemo(() => {
    if (!currentCascade) return new Set<string>();
    return new Set(currentCascade.fallen.filter((id) => id !== 'phone_number'));
  }, [currentCascade]);

  const currentPartialIds = useMemo(() => {
    if (!currentCascade) return new Set<string>();
    return new Set(currentCascade.partial.filter((id) => id !== 'phone_number'));
  }, [currentCascade]);

  const startingExposed = baselineCascade?.blastRadius.accountsFallen ?? 0;
  const totalAccounts = gameAccounts.length;
  const currentExposed = currentCascade?.blastRadius.accountsFallen ?? startingExposed;
  const currentPartialCount = currentPartialIds.size;
  const isRoundComplete =
    gameAttack !== null && (currentExposed === 0 || picks.length >= MAX_PICKS);
  const score = Math.max(0, startingExposed - currentExposed);
  const latestPick = picks.length > 0 ? picks[picks.length - 1] : null;
  const latestRecoveredSet = useMemo(
    () => new Set(latestPick?.recoveredIds ?? []),
    [latestPick]
  );

  const quizQuestions: QuizQuestion[] = useMemo(() => {
    if (!selectedAttackType || picks.length === 0) return [];
    return buildRoundQuiz(selectedAttackType, picks, totalAccounts);
  }, [selectedAttackType, picks, totalAccounts]);

  const resetQuizState = () => {
    setIsQuizOpen(false);
    setQuizIndex(0);
    setQuizAnswers({});
    setQuizFinished(false);
  };

  const handleChooseAttack = (type: AttackType) => {
    const nextAtk = buildGameAttackConfig(type, quickDemoGraph.nodes);
    const base = computeCascade(quickDemoGraph, nextAtk, new Set());
    const tippedIds = base.fallen.filter((id) => id !== 'phone_number');

    setSelectedAttackType(type);
    setEnabledProtections(new Set());
    setPicks([]);
    setAnimatedTileIds(new Set(tippedIds));
    setShowBestMoves(false);
    resetQuizState();
  };

  const handleReplay = () => {
    const baseTipped = baselineCascade
      ? baselineCascade.fallen.filter((id) => id !== 'phone_number')
      : [];
    setEnabledProtections(new Set());
    setPicks([]);
    setAnimatedTileIds(new Set(baseTipped));
    setShowBestMoves(false);
    resetQuizState();
  };

  const handleTryAnotherAttack = () => {
    setSelectedAttackType(null);
    setEnabledProtections(new Set());
    setPicks([]);
    setAnimatedTileIds(new Set());
    setShowBestMoves(false);
    resetQuizState();
  };

  const handlePickBundle = (bundleId: string, bundleLabel: string, protections: string[]) => {
    if (!gameAttack || isRoundComplete) return;
    if (picks.some((p) => p.bundleId === bundleId)) return;

    const beforeIds = currentCascade
      ? currentCascade.fallen.filter((id) => id !== 'phone_number')
      : [];
    const prevCount = beforeIds.length;

    const nextSet = new Set(enabledProtections);
    for (const p of protections) {
      nextSet.add(p);
    }

    const nextCascade = computeCascade(quickDemoGraph, gameAttack, nextSet);
    const afterIds = nextCascade.fallen.filter((id) => id !== 'phone_number');
    const afterSet = new Set(afterIds);
    const recoveredIds = beforeIds.filter((id) => !afterSet.has(id));
    const newCount = nextCascade.blastRadius.accountsFallen;
    const delta = prevCount - newCount;

    setEnabledProtections(nextSet);
    // Animate ONLY pieces whose exposed state changed on this move
    setAnimatedTileIds(new Set(recoveredIds));
    setPicks((prev) => [
      ...prev,
      {
        turn: prev.length + 1,
        bundleId,
        bundleLabel,
        prevCount,
        newCount,
        delta,
        recoveredIds,
      },
    ]);
  };

  const handleAnswerQuiz = (questionIdx: number, choiceIdx: number) => {
    setQuizAnswers((prev) => {
      if (Object.prototype.hasOwnProperty.call(prev, questionIdx)) {
        return prev;
      }
      return { ...prev, [questionIdx]: choiceIdx };
    });
  };

  const quizCorrectCount = quizQuestions.reduce(
    (sum, q, idx) => (quizAnswers[idx] === q.correctIndex ? sum + 1 : sum),
    0
  );

  const activeAttackMeta = GAME_ATTACKS.find((a) => a.type === selectedAttackType) ?? null;

  const renderDominoTile = (acct: ServiceGraphData['nodes'][number], idx: number) => {
    const isExposed = currentExposedIds.has(acct.id);
    const isPartial = currentPartialIds.has(acct.id);
    const isJustRecovered = latestRecoveredSet.has(acct.id);
    const shouldAnimate = !prefersReducedMotion && animatedTileIds.has(acct.id);

    const tileState: 'standing' | 'leaning' | 'exposed' = !gameAttack
      ? 'standing'
      : isPartial
      ? 'leaning'
      : isExposed
      ? 'exposed'
      : 'standing';

    const stateClass = !gameAttack
      ? 'domino-tile-neutral'
      : tileState === 'leaning'
      ? 'domino-tile-leaning'
      : tileState === 'exposed'
      ? 'domino-tile-exposed'
      : 'domino-tile-standing';

    const dotClass =
      !gameAttack
        ? 'bg-[#182338]'
        : tileState === 'leaning'
        ? 'bg-[#7A4B00]'
        : tileState === 'exposed'
        ? 'bg-[#841A10]'
        : 'bg-[#0C472B]';
    const pipCount = (idx % 6) + 1;
    const staggerDelayMs = shouldAnimate && picks.length === 0 ? idx * 35 : 0;

    return (
      <div
        key={acct.id}
        data-game-tile={acct.id}
        data-game-tile-state={tileState}
        data-game-just-recovered={isJustRecovered ? 'true' : 'false'}
        data-game-tile-animated={shouldAnimate ? 'true' : 'false'}
        style={{ transitionDelay: `${staggerDelayMs}ms` }}
        className={`domino-tile ${
          shouldAnimate ? 'domino-tile-animate' : 'domino-tile-static'
        } ${stateClass} ${
          isJustRecovered ? 'domino-tile-recovered' : ''
        } rounded-[14px] overflow-hidden px-2.5 py-2 sm:p-2.5 sm:min-h-[164px] sm:w-full sm:max-w-[164px] sm:mx-auto flex sm:flex-col items-center sm:items-stretch justify-between gap-2`}
      >
        {/* Inset Pip Half */}
        <div className="flex sm:flex-col items-center justify-center sm:py-2 sm:px-2 sm:bg-black/5 sm:border-b-2 sm:border-black/15 border-r-2 sm:border-r-0 border-black/15 pr-2 shrink-0 relative">
          <DominoPips count={pipCount} dotClass={dotClass} />
          <span
            aria-hidden="true"
            className="hidden sm:block w-2 h-2 rounded-full bg-current/35 absolute -bottom-[5px]"
          />
        </div>

        {/* Lower Label Half */}
        <div className="flex-1 min-w-0 sm:pt-1.5 flex flex-col justify-between text-left sm:text-center gap-1">
          <div className="font-bold text-sm sm:text-base leading-snug break-words">
            {acct.name}
          </div>
          <div className="text-sm font-bold flex items-center sm:justify-center gap-1 leading-tight">
            {!gameAttack ? (
              <>
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Not reached</span>
              </>
            ) : tileState === 'leaning' ? (
              <>
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>PIN is the last barrier</span>
              </>
            ) : tileState === 'exposed' ? (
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
      </div>
    );
  };

  const boardDominoRows = (
    <div data-game-tiles-grid="true" className="space-y-3 sm:space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3.5 sm:pr-8">
        {gameAccounts.slice(0, 5).map((acct, i) => renderDominoTile(acct, i))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3.5 sm:pl-8">
        {gameAccounts.slice(5, 10).map((acct, i) => renderDominoTile(acct, i + 5))}
      </div>
    </div>
  );

  return (
    <section
      data-defend-game="true"
      aria-label="Defend the chain offline game"
      className="domino-arcade-stage w-full min-h-[calc(100vh-76px)] text-[#FAF5EB]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5">
        {/* Integrated Dark Top Bar (no white form card wrapper) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-3.5">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-[#9DF0C5] shrink-0">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-arcade font-extrabold uppercase text-2xl sm:text-4xl text-[#FAF5EB] leading-none">
                Defend the chain
              </h2>
              <p className="text-sm sm:text-base text-[#BDD6DF] mt-1">
                Ten accounts. Three moves. How many can you keep standing?
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {gameAttack && !isRoundComplete && (
              <button
                type="button"
                onClick={handleReplay}
                data-game-replay="true"
                className="coach-btn min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 text-sm font-bold border border-[#5EB5CE]/45 bg-[#103B4C] hover:bg-[#174F66] text-[#E6F7FC] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Replay</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExitGame}
              data-game-exit="true"
              className="coach-btn min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold border border-white/25 bg-white/8 hover:bg-white/15 text-[#FAF5EB] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Back to simulator</span>
            </button>
          </div>
        </div>

        {/* ============================================================
            STATE 1: OPENING COMPOSITION (10 standing domino tiles + 4 triggers)
            ============================================================ */}
        {!gameAttack ? (
          <div
            data-game-board="true"
            data-game-state="opening"
            className="domino-tabletop p-4 sm:p-6 space-y-5"
          >
            <div
              data-game-opening-scene="true"
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-white/15 pb-3"
            >
              <div className="space-y-1">
                <div className="text-sm font-bold uppercase tracking-wider text-[#9DF0C5]">
                  Practice round · 10 accounts
                </div>
                <p className="text-sm sm:text-base text-[#D4E6ED] leading-snug">
                  Pick what goes wrong, then choose up to three fixes.
                </p>
              </div>
              <div className="font-arcade font-bold uppercase text-xl text-[#FAF5EB] font-numeric">
                0 of {totalAccounts} exposed
              </div>
            </div>

            {boardDominoRows}

            {/* Four Integrated Attack Choices */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              {GAME_ATTACKS.map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  data-game-attack={opt.type}
                  aria-pressed="false"
                  onClick={() => handleChooseAttack(opt.type)}
                  className="coach-btn min-h-[78px] p-3.5 rounded-2xl border border-white/20 bg-[#0E3140]/90 hover:bg-[#154559] hover:border-[#8CE2F7]/70 text-left flex items-start gap-3 cursor-pointer shadow-[0_4px_0_#041118,0_12px_24px_rgba(2,11,16,0.45)]"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/15 ${opt.accentClass}`}
                  >
                    <AttackSilhouette type={opt.type} className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-arcade font-bold uppercase text-lg text-[#FAF5EB] leading-tight">
                      {opt.label}
                    </div>
                    <p className="text-sm text-[#BDD6DF] leading-snug mt-0.5">
                      {opt.summary}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : !isRoundComplete ? (
          /* ============================================================
             STATE 2: ACTIVE PLAY (Recognisable Staggered Dominoes + Deck)
             ============================================================ */
          <div className="space-y-4">
            <div
              data-game-board="true"
              data-game-state="playing"
              className="domino-tabletop p-3.5 sm:p-5 space-y-4"
            >
              {/* Tabletop HUD: Attack, Main Exposure Readout, 3 Move Slots */}
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-white/15 pb-3.5">
                <div className="space-y-1 min-w-0">
                  {activeAttackMeta && (
                    <span
                      data-game-active-attack={activeAttackMeta.type}
                      className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/12 border border-white/20 text-[#FAF5EB] text-sm font-bold"
                    >
                      <AttackSilhouette type={activeAttackMeta.type} className="w-4 h-4" />
                      <span>{activeAttackMeta.label}</span>
                    </span>
                  )}

                  {latestPick ? (() => {
                    const recoveredNames = latestPick.recoveredIds.map(
                      (id) => accountNameById.get(id) ?? id
                    );
                    return (
                      <div data-game-latest-result="true" className="space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <span
                            data-game-main-readout="true"
                            className={`font-arcade font-extrabold text-3xl sm:text-4xl font-numeric ${
                              currentExposed === 0
                                ? 'text-[#9DF0C5]'
                                : latestPick.delta === 0
                                ? 'text-[#FFD48A]'
                                : 'text-[#FAF5EB]'
                            }`}
                          >
                            {currentExposed} of {totalAccounts} exposed
                            {currentPartialCount > 0
                              ? `, ${currentPartialCount} of them with only a PIN left`
                              : ''}
                          </span>
                          <span className="text-sm sm:text-base font-semibold text-[#D4E6ED] font-numeric">
                            {latestPick.bundleLabel} ({latestPick.prevCount} → {latestPick.newCount})
                          </span>
                        </div>
                        <p
                          data-game-move-outcome="true"
                          className={`text-sm font-semibold ${
                            recoveredNames.length > 0 ? 'text-[#9DF0C5]' : 'text-[#FFD48A]'
                          }`}
                        >
                          {recoveredNames.length > 0
                            ? `Left exposed list: ${recoveredNames.join(', ')}`
                            : 'No change in this model'}
                        </p>
                      </div>
                    );
                  })() : (
                    <div
                      data-game-main-readout="true"
                      className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
                    >
                      <span className="font-arcade font-extrabold text-3xl sm:text-4xl text-[#FFA89E] font-numeric">
                        {startingExposed} of {totalAccounts} exposed
                        {currentPartialCount > 0
                          ? `, ${currentPartialCount} of them with only a PIN left`
                          : ''}
                      </span>
                      <span className="text-sm sm:text-base text-[#BDD6DF]">
                        Choose up to three fixes below
                      </span>
                    </div>
                  )}
                </div>

                {/* Three Visible Move Slots */}
                <div
                  data-game-move-slots="true"
                  aria-label="Move slots"
                  className="flex items-stretch gap-2 shrink-0"
                >
                  {[1, 2, 3].map((slotNum) => {
                    const slotPick = picks[slotNum - 1];
                    return (
                      <div
                        key={slotNum}
                        data-game-move-slot={slotNum}
                        className={`min-w-[84px] sm:min-w-[104px] rounded-xl px-2.5 py-1.5 border text-left ${
                          slotPick
                            ? slotPick.delta > 0
                              ? 'bg-[#EAF7F0] border-[#5FB98A] text-[#0C472B]'
                              : 'bg-[#FEF6E6] border-[#EDC678] text-[#7A4B00]'
                            : 'bg-white/8 border-dashed border-white/25 text-[#D4E6ED]'
                        }`}
                      >
                        <div className="text-sm font-bold font-numeric">
                          Move {slotNum}
                        </div>
                        <div className="text-sm font-semibold">
                          {slotPick
                            ? `${slotPick.prevCount} → ${slotPick.newCount}`
                            : 'Open'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Staggered Domino Pieces */}
              {boardDominoRows}
            </div>

            {/* Playable Defence Cards integrated directly onto dark tabletop */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-arcade font-bold uppercase text-xl text-[#FAF5EB]">
                  Play your next defence (
                  <span data-game-turns-used="true" className="font-numeric text-[#9DF0C5]">
                    {picks.length} / {MAX_PICKS}
                  </span>{' '}
                  moves used)
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {availableBundles.map((b) => {
                  const pickedRecord = picks.find((p) => p.bundleId === b.id);
                  const isPicked = Boolean(pickedRecord);

                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-game-bundle={b.id}
                      disabled={isPicked}
                      onClick={() => handlePickBundle(b.id, b.label, b.protections)}
                      className={`coach-btn min-h-[108px] p-3.5 rounded-2xl border-2 text-left flex flex-col justify-between gap-2 ${
                        isPicked
                          ? 'border-[#5EB5CE]/45 bg-[#0A2530] text-[#9FBBC6] cursor-not-allowed opacity-75'
                          : 'border-[#336B80] bg-[#0F3545] hover:bg-[#16495E] hover:border-[#8CE2F7] text-[#FAF5EB] cursor-pointer shadow-[0_4px_0_#041118,0_10px_20px_rgba(2,11,16,0.4)]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="text-[#8CE2F7] mt-0.5 shrink-0">
                          {renderBundleIcon(b.id)}
                        </span>
                        <span className="font-arcade font-bold uppercase text-lg leading-tight">
                          {b.label}
                        </span>
                      </div>
                      <p className="text-sm text-[#BDD6DF] leading-snug">
                        {describeBundleCoverage(b.id, b.protections.length)}
                      </p>
                      <div className="text-sm font-bold text-[#9DF0C5]">
                        {pickedRecord ? `Played · Move #${pickedRecord.turn}` : 'Play card'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Compact Switch Attack Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-sm font-semibold text-[#BDD6DF]">Switch attack:</span>
              {GAME_ATTACKS.map((opt) => {
                const isSelected = selectedAttackType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    data-game-attack={opt.type}
                    aria-pressed={isSelected}
                    onClick={() => handleChooseAttack(opt.type)}
                    className={`coach-btn min-h-[44px] inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-sm font-bold cursor-pointer ${
                      isSelected
                        ? 'border-[#E97265] bg-[#5E1D17] text-[#FFE8E4]'
                        : 'border-white/20 bg-white/8 hover:bg-white/15 text-[#E6F4F8]'
                    }`}
                  >
                    <AttackSilhouette type={opt.type} className="w-4 h-4" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* ============================================================
             STATE 3: FINISHED (Reversed Hierarchy: Outcome Hero -> Quiz / Move History + Board)
             ============================================================ */
          <div className="space-y-5">
            {/* Primary Outcome Hero */}
            <div
              data-game-complete="true"
              className="domino-tabletop p-5 sm:p-7 space-y-5 border-[#5BC08E]/50"
            >
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="space-y-1.5">
                  {activeAttackMeta && (
                    <span
                      data-game-active-attack={activeAttackMeta.type}
                      className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[#D4E6ED] text-sm font-bold"
                    >
                      <AttackSilhouette type={activeAttackMeta.type} className="w-4 h-4" />
                      <span>{activeAttackMeta.label} · Round finished</span>
                    </span>
                  )}

                  <h3
                    data-game-main-readout="true"
                    className="font-arcade font-extrabold uppercase text-3xl sm:text-5xl text-[#9DF0C5] leading-none font-numeric pt-1"
                  >
                    {currentExposed} of {totalAccounts} exposed
                    {currentPartialCount > 0
                      ? `, ${currentPartialCount} of them with only a PIN left`
                      : ''}
                  </h3>

                  <p
                    data-game-best-comparison="true"
                    className="text-base sm:text-lg font-semibold text-[#FAF5EB] font-numeric"
                  >
                    Your moves leave {currentExposed} exposed. The best three moves in this model leave{' '}
                    {bestMovesResult?.bestExposedCount ?? currentExposed}.
                  </p>
                  <p data-game-score="true" className="text-sm text-[#BDD6DF] font-numeric">
                    {score} fewer {score === 1 ? 'account' : 'accounts'} exposed ({startingExposed} →{' '}
                    {currentExposed})
                  </p>
                </div>

                {/* Actions: Show best moves, Try again, Try another attack, Quiz */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {bestMovesResult && bestMovesResult.bestMoves.length > 0 && (
                    <button
                      type="button"
                      data-game-show-best="true"
                      onClick={() => setShowBestMoves((prev) => !prev)}
                      className="coach-btn min-h-[44px] flex items-center gap-1.5 px-4 py-2 text-sm font-bold border border-[#8CE2F7]/50 bg-[#103B4C] hover:bg-[#174F66] text-[#E6F7FC] cursor-pointer"
                    >
                      <span>{showBestMoves ? 'Hide best moves' : 'Show best moves'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleReplay}
                    data-game-replay="true"
                    className="coach-btn min-h-[44px] flex items-center gap-1.5 px-4 py-2 text-sm font-bold border border-white/30 bg-white/10 hover:bg-white/20 text-[#FAF5EB] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Try again</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTryAnotherAttack}
                    data-game-another-attack="true"
                    className="coach-btn min-h-[44px] flex items-center gap-1.5 px-4 py-2 text-sm font-bold border border-white/30 bg-white/10 hover:bg-white/20 text-[#FAF5EB] cursor-pointer"
                  >
                    <span>Try another attack</span>
                  </button>
                  {!isQuizOpen && quizQuestions.length >= 2 && (
                    <button
                      type="button"
                      data-game-start-quiz="true"
                      onClick={() => setIsQuizOpen(true)}
                      className="coach-btn min-h-[44px] flex items-center gap-2 px-4 py-2 text-sm font-extrabold bg-[#22B573] hover:bg-[#1BA065] text-[#052315] cursor-pointer shadow-lg"
                    >
                      <HelpCircle className="w-4 h-4 shrink-0" />
                      <span>Try the 2-question quiz</span>
                    </button>
                  )}
                </div>
              </div>

              {showBestMoves && bestMovesResult && (
                <div
                  data-game-best-moves-panel="true"
                  className="rounded-2xl border border-[#8CE2F7]/40 bg-[#0A2531] p-4 space-y-2 text-[#FAF5EB]"
                >
                  <div className="text-sm font-bold text-[#8CE2F7]">
                    Best moves in this model (leaving {bestMovesResult.bestExposedCount} exposed):
                  </div>
                  <ol className="list-decimal pl-5 space-y-1 text-sm">
                    {bestMovesResult.bestMoves.map((m) => (
                      <li key={m.id} className="font-semibold">
                        {m.label}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Optional Interactive 2-Question Quiz (when launched) */}
              {isQuizOpen && quizQuestions.length >= 2 && (
                <div
                  data-game-quiz="true"
                  className="rounded-2xl border border-white/20 bg-[#0A2531] p-4 sm:p-5 space-y-3.5 text-[#FAF5EB]"
                >
                  {!quizFinished ? (
                    (() => {
                      const q = quizQuestions[quizIndex];
                      const chosen = quizAnswers[quizIndex];
                      const isAnswered = chosen !== undefined;
                      const isCorrect = isAnswered && chosen === q.correctIndex;

                      return (
                        <div className="space-y-3">
                          <div className="text-sm font-bold text-[#9DF0C5]">
                            Quick quiz · Question{' '}
                            <span className="font-numeric">{quizIndex + 1}</span> of{' '}
                            <span className="font-numeric">{quizQuestions.length}</span>
                          </div>

                          <h4 className="font-display font-bold text-lg text-[#FAF5EB]">
                            {q.prompt}
                          </h4>

                          <div className="space-y-2">
                            {q.choices.map((choiceText, cIdx) => {
                              const selectedThis = chosen === cIdx;
                              const rightThis = cIdx === q.correctIndex;
                              let cls =
                                'border-white/25 bg-[#103849] text-[#FAF5EB] hover:border-[#8CE2F7] hover:bg-[#15485E] cursor-pointer';
                              if (isAnswered) {
                                if (rightThis) {
                                  cls =
                                    'border-[#5BC08E] bg-[#EAF7F0] text-[#0C472B] font-bold cursor-default';
                                } else if (selectedThis) {
                                  cls =
                                    'border-[#E97265] bg-[#FFE8E4] text-[#841A10] font-bold cursor-default';
                                } else {
                                  cls =
                                    'border-white/15 bg-white/5 text-[#B4CCD4] opacity-70 cursor-default';
                                }
                              }
                              return (
                                <button
                                  key={cIdx}
                                  type="button"
                                  data-quiz-choice={cIdx}
                                  disabled={isAnswered}
                                  onClick={() => handleAnswerQuiz(quizIndex, cIdx)}
                                  className={`coach-btn w-full min-h-[44px] px-4 py-2.5 border text-left text-sm sm:text-base transition-colors ${cls}`}
                                >
                                  {choiceText}
                                </button>
                              );
                            })}
                          </div>

                          {isAnswered && (
                            <div
                              data-quiz-feedback="true"
                              className={`rounded-xl border p-3.5 text-sm space-y-2.5 ${
                                isCorrect
                                  ? 'border-[#5BC08E] bg-[#EAF7F0] text-[#0C472B]'
                                  : 'border-[#EDC678] bg-[#FEF6E6] text-[#7A4B00]'
                              }`}
                            >
                              <div className="font-bold">
                                {isCorrect ? 'Correct.' : 'Not quite.'} {q.feedback}
                              </div>
                              <button
                                type="button"
                                data-quiz-next="true"
                                onClick={() => {
                                  if (quizIndex + 1 < quizQuestions.length) {
                                    setQuizIndex((i) => i + 1);
                                  } else {
                                    setQuizFinished(true);
                                  }
                                }}
                                className="coach-btn min-h-[44px] px-4 py-2 bg-[#0F6E8C] hover:bg-[#0B566E] text-white text-sm font-bold cursor-pointer"
                              >
                                {quizIndex + 1 < quizQuestions.length
                                  ? 'Next question'
                                  : 'See quiz result'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <div
                      data-quiz-summary="true"
                      className="flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div
                          data-quiz-score="true"
                          className="font-arcade font-bold text-2xl text-[#9DF0C5]"
                        >
                          Quiz: <span className="font-numeric">{quizCorrectCount}</span> of{' '}
                          <span className="font-numeric">{quizQuestions.length}</span> correct
                        </div>
                        <p className="text-sm text-[#D4E6ED]">
                          Defence outcome: <span className="font-numeric font-bold">{score}</span> fewer{' '}
                          {score === 1 ? 'account' : 'accounts'} exposed ({startingExposed} → {currentExposed}).
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Compact Move History alongside / above Final Domino Board */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div
                data-game-move-history="true"
                className="lg:col-span-4 rounded-2xl border border-white/18 bg-[#0B2A37]/90 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/12 pb-2">
                  <h4 className="font-arcade font-bold uppercase text-xl text-[#FAF5EB]">
                    Move history
                  </h4>
                  <span data-game-turns-used="true" className="text-sm font-bold text-[#9DF0C5] font-numeric">
                    {picks.length} / {MAX_PICKS}
                  </span>
                </div>

                <ol className="space-y-2.5">
                  {picks.map((p) => {
                    const recoveredNames = p.recoveredIds.map(
                      (id) => accountNameById.get(id) ?? id
                    );
                    return (
                      <li
                        key={p.bundleId}
                        data-game-history-item={p.bundleId}
                        className="rounded-xl border border-white/15 bg-white/8 p-3 space-y-1"
                      >
                        <div className="font-bold text-sm sm:text-base text-[#FAF5EB]">
                          <span className="font-numeric">{p.turn}.</span> {p.bundleLabel}
                        </div>
                        <div
                          className={`text-sm font-bold font-numeric ${
                            p.delta === 0 ? 'text-[#FFD48A]' : 'text-[#9DF0C5]'
                          }`}
                        >
                          {p.delta === 0
                            ? `${p.prevCount} → ${p.newCount} · No change in this model`
                            : `${p.prevCount} → ${p.newCount} exposed (${p.delta} fewer)`}
                        </div>
                        {recoveredNames.length > 0 && (
                          <p className="text-sm text-[#D4E6ED]">
                            Left exposed list: {recoveredNames.join(', ')}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div
                data-game-board="true"
                data-game-state="finished"
                className="lg:col-span-8 domino-tabletop p-3.5 sm:p-5 space-y-3"
              >
                <div className="font-arcade font-bold uppercase text-lg text-[#BDD6DF]">
                  Final board ({totalAccounts - currentExposed} standing · {currentExposed} exposed
                  {currentPartialCount > 0 ? `, ${currentPartialCount} with only a PIN left` : ''})
                </div>
                {boardDominoRows}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
