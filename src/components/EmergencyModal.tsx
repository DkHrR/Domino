import React, { useEffect, useRef } from 'react';
import { EmergencyAction } from '../types/engine';
import { EmergencyContact, EmergencyContactsMap } from '../types/graph';
import type { BestFirstMoveResult } from '../utils/bestFirstMove';
import rawContactsData from '../data/contacts.json';
import {
  Printer,
  X,
  PhoneCall,
  Globe,
  Smartphone,
  CreditCard,
  ShieldAlert,
} from 'lucide-react';

const contactsData: Record<keyof EmergencyContactsMap, EmergencyContact> = rawContactsData;

interface EmergencyModalProps {
  isOpen: boolean;
  onClose: () => void;
  attackName: string;
  emergencyActions: EmergencyAction[];
  openedFromSharedLink?: boolean;
  bestFirstMove?: BestFirstMoveResult | null;
}

export const EmergencyModal: React.FC<EmergencyModalProps> = ({
  isOpen,
  onClose,
  attackName,
  emergencyActions,
  openedFromSharedLink = false,
  bestFirstMove = null,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      openerRef.current = document.activeElement as HTMLElement | null;
      wasOpenRef.current = true;

      // Move focus into the dialog on open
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
      if (opener && typeof opener.focus === 'function') {
        opener.focus();
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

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
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  const getTierDisplay = (tier: EmergencyAction['tier']) => {
    switch (tier) {
      case 'critical_financial':
        return {
          title: 'Immediate money protection',
          badgeColor: 'border-[#F2B5AE] bg-[#FEF0EE] text-[#9E2118]',
        };
      case 'root_containment':
        return {
          title: 'Stop the spread at the root',
          badgeColor: 'border-[#A8D4E2] bg-[#E8F4F8] text-[#0F6E8C]',
        };
      case 'wave_dependent':
        return {
          title: 'Secure connected accounts',
          badgeColor: 'border-[#E6DFD5] bg-[#F3EFE8] text-[#1B2540]',
        };
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-[#1B2540]/40 backdrop-blur-xs flex items-center justify-center p-4 print:p-0 print:bg-white print:static print:block print:w-full print:h-auto print:overflow-visible"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="emergency-modal-title"
        tabIndex={-1}
        className="emergency-modal-panel relative w-full max-w-4xl max-h-[calc(100dvh-32px)] flex flex-col rounded-2xl border border-[#E6DFD5] bg-[#F3E8D8] text-[#1B2540] shadow-xl overflow-hidden outline-none print:border-none print:shadow-none print:bg-white print:text-black print:max-w-none print:w-full print:max-h-none print:block print:overflow-visible"
      >
        {/* Modal Toolbar (hidden in print) */}
        <div
          data-emergency-header="true"
          className="p-4 sm:p-5 border-b border-[#E6DFD5] flex flex-wrap items-center justify-between gap-2 shrink-0 no-print bg-[#FAF3E6]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FEF0EE] border border-[#F2B5AE] flex items-center justify-center text-[#9E2118] shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="emergency-modal-title" className="font-display font-bold text-lg text-[#1B2540]">
                Printable emergency action card
              </h2>
              <p className="text-sm text-[#4B5568]">
                Recovery steps, in order, for: <strong className="text-[#9E2118]">{attackName}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="coach-btn flex items-center gap-2 px-3.5 py-2 bg-[#0F6E8C] hover:bg-[#0B566E] text-white font-bold text-sm transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-[#1B2540] border border-[#D3C9BC] hover:bg-[#F5ECDC] transition-colors cursor-pointer"
              aria-label="Close emergency card"
            >
              <X className="w-4 h-4 shrink-0" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Printable Card Body */}
        <div
          data-emergency-scroll="true"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-8 space-y-5 print:p-0 print:overflow-visible print:flex-none"
        >
          {openedFromSharedLink && (
            <p
              data-card-shared-link-note="true"
              className="rounded-xl border border-[#A8D4E2] bg-[#E8F4F8] px-3.5 py-2 text-sm font-semibold text-[#0F6E8C] no-print"
            >
              Opened from a shared link. Based on the apps in the link, in this model.
            </p>
          )}
          {/* Card Header */}
          <div className="border-b border-[#E6DFD5] pb-4 print:border-black print:pb-3">
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div>
                <span className="text-sm font-bold text-[#9E2118] print:text-black">
                  Domino · Emergency recovery checklist
                </span>
                <h1 className="font-display text-2xl font-bold mt-1 text-[#1B2540] print:text-black">
                  Step-by-step lockdown plan
                </h1>
                <p className="text-sm text-[#4B5568] mt-1 print:text-gray-700">
                  Scenario: <strong>{attackName}</strong> · Follow this order so downstream accounts cannot be re-entered through a compromised root.
                </p>
              </div>
              <div className="text-right text-sm text-[#4B5568] print:text-gray-700">
                <div>Model estimate · India helpdesks</div>
              </div>
            </div>
          </div>

          {/* Emergency Contacts */}
          <div className="coach-card p-4 print:border-black print:bg-white space-y-2.5">
            <h3 className="font-display text-sm font-bold text-[#1B2540] print:text-black flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-[#0F6E8C] print:text-black" />
              <span>Emergency helpdesks and blocking portals</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="flex items-start gap-2">
                <Globe className="w-4 h-4 text-[#4B5568] mt-0.5 print:text-black shrink-0" />
                <div>
                  <span className="text-[#4B5568] print:text-gray-600">National Cybercrime Helpline: </span>
                  <strong className="text-[#1B2540] print:text-black">
                    {contactsData.national_cybercrime_helpline.value || '[Add before printing: call 1930 / local cyber cell]'}
                  </strong>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Globe className="w-4 h-4 text-[#4B5568] mt-0.5 print:text-black shrink-0" />
                <div>
                  <span className="text-[#4B5568] print:text-gray-600">Cybercrime Portal: </span>
                  <strong className="text-[#1B2540] print:text-black">
                    {contactsData.cybercrime_portal.value || '[Add before printing: cybercrime.gov.in]'}
                  </strong>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Smartphone className="w-4 h-4 text-[#4B5568] mt-0.5 print:text-black shrink-0" />
                <div>
                  <span className="text-[#4B5568] print:text-gray-600">Phone Blocking (Sanchar Saathi): </span>
                  <strong className="text-[#1B2540] print:text-black">
                    {contactsData.phone_block_portal.value || '[Add before printing: sancharsaathi.gov.in]'}
                  </strong>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <CreditCard className="w-4 h-4 text-[#4B5568] mt-0.5 print:text-black shrink-0" />
                <div>
                  <span className="text-[#4B5568] print:text-gray-600">Bank Emergency Helpline: </span>
                  <strong className="text-[#1B2540] print:text-black">
                    {contactsData.bank_helpline_note.value}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {bestFirstMove && (
            <div
              data-emergency-do-this-first="true"
              className="rounded-xl border border-[#A8D4E2] bg-[#E8F4F8] px-4 py-3 text-[#1B2540] print:border-black print:bg-white print:text-black space-y-1"
            >
              <p className="font-display font-bold text-base text-[#0F6E8C] print:text-black">
                Do this first: {bestFirstMove.moveName}
              </p>
              <p className="text-sm text-[#1B2540] print:text-black">
                In this model, this one step leaves {bestFirstMove.after} of {bestFirstMove.total} accounts exposed instead of {bestFirstMove.before}.
              </p>
            </div>
          )}

          {/* Action Steps (1..N) */}
          <div className="space-y-3">
            {emergencyActions.map((act) => {
              const tierInfo = getTierDisplay(act.tier);

              return (
                <div
                  key={`${act.step}-${act.targetId}`}
                  className="emergency-step-card coach-card p-4 print:border-black print:bg-white print:p-3 print:break-inside-avoid space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="text-lg leading-none text-[#4B5568] print:text-black select-none shrink-0"
                        aria-hidden="true"
                      >
                        ☐
                      </span>
                      <span className="text-sm font-bold text-[#0F6E8C] print:text-black shrink-0">
                        Step <span className="font-numeric">{act.step}</span>
                      </span>
                      <div>
                        <h4 className="font-display font-bold text-base text-[#1B2540] print:text-black">
                          {act.name}
                        </h4>
                      </div>
                    </div>

                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full border font-semibold print:border-black print:text-black ${tierInfo.badgeColor}`}
                    >
                      {tierInfo.title}
                    </span>
                  </div>

                  <div className="pl-7">
                    <p className="text-sm text-[#1B2540] print:text-black font-semibold leading-relaxed">
                      {act.instruction}
                    </p>
                    <p className="text-sm text-[#4B5568] print:text-gray-700 mt-1 italic">
                      Why this order: {act.rationale}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Disclaimer */}
          <div className="pt-4 border-t border-[#E6DFD5] text-sm text-[#4B5568] print:border-black print:text-gray-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <strong>Note:</strong> Steps change often; check each app&apos;s help page.
            </div>
            <div>
              Model estimate · Not a scan of your real accounts
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
