import React, { useState, useEffect, useRef, useId } from 'react';
import { CascadeResult } from '../types/engine';
import { AttackConfig, ServiceGraphData } from '../types/graph';
import { SupportedLanguage } from '../utils/aiClient';
import { CascadeExplainActions } from './CascadeExplainActions';
import {
  DoorClosed,
  DoorOpen,
  ShieldAlert,
  Lock,
  ShieldCheck,
  HelpCircle,
  X,
  Compass,
  Activity,
} from 'lucide-react';
import { getAttackAccent } from '../utils/attackTheme';
import { DominoMotif } from './DominoMotif';

export interface TranslationReviewStatus {
  hi: { reviewedBy: string | null; reviewedOn: string | null };
  mr: { reviewedBy: string | null; reviewedOn: string | null };
}

interface CascadeHeaderProps {
  cascade: CascadeResult;
  attack: AttackConfig | null;
  enabledProtections: Set<string>;
  aiMode: boolean;
  graph: ServiceGraphData;
  topFixNames?: string[];
  hasCustomizedSelection?: boolean;
  hideActions?: boolean;
  showTranslationsOverride?: boolean;
  translationReviewOverride?: TranslationReviewStatus;
  initialExplanation?: {
    show: boolean;
    lang: SupportedLanguage;
    text: string;
    source: 'ai' | 'gemini' | 'builtin';
  };
}

