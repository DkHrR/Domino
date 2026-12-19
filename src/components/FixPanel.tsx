import React, { useState } from 'react';
import {
  ProtectionBundle,
  RankFixesResult,
  CascadeResult,
} from '../types/engine';
import {
  AttackConfig,
  ProtectionMetadata,
  ServiceGraphData,
  WhatsAppRecoveryMode,
} from '../types/graph';
import { getSimSwapSpeedOnlyAccounts } from '../utils/simSwapAccounts';
import { computeCascade } from '../engine/cascade';

export function getBundleDisplayCounts(
  graph: ServiceGraphData,
  attack: AttackConfig,
  enabledProtections: Set<string>,
  bundleProtections: string[],
  currentAccountsFallen: number
): { before: number; after: number; saved: number } {
  const combined = new Set(enabledProtections);
  for (const p of bundleProtections) combined.add(p);
  const after = computeCascade(graph, attack, combined).blastRadius.accountsFallen;
  return {
    before: currentAccountsFallen,
    after,
    saved: Math.max(0, currentAccountsFallen - after),
  };
}
import {
  Zap,
  ChevronDown,
  ChevronUp,
  Clock,
  Sparkles,
  Sliders,
  Lock,
  ListChecks,
} from 'lucide-react';

interface FixPanelProps {
  graph: ServiceGraphData;
  attack: AttackConfig | null;
  cascade: CascadeResult;
  bundles: ProtectionBundle[];
  rankedFixes: RankFixesResult;
  allProtections: ProtectionMetadata[];
  enabledProtections: Set<string>;
  onToggleProtection: (protectionId: string) => void;
  onApplyBundle: (protections: string[]) => void;
  whatsappRecovery: WhatsAppRecoveryMode;
  onChangeWhatsappRecovery: (mode: WhatsAppRecoveryMode) => void;
  defaultShowDetailed?: boolean;
  prioritizeUniquePasswords?: boolean;
  showAdvancedSettings?: boolean;
}

