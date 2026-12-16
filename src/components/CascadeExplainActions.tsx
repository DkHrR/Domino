import React, { useState, useEffect, useRef } from 'react';
import { CascadeResult } from '../types/engine';
import {
  AttackConfig,
  ProtectionMetadata,
  ServiceGraphData,
  ServiceNode,
} from '../types/graph';
import {
  explainCascadeWithAI,
  SupportedLanguage,
  ExplainRequestData,
} from '../utils/aiClient';
import { downloadShareCard } from '../utils/shareCard';
import { getHumanProtectionLabel } from '../engine/explainerTemplates';
import translationReviewData from '../data/translationReview.json';
import {
  Sparkles,
  Download,
  Loader2,
  ChevronUp,
  Globe,
  SlidersHorizontal,
  KeyRound,
  MailWarning,
} from 'lucide-react';
import type { TranslationReviewStatus } from './CascadeHeader';
import { PersonalResultPanel } from './PersonalResultPanel';

export const SHOW_TRANSLATIONS =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SHOW_TRANSLATIONS === 'true';

interface CascadeExplainActionsProps {
  cascade: CascadeResult;
  attack: AttackConfig | null;
  aiMode: boolean;
  graph: ServiceGraphData;
  topFixNames?: string[];
  accountPossessive?: 'these' | 'your';
  activeProtectionsCount?: number;
  selectedNodes?: ServiceNode[];
  allProtections?: ProtectionMetadata[];
  enabledProtections?: Set<string>;
  onSetProtections?: (enableIds: string[], disableIds: string[]) => void;
  onOpenPersonalCard?: (weakestAttack: AttackConfig) => void;
  breachConfigured?: boolean;
  onOpenBreachCheck?: () => void;
  onlineMode?: boolean;
  onOpenPasswordCheck?: () => void;
  resetKey?: string;
  showTranslationsOverride?: boolean;
  translationReviewOverride?: TranslationReviewStatus;
  initialExplanation?: {
    show: boolean;
    lang: SupportedLanguage;
    text: string;
    source: 'ai' | 'gemini' | 'builtin';
  };
  /** When rendered standalone in App.tsx, merges visually into CascadeHeader card on lg+ */
  standalone?: boolean;
}

export function getResetExplanationState(
  prevKey: AttackConfig | null | string,
  nextKey: AttackConfig | null | string
): { showExplanation: false; explanationText: '' } | null {
  if (prevKey !== nextKey) {
    return { showExplanation: false, explanationText: '' };
  }
  return null;
}

