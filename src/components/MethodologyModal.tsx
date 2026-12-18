import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileCheck2, HelpCircle, ShieldCheck, X } from 'lucide-react';
import { ServiceNode } from '../types/graph';
import { getModelVerificationOverview, ServiceEvidenceItem } from '../utils/verification';

interface MethodologyModalProps {
  isOpen: boolean;
  onClose: () => void;
  nodes: ServiceNode[];
}

type EvidenceFilter = 'all' | 'partial' | 'estimate';

export const MethodologyModal: React.FC<MethodologyModalProps> = ({
  isOpen,
  onClose,
  nodes,
}) => {
  const [filter, setFilter] = useState<EvidenceFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>('primary_email');
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const overview = useMemo(() => getModelVerificationOverview(nodes), [nodes]);

  const filteredEntries: ServiceEvidenceItem[] = useMemo(() => {
    if (filter === 'all') return overview.entries;
    return overview.entries.filter((e) => e.resolved.checkLevel === filter);
  }, [overview.entries, filter]);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), details > summary, [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      data-methodology-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="methodology-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="w-full max-w-3xl max-h-[calc(100dvh-32px)] flex flex-col bg-[#FAF3E6] rounded-2xl border border-[#D3C9BC] shadow-2xl overflow-hidden text-[#1B2540]"
      >
        {/* Fixed Header */}
        <div className="shrink-0 bg-[#FAF3E6] border-b border-[#E6DFD5] px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E8F4F8] border border-[#A8D4E2] flex items-center justify-center text-[#0F6E8C] shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="methodology-modal-title"
                className="font-display font-bold text-lg text-[#1B2540]"
              >
                How the model works
              </h2>
              <p className="text-sm text-[#4B5568]">
                Sources, check counts, and boundaries ({overview.checkedOn})
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            data-methodology-close="true"
            onClick={onClose}
            className="coach-btn min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 border border-[#D3C9BC] hover:bg-[#FAF7F2] text-[#1B2540] text-sm font-bold cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5">
          {/* Plain-English Teaching Model & Check Summary */}
          <div className="rounded-2xl border border-[#A8D4E2] bg-[#E8F4F8]/55 p-4 space-y-2.5">
            <p className="font-display font-bold text-base text-[#1B2540]">
              Domino is a teaching model, not a scan of your real accounts.
            </p>
            <p className="text-sm text-[#1B2540] leading-relaxed">
              {overview.note} What the status labels mean: <strong>Checked</strong> means official help pages confirmed every recovery rule used in the model; <strong>Partly checked</strong> means some recovery or two-step rules were confirmed from official help pages while others came from third-party guides or could not be confirmed; <strong>Model estimate</strong> means no official help page was confirmed yet.
            </p>
          </div>

          {/* Dynamic Verification Counts */}
          <div
            data-methodology-counts="true"
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <div className="rounded-xl border border-[#9CD9BA] bg-[#EAF7F0] p-3">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#14633E]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Checked</span>
              </div>
              <div className="font-display font-bold text-xl text-[#14633E] font-numeric mt-0.5">
                {overview.checkedCount} of {overview.totalServices}
              </div>
            </div>

            <div className="rounded-xl border border-[#EDC678] bg-[#FEF6E6] p-3">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#7A4B00]">
                <FileCheck2 className="w-4 h-4 shrink-0" />
                <span>Partly checked</span>
              </div>
              <div className="font-display font-bold text-xl text-[#7A4B00] font-numeric mt-0.5">
                {overview.partialCount} of {overview.totalServices}
              </div>
            </div>

            <div className="rounded-xl border border-[#D3C9BC] bg-[#F3EFE8] p-3">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#4B5568]">
                <HelpCircle className="w-4 h-4 shrink-0" />
                <span>Model estimates</span>
              </div>
              <div className="font-display font-bold text-xl text-[#1B2540] font-numeric mt-0.5">
                {overview.estimateCount} of {overview.totalServices}
              </div>
            </div>
          </div>

          {/* Per-service Underlying Evidence */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#1B2540]">
                Per-service evidence ({overview.totalServices} entries)
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                {(
                  [
                    { id: 'all', label: `All (${overview.totalServices})` },
                    { id: 'partial', label: `Partly checked (${overview.partialCount})` },
                    { id: 'estimate', label: `Model estimate (${overview.estimateCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-3 py-1 rounded-xl border font-semibold cursor-pointer ${
                      filter === tab.id
                        ? 'bg-[#0F6E8C] text-white border-[#0F6E8C]'
                        : 'bg-white text-[#4B5568] border-[#D3C9BC] hover:border-[#0F6E8C]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {filteredEntries.map((item) => {
                const isExpanded = expandedId === item.id;
                const badgeClass =
                  item.resolved.checkLevel === 'verified'
                    ? 'border-[#9CD9BA] bg-[#EAF7F0] text-[#14633E]'
                    : item.resolved.checkLevel === 'partial'
                    ? 'border-[#EDC678] bg-[#FEF6E6] text-[#7A4B00]'
                    : 'border-[#D3C9BC] bg-[#F3EFE8] text-[#4B5568]';

                return (
                  <div
                    key={item.id}
                    data-methodology-service={item.id}
                    className="rounded-xl border border-[#E6DFD5] bg-[#FAF3E6] overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FAF7F2] cursor-pointer"
                    >
                      <span className="font-display font-bold text-sm sm:text-base text-[#1B2540]">
                        {item.name}
                      </span>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-sm font-semibold shrink-0 ${badgeClass}`}
                      >
                        {item.resolved.label}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="px-4 pb-4 pt-2 border-t border-[#E6DFD5] bg-[#F5ECDC]/70 space-y-2.5 text-sm">
                        <div>
                          <div className="font-bold text-[#14633E]">Confirmed</div>
                          {item.resolved.confirmed.length > 0 ? (
                            <ul className="list-disc pl-5 space-y-1 text-[#1B2540] mt-1">
                              {item.resolved.confirmed.map((c, idx) => (
                                <li key={idx}>{c}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-[#4B5568] mt-0.5">
                              No official help-page facts confirmed yet.
                            </p>
                          )}
                        </div>

                        <div>
                          <div className="font-bold text-[#7A4B00]">Not confirmed</div>
                          {item.resolved.notConfirmed.length > 0 ? (
                            <ul className="list-disc pl-5 space-y-1 text-[#1B2540] mt-1">
                              {item.resolved.notConfirmed.map((nc, idx) => (
                                <li key={idx}>{nc}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-[#4B5568] mt-0.5">None listed.</p>
                          )}
                        </div>

                        <div>
                          <div className="font-bold text-[#4B5568]">Sources</div>
                          {item.resolved.sources.length > 0 ? (
                            <ul className="space-y-1 text-[#4B5568] break-all mt-0.5">
                              {item.resolved.sources.map((src, idx) => (
                                <li key={idx}>{src}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-[#4B5568] mt-0.5">None</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
