import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ExternalLink,
  PhoneCall,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import rawContactsData from '../data/contacts.json';
import { EmergencyContact, EmergencyContactsMap } from '../types/graph';

const contactsData: Record<keyof EmergencyContactsMap, EmergencyContact> = rawContactsData;

export const ANDROID_FIND_URL = 'https://www.google.com/android/find';
export const IPHONE_FIND_URL = 'https://www.icloud.com/find';

const PREP_CHECKLIST_ITEMS = [
  { id: 'location_on', label: 'Location is on' },
  { id: 'find_hub_on', label: 'Find Hub (Find My Device) is on' },
  { id: 'find_offline_on', label: 'Find-offline setting is on' },
  { id: 'screen_lock_set', label: 'A screen lock is set' },
  { id: 'sim_pin_set', label: 'A SIM PIN is set' },
] as const;

interface StolenPhoneModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenEmergencyCard: () => void;
  isOfflineDemo?: boolean;
}

export const StolenPhoneModal: React.FC<StolenPhoneModalProps> = ({
  isOpen,
  onClose,
  onOpenEmergencyCard,
  isOfflineDemo = false,
}) => {
  const [checkedPrepIds, setCheckedPrepIds] = useState<Record<string, boolean>>({});
  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      openerRef.current = document.activeElement as HTMLElement | null;
      wasOpenRef.current = true;

      requestAnimationFrame(() => {
        const container = dialogRef.current;
        if (!container) return;
        const firstFocusable = container.querySelector<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (firstFocusable) {
          firstFocusable.focus();
        } else {
          container.focus();
        }
      });
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;

      const opener = openerRef.current;
      openerRef.current = null;
      const fallbackBtn = document.querySelector<HTMLElement>(
        '[data-attack-button="phone_stolen"]'
      );
      const target =
        fallbackBtn && fallbackBtn.offsetParent !== null
          ? fallbackBtn
          : opener && opener.isConnected
          ? opener
          : null;
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    }
  }, [isOpen]);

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

      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !container.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !container.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const togglePrepItem = (id: string) => {
    setCheckedPrepIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const doneCount = PREP_CHECKLIST_ITEMS.filter((item) => Boolean(checkedPrepIds[item.id])).length;

  const sancharSaathiUrl = contactsData.phone_block_portal.value;
  const helplineNumber = contactsData.national_cybercrime_helpline.value;
  const cybercrimePortalUrl = contactsData.cybercrime_portal.value;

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
        aria-labelledby="stolen-phone-modal-title"
        data-stolen-phone-modal="true"
        tabIndex={-1}
        className="emergency-modal-panel relative w-full max-w-2xl max-h-[calc(100dvh-32px)] flex flex-col rounded-2xl border border-[#E6DFD5] bg-[#F3E8D8] text-[#1B2540] shadow-xl overflow-hidden outline-none"
      >
        {/* Fixed Header (always visible while body scrolls) */}
        <div className="p-4 sm:p-5 border-b border-[#E6DFD5] flex items-center justify-between gap-2 shrink-0 bg-[#FAF3E6]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FEF0EE] border border-[#F2B5AE] flex items-center justify-center text-[#9E2118] shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="stolen-phone-modal-title"
                className="font-display font-bold text-lg text-[#1B2540] leading-snug"
              >
                What to do if your phone is stolen
              </h2>
              <p className="text-sm text-[#4B5568]">
                {isOfflineDemo
                  ? 'Offline guide. External links open only when clicked.'
                  : 'Action guide. External links open only when clicked.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close stolen phone guide"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-[#1B2540] border border-[#D3C9BC] hover:bg-[#FAF7F2] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          data-stolen-scroll-body="true"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4"
        >
          {/* A) Find it from a computer, now */}
          <section className="coach-card p-4 space-y-3 bg-[#FAF3E6]">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#0F6E8C] shrink-0" />
              <h3 className="font-display font-bold text-base text-[#1B2540]">
                Find it from a computer, now
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-[#E6DFD5] bg-[#F5ECDC] p-3.5 space-y-2.5 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="font-display font-bold text-[#1B2540]">Android phones</div>
                  <p className="text-sm text-[#4B5568] leading-relaxed">
                    Sign in with the Google account that was on the phone. If Find Hub was on, it shows the phone and lets you play a sound, lock it or erase it.
                  </p>
                </div>
                <a
                  href={ANDROID_FIND_URL}
                  target="_blank"
                  rel="noopener"
                  className="coach-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-bold bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] border border-[#0B566E] text-white shadow-xs"
                >
                  <span>Open Google Find Hub</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>

              <div className="rounded-xl border border-[#E6DFD5] bg-[#F5ECDC] p-3.5 space-y-2.5 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="font-display font-bold text-[#1B2540]">iPhone (Apple)</div>
                  <p className="text-sm text-[#4B5568] leading-relaxed">
                    Sign in with your Apple Account to turn on Lost Mode, lock Apple Pay cards, or erase the iPhone.
                  </p>
                </div>
                <a
                  href={IPHONE_FIND_URL}
                  target="_blank"
                  rel="noopener"
                  className="coach-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-bold border border-[#0F6E8C] bg-white text-[#0F6E8C] hover:bg-[#E8F4F8]"
                >
                  <span>Open Find My</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>
            </div>
          </section>

          {/* B) Do this today, before any phone is lost */}
          <section className="coach-card p-4 space-y-3 bg-[#FAF3E6]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#0F6E8C] shrink-0" />
                <h3 className="font-display font-bold text-base text-[#1B2540]">
                  Do this today, before any phone is lost
                </h3>
              </div>
              <span
                data-stolen-prep-count="true"
                className="px-2.5 py-1 rounded-full bg-[#E8F4F8] border border-[#A8D4E2] text-sm font-bold text-[#0F6E8C] font-numeric"
              >
                {doneCount} of {PREP_CHECKLIST_ITEMS.length} done
              </span>
            </div>

            <ul className="space-y-2 text-sm">
              {PREP_CHECKLIST_ITEMS.map((item) => {
                const isChecked = Boolean(checkedPrepIds[item.id]);
                return (
                  <li key={item.id}>
                    <label className="flex items-center gap-3 rounded-xl border border-[#E6DFD5] bg-[#F5ECDC] px-3 py-2.5 cursor-pointer hover:bg-[#EDE1CF] transition-colors">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => togglePrepItem(item.id)}
                        className="w-4 h-4 accent-[#0F6E8C] shrink-0 cursor-pointer"
                      />
                      <span className={isChecked ? 'font-semibold text-[#1B2540]' : 'text-[#1B2540]'}>
                        {item.label}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>

            <p className="text-sm text-[#4B5568]">
              This app cannot switch these on for you. Only you can.
            </p>
          </section>

          {/* C) Real containment steps */}
          <section className="coach-card p-4 space-y-3 bg-[#FAF3E6]">
            <h3 className="font-display font-bold text-base text-[#1B2540]">
              Block your SIM, handset, and accounts
            </h3>
            <ol className="list-decimal pl-5 space-y-2 text-sm text-[#1B2540] leading-relaxed">
              <li>
                Call your mobile company from another phone to block the SIM card straight away.
              </li>
              <li>
                Block the handset by IMEI on Sanchar Saathi (CEIR) after filing a lost-phone report and getting a replacement SIM for OTPs.{' '}
                <a
                  href={sancharSaathiUrl}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-1 font-bold text-[#0F6E8C] hover:underline"
                >
                  <span>Open Sanchar Saathi ({sancharSaathiUrl})</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </li>
              <li>
                Change your email password from another trusted device so reset links cannot reach the lost phone.
              </li>
            </ol>

            <div className="rounded-xl border border-[#F2B5AE] bg-[#FEF0EE] p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-[#9E2118]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <h4 className="font-display font-bold text-base">
                  Call {helplineNumber} for financial fraud
                </h4>
              </div>
              <p className="text-sm text-[#1B2540] leading-relaxed font-semibold">
                If money has moved or you see unauthorised UPI or bank activity, call{' '}
                <span className="font-bold text-[#9E2118]">{helplineNumber}</span> straight away.
              </p>
              <a
                href={cybercrimePortalUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#9E2118] hover:underline"
              >
                <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                <span>Report online at {cybercrimePortalUrl}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          </section>

          {/* Action row to inspect model or open full emergency card */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="coach-btn px-4 py-2 text-sm font-bold bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] border border-[#0B566E] text-white shadow-sm cursor-pointer"
            >
              See Stolen phone model result
            </button>
            <button
              type="button"
              onClick={onOpenEmergencyCard}
              className="coach-btn px-4 py-2 text-sm font-bold border border-[#D3C9BC] bg-white hover:bg-[#FAF7F2] text-[#1B2540] cursor-pointer"
            >
              Open full emergency card
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