export const CascadeExplainActions: React.FC<CascadeExplainActionsProps> = ({
  cascade,
  attack,
  aiMode,
  graph,
  topFixNames = [],
  accountPossessive = 'these',
  activeProtectionsCount = 0,
  selectedNodes = [],
  allProtections = [],
  enabledProtections,
  onSetProtections,
  onOpenPersonalCard,
  breachConfigured = false,
  onOpenBreachCheck,
  onlineMode = false,
  onOpenPasswordCheck,
  resetKey,
  showTranslationsOverride,
  translationReviewOverride,
  initialExplanation,
  standalone = false,
}) => {
  const showTranslations = showTranslationsOverride ?? SHOW_TRANSLATIONS;
  const [showPersonalResult, setShowPersonalResult] = useState(false);
  const { blastRadius } = cascade;
  const accountsFallen = blastRadius.accountsFallen;
  const accountsTotal = blastRadius.accountsTotal;
  const takeoverCount = blastRadius.accountsTakeover;
  const partialCount = blastRadius.accountsPartial;

  const [showExplanation, setShowExplanation] = useState(initialExplanation?.show ?? false);
  const [isExplaining, setIsExplaining] = useState(false);
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>(
    showTranslations ? (initialExplanation?.lang ?? 'en') : 'en'
  );
  const [explanationText, setExplanationText] = useState<string>(initialExplanation?.text ?? '');
  const [explanationSource, setExplanationSource] = useState<'ai' | 'gemini' | 'builtin'>(
    initialExplanation?.source ?? 'builtin'
  );
  const currentResetKey = resetKey ?? attack;
  const prevResetKeyRef = useRef(currentResetKey);

  useEffect(() => {
    const next = getResetExplanationState(prevResetKeyRef.current, currentResetKey);
    if (next) {
      prevResetKeyRef.current = currentResetKey;
      setShowExplanation(next.showExplanation);
      setExplanationText(next.explanationText);
      setIsExplaining(false);
    }
  }, [currentResetKey]);

  useEffect(() => {
    if (!showExplanation) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowExplanation(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showExplanation]);

  const getAttackTitle = () => {
    if (!attack) return 'Model summary';
    switch (attack.type) {
      case 'sim_swap':
        return 'Sim swap fraud';
      case 'phone_stolen':
        return 'Stolen phone';
      case 'email_hacked':
        return 'Breached primary email';
      case 'password_leaked':
        return `Leaked password (${attack.targetServiceId || 'account'})`;
    }
  };

  const handleFetchExplanation = async (lang: SupportedLanguage) => {
    const effectiveLang: SupportedLanguage = showTranslations ? lang : 'en';
    setSelectedLang(effectiveLang);
    setShowExplanation(true);
    setIsExplaining(true);

    const exposedNames = cascade.fallen
      .filter((id) => id !== 'phone_number')
      .map((id) => graph.nodes.find((n) => n.id === id)?.name || id);

    const reqData: ExplainRequestData = {
      attackType: attack?.type || 'sim_swap',
      accountsFallen,
      accountsTotal,
      accountsPartial: partialCount,
      exposedAppNames: exposedNames,
      topFixNames: topFixNames.slice(0, 3),
    };

    const res = await explainCascadeWithAI(reqData, effectiveLang, aiMode, accountPossessive);
    setIsExplaining(false);
    setExplanationText(res.explanation);
    setExplanationSource(res.source);
  };

  const handleDownloadShareCard = () => {
    downloadShareCard({
      attackName: getAttackTitle(),
      accountsFallen,
      accountsTotal,
      accountsTakeover: takeoverCount,
      accountsPartial: partialCount,
      topFixes: topFixNames.slice(0, 3).map((id) => getHumanProtectionLabel(id, 'en')),
      activeProtectionsCount,
    });
  };

  if (attack === null && !showExplanation) return null;

  const buttonsRow = attack !== null && (
    <div
      className={
        standalone
          ? 'coach-card p-2.5 lg:rounded-t-none lg:border-t-0 lg:px-3.5 lg:pb-2 lg:pt-0 space-y-1.5'
          : 'pt-1.5 border-t border-[#E6DFD5] flex flex-wrap items-center justify-between gap-2'
      }
    >
      {standalone && attack?.type === 'phone_stolen' && (
        <p data-phone-previews-note="true" className="text-sm font-semibold text-[#7A4B00]">
          Not modelled: if message previews are on, codes can appear on a locked screen. Turn previews off.
        </p>
      )}
      <div
        className={
          standalone
            ? 'w-full lg:pt-1 lg:border-t lg:border-[#E6DFD5] flex items-center justify-between gap-2 flex-wrap'
            : 'w-full flex flex-wrap items-center justify-between gap-2'
        }
      >
        <button
          onClick={() => handleFetchExplanation(selectedLang)}
          className="coach-btn flex items-center gap-1.5 px-2.5 py-1 bg-[#E8F4F8] border border-[#A8D4E2] hover:bg-[#D8ECF3] text-[#0F6E8C] text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
          title="Explain what happened in simple words"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>Explain in simple words</span>
        </button>

        {enabledProtections && onSetProtections && onOpenPersonalCard && (
          <button
            type="button"
            onClick={() => setShowPersonalResult((prev) => !prev)}
            aria-expanded={showPersonalResult}
            className="coach-btn flex items-center gap-1.5 px-2.5 py-1 bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] hover:from-[#0D617C] hover:to-[#09475C] border border-[#0B566E] text-white text-sm font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-4 h-4 text-white shrink-0" />
            <span>Personalise my result</span>
          </button>
        )}

        <button
          onClick={handleDownloadShareCard}
          className="coach-btn flex items-center gap-1.5 px-2.5 py-1 bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] hover:from-[#0D617C] hover:to-[#09475C] border border-[#0B566E] text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          title="Save 1080x1080 model summary image"
        >
          <Download className="w-4 h-4 text-white shrink-0" />
          <span>Save share image</span>
        </button>

        {breachConfigured && attack?.type === 'email_hacked' && onOpenBreachCheck && (
          <button
            type="button"
            data-breach-trigger="true"
            onClick={onOpenBreachCheck}
            className="coach-btn flex items-center gap-1.5 px-2.5 py-1 bg-[#EEF2FF] hover:bg-[#E0E7FF] border border-[#A5B4FC] text-[#3730A3] text-sm font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <MailWarning className="w-4 h-4 shrink-0" />
            <span>Check my own email</span>
          </button>
        )}

        {onlineMode && attack?.type === 'password_leaked' && onOpenPasswordCheck && (
          <button
            type="button"
            data-password-trigger="true"
            onClick={onOpenPasswordCheck}
            className="coach-btn flex items-center gap-1.5 px-2.5 py-1 bg-[#F3E8FF] hover:bg-[#E9D5FF] border border-[#DDD6FE] text-[#6B21A8] text-sm font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>Check a password</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className={standalone ? 'space-y-3' : ''}>
      {buttonsRow}

      {showPersonalResult && enabledProtections && onSetProtections && onOpenPersonalCard && (
        <PersonalResultPanel
          graph={graph}
          selectedNodes={selectedNodes}
          allProtections={allProtections}
          enabledProtections={enabledProtections}
          onSetProtections={onSetProtections}
          onOpenPersonalCard={onOpenPersonalCard}
          onClose={() => setShowPersonalResult(false)}
        />
      )}

      {showExplanation && (
        <div className="coach-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DFD5] pb-2.5">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#0F6E8C]" />
              <h3 className="font-display font-bold text-base text-[#1B2540]">
                Plain-language explanation
              </h3>
            </div>

            <div className="flex items-center gap-1.5 text-sm">
              {[
                { code: 'en' as const, label: 'English' },
                ...(showTranslations
                  ? [
                      { code: 'hi' as const, label: 'हिंदी' },
                      { code: 'mr' as const, label: 'मराठी' },
                    ]
                  : []),
              ].map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => handleFetchExplanation(lang.code)}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer font-semibold ${
                    selectedLang === lang.code
                      ? 'bg-[#0F6E8C] text-white'
                      : 'bg-[#F3EFE8] text-[#4B5568] hover:text-[#1B2540]'
                  }`}
                >
                  {lang.label}
                </button>
              ))}

              <button
                onClick={() => setShowExplanation(false)}
                className="ml-1 p-1 text-[#4B5568] hover:text-[#1B2540] rounded-lg cursor-pointer"
                title="Close explanation"
                aria-label="Close explanation"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>
          </div>

          {isExplaining ? (
            <div className="py-5 flex items-center justify-center gap-2 text-sm text-[#0F6E8C] font-semibold">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Writing plain-language explanation...</span>
            </div>
          ) : (
            <div className="space-y-2">
              <p
                lang={selectedLang}
                data-explainer-text="true"
                style={
                  selectedLang === 'hi' || selectedLang === 'mr'
                    ? { fontFamily: "'Noto Sans Devanagari', 'Nunito', sans-serif", overflowWrap: 'anywhere' }
                    : { overflowWrap: 'anywhere' }
                }
                className="text-sm text-[#1B2540] leading-relaxed"
              >
                {explanationText}
              </p>
              {(selectedLang === 'hi' || selectedLang === 'mr') && (() => {
                const reviewMap = translationReviewOverride ?? (translationReviewData as TranslationReviewStatus);
                const entry = reviewMap[selectedLang];
                const isReviewed = Boolean(entry?.reviewedBy?.trim() && entry?.reviewedOn?.trim());
                if (isReviewed) return null;
                return (
                  <p data-translation-unreviewed="true" className="text-sm text-[#7A4B00] font-semibold">
                    This translation has not been reviewed by a native speaker yet.
                  </p>
                );
              })()}
              <div className="flex items-center justify-between pt-2 border-t border-[#E6DFD5] text-sm text-[#4B5568]">
                <span>
                  Source:{' '}
                  <strong className={explanationSource !== 'builtin' ? 'text-[#0F6E8C]' : 'text-[#1B2540]'}>
                    {explanationSource !== 'builtin' ? 'An outside AI service' : 'Built-in text'}
                  </strong>
                  {explanationSource !== 'builtin' && ' · AI-written, may contain mistakes'}
                </span>
                {explanationSource === 'builtin' && (
                  <span className="text-sm text-[#5E687B]">
                    Offline template
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