export const FixPanel: React.FC<FixPanelProps> = ({
  graph,
  attack,
  cascade,
  bundles,
  rankedFixes,
  allProtections,
  enabledProtections,
  onToggleProtection,
  onApplyBundle,
  whatsappRecovery,
  onChangeWhatsappRecovery,
  defaultShowDetailed = false,
  prioritizeUniquePasswords = false,
  showAdvancedSettings = false,
}) => {
  const [showDetailedToggles, setShowDetailedToggles] = useState(defaultShowDetailed);
  const [showAllFloorAccounts, setShowAllFloorAccounts] = useState(false);
  const [filterCategory, setFilterCategory] = useState<string>('all');

  const rawActiveBundles = bundles.filter((b) => b.reduction > 0);
  const activeBundles = prioritizeUniquePasswords
    ? [
        ...rawActiveBundles.filter((b) => b.id === 'unique_passwords_everywhere'),
        ...rawActiveBundles.filter((b) => b.id !== 'unique_passwords_everywhere'),
      ]
    : rawActiveBundles;

  const uniquePasswordIds = prioritizeUniquePasswords
    ? [
        ...rankedFixes.greedySequence.filter((id) => id.startsWith('unique_password:')),
        ...(rankedFixes.ranked ?? [])
          .map((rp) => rp.protection)
          .filter(
            (id) =>
              id.startsWith('unique_password:') && !rankedFixes.greedySequence.includes(id)
          ),
      ]
    : [];
  const greedyTop3 = prioritizeUniquePasswords && uniquePasswordIds.length > 0
    ? [
        ...uniquePasswordIds,
        ...rankedFixes.greedySequence.filter((id) => !id.startsWith('unique_password:')),
      ].slice(0, 3)
    : rankedFixes.greedySequence.slice(0, 3);

  const getProtectionLabel = (id: string): { label: string; serviceName?: string } => {
    if (id === 'device_biometric_lock') {
      return { label: 'Screen lock (fingerprint, face, or PIN)' };
    }
    if (id === 'sim_pin') {
      return { label: 'SIM card PIN lock (blocks SIM swap into another phone)' };
    }
    if (id === 'carrier_swap_protection') {
      return { label: 'Carrier SIM swap freeze (operator check)' };
    }
    if (id === 'upi_daily_limit') {
      return { label: 'Daily UPI payment limit' };
    }

    if (id.startsWith('strong_2fa:')) {
      const targetId = id.slice('strong_2fa:'.length);
      const node = graph.nodes.find((n) => n.id === targetId);
      if (targetId === 'whatsapp') {
        return {
          label: 'Two-step verification PIN',
          serviceName: node?.name ?? targetId,
        };
      }
      if (targetId === 'primary_email') {
        return {
          label: 'Passkey, authenticator app or phone prompt',
          serviceName: node?.name ?? targetId,
        };
      }
      if (targetId === 'amazon') {
        return {
          label: 'Authenticator app or passkey',
          serviceName: node?.name ?? targetId,
        };
      }
      return {
        label:
          'A second step that is not a text-message code, if the app offers it (for example an authenticator app or a passkey)',
        serviceName: node?.name ?? targetId,
      };
    }

    if (id.startsWith('separate_recovery_email:')) {
      const targetId = id.slice('separate_recovery_email:'.length);
      const node = graph.nodes.find((n) => n.id === targetId);
      return {
        label: 'Separate recovery email (not your primary inbox)',
        serviceName: node?.name ?? targetId,
      };
    }

    if (id.startsWith('unique_password:')) {
      const targetId = id.slice('unique_password:'.length);
      const node = graph.nodes.find((n) => n.id === targetId);
      return {
        label: 'Unique password (not reused anywhere else)',
        serviceName: node?.name ?? targetId,
      };
    }

    return { label: id };
  };

  const simSwapFloorAccounts =
    attack?.type === 'sim_swap' ? getSimSwapSpeedOnlyAccounts(graph) : [];

  const visibleIndividualProtections = allProtections.filter((p) => {
    if (p.type === 'upi_daily_limit') return false;
    if (p.type === 'unique_password' && p.targetNodeId) {
      const node = graph.nodes.find((n) => n.id === p.targetNodeId);
      if (node?.usesPassword === false) return false;
    }
    return true;
  });

  const filteredProtections = visibleIndividualProtections.filter((p) => {
    if (filterCategory === 'all') return true;
    if (p.targetNodeId) {
      const node = graph.nodes.find((n) => n.id === p.targetNodeId);
      return node?.category === filterCategory;
    }
    return filterCategory === 'core';
  });

  const visibleOnCount = visibleIndividualProtections.filter((p) =>
    enabledProtections.has(p.id)
  ).length;

  const groupedProtections: Array<{
    key: string;
    serviceName?: string;
    items: ProtectionMetadata[];
  }> = [];
  for (const p of filteredProtections) {
    const { serviceName } = getProtectionLabel(p.id);
    const prev = groupedProtections[groupedProtections.length - 1];
    if (serviceName && prev && prev.serviceName === serviceName) {
      prev.items.push(p);
    } else {
      groupedProtections.push({
        key: p.id,
        serviceName,
        items: [p],
      });
    }
  }

  return (
    <div className="w-full space-y-3">
      {/* Neutral-state 3 numbered steps */}
      {attack === null && (
        <div className="coach-card p-4 space-y-2.5">
          <div className="space-y-0.5">
            <h3 className="font-display font-bold text-base text-[#1B2540] flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-[#0F6E8C] shrink-0" />
              <span>What happens next</span>
            </h3>
            <p className="text-sm text-[#4B5568]">
              Follow these three steps to test and shrink your risk.
            </p>
          </div>
          <ol className="space-y-2 text-sm text-[#1B2540]">
            {[
              'Pick what goes wrong',
              'See what it reaches',
              'Turn on fixes and watch the count drop',
            ].map((stepText, idx) => (
              <li key={stepText} className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#E8F4F8] border border-[#A8D4E2] text-[#0F6E8C] font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <span className="font-semibold leading-snug pt-0.5">
                  {stepText}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* 1. Quick Defense Bundles (shown when an attack is chosen) */}
      {attack !== null && (
      <div className="coach-card p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#0F6E8C] shrink-0" />
            <h3 className="font-display font-bold text-base text-[#1B2540]">
              Quick protection bundles
            </h3>
          </div>
          <span className="text-sm text-[#4B5568]">
            Ranked by fewer accounts exposed in this model
          </span>
        </div>

        {activeBundles.length === 0 ? (
          <div className="p-3 rounded-xl bg-[#FAF3E6] border border-[#E6DFD5] text-sm text-[#4B5568] text-center">
            No more bundles in this model's list reduce exposure for this scenario.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
            {activeBundles.map((b) => {
              const allActive = b.protections.every((p) => enabledProtections.has(p));
              const counts = getBundleDisplayCounts(
                graph,
                attack,
                enabledProtections,
                b.protections,
                cascade.blastRadius.accountsFallen
              );

              return (
                <button
                  key={b.id}
                  data-bundle-button="true"
                  onClick={() => onApplyBundle(b.protections)}
                  className={`coach-btn p-3 border text-left flex flex-col justify-between transition-all duration-250 motion-reduce:transition-none cursor-pointer ${
                    allActive
                      ? 'border-[#0F6E8C] bg-[#E8F4F8] shadow-sm'
                      : 'border-[#E6DFD5] bg-[#F5ECDC] hover:border-[#0F6E8C] hover:bg-[#FAF3E6]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-[#EAF7F0] text-[#14633E] border border-[#9CD9BA]">
                        -<span className="font-numeric">{counts.saved}</span> accounts
                      </span>
                      <span
                        className={`text-sm font-bold px-2 py-0.5 rounded-lg ${
                          allActive
                            ? 'bg-[#E8F4F8] text-[#0F6E8C] border border-[#A8D4E2]'
                            : 'bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] text-white shadow-xs'
                        }`}
                      >
                        {allActive ? '✓ Active' : '+ Apply'}
                      </span>
                    </div>

                    <h4 className="font-display text-sm font-bold text-[#1B2540] leading-snug">
                      {b.label}
                    </h4>
                    <p className="text-sm text-[#4B5568] mt-0.5">
                      <span className="font-numeric">{counts.before}</span> →{' '}
                      <span className="font-numeric">{counts.after}</span> exposed (
                      <span className="font-numeric">{b.protections.length}</span> fixes)
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* 2. SIM Swap Speed-Only Callout (collapsed, right below bundles) */}
      {attack?.type === 'sim_swap' && simSwapFloorAccounts.length > 0 && (
        <div className="coach-card p-4 border-[#EDC678] bg-[#FEF6E6]/60 space-y-2.5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FEF6E6] border border-[#EDC678] flex items-center justify-center text-[#7A4B00] shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="font-display font-bold text-base text-[#1B2540]">
                Only fast action helps for these (<span className="font-numeric">{simSwapFloorAccounts.length}</span> services)
              </h4>
              <p className="text-sm text-[#4B5568] mt-1 leading-relaxed">
                One mobile SIM controls all of these apps via SMS OTP because our model found no
                non-SMS protection for them (model estimate, not verified). Once a fraudulent SIM
                swap is executed, <strong className="text-[#1B2540]">in this model, no setting we know of stops it</strong> —
                only fast action (blocking the SIM with your telecom operator and contacting your
                bank before the attacker acts) helps.
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {(showAllFloorAccounts
                  ? simSwapFloorAccounts
                  : simSwapFloorAccounts.slice(0, 3)
                ).map((node) => (
                  <span
                    key={node.id}
                    className="text-sm px-2.5 py-1 rounded-xl bg-white border border-[#EDC678] text-[#1B2540] font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>{node.name}</span>
                    {node.secondSecret && (
                      <span className="inline-flex items-center gap-1 text-sm text-[#7A4B00] bg-[#FEF6E6] px-1.5 py-0.5 rounded-lg font-semibold">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>PIN is the last barrier</span>
                      </span>
                    )}
                  </span>
                ))}
                {simSwapFloorAccounts.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllFloorAccounts(!showAllFloorAccounts)}
                    className="text-sm px-3 py-1 rounded-xl bg-white hover:bg-[#FAF7F2] border border-[#0F6E8C] text-[#0F6E8C] font-bold transition-colors cursor-pointer"
                  >
                    {showAllFloorAccounts
                      ? 'Show less'
                      : `+${simSwapFloorAccounts.length - 3} more`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Fix These First (Top 3 Recommendations) */}
      {greedyTop3.length > 0 && (
        <div className="coach-card p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Sparkles className="w-5 h-5 text-[#0F6E8C] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display font-bold text-base text-[#1B2540]">
                  Top {greedyTop3.length} {greedyTop3.length === 1 ? 'step' : 'steps'} to take first
                </h3>
                <p className="text-sm text-[#4B5568]">
                  The fastest order to cut off cascading access.
                </p>
              </div>
            </div>
            <span className="text-xs px-2 py-0.5 rounded-full bg-[#FEF6E6] border border-[#EDC678] text-[#7A4B00] font-bold shrink-0">
              High priority
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-1 gap-2.5">
            {greedyTop3.map((protId, index) => {
              const { label, serviceName } = getProtectionLabel(protId);
              const isEnabled = enabledProtections.has(protId);

              return (
                <div
                  key={protId}
                  className={`p-3.5 rounded-2xl border flex flex-col justify-between transition-colors ${
                    isEnabled
                      ? 'border-[#9CD9BA] bg-[#EAF7F0]/60'
                      : 'border-[#E6DFD5] bg-[#FAF3E6]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-sm mb-1">
                      <span className="font-bold text-[#0F6E8C]">
                        Step {index + 1}
                      </span>
                      {serviceName && (
                        <span className="text-sm text-[#1B2540] bg-white border border-[#E6DFD5] px-2 py-0.5 rounded-lg font-semibold">
                          {serviceName}
                        </span>
                      )}
                    </div>

                    <h4 className="font-display font-bold text-sm text-[#1B2540] mt-1">
                      {serviceName ? `${serviceName}: ${label}` : label}
                    </h4>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#E6DFD5] flex items-center justify-between">
                    <span className="text-sm text-[#4B5568]">
                      {isEnabled ? 'Enabled' : 'Off'}
                    </span>
                    <button
                      onClick={() => onToggleProtection(protId)}
                      className={`coach-btn px-3 py-1.5 text-sm font-bold transition-colors cursor-pointer ${
                        isEnabled
                          ? 'bg-[#14633E] text-white'
                          : 'bg-[#0F6E8C] hover:bg-[#0B566E] text-white'
                      }`}
                    >
                      {isEnabled ? 'Enabled ✓' : 'Turn on'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Expandable Individual Settings */}
      {showAdvancedSettings && (
      <div className="coach-card overflow-hidden settings-panel-container">
        <button
          onClick={() => setShowDetailedToggles(!showDetailedToggles)}
          className="w-full p-4 flex items-center justify-between text-left hover:bg-[#F5ECDC] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Sliders className="w-5 h-5 text-[#0F6E8C] shrink-0" />
            <div>
              <h3 className="font-display font-bold text-base text-[#1B2540]">
                All individual settings ({visibleIndividualProtections.length})
              </h3>
              <p className="text-sm text-[#4B5568]">
                Inspect and toggle individual app protections.
              </p>
              <p className="text-sm text-[#4B5568] font-numeric">
                {visibleOnCount} of {visibleIndividualProtections.length} on
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-sm font-bold text-[#0F6E8C] shrink-0">
            <span>{showDetailedToggles ? 'Hide' : 'Show all'}</span>
            {showDetailedToggles ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </div>
        </button>

        {showDetailedToggles && (
          <div className="p-4 border-t border-[#E6DFD5] space-y-3 bg-[#F5ECDC]/70">
            {graph.nodes.some((n) => n.id === 'school_google_account') && (
              <div className="p-3 rounded-xl border border-[#A8D4E2] bg-[#E8F4F8]/50 text-sm text-[#1B2540] font-semibold">
                School Google Account: Your school admin controls this account&apos;s security.
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-sm">
              <span className="text-[#4B5568] font-semibold">Filter:</span>
              {['all', 'financial', 'identity', 'communication', 'social', 'commerce', 'work', 'entertainment', 'core'].map(
                (cat) => (
                  <button
                    key={cat}
                    onClick={() => setFilterCategory(cat)}
                    className={`px-2.5 py-1 rounded-xl capitalize transition-colors cursor-pointer font-semibold ${
                      filterCategory === cat
                        ? 'bg-[#0F6E8C] text-white'
                        : 'bg-white text-[#4B5568] border border-[#E6DFD5] hover:text-[#1B2540]'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>

            <div className="grid settings-list-grid">
              {groupedProtections.map((group) => {
                const renderRow = (p: ProtectionMetadata, isGrouped: boolean) => {
                  const isEnabled = enabledProtections.has(p.id);
                  const isUncertain = p.availability === 'uncertain';
                  const { label } = getProtectionLabel(p.id);

                  return (
                    <React.Fragment key={p.id}>
                      <div
                        data-setting-row="true"
                        className={`p-3 border flex items-center justify-between gap-3 transition-colors motion-reduce:transition-none ${
                          isGrouped ? 'rounded-xl' : 'rounded-2xl'
                        } ${
                          isEnabled
                            ? 'border-[#9CD9BA] bg-[#EAF7F0]/50'
                            : isGrouped
                              ? 'border-[#E6DFD5] bg-[#F5ECDC]/60'
                              : 'border-[#E6DFD5] bg-[#FAF3E6]'
                        }`}
                      >
                        <div className="flex-1 min-w-0">
                          <div>
                            {isUncertain ? (
                              <span className="inline-block max-w-full text-sm px-2.5 py-0.5 rounded-full bg-[#FEF6E6] text-[#7A4B00] border border-[#EDC678] font-semibold">
                                Ask your operator, not verified
                              </span>
                            ) : (
                              <span className="inline-block max-w-full text-sm px-2.5 py-0.5 rounded-full bg-[#E8F4F8] text-[#0F6E8C] border border-[#A8D4E2] font-semibold">
                                User setting
                              </span>
                            )}
                          </div>
                          <p className="text-[15px] leading-[1.4] text-[#4B5568] mt-1.5">
                            {label}
                          </p>
                          {p.id === 'separate_recovery_email:whatsapp' &&
                            !enabledProtections.has('strong_2fa:whatsapp') && (
                              <p
                                data-whatsapp-separate-note="true"
                                className="text-sm text-[#7A4B00] mt-1 font-semibold"
                              >
                                This only matters if two-step verification is on.
                              </p>
                            )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onToggleProtection(p.id)}
                          className={`coach-btn min-w-[44px] min-h-[44px] px-3.5 py-2 text-sm font-bold transition-colors motion-reduce:transition-none shrink-0 cursor-pointer ${
                            isEnabled
                              ? 'bg-[#14633E] text-white border border-[#14633E]'
                              : 'bg-[#F3EFE8] text-[#1B2540] hover:bg-[#E6DFD5] border border-[#D3C9BC]'
                          }`}
                        >
                          {isEnabled ? 'On' : 'Off'}
                        </button>
                      </div>

                      {p.id === 'strong_2fa:whatsapp' && isEnabled && (
                        enabledProtections.has('separate_recovery_email:whatsapp') ? (
                          <div
                            data-whatsapp-separate-active="true"
                            className="p-3 rounded-2xl border border-[#9CD9BA] bg-[#EAF7F0]/60"
                          >
                            <p className="text-sm font-semibold text-[#14633E]">
                              Recovery email: a separate one (you turned this on).
                            </p>
                          </div>
                        ) : (
                          <div
                            data-whatsapp-recovery-question="true"
                            className="p-3 rounded-2xl border border-[#A8D4E2] bg-[#FAF3E6] space-y-2"
                          >
                            <div className="text-sm font-display font-bold text-[#1B2540]">
                              How is WhatsApp two-step verification set up?
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {(
                                [
                                  { id: 'other_or_none', label: 'Another email, or none' },
                                  { id: 'main_email', label: 'My main email' },
                                  { id: 'not_sure', label: 'Not sure' },
                                ] as const
                              ).map((opt) => {
                                const active = whatsappRecovery === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => onChangeWhatsappRecovery(opt.id)}
                                    className={`px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-[#0F6E8C] text-white border-[#0F6E8C]'
                                        : 'bg-[#FAF7F2] text-[#1B2540] border-[#D3C9BC] hover:border-[#0F6E8C]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                            {whatsappRecovery === 'not_sure' && (
                              <p className="text-sm font-semibold text-[#7A4B00]">
                                Assumed: main email
                              </p>
                            )}
                            <p className="text-sm text-[#4B5568]">
                              In this model, getting past the PIN needs both your SIM and your main email.
                            </p>
                          </div>
                        )
                      )}
                    </React.Fragment>
                  );
                };

                if (!group.serviceName) {
                  return group.items.map((p) => renderRow(p, false));
                }

                return (
                  <div
                    key={group.key}
                    data-setting-group={group.serviceName}
                    className="rounded-2xl border border-[#E6DFD5] bg-[#FAF3E6] p-3 space-y-3"
                  >
                    <h4 className="font-display font-bold text-base text-[#1B2540]">
                      {group.serviceName}
                    </h4>
                    <div className="space-y-3">
                      {group.items.map((p) => renderRow(p, true))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
};