export const CascadeHeader: React.FC<CascadeHeaderProps> = ({
  cascade,
  attack,
  enabledProtections,
  aiMode,
  graph,
  topFixNames = [],
  hasCustomizedSelection = false,
  hideActions = false,
  showTranslationsOverride,
  translationReviewOverride,
  initialExplanation,
}) => {
  const accountPossessive = hasCustomizedSelection ? 'your' : 'these';
  const { blastRadius } = cascade;
  const accountsFallen = blastRadius.accountsFallen;
  const accountsTotal = blastRadius.accountsTotal;
  const accountsSafe = Math.max(0, accountsTotal - accountsFallen);
  const takeoverCount = blastRadius.accountsTakeover;
  const partialCount = blastRadius.accountsPartial;
  const attackAccent = getAttackAccent(attack?.type);

  const [showAbout, setShowAbout] = useState(false);
  const aboutTriggerRef = useRef<HTMLButtonElement>(null);
  const aboutPopoverRef = useRef<HTMLDivElement>(null);
  const aboutPopoverId = useId();

  useEffect(() => {
    if (!showAbout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowAbout(false);
        aboutTriggerRef.current?.focus();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        aboutPopoverRef.current &&
        !aboutPopoverRef.current.contains(t) &&
        aboutTriggerRef.current &&
        !aboutTriggerRef.current.contains(t)
      ) {
        setShowAbout(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [showAbout]);

  let totalDoors = 0;
  let closedDoors = 0;

  if (attack?.type === 'phone_stolen') {
    totalDoors = 2;
    if (enabledProtections.has('device_biometric_lock')) closedDoors++;
    if (enabledProtections.has('sim_pin')) closedDoors++;
  } else if (attack?.type === 'sim_swap') {
    totalDoors = 1;
    if (enabledProtections.has('carrier_swap_protection')) closedDoors++;
  }

  return (
    <div className="space-y-3">
      {/* Compact Unified Summary Card: Headline + Counts/Doors Row */}
      <div
        style={
          attack !== null && accountsFallen > 0
            ? { borderTop: `3px solid ${attackAccent.cssAccent}` }
            : undefined
        }
        className={`coach-card p-1.5 lg:p-3.5 space-y-0.5 lg:space-y-1.5 ${
          hideActions && attack !== null ? 'lg:rounded-b-none lg:border-b-0 lg:pb-0' : ''
        }`}
      >
        {/* Row 1: Headline */}
        <div className="flex items-start justify-between gap-2">
          <div data-cascade-headline="true" className="min-w-0">
            {!attack ? (
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#1B2540] leading-tight lg:leading-snug flex items-start gap-2">
                <DominoMotif className="w-5 h-5 shrink-0 mt-0.5" />
                <Compass className="w-5 h-5 text-[#0F6E8C] shrink-0 mt-0.5" />
                <span>
                  Pick something above to test {accountPossessive} <span className="font-numeric">{accountsTotal}</span> accounts
                </span>
              </h2>
            ) : accountsFallen === 0 ? (
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#14633E] leading-snug flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#14633E] shrink-0" />
                  <span>No path found in this model</span>
                </h2>
                <p className="text-sm text-[#4B5568] font-semibold mt-0.5">
                  This does not mean {accountPossessive} accounts are safe.
                </p>
              </div>
            ) : (
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#1B2540] leading-tight lg:leading-snug flex items-center gap-2">
                <DominoMotif accentColor={attackAccent.cssAccent} className="w-5 h-5 shrink-0" />
                <Activity style={{ color: attackAccent.cssAccent }} className="w-4 h-4 shrink-0" />
                <span>
                  <span style={{ color: attackAccent.cssText }} className="font-numeric">
                    {accountsFallen}
                  </span>{' '}
                  of {accountPossessive} <span className="font-numeric">{accountsTotal}</span> accounts exposed
                </span>
              </h2>
            )}
          </div>
        </div>

        {/* Row 2: Counts (with icons + text) + Doors Meter inline, or neutral prompt */}
        {!attack ? (
          <p data-neutral-summary-line="true" className="text-sm text-[#4B5568]">
            Choose something above to see how far it could spread.
          </p>
        ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:gap-y-1.5 text-sm">
          <div className="flex flex-wrap items-center gap-1.5 lg:gap-2">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FEF0EE] border border-[#F2B5AE] text-[#9E2118] font-semibold"
              title="Could be entered in this model using the recovery path shown."
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>Exposed <strong className="font-numeric">{takeoverCount}</strong></span>
            </span>
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FEF6E6] border border-[#EDC678] text-[#7A4B00] font-semibold"
              title="A second PIN or app lock still stands in the way in this model."
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>PIN is the last barrier <strong className="font-numeric">{partialCount}</strong></span>
            </span>
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#EAF7F0] border border-[#9CD9BA] text-[#14633E] font-semibold"
              title="Not reached in this model"
              aria-label={`Not reached in this model: ${accountsSafe}`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Not reached <strong className="font-numeric">{accountsSafe}</strong></span>
            </span>
          </div>

          {attack?.type === 'sim_swap' ? (
            <div data-doors-meter="true" className="flex items-center gap-1.5 text-[#7A4B00] font-semibold min-w-0">
              <DoorOpen className="w-4 h-4 shrink-0" />
              <span className="truncate">Only operator can close</span>
            </div>
          ) : attack?.type === 'phone_stolen' ? (
            <div data-doors-meter="true" className="flex items-center gap-1.5 text-[#1B2540] font-semibold text-sm whitespace-nowrap shrink-0">
              {closedDoors === totalDoors ? (
                <DoorClosed className="w-4 h-4 text-[#14633E] shrink-0" />
              ) : (
                <DoorOpen className="w-4 h-4 text-[#9E2118] shrink-0" />
              )}
              <span>
                Entry points closed:{' '}
                <strong className={closedDoors === totalDoors ? 'text-[#14633E] font-numeric' : 'text-[#9E2118] font-numeric'}>
                  {closedDoors} of {totalDoors}
                </strong>
              </span>
            </div>
          ) : null}

          <div className="relative ml-auto">
            <button
              ref={aboutTriggerRef}
              type="button"
              data-about-numbers-btn="true"
              aria-expanded={showAbout}
              aria-controls={showAbout ? aboutPopoverId : undefined}
              onClick={() => setShowAbout((v) => !v)}
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#0F6E8C] hover:underline cursor-pointer whitespace-nowrap"
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span>About these numbers</span>
            </button>

            {showAbout && (
              <div
                ref={aboutPopoverRef}
                id={aboutPopoverId}
                role="dialog"
                aria-modal="false"
                aria-label="About these numbers"
                className="fixed sm:absolute z-50 left-3 right-3 top-20 sm:top-full sm:left-auto sm:right-0 sm:mt-1.5 sm:w-80 md:w-96 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#D3C9BC] bg-[#F7EEDD] p-4 shadow-xl text-left text-sm text-[#1B2540] space-y-2"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#E6DFD5] pb-1.5">
                  <span className="font-display font-bold text-sm text-[#1B2540]">
                    About these numbers (model result)
                  </span>
                  <button
                    type="button"
                    aria-label="Close about these numbers"
                    onClick={() => {
                      setShowAbout(false);
                      aboutTriggerRef.current?.focus();
                    }}
                    className="p-1 rounded-lg text-[#4B5568] hover:text-[#1B2540] hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-[#1B2540] leading-relaxed">
                  What you are seeing: a teaching model, not a scan of your real accounts. App rules combine documented help-page facts with model estimates; open How the model works in the top bar to see what was checked. What the numbers mean: how many of your chosen apps this model says could be reached after one weak link falls. It is not the chance of being attacked. Not modelled: codes that show on a locked screen when message previews are on; how fast you notice and react; UPI PIN resets using debit-card or Aadhaar details; settings that differ by bank, school or phone.
                </p>
              </div>
            )}
          </div>
        </div>
        )}

        {!hideActions && attack?.type === 'phone_stolen' && (
          <p data-phone-previews-note="true" className="text-sm font-semibold text-[#7A4B00]">
            Not modelled: if message previews are on, codes can appear on a locked screen. Turn previews off.
          </p>
        )}

        {!hideActions && attack !== null && (
          <CascadeExplainActions
            cascade={cascade}
            attack={attack}
            aiMode={aiMode}
            graph={graph}
            topFixNames={topFixNames}
            accountPossessive={accountPossessive}
            activeProtectionsCount={enabledProtections.size}
            showTranslationsOverride={showTranslationsOverride}
            translationReviewOverride={translationReviewOverride}
            initialExplanation={initialExplanation}
            standalone={false}
          />
        )}
      </div>
    </div>
  );
};
