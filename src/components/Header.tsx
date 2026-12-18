import React, { useState, useEffect } from 'react';
import {
  Printer,
  LayoutGrid,
  Sparkles,
  Download,
  X,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Play,
  Gamepad2,
  KeyRound,
} from 'lucide-react';
import { AI_PRIVACY_SENTENCE, checkAiSelfTest, formatSelfTestStatus, getAiDiagnosis, SelfTestResult } from '../utils/aiClient';
import { BREACH_CHECK_PRIVACY_SENTENCE } from '../utils/breachClient';

interface HeaderProps {
  selectedCount: number;
  selectedIds?: string[];
  totalAvailable: number;
  activeView: 'picker' | 'simulation' | 'game' | 'passwords';
  onViewChange: (view: 'picker' | 'simulation' | 'game' | 'passwords') => void;
  onOpenEmergency: () => void;
  onOpenMethodology?: () => void;
  aiMode: boolean;
  onToggleAiMode: () => void;
  showAiNotice: boolean;
  onDismissAiNotice: () => void;
  onDownloadShareCard?: () => void;
}

/**
 * Three tilting domino tiles brand mark (Header only).
 */
const DominoBrandMark: React.FC = () => (
  <svg
    width="32"
    height="32"
    viewBox="0 0 36 36"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    {/* Tile 1: upright/starting */}
    <g transform="rotate(-4 8 28)">
      <rect x="4" y="9" width="8" height="20" rx="2" fill="#FFFFFF" stroke="#0F6E8C" strokeWidth="1.8" />
      <line x1="5.5" y1="19" x2="10.5" y2="19" stroke="#CBD5E1" strokeWidth="1.2" />
      <circle cx="8" cy="14" r="1.3" fill="#0F6E8C" />
      <circle cx="8" cy="24" r="1.3" fill="#1B2540" />
    </g>
    {/* Tile 2: leaning mid-fall */}
    <g transform="rotate(14 17 28)">
      <rect x="13" y="9" width="8" height="20" rx="2" fill="#FFFFFF" stroke="#1B2540" strokeWidth="1.8" />
      <line x1="14.5" y1="19" x2="19.5" y2="19" stroke="#CBD5E1" strokeWidth="1.2" />
      <circle cx="17" cy="14" r="1.3" fill="#1B2540" />
      <circle cx="17" cy="24" r="1.3" fill="#0F6E8C" />
    </g>
    {/* Tile 3: tipping forward */}
    <g transform="rotate(34 26 28)">
      <rect x="22" y="9" width="8" height="20" rx="2" fill="#FEF0EE" stroke="#D94E41" strokeWidth="1.8" />
      <line x1="23.5" y1="19" x2="28.5" y2="19" stroke="#F2B5AE" strokeWidth="1.2" />
      <circle cx="26" cy="14" r="1.3" fill="#9E2118" />
      <circle cx="26" cy="24" r="1.3" fill="#9E2118" />
    </g>
  </svg>
);

