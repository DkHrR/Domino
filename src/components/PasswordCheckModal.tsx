import React, { useEffect, useId, useRef, useState } from 'react';
import { KeyRound, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import {
  checkPasswordPwned,
  PASSWORD_DEMO_NOTICE,
  PASSWORD_FOUND_MESSAGE,
  PASSWORD_NOT_FOUND_MESSAGE,
  PasswordCheckStatus,
} from '../utils/pwnedPasswords';

interface PasswordCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PasswordCheckModal: React.FC<PasswordCheckModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<PasswordCheckStatus | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const isOpenRef = useRef(isOpen);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const inputId = useId();

  isOpenRef.current = isOpen;

  useEffect(() => {
    if (!isOpen) {
      requestSeqRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setPassword('');
      setIsLoading(false);
      setResult(null);
      return;
    }

    lastFocusedRef.current = document.activeElement as HTMLElement | null;

    const prevOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.focus();
    }, 0);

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
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      lastFocusedRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const canSubmit = password.length > 0 && !isLoading;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const valueToCheck = password;
    // Clear the masked input immediately on submission
    setPassword('');
    setIsLoading(true);
    setResult(null);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = requestSeqRef.current + 1;
    requestSeqRef.current = reqId;

    const res = await checkPasswordPwned(valueToCheck, controller.signal);
    if (!isOpenRef.current || requestSeqRef.current !== reqId) return;
    setResult(res);
    setIsLoading(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-[#1B2540]/40 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-modal-title"
        data-password-modal="true"
        tabIndex={-1}
        className="relative w-full max-w-lg max-h-[calc(100dvh-32px)] flex flex-col rounded-2xl border border-[#E6DFD5] bg-[#F3E8D8] text-[#1B2540] shadow-xl overflow-hidden outline-none"
      >
        {/* Fixed Header */}
        <div className="p-4 sm:p-5 border-b border-[#E6DFD5] flex items-center justify-between gap-2 shrink-0 bg-[#FAF3E6]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#F3E8FF] border border-[#DDD6FE] flex items-center justify-center text-[#6B21A8] shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <h2 id="password-modal-title" className="font-display font-bold text-lg text-[#1B2540]">
              Check a password
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close password check"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-[#1B2540] border border-[#D3C9BC] hover:bg-[#FAF7F2] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
          <p className="text-sm text-[#4B5568] bg-[#FAF3E6] border border-[#E6DFD5] rounded-xl p-3 leading-relaxed">
            {PASSWORD_DEMO_NOTICE}
          </p>

          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            <div className="space-y-1.5">
              <label htmlFor={inputId} className="block text-sm font-bold text-[#1B2540]">
                Password
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id={inputId}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#D3C9BC] bg-white text-sm text-[#1B2540]"
                />
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="coach-btn px-4 py-2 text-sm font-bold text-white bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] border border-[#0B566E] shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                >
                  {isLoading ? 'Checking...' : 'Check'}
                </button>
              </div>
            </div>
          </form>

          {/* Result States */}
          {result && result.status === 'found' && (
            <div
              role="status"
              data-password-result="found"
              className="coach-card p-4 border-[#F2B5AE] bg-[#FEF0EE] text-sm text-[#9E2118] space-y-1.5"
            >
              <div className="flex items-center gap-2 font-bold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{PASSWORD_FOUND_MESSAGE}</span>
              </div>
              <p className="text-sm text-[#4B5568]">
                Data source: Have I Been Pwned (Pwned Passwords range API)
              </p>
            </div>
          )}

          {result && result.status === 'not-found' && (
            <div
              role="status"
              data-password-result="not-found"
              className="coach-card p-4 border-[#9CD9BA] bg-[#EAF7F0] text-sm text-[#14633E] space-y-1.5"
            >
              <div className="flex items-center gap-2 font-bold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{PASSWORD_NOT_FOUND_MESSAGE}</span>
              </div>
              <p className="text-sm text-[#4B5568]">
                Data source: Have I Been Pwned (Pwned Passwords range API)
              </p>
            </div>
          )}

          {result && result.status === 'error' && (
            <div
              role="status"
              data-password-result="error"
              className="coach-card p-3.5 border-[#EDC678] bg-[#FEF6E6] text-sm text-[#7A4B00] space-y-1"
            >
              <p className="font-bold">{result.message}</p>
              <p className="text-sm text-[#4B5568]">
                Data source: Have I Been Pwned (Pwned Passwords range API)
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
