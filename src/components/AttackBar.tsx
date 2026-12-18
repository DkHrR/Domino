import React, { useEffect, useState } from 'react';
import { AttackConfig, AttackType, ServiceNode } from '../types/graph';
import {
  Smartphone,
  Radio,
  Mail,
  KeyRound,
  RotateCcw,
  AlertCircle,
  HelpCircle,
  Shield,
} from 'lucide-react';
import { getAttackAccent } from '../utils/attackTheme';
import { DominoMotif } from './DominoMotif';

interface AttackBarProps {
  currentAttack: AttackConfig | null;
  selectedServices: ServiceNode[];
  onSelectAttack: (config: AttackConfig) => void;
  onReplayCascade: () => void;
  isAnimating: boolean;
}

const ATTACK_OPTIONS: Array<{
  type: AttackType;
  label: string;
  shortDesc: string;
  neutralLine: string;
  icon: React.ComponentType<{ className?: string }>;
  iconTintClass: string;
}> = [
  {
    type: 'sim_swap',
    label: 'Sim swap fraud',
    shortDesc: 'Someone gets a duplicate of your SIM card from your mobile operator.',
    neutralLine: 'Someone else gets your SMS codes.',
    icon: Radio,
    iconTintClass: 'bg-[#E8F4F8] text-[#0F6E8C]',
  },
  {
    type: 'phone_stolen',
    label: 'Stolen phone',
    shortDesc: 'Your phone is physically taken while unlocked or with an unprotected SIM.',
    neutralLine: 'Someone takes your phone.',
    icon: Smartphone,
    iconTintClass: 'bg-[#FEF6E6] text-[#8A5300]',
  },
  {
    type: 'email_hacked',
    label: 'Breached email',
    shortDesc: 'Someone gets access to your main Gmail inbox and reset links.',
    neutralLine: 'Someone opens your email.',
    icon: Mail,
    iconTintClass: 'bg-[#EEF2FF] text-[#3730A3]',
  },
  {
    type: 'password_leaked',
    label: 'Leaked password',
    shortDesc: 'One app leaks your password and it is tried on your other apps.',
    neutralLine: 'A password you reuse gets out.',
    icon: KeyRound,
    iconTintClass: 'bg-[#F3E8FF] text-[#6B21A8]',
  },
];

const SKIP_DEFAULT_REUSE_CATEGORIES = new Set(['financial', 'identity']);

export function buildDefaultPasswordLeakedConfig(selectedServices: ServiceNode[]): AttackConfig {
  const eligible = selectedServices.filter((s) => s.usesPassword !== false);
  const defaultTarget = eligible.some((s) => s.id === 'facebook')
    ? 'facebook'
    : eligible[0]?.id;
  const others = defaultTarget ? eligible.filter((s) => s.id !== defaultTarget) : [];
  const preferred = others.filter((s) => !SKIP_DEFAULT_REUSE_CATEGORIES.has(s.category));
  const fallback = others.filter((s) => SKIP_DEFAULT_REUSE_CATEGORIES.has(s.category));
  const reusedOn = [...preferred, ...fallback].slice(0, 3).map((s) => s.id);
  return {
    type: 'password_leaked',
    targetServiceId: defaultTarget,
    reusedOn,
  };
}

export function formatLeakedPasswordSummary(leakedAppName: string, reusedCount: number): string {
  return `${leakedAppName} leaked, reused on ${reusedCount} ${reusedCount === 1 ? 'app' : 'apps'}`;
}