export const Header: React.FC<HeaderProps> = ({
  selectedCount,
  selectedIds: _selectedIds = [],
  totalAvailable,
  activeView,
  onViewChange,
  onOpenEmergency,
  onOpenMethodology,
  aiMode,
  onToggleAiMode,
  showAiNotice,
  onDismissAiNotice,
  onDownloadShareCard,
}) => {
  const [selfTest, setSelfTest] = useState<SelfTestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    if (aiMode) {
      setIsTesting(true);
      checkAiSelfTest()
        .then((res) => {
          setSelfTest(res);
          setIsTesting(false);
        })
        .catch(() => {
          setSelfTest({
            ok: false,
            httpStatus: 0,
            model: 'unknown',
            errorMessage: 'Server not reachable',
          });
          setIsTesting(false);
        });
    }
  }, [aiMode]);

  const selfTestText = formatSelfTestStatus(selfTest, isTesting);
  const aiDiagnosisText = !isTesting && selfTest ? getAiDiagnosis(selfTest) : '';

  return (
    <header className="w-full border-b border-[#E6DFD5] bg-[#FAF3E6] backdrop-blur-sm shadow-[0_2px_12px_rgba(27,37,64,0.06)] lg:sticky lg:top-0 z-40 px-4 py-2 sm:px-6">
      {/* One-Line Notice on First AI Use */}
      {showAiNotice && (
        <div
          data-ai-panel="true"
          className="max-w-[1440px] mx-auto mb-2 px-3 py-1.5 rounded-xl bg-[#FEF6E6] border border-[#EDC678] flex items-start justify-between gap-2 text-sm text-[#7A4B00]"
        >
          <div className="flex-1 min-w-0">
            {!isTesting && selfTest && !selfTest.ok ? (
              <div className="text-sm leading-snug">
                <Sparkles className="w-4 h-4 text-[#7A4B00] inline-block align-text-bottom mr-1.5" />
                <span className="font-semibold text-[#1B2540]">
                  AI explanations are unavailable right now. Everything else works.
                </span>{' '}
                <details data-ai-details="true" className="inline">
                  <summary className="text-sm font-semibold text-[#0F6E8C] hover:underline cursor-pointer inline">
                    Details
                  </summary>
                  <div className="mt-1.5 space-y-1 text-sm text-[#4B5568]">
                    <p>
                      Status: <strong>{selfTestText}</strong>
                    </p>
                    {aiDiagnosisText && (
                      <p data-ai-diagnosis="true" className="font-semibold text-[#9E2118]">
                        What to do: {aiDiagnosisText}
                      </p>
                    )}
                    <p>
                      {AI_PRIVACY_SENTENCE}
                    </p>
                    <p>
                      When AI is on, the app name you type and a short summary of the scenario are sent to an outside AI service. Do not type names, phone numbers, passwords or codes.
                    </p>
                    <p>
                      {BREACH_CHECK_PRIVACY_SENTENCE}
                    </p>
                  </div>
                </details>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#7A4B00] shrink-0" />
                <span>
                  <strong>AI mode active ({selfTestText})</strong>
                </span>
              </div>
            )}
          </div>
          <button
            onClick={onDismissAiNotice}
            className="p-1 hover:bg-black/5 rounded-lg transition-colors cursor-pointer shrink-0"
            title="Dismiss notice"
            aria-label="Dismiss AI notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
        {/* Left: Domino Brand Mark, Title, Badge, Full Unclipped Tagline */}
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <DominoBrandMark />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display font-bold text-lg sm:text-xl text-[#1B2540] leading-tight">
                Domino
              </h1>
              <button
                type="button"
                data-how-model-works="true"
                onClick={onOpenMethodology}
                className="text-sm font-semibold text-[#0F6E8C] underline underline-offset-2 hover:text-[#0B566E] cursor-pointer whitespace-nowrap"
              >
                How the model works
              </button>
              {aiMode ? (
                <span
                  className={`inline-flex items-center gap-1 text-sm px-2 py-0.5 rounded-full border font-semibold ${
                    selfTest?.ok
                      ? 'text-[#14633E] bg-[#EAF7F0] border-[#9CD9BA]'
                      : 'text-[#7A4B00] bg-[#FEF6E6] border-[#EDC678]'
                  }`}
                  title={aiDiagnosisText && selfTest && !selfTest.ok ? aiDiagnosisText : 'Live outside AI service status'}
                >
                  {selfTest?.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="max-w-[220px] truncate">{selfTestText}</span>
                </span>
              ) : (
                <span className="hidden 2xl:inline-flex items-center gap-1 text-sm px-2 py-0.5 rounded-full border border-[#9CD9BA] bg-[#EAF7F0] text-[#14633E] font-semibold whitespace-nowrap">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Runs in your browser</span>
                </span>
              )}
            </div>
            {/* Tagline: never truncated, wraps cleanly on small widths */}
            <p className="text-sm text-[#4B5568] leading-snug mt-0.5">
              See how one weak link can reach your other accounts.
            </p>
          </div>
        </div>

        {/* Right: Navigation, AI toggle, Game, Share & Emergency */}
        <div className="flex items-center gap-1 sm:gap-1.5 2xl:gap-2 flex-wrap lg:flex-nowrap shrink-0">
          <div className="flex rounded-xl border border-[#E6DFD5] p-0.5 bg-[#FAF7F2] text-sm">
            <button
              onClick={() => onViewChange('picker')}
              className={`px-2 xl:px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeView === 'picker'
                  ? 'bg-[#0F6E8C] text-white font-bold shadow-sm'
                  : 'text-[#1B2540] hover:bg-white font-semibold'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>
                Choose apps (<span className="font-numeric">{selectedCount}</span>/{totalAvailable})
              </span>
            </button>
            <button
              onClick={() => onViewChange('simulation')}
              className={`px-2 xl:px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeView === 'simulation'
                  ? 'bg-[#0F6E8C] text-white font-bold shadow-sm'
                  : 'text-[#1B2540] hover:bg-white font-semibold'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Simulator</span>
            </button>
          </div>

          <button
            type="button"
            data-nav-game="true"
            onClick={() => onViewChange('game')}
            className={`px-2 sm:px-2.5 py-1 rounded-xl text-sm font-bold border transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeView === 'game'
                ? 'bg-[#0F6E8C] text-white border-[#0F6E8C] shadow-sm'
                : 'bg-[#E8F4F8] text-[#0F6E8C] border-[#A8D4E2] hover:bg-[#D8ECF3]'
            }`}
            title="Play Defend the chain offline game"
          >
            <Gamepad2 className="hidden 2xl:inline w-3.5 h-3.5 shrink-0" />
            <span>Defend the chain</span>
          </button>

          <button
            type="button"
            data-nav-passwords="true"
            onClick={() => onViewChange('passwords')}
            aria-label="My passwords"
            className={`px-2 sm:px-2.5 py-1 rounded-xl text-sm border transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap ${
              activeView === 'passwords'
                ? 'bg-[#0F6E8C] text-white border-[#0F6E8C] shadow-sm font-bold'
                : 'bg-white text-[#1B2540] border-[#E6DFD5] hover:border-[#0F6E8C] font-semibold'
            }`}
            title="Open My passwords encrypted local vault"
          >
            <KeyRound className="hidden 2xl:inline w-3.5 h-3.5 shrink-0" />
            <span>My passwords</span>
          </button>

          <button
            onClick={onToggleAiMode}
            aria-label={`AI: ${aiMode ? 'On' : 'Off'}`}
            className={`px-2 sm:px-2.5 py-1 rounded-xl text-sm font-semibold border transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap ${
              aiMode
                ? 'bg-[#0F6E8C] text-white border-[#0F6E8C]'
                : 'bg-white text-[#4B5568] border-[#E6DFD5] hover:border-[#0F6E8C] hover:text-[#1B2540]'
            }`}
            title="When AI is on, the app name you type and a short summary of the scenario are sent to an outside AI service. Do not type names, phone numbers, passwords or codes."
          >
            <Sparkles className="w-3.5 h-3.5 sm:hidden 2xl:inline shrink-0" />
            <span className="hidden sm:inline">AI: {aiMode ? 'On' : 'Off'}</span>
          </button>

          {onDownloadShareCard && (
            <button
              onClick={onDownloadShareCard}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[#E6DFD5] bg-white hover:border-[#0F6E8C] text-[#1B2540] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              title="Download 1080x1080 model summary image"
            >
              <Download className="hidden 2xl:inline w-3.5 h-3.5 text-[#0F6E8C]" />
              <span>Save image</span>
            </button>
          )}

          <button
            onClick={onOpenEmergency}
            aria-label="Emergency card"
            className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-xl border border-[#E6DFD5] bg-white hover:border-[#0F6E8C] text-[#1B2540] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title="Open printable emergency action checklist"
          >
            <Printer className="w-3.5 h-3.5 sm:hidden 2xl:inline shrink-0" />
            <span className="hidden sm:inline">Emergency card</span>
          </button>
        </div>
      </div>
    </header>
  );
};
