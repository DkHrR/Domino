import React, { useState, useRef, useEffect, useId } from 'react';
import { ShieldCheck, FileCheck2, HelpCircle, X } from 'lucide-react';
import {
  getAggregateVerification,
  getVerificationEntry,
  ResolvedVerification,
} from '../utils/verification';

interface VerificationBadgeProps {
  serviceId?: string;
  serviceIds?: string[];
  title?: string;
  stopPropagation?: boolean;
  initialOpen?: boolean;
}

export const VerificationBadge: React.FC<VerificationBadgeProps> = ({
  serviceId,
  serviceIds,
  title,
  stopPropagation = false,
  initialOpen = false,
}) => {
  const [open, setOpen] = useState(initialOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  const resolved: ResolvedVerification = serviceId
    ? getVerificationEntry(serviceId)
    : getAggregateVerification(serviceIds ?? []);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  const badgeStyle =
    resolved.checkLevel === 'verified'
      ? {
          classes: 'border-[#9CD9BA] bg-[#EAF7F0] text-[#14633E]',
          Icon: ShieldCheck,
        }
      : resolved.checkLevel === 'partial'
      ? {
          classes: 'border-[#EDC678] bg-[#FEF6E6] text-[#7A4B00]',
          Icon: FileCheck2,
        }
      : {
          classes: 'border-[#D3C9BC] bg-[#F3EFE8] text-[#4B5568]',
          Icon: HelpCircle,
        };

  const Icon = badgeStyle.Icon;

  return (
    <div
      className="relative inline-block"
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap cursor-pointer hover:opacity-90 transition-opacity ${badgeStyle.classes}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{resolved.label}</span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-modal="false"
          aria-label={title ? `Check details for ${title}` : `Verification details: ${resolved.label}`}
          className="fixed sm:absolute z-50 left-3 right-3 sm:left-auto sm:right-0 mt-1.5 sm:w-80 md:w-96 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#D3C9BC] bg-[#FAF3E6] p-4 shadow-xl text-left text-sm text-[#1B2540] space-y-3"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2 border-b border-[#E6DFD5] pb-2">
            <div>
              <div className="flex items-center gap-1.5 font-display font-bold text-sm text-[#1B2540]">
                <Icon className="w-4 h-4 shrink-0" />
                <span>
                  {title ? `${title} · ${resolved.label}` : resolved.label}
                </span>
              </div>
              <p className="text-sm text-[#4B5568] mt-0.5 font-semibold">
                Checked on {resolved.checkedOn}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              aria-label="Close check details"
              className="p-1 rounded-lg text-[#4B5568] hover:text-[#1B2540] hover:bg-[#FAF7F2] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[#14633E]">Confirmed</h4>
            {resolved.confirmed.length > 0 ? (
              <ul className="list-disc pl-4 space-y-1 text-sm text-[#1B2540] leading-relaxed">
                {resolved.confirmed.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#4B5568]">No official help-page facts confirmed yet.</p>
            )}
          </div>

          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[#7A4B00]">Not confirmed</h4>
            {resolved.notConfirmed.length > 0 ? (
              <ul className="list-disc pl-4 space-y-1 text-sm text-[#1B2540] leading-relaxed">
                {resolved.notConfirmed.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#4B5568]">None listed.</p>
            )}
          </div>

          <div className="space-y-1 pt-1 border-t border-[#E6DFD5]">
            <h4 className="text-sm font-bold text-[#4B5568]">Sources</h4>
            {resolved.sources.length > 0 ? (
              <ul className="space-y-1 text-sm text-[#4B5568] break-all">
                {resolved.sources.map((src, idx) => (
                  <li key={idx}>{src}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#4B5568]">None</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
