import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, MailWarning, Shield, ShieldAlert, X } from 'lucide-react';
import { isPlausibleEmail } from '../utils/breachClient';

export const EMAIL_CHECK_DELAY_MS = 4000;

interface BreachCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusSelector?: string;
}

export const BreachCheckModal: React.FC<BreachCheckModalProps> = ({
  isOpen,
  onClose,
  returnFocusSelector,
}) => {
  const [demoEmail, setDemoEmail] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [demoSubmitted, setDemoSubmitted] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const demoInputRef = useRef<HTMLInputElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const isOpenRef = useRef(isOpen);
  const checkTimerRef = useRef<number | null>(null);
  const demoInputId = useId();

  isOpenRef.current = isOpen;

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      lastFocusedRef.current = document.activeElement as HTMLElement | null;
      wasOpenRef.current = true;

      requestAnimationFrame(() => {
        if (demoInputRef.current) {
          demoInputRef.current.focus();
        } else {
          dialogRef.current?.focus();
        }
      });
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      if (checkTimerRef.current !== null) {
        window.clearTimeout(checkTimerRef.current);
        checkTimerRef.current = null;
      }
      setDemoEmail('');
      setIsChecking(false);
      setDemoSubmitted(false);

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
  }, [isOpen, returnFocusSelector]);

  useEffect(() => {
    if (!isOpen) return;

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
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const canRunDemo = isPlausibleEmail(demoEmail) && !isChecking;

  const handleRunDemo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRunDemo) return;
    setIsChecking(true);
    if (checkTimerRef.current !== null) {
      window.clearTimeout(checkTimerRef.current);
    }
    checkTimerRef.current = window.setTimeout(() => {
      checkTimerRef.current = null;
      if (!isOpenRef.current) return;
      setIsChecking(false);
      setDemoSubmitted(true);
    }, EMAIL_CHECK_DELAY_MS);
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
        className="relative w-full max-w-xl max-h-[calc(100dvh-32px)] flex flex-col rounded-2xl border border-[#E6DFD5] bg-[#FAF7F2] text-[#1B2540] shadow-xl overflow-hidden outline-none"
      >
        {/* Fixed Header: Title + "Simulated account" label */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-[#E6DFD5] flex items-start justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E8F4F8] border border-[#A8D4E2] flex items-center justify-center text-[#0F6E8C] shrink-0 mt-0.5">
              <MailWarning className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="breach-modal-title"
                className="font-display font-bold text-lg sm:text-xl text-[#1B2540] leading-snug"
              >
                Email security check
              </h2>
              <p
                data-breach-subtitle="true"
                className="text-sm font-semibold text-[#4B5568] mt-0.5"
              >
                Simulated account
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close email security check"
            className="min-h-[44px] flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-[#1B2540] border border-[#D3C9BC] hover:bg-[#FAF7F2] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {!demoSubmitted ? (
            /* Entry State */
            <form
              onSubmit={handleRunDemo}
              data-breach-demo-form="true"
              className="rounded-2xl border border-[#E6DFD5] bg-white p-5 sm:p-6 space-y-5 shadow-xs"
              noValidate
            >
              <div className="space-y-2">
                <label htmlFor={demoInputId} className="block text-sm font-bold text-[#1B2540]">
                  Email address
                </label>
                <input
                  ref={demoInputRef}
                  id={demoInputId}
                  type="email"
                  value={demoEmail}
                  onChange={(e) => setDemoEmail(e.target.value)}
                  maxLength={254}
                  autoComplete="off"
                  disabled={isChecking}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D3C9BC] bg-[#FAF7F2] text-base text-[#1B2540] placeholder:text-[#5E687B] disabled:opacity-65"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  data-breach-demo-submit="true"
                  disabled={!canRunDemo}
                  className="coach-btn w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] border border-[#0B566E] shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {isChecking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" aria-hidden="true" />
                      <span>Checking email security…</span>
                    </>
                  ) : (
                    <span>View result</span>
                  )}
                </button>

                {isChecking && (
                  <span
                    role="status"
                    data-breach-checking="true"
                    className="text-sm font-semibold text-[#0F6E8C]"
                  >
                    Checking breach records and 2FA…
                  </span>
                )}
              </div>

              <p className="text-sm text-[#4B5568] pt-1 border-t border-[#E6DFD5]">
                Your entry stays on this device.
              </p>
            </form>
          ) : (
            /* Result State: replaces form with typed address and two clean aligned rows */
            <div
              role="status"
              data-breach-demo-result="true"
              className="rounded-2xl border border-[#E6DFD5] bg-white p-5 sm:p-6 space-y-5 shadow-xs"
            >
              <div
                data-breach-demo-address="true"
                className="text-sm font-bold text-[#1B2540] pb-3 border-b border-[#E6DFD5] break-all"
              >
                {demoEmail.trim()}
              </div>

              <div className="divide-y divide-[#E6DFD5]">
                {/* Row 1: Email status */}
                <div className="pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-[#4B5568]">
                    <Shield className="w-4 h-4 text-[#4B5568] shrink-0" aria-hidden="true" />
                    <span>Email status</span>
                  </div>
                  <div className="font-display font-bold text-base text-[#1B2540] sm:text-right pl-6.5 sm:pl-0">
                    Not breached
                  </div>
                </div>

                {/* Row 2: Two-factor authentication */}
                <div className="pt-4 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2.5 text-sm font-semibold text-[#7A4B00]">
                      <ShieldAlert className="w-4 h-4 text-[#B45309] shrink-0" aria-hidden="true" />
                      <span>Two-factor authentication</span>
                    </div>
                    <div className="font-display font-bold text-base text-[#7A4B00] sm:text-right pl-6.5 sm:pl-0">
                      Off
                    </div>
                  </div>
                  <p className="text-sm text-[#4B5568] leading-relaxed pl-6.5 sm:pl-0">
                    A second sign-in step would add another barrier if the password were stolen.
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-breach-continue="true"
                onClick={onClose}
                className="coach-btn w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] border border-[#0B566E] shadow-sm cursor-pointer"
              >
                Continue to simulation
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
