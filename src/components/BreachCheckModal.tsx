import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ExternalLink,
  Loader2,
  MailWarning,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  BREACH_CHECK_PRIVACY_SENTENCE,
  BREACH_NOT_FOUND_SENTENCE,
  BreachCheckResult,
  BreachCheckSuccess,
  checkEmailBreach,
  isPlausibleEmail,
  XPOSEDORNOT_OFFICIAL_HOME_URL,
} from '../utils/breachClient';

interface BreachCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  isOfflineMode?: boolean;
  returnFocusSelector?: string;
  initialResult?: BreachCheckResult | null;
  onBreachResult?: (result: BreachCheckSuccess) => void;
}

export const BreachCheckModal: React.FC<BreachCheckModalProps> = ({
  isOpen,
  onClose,
  isOfflineMode = false,
  returnFocusSelector,
  initialResult = null,
  onBreachResult,
}) => {
  const [email, setEmail] = useState('');
  const [confirmOwn, setConfirmOwn] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [result, setResult] = useState<BreachCheckResult | null>(initialResult);
  const [showAllBreaches, setShowAllBreaches] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const isOpenRef = useRef(isOpen && !isOfflineMode);
  const requestSeqRef = useRef(0);
  const emailInputId = useId();
  const confirmCheckboxId = useId();

  const effectiveOpen = isOpen && !isOfflineMode;
  isOpenRef.current = effectiveOpen;

  useEffect(() => {
    if (effectiveOpen && !wasOpenRef.current) {
      lastFocusedRef.current = document.activeElement as HTMLElement | null;
      wasOpenRef.current = true;

      requestAnimationFrame(() => {
        if (emailInputRef.current) {
          emailInputRef.current.focus();
        } else {
          dialogRef.current?.focus();
        }
      });
    } else if (!effectiveOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      requestSeqRef.current += 1;
      setEmail('');
      setConfirmOwn(false);
      setIsChecking(false);
      setResult(null);
      setShowAllBreaches(false);

      const opener = lastFocusedRef.current;
      lastFocusedRef.current = null;
      const preferredTarget = returnFocusSelector
        ? document.querySelector<HTMLElement>(returnFocusSelector)
        : null;
      const target =
        preferredTarget && preferredTarget.offsetParent !== null
          ? preferredTarget
          : opener && opener.isConnected
          ? opener
          : null;
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    }
  }, [effectiveOpen, returnFocusSelector]);

  useEffect(() => {
    if (!effectiveOpen) return;

    const prevOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || document.activeElement === dialogRef.current) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [effectiveOpen, onClose]);

  if (!effectiveOpen) return null;

  const canSubmit = isPlausibleEmail(email) && confirmOwn && !isChecking;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setIsChecking(true);
    setResult(null);
    setShowAllBreaches(false);

    const outcome = await checkEmailBreach(email, confirmOwn);
    if (!isOpenRef.current || requestSeqRef.current !== seq) return;
    setIsChecking(false);
    setResult(outcome);
    if (outcome.ok) {
      onBreachResult?.(outcome);
    }
  };

  const resetResultView = () => {
    setResult(null);
    setShowAllBreaches(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-[#1B2540]/45 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="breach-modal-title"
        data-breach-modal="true"
        tabIndex={-1}
        className="relative w-full max-w-2xl max-h-[calc(100dvh-32px)] flex flex-col rounded-2xl border border-[#E6DFD5] bg-[#F3E8D8] text-[#1B2540] shadow-xl overflow-hidden outline-none"
      >
        {/* Fixed Header */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-[#E6DFD5] flex items-start justify-between gap-3 shrink-0 bg-[#FAF3E6]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] border border-[#A5B4FC] flex items-center justify-center text-[#3730A3] shrink-0 mt-0.5">
              <MailWarning className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="breach-modal-title"
                className="font-display font-bold text-lg sm:text-xl text-[#1B2540] leading-snug"
              >
                Email breach check
              </h2>
              <p
                data-breach-privacy="true"
                className="text-sm text-[#4B5568] mt-0.5"
              >
                {BREACH_CHECK_PRIVACY_SENTENCE}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close email breach check"
            className="min-h-[44px] flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-[#1B2540] border border-[#D3C9BC] hover:bg-[#FAF7F2] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-4">
          {!result ? (
            <form
              onSubmit={handleSubmit}
              data-breach-form="true"
              className="rounded-2xl border border-[#E6DFD5] bg-[#FAF3E6] p-5 sm:p-6 space-y-4 shadow-xs"
              noValidate
            >
              <div className="space-y-2">
                <label htmlFor={emailInputId} className="block text-sm font-bold text-[#1B2540]">
                  Your email address
                </label>
                <input
                  ref={emailInputRef}
                  id={emailInputId}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                  autoComplete="off"
                  disabled={isChecking}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D3C9BC] bg-[#FAF7F2] text-base text-[#1B2540] placeholder:text-[#5E687B] disabled:opacity-65"
                />
              </div>

              <label
                htmlFor={confirmCheckboxId}
                className="flex items-start gap-2.5 text-sm text-[#1B2540] cursor-pointer select-none"
              >
                <input
                  id={confirmCheckboxId}
                  type="checkbox"
                  checked={confirmOwn}
                  onChange={(e) => setConfirmOwn(e.target.checked)}
                  disabled={isChecking}
                  className="mt-0.5 w-4 h-4 accent-[#0F6E8C] cursor-pointer shrink-0"
                />
                <span className="font-semibold">This is my own email address</span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  data-breach-submit="true"
                  disabled={!canSubmit}
                  className="coach-btn w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] border border-[#0B566E] shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {isChecking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" aria-hidden="true" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <span>Check my email</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="coach-btn px-4 py-2.5 text-sm font-semibold border border-[#D3C9BC] bg-white text-[#1B2540] hover:bg-[#FAF7F2] cursor-pointer"
                >
                  Continue to simulation
                </button>
              </div>
            </form>
          ) : !result.ok ? (
            <div
              role="alert"
              data-breach-error="true"
              className="rounded-2xl border border-[#F2B5AE] bg-[#FEF0EE] p-5 space-y-3 text-sm text-[#9E2118]"
            >
              <p className="font-bold">{result.error}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={resetResultView}
                  className="coach-btn px-4 py-2 bg-[#0F6E8C] text-white font-bold cursor-pointer"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="coach-btn px-4 py-2 border border-[#D3C9BC] bg-white text-[#1B2540] font-semibold cursor-pointer"
                >
                  Continue to simulation
                </button>
              </div>
            </div>
          ) : !result.found ? (
            <div
              role="status"
              data-breach-result="not-found"
              className="rounded-2xl border border-[#9CD9BA] bg-[#EAF7F0] p-5 sm:p-6 space-y-4 text-sm text-[#14633E]"
            >
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-base">
                    {BREACH_NOT_FOUND_SENTENCE}
                  </h3>
                  <p className="text-[#1B2540]">
                    Number of breaches: <strong className="font-numeric">0</strong> · Paste leaks:{' '}
                    <strong className="font-numeric">{result.pasteCount}</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-breach-continue="true"
                  onClick={onClose}
                  className="coach-btn px-4 py-2 text-sm font-bold text-white bg-[#0F6E8C] hover:bg-[#0B566E] cursor-pointer"
                >
                  Continue to simulation
                </button>
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="coach-btn px-4 py-2 text-sm font-semibold border border-[#D3C9BC] bg-white text-[#1B2540] cursor-pointer"
                >
                  Check another address
                </button>
              </div>
            </div>
          ) : (
            <div
              role="status"
              data-breach-result="found"
              className="rounded-2xl border border-[#E6DFD5] bg-[#FAF3E6] p-5 sm:p-6 space-y-5 shadow-xs"
            >
              {/* Summary Metrics with Plain Explanations */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-[#F2B5AE] bg-[#FEF0EE] p-3.5 space-y-1">
                  <div className="text-sm font-bold text-[#9E2118] flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Number of breaches</span>
                  </div>
                  <div className="font-display text-2xl font-bold text-[#9E2118] font-numeric">
                    {result.breachCount}
                  </div>
                  <p className="text-sm text-[#4B5568]">
                    How many separate data leaks included this email.
                  </p>
                </div>

                <div className="rounded-xl border border-[#EDC678] bg-[#FEF6E6] p-3.5 space-y-1">
                  <div className="text-sm font-bold text-[#7A4B00]">
                    Paste leaks
                  </div>
                  <div className="font-display text-2xl font-bold text-[#7A4B00] font-numeric">
                    {result.pasteCount}
                  </div>
                  <p className="text-sm text-[#4B5568]">
                    Times this email appeared in public text dumps shared online.
                  </p>
                </div>

                <div className="rounded-xl border border-[#A5B4FC] bg-[#EEF2FF] p-3.5 space-y-1">
                  <div className="text-sm font-bold text-[#3730A3]">
                    XposedOrNot&apos;s score
                  </div>
                  <div className="font-display text-2xl font-bold text-[#3730A3] font-numeric">
                    {result.riskScore !== null
                      ? `${result.riskScore}${result.riskLabel ? ` (${result.riskLabel})` : ''}`
                      : 'Not available'}
                  </div>
                  <p className="text-sm text-[#4B5568]">
                    A 0–100 rating from XposedOrNot based on how old, how many, and what kind of leaks were found.
                  </p>
                </div>
              </div>

              {/* Breached Companies, Dates, and Kinds of Data Exposed */}
              {result.breaches.length > 0 && (() => {
                const visibleBreaches = showAllBreaches
                  ? result.breaches
                  : result.breaches.slice(0, 5);
                const hiddenBreachesCount = result.breaches.length - visibleBreaches.length;

                return (
                  <div className="space-y-2.5">
                    <div>
                      <h3 className="font-display font-bold text-base text-[#1B2540]">
                        Where this email appeared
                      </h3>
                      <p className="text-sm text-[#4B5568]">
                        Which services were breached, when it happened, and what details were in the leak.
                      </p>
                    </div>

                    <ul data-breach-list="true" className="space-y-2">
                      {visibleBreaches.map((b, idx) => (
                        <li
                          key={`${b.company}-${b.date}-${idx}`}
                          className="rounded-xl border border-[#E6DFD5] bg-[#F5ECDC] p-3 text-sm space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="font-display text-[#1B2540]">{b.company}</strong>
                            <span className="text-sm font-semibold text-[#4B5568] font-numeric">
                              Date: {b.date}
                            </span>
                          </div>
                          <p className="text-sm text-[#4B5568]">
                            Kinds of data exposed:{' '}
                            <span className="text-[#1B2540] font-semibold">
                              {b.dataExposed.length > 0 ? b.dataExposed.join(', ') : 'Not listed'}
                            </span>
                          </p>
                        </li>
                      ))}
                    </ul>

                    {!showAllBreaches && hiddenBreachesCount > 0 && (
                      <div
                        data-breach-more-bar="true"
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD5] bg-[#F5ECDC] px-4 py-2.5 text-sm text-[#1B2540]"
                      >
                        <span data-breach-more-text="true" className="font-semibold">
                          and {hiddenBreachesCount} more
                        </span>
                        <button
                          type="button"
                          data-breach-show-all="true"
                          onClick={() => setShowAllBreaches(true)}
                          className="coach-btn min-h-[44px] px-4 py-2 text-sm font-bold text-[#0F6E8C] border border-[#0F6E8C] bg-white hover:bg-[#EAF4F8] cursor-pointer"
                        >
                          Show all
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  data-breach-continue="true"
                  onClick={onClose}
                  className="coach-btn px-4 py-2 text-sm font-bold text-white bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] border border-[#0B566E] cursor-pointer"
                >
                  Continue to simulation
                </button>
                <button
                  type="button"
                  onClick={resetResultView}
                  className="coach-btn px-4 py-2 text-sm font-semibold border border-[#D3C9BC] bg-white text-[#1B2540] cursor-pointer"
                >
                  Check another address
                </button>
              </div>
            </div>
          )}

          {/* Attribution Footer */}
          <div className="rounded-xl border border-[#E6DFD5] bg-[#FAF3E6] px-4 py-3 text-sm text-[#4B5568]">
            Breach data provided by{' '}
            <a
              href={XPOSEDORNOT_OFFICIAL_HOME_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-[#0F6E8C] underline underline-offset-2 hover:text-[#0B566E]"
            >
              <span>XposedOrNot</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
            .
          </div>
        </div>
      </div>
    </div>
  );
};