export const AttackBar: React.FC<AttackBarProps> = ({
  currentAttack,
  selectedServices,
  onSelectAttack,
  onReplayCascade,
  isAnimating,
}) => {
  const [isLeakedPanelExpanded, setIsLeakedPanelExpanded] = useState(false);
  const eligibleServices = selectedServices.filter((s) => s.usesPassword !== false);
  const hasIneligibleSelected = selectedServices.some((s) => s.usesPassword === false);

  const leakedTargetService =
    currentAttack?.type === 'password_leaked'
      ? eligibleServices.find((s) => s.id === currentAttack.targetServiceId)
      : undefined;
  const isValidLeakedConfig =
    currentAttack?.type === 'password_leaked' &&
    eligibleServices.length > 1 &&
    Boolean(leakedTargetService);
  const validReusedCount =
    currentAttack?.type === 'password_leaked' && leakedTargetService
      ? (currentAttack.reusedOn ?? []).filter(
          (id) => id !== leakedTargetService.id && eligibleServices.some((s) => s.id === id)
        ).length
      : 0;

  useEffect(() => {
    if (currentAttack?.type !== 'password_leaked') {
      setIsLeakedPanelExpanded(false);
    }
  }, [currentAttack?.type]);

  useEffect(() => {
    if (currentAttack?.type !== 'password_leaked') return;
    const eligibleIds = new Set(eligibleServices.map((s) => s.id));
    const hasValidTarget = Boolean(currentAttack.targetServiceId && eligibleIds.has(currentAttack.targetServiceId));
    const nextTarget = hasValidTarget
      ? currentAttack.targetServiceId
      : eligibleServices.some((s) => s.id === 'facebook')
      ? 'facebook'
      : eligibleServices[0]?.id;

    const prevReused = currentAttack.reusedOn ?? [];
    const nextReused = nextTarget
      ? prevReused.filter((id) => eligibleIds.has(id) && id !== nextTarget)
      : [];

    const targetChanged = nextTarget !== currentAttack.targetServiceId;
    const reusedChanged =
      nextReused.length !== prevReused.length ||
      nextReused.some((id, idx) => id !== prevReused[idx]);

    if (targetChanged || reusedChanged) {
      onSelectAttack({
        type: 'password_leaked',
        targetServiceId: nextTarget,
        reusedOn: nextReused,
      });
    }
  }, [currentAttack, eligibleServices, onSelectAttack]);

  const handleAttackTypeChange = (type: AttackType) => {
    if (type === 'password_leaked') {
      setIsLeakedPanelExpanded(false);
      onSelectAttack(buildDefaultPasswordLeakedConfig(selectedServices));
    } else {
      onSelectAttack({ type });
    }
  };

  const handleTargetChange = (targetId: string) => {
    if (currentAttack?.type !== 'password_leaked') return;
    const currentReused = currentAttack.reusedOn ?? [];
    onSelectAttack({
      ...currentAttack,
      targetServiceId: targetId,
      reusedOn: currentReused.filter((id) => id !== targetId),
    });
  };

  const handleToggleReusedOn = (serviceId: string) => {
    if (currentAttack?.type !== 'password_leaked') return;
    const currentReused = currentAttack.reusedOn ?? [];
    const nextReused = currentReused.includes(serviceId)
      ? currentReused.filter((id) => id !== serviceId)
      : [...currentReused, serviceId];
    onSelectAttack({
      ...currentAttack,
      reusedOn: nextReused,
    });
  };

  return (
    <div className="w-full space-y-2">
      {/* Neutral-state heading */}
      {currentAttack === null && (
        <div className="space-y-0.5">
          <h2 className="font-display text-base font-bold text-[#1B2540] flex items-center gap-2">
            <DominoMotif className="w-5 h-5 shrink-0" />
            <Shield className="w-4 h-4 text-[#0F6E8C] shrink-0" />
            <span>Step 1: Pick what goes wrong</span>
          </h2>
          <p className="text-sm text-[#4B5568]">
            Pick one starting problem to see which other accounts it can reach.
          </p>
        </div>
      )}

      {/* 4 Attack Buttons: 2x2 grid on mobile (no horizontal scroller), single row on desktop */}
      <div className={`grid grid-cols-2 lg:flex lg:items-stretch ${currentAttack !== null ? 'gap-1.5 lg:gap-2' : 'gap-2'}`}>
        {ATTACK_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const isActive = currentAttack?.type === opt.type;
          const theme = getAttackAccent(opt.type);

          return (
            <button
              key={opt.type}
              data-attack-button={opt.type}
              aria-pressed={isActive}
              onClick={() => handleAttackTypeChange(opt.type)}
              title={opt.shortDesc}
              style={
                isActive
                  ? {
                      borderColor: theme.cssAccent,
                      backgroundColor: theme.cssBg,
                      boxShadow: `inset 4px 0 0 ${theme.cssAccent}, 0 4px 12px rgba(27, 37, 64, 0.08)`,
                    }
                  : undefined
              }
              className={`coach-btn ${
                currentAttack !== null ? 'px-2.5 py-1.5 lg:px-3.5 lg:py-2' : 'p-2.5 lg:px-3.5 lg:py-2'
              } border text-left flex items-center gap-2.5 transition-all duration-300 motion-reduce:transition-none cursor-pointer lg:flex-1 ${
                isActive
                  ? ''
                  : 'border-[#E6DFD5] bg-[#FAF3E6] hover:border-[#0F6E8C] hover:bg-[#F5ECDC] shadow-sm'
              }`}
            >
              <div
                style={
                  isActive
                    ? { backgroundColor: theme.cssAccent, color: '#FFFFFF' }
                    : { backgroundColor: theme.cssBg, color: theme.cssText }
                }
                className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span
                  style={{ color: isActive ? theme.cssText : '#1B2540' }}
                  className="font-display text-sm font-bold block leading-snug"
                >
                  {opt.label}
                </span>
                {currentAttack === null && (
                  <span className="text-sm text-[#4B5568] block leading-snug mt-0.5">
                    {opt.neutralLine}
                  </span>
                )}
              </div>
            </button>
          );
        })}

        {currentAttack !== null && (
          <>
            <button
              onClick={onReplayCascade}
              disabled={isAnimating}
              className="col-span-2 lg:col-span-1 coach-btn flex items-center justify-center gap-1.5 px-3 py-1 lg:py-2 border border-[#A8D4E2] bg-[#E8F4F8] hover:bg-[#D8ECF3] text-[#0F6E8C] text-sm font-bold transition-colors disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
              title="Replay the animation"
            >
              <RotateCcw className={`w-4 h-4 ${isAnimating ? 'animate-spin' : ''}`} />
              <span>Replay</span>
            </button>
            <span className="hidden lg:inline-flex items-center px-2.5 py-1 rounded-full text-sm font-semibold text-[#4B5568] bg-[#FAF7F2] border border-[#E6DFD5] shrink-0 self-center whitespace-nowrap">
              Model result
            </span>
          </>
        )}
      </div>

      {/* Password Leaked Scenario Configurator */}
      {currentAttack?.type === 'password_leaked' && (
        <>
          {isValidLeakedConfig && !isLeakedPanelExpanded && leakedTargetService && (
            <div
              data-leaked-summary-row="true"
              className="lg:hidden coach-card px-3 py-2 border-[#EDC678] bg-[#FEF6E6]/40 flex items-center justify-between gap-2 text-sm"
            >
              <span className="font-semibold text-[#1B2540] min-w-0 truncate">
                {formatLeakedPasswordSummary(leakedTargetService.name, validReusedCount)}
              </span>
              <button
                type="button"
                onClick={() => setIsLeakedPanelExpanded(true)}
                className="text-sm font-bold text-[#0F6E8C] hover:underline cursor-pointer shrink-0"
              >
                Change
              </button>
            </div>
          )}
          <div
            className={`coach-card p-4 border-[#EDC678] bg-[#FEF6E6]/40 space-y-3 ${
              isValidLeakedConfig && !isLeakedPanelExpanded ? 'hidden lg:block' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-sm font-bold text-[#7A4B00]">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Choose which password leaked and where it was reused</span>
              </div>
              {isValidLeakedConfig && (
                <button
                  type="button"
                  onClick={() => setIsLeakedPanelExpanded(false)}
                  className="lg:hidden text-sm font-bold text-[#0F6E8C] hover:underline cursor-pointer shrink-0"
                >
                  Done
                </button>
              )}
            </div>

          {eligibleServices.length === 0 ? (
            <p data-no-eligible-password="true" className="text-sm text-[#4B5568]">
              None of the selected apps sign in with a password, so a leaked-password attack does not apply here.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Step A: Which service leaked? */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#1B2540] flex items-center gap-1.5">
                  <span>1. Which app leaked your password?</span>
                  <span title="The service whose password was exposed in a leak.">
                    <HelpCircle className="w-4 h-4 text-[#4B5568]" />
                  </span>
                </label>
                <select
                  value={currentAttack.targetServiceId ?? ''}
                  onChange={(e) => handleTargetChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D3C9BC] rounded-xl text-sm text-[#1B2540] font-semibold focus:outline-none focus:border-[#0F6E8C]"
                >
                  {eligibleServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Step B: Reused on which other apps? */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-semibold text-[#1B2540]">
                    2. Same password used on:
                  </label>
                  {eligibleServices.length > 1 && (
                    <div className="text-sm text-[#4B5568] space-x-2 font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectAttack({
                            ...currentAttack,
                            reusedOn: eligibleServices
                              .filter((s) => s.id !== currentAttack.targetServiceId)
                              .map((s) => s.id),
                          })
                        }
                        className="text-[#0F6E8C] hover:underline cursor-pointer"
                      >
                        All
                      </button>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() =>
                          onSelectAttack({
                            ...currentAttack,
                            reusedOn: [],
                          })
                        }
                        className="text-[#4B5568] hover:underline cursor-pointer"
                      >
                        None
                      </button>
                    </div>
                  )}
                </div>

                {eligibleServices.length === 1 ? (
                  <p data-single-eligible-password="true" className="text-sm text-[#4B5568] p-2.5 bg-[#FAF3E6] border border-[#E6DFD5] rounded-xl">
                    Only one password-based app is selected, so there are no other apps to reuse it on.
                  </p>
                ) : (
                  <div className="max-h-32 overflow-y-auto p-2 bg-[#FAF3E6] border border-[#E6DFD5] rounded-xl grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {eligibleServices
                      .filter((s) => s.id !== currentAttack.targetServiceId)
                      .map((s) => {
                        const isReused = currentAttack.reusedOn?.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleToggleReusedOn(s.id)}
                            className={`px-2.5 py-1.5 rounded-lg text-sm flex items-center justify-between border text-left transition-colors cursor-pointer ${
                              isReused
                                ? 'bg-[#FEF0EE] text-[#9E2118] border-[#F2B5AE] font-semibold'
                                : 'bg-[#FAF7F2] text-[#4B5568] border-[#E6DFD5] hover:border-[#0F6E8C]'
                            }`}
                          >
                            <span className="truncate">{s.name}</span>
                            <span className="ml-1 font-bold">{isReused ? '✓' : '+'}</span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          )}

          {hasIneligibleSelected && (
            <p data-ineligible-password-note="true" className="text-sm text-[#4B5568]">
              Apps that sign in with a code or PIN, such as WhatsApp or PhonePe, are not listed.
            </p>
          )}

          <div
            data-leaked-find-out="true"
            className="pt-2.5 border-t border-[#EDC678]/60 space-y-1 text-sm text-[#4B5568]"
          >
            <p className="font-bold text-[#1B2540]">How would you find out?</p>
            <p>Domino is a model. It cannot tell you whether your real password has leaked.</p>
            <p>People often find out from a breach notice sent by the service.</p>
            <p>A breach check in your browser or password manager can also flag a leaked password.</p>
            <p>
              A free site such as haveibeenpwned.com lets you check an email address. An unexpected login alert or a password reset email you did not ask for is also a warning sign.
            </p>
          </div>
          </div>
        </>
      )}
    </div>
  );
};
