import React, { useState, useMemo, useEffect } from 'react';
import servicesData from './data/services.json';
import {
  ServiceGraphData,
  AttackConfig,
  AttackType,
  ServiceNode,
  ProfileSettings,
} from './types/graph';
import {
  subsetGraph,
  getAllAvailableProtections,
} from './engine/graph';
import {
  applyProfileToGraph,
  DEFAULT_PROFILE_SETTINGS,
  sanitizeProfileForSelection,
} from './engine/profileGraph';
import {
  computeCascade,
  rankBundles,
  rankFixes,
  makeEmergencyOrder,
} from './engine/cascade';
import { downloadShareCard } from './utils/shareCard';
import { AI_PRIVACY_SENTENCE } from './utils/aiClient';
import { getHumanProtectionLabel, buildPlainResult } from './engine/explainerTemplates';
import { PlainResultBlock } from './components/PlainResultBlock';
import { CascadeExplainActions } from './components/CascadeExplainActions';

import { Header } from './components/Header';
import { AppPicker } from './components/AppPicker';
import { AttackBar, buildDefaultPasswordLeakedConfig } from './components/AttackBar';
import { CascadeHeader } from './components/CascadeHeader';
import { GraphCanvas } from './components/GraphCanvas';
import { FixPanel } from './components/FixPanel';
import { EmergencyModal } from './components/EmergencyModal';
import { StolenPhoneModal } from './components/StolenPhoneModal';
import { DefendTheChainGame } from './components/DefendTheChainGame';
import { BreachCheckModal } from './components/BreachCheckModal';
import { PasswordCheckModal } from './components/PasswordCheckModal';
import { MethodologyModal } from './components/MethodologyModal';
import { MyPasswordsPage } from './components/MyPasswordsPage';
import { ScamStories } from './components/ScamStories';
import { MessageChecker } from './components/MessageChecker';
import { StageMode } from './components/StageMode';
import { parseCardHash } from './utils/cardLink';
import { bestFirstMove } from './utils/bestFirstMove';
import { BreachCheckSuccess, fetchHealthCapabilities } from './utils/breachClient';
import { mapBreachToScenario } from './utils/breachToScenario';
import { CascadeResult } from './types/engine';

const fullGraph = servicesData as ServiceGraphData;

const DEFAULT_PRESET_IDS = [
  'whatsapp',
  'instagram',
  'facebook',
  'phonepe',
  'google_pay',
  'amazon',
  'netflix',
  'linkedin',
  'telegram',
];

export const App: React.FC = () => {
  const [activeView, setActiveView] = useState<'picker' | 'simulation' | 'game' | 'passwords'>('simulation');
  const [isEmergencyOpen, setIsEmergencyOpen] = useState(false);
  const [isStolenModalOpen, setIsStolenModalOpen] = useState(false);
  const [isBreachModalOpen, setIsBreachModalOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [isMethodologyOpen, setIsMethodologyOpen] = useState(false);
  const [breachResult, setBreachResult] = useState<BreachCheckSuccess | null>(null);
  const [storyMatchNotice, setStoryMatchNotice] = useState<{
    storyTitle: string;
    attackType: AttackType;
  } | null>(null);
  const [storyOpenRequest, setStoryOpenRequest] = useState<{
    storyId: string | null;
    seq: number;
  }>({ storyId: null, seq: 0 });
  const [isStageMode, setIsStageMode] = useState<boolean>(
    () => typeof window !== 'undefined' && window.location.hash === '#stage'
  );
  const [openedCardFromLink, setOpenedCardFromLink] = useState(false);
  const [serverOnline, setServerOnline] = useState(false);
  const [serverOffline, setServerOffline] = useState(false);
  const [breachConfigured, setBreachConfigured] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    let active = true;
    fetchHealthCapabilities().then((caps) => {
      if (active) {
        setServerOnline(caps.online);
        setServerOffline(caps.serverOffline);
        setBreachConfigured(caps.breachConfigured);
      }
    });
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const clearInMemoryBreach = () => setBreachResult(null);
    window.addEventListener('pagehide', clearInMemoryBreach);
    window.addEventListener('beforeunload', clearInMemoryBreach);

    const applyCardLinkIfPresent = (hash: string) => {
      if (hash === '#stage') {
        setIsStageMode(true);
        return;
      }
      setIsStageMode(false);
      const parsed = parseCardHash(hash);
      if (!parsed) return;

      setActiveView('simulation');
      setSelectedIds(parsed.appIds);
      setHasCustomizedSelection(true);
      setEnabledProtections(new Set());
      setAttack(
        parsed.attack === 'password_leaked'
          ? buildDefaultPasswordLeakedConfig(
              fullGraph.nodes.filter((n) => parsed.appIds.includes(n.id))
            )
          : { type: parsed.attack }
      );
      setOpenedCardFromLink(true);
      setIsEmergencyOpen(true);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };

    applyCardLinkIfPresent(window.location.hash);

    const onHashChange = () => {
      applyCardLinkIfPresent(window.location.hash);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pagehide', clearInMemoryBreach);
      window.removeEventListener('beforeunload', clearInMemoryBreach);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const isOfflineDemo = serverOffline || !browserOnline;
  const onlineMode = serverOnline && browserOnline && !serverOffline;

  const [aiMode, setAiMode] = useState<boolean>(false);
  const [showAiNotice, setShowAiNotice] = useState<boolean>(false);

  const [customNodes, setCustomNodes] = useState<ServiceNode[]>([]);

  const masterGraph = useMemo<ServiceGraphData>(() => {
    return {
      nodes: [...fullGraph.nodes, ...customNodes],
    };
  }, [customNodes]);

  const [selectedIds, setSelectedIds] = useState<string[]>(DEFAULT_PRESET_IDS);
  const [hasCustomizedSelection, setHasCustomizedSelection] = useState<boolean>(false);
  const [profile, setProfile] = useState<ProfileSettings>(DEFAULT_PROFILE_SETTINGS);
  const [showSchoolDrawer, setShowSchoolDrawer] = useState(false);
  const [attack, setAttack] = useState<AttackConfig | null>(null);
  const [enabledProtections, setEnabledProtections] = useState<Set<string>>(new Set());
  const [animationKey, setAnimationKey] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);

  const profiledGraph = useMemo(() => {
    return applyProfileToGraph(masterGraph, selectedIds, profile);
  }, [masterGraph, selectedIds, profile]);

  const subGraph = useMemo(() => {
    return subsetGraph(profiledGraph, selectedIds);
  }, [profiledGraph, selectedIds]);

  const breachScenario = useMemo(() => {
    return breachResult ? mapBreachToScenario(breachResult) : null;
  }, [breachResult]);

  const allProtections = useMemo(() => {
    return getAllAvailableProtections(subGraph);
  }, [subGraph]);

  const cascade: CascadeResult = useMemo(() => {
    if (!attack) {
      const accountsCount = subGraph.nodes.filter((n) => n.id !== 'phone_number').length;
      return {
        fallen: [],
        exposed: [],
        partial: [],
        waves: [],
        blastRadius: {
          fallen: 0,
          exposed: 0,
          takeover: 0,
          partial: 0,
          accountsFallen: 0,
          accountsTotal: accountsCount,
          accountsTakeover: 0,
          accountsPartial: 0,
          total: subGraph.nodes.length,
        },
        openRootPaths: [],
        financialExposure: {
          atRiskFinancialAccounts: [],
          isHighRisk: false,
          mitigatedByUpiLimit: false,
        },
        trace: [],
      };
    }
    return computeCascade(subGraph, attack, enabledProtections);
  }, [subGraph, attack, enabledProtections]);

  const bundles = useMemo(() => {
    if (!attack) return [];
    return rankBundles(subGraph, attack, Array.from(enabledProtections));
  }, [subGraph, attack, enabledProtections]);

  const rankedFixes = useMemo(() => {
    if (!attack) return { ranked: [], greedySequence: [] };
    return rankFixes(subGraph, attack, Array.from(enabledProtections));
  }, [subGraph, attack, enabledProtections]);

  const bestEmergencyFirstMove = useMemo(
    () =>
      bestFirstMove({
        graph: subGraph,
        attack,
        currentProtections: enabledProtections,
      }),
    [subGraph, attack, enabledProtections]
  );

  const emergencyActions = useMemo(() => {
    const activeAttack = attack ?? { type: 'sim_swap' as const };
    return makeEmergencyOrder(subGraph, activeAttack);
  }, [subGraph, attack]);

  const handleToggleService = (id: string) => {
    setHasCustomizedSelection(true);
    setSelectedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      setProfile((p) => sanitizeProfileForSelection(p, next));
      return next;
    });
  };

  const handleApplyPreset = (ids: string[]) => {
    setHasCustomizedSelection(true);
    setSelectedIds(ids);
    setProfile((p) => sanitizeProfileForSelection(p, ids));
  };

  const handleAddCustomApp = (newNode: ServiceNode) => {
    setHasCustomizedSelection(true);
    setCustomNodes((prev) => {
      if (prev.some((n) => n.id === newNode.id)) return prev;
      return [...prev, newNode];
    });
    setSelectedIds((prev) =>
      prev.includes(newNode.id) ? prev : [...prev, newNode.id]
    );
  };

  const handleToggleAiMode = () => {
    setAiMode((prev) => {
      const next = !prev;
      if (next) {
        setShowAiNotice(true);
      }
      return next;
    });
  };

  const handleOpenEmergency = () => {
    setIsStolenModalOpen(false);
    setIsEmergencyOpen(true);
  };

  const handleSelectAttack = (newConfig: AttackConfig) => {
    setStoryMatchNotice(null);
    setAttack(newConfig);
    setAnimationKey((prev) => prev + 1);
    setIsAnimating(true);
    if (newConfig.type === 'phone_stolen') {
      setIsEmergencyOpen(false);
      setIsBreachModalOpen(false);
      setIsStolenModalOpen(true);
    } else if (newConfig.type === 'email_hacked') {
      setIsEmergencyOpen(false);
      setIsStolenModalOpen(false);
      setIsBreachModalOpen(!isOfflineDemo);
    } else {
      setIsStolenModalOpen(false);
      setIsBreachModalOpen(false);
    }
  };

  const handleToggleProtection = (protId: string) => {
    setEnabledProtections((prev) => {
      const next = new Set(prev);
      if (next.has(protId)) {
        next.delete(protId);
      } else {
        next.add(protId);
      }
      return next;
    });
    setAnimationKey((prev) => prev + 1);
  };

  const handleApplyBundle = (bundleProtections: string[]) => {
    setEnabledProtections((prev) => {
      const next = new Set(prev);
      const allActive = bundleProtections.every((p) => next.has(p));

      if (allActive) {
        bundleProtections.forEach((p) => next.delete(p));
      } else {
        bundleProtections.forEach((p) => next.add(p));
      }
      return next;
    });
    setAnimationKey((prev) => prev + 1);
  };

  const handleSetProtections = (enableIds: string[], disableIds: string[]) => {
    setEnabledProtections((prev) => {
      const next = new Set(prev);
      for (const id of enableIds) next.add(id);
      for (const id of disableIds) next.delete(id);
      return next;
    });
    setAnimationKey((prev) => prev + 1);
  };

  const handleSelectAttackFromStory = (closestAttack: AttackType, storyTitle: string) => {
    const nextConfig: AttackConfig =
      closestAttack === 'password_leaked'
        ? buildDefaultPasswordLeakedConfig(
            subGraph.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email')
          )
        : { type: closestAttack };

    setAttack(nextConfig);
    setStoryMatchNotice({ storyTitle, attackType: closestAttack });
    setAnimationKey((prev) => prev + 1);
    setIsAnimating(true);
    setIsEmergencyOpen(false);
    setIsStolenModalOpen(false);
    setIsBreachModalOpen(false);

    requestAnimationFrame(() => {
      const target = document.querySelector('[data-plain-result-block="true"]');
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  const handleOpenPersonalCard = (weakestAttack: AttackConfig) => {
    setAttack(weakestAttack);
    setAnimationKey((prev) => prev + 1);
    setIsAnimating(true);
    setIsStolenModalOpen(false);
    setIsEmergencyOpen(true);
  };

  const handleReplayCascade = () => {
    if (!attack) return;
    setAnimationKey((prev) => prev + 1);
    setIsAnimating(true);
  };

  const handleBreachResult = (outcome: BreachCheckSuccess) => {
    setBreachResult(outcome);
    const mapped = mapBreachToScenario(outcome);
    if (mapped.recommendedAttackType === 'password_leaked') {
      setAttack(
        buildDefaultPasswordLeakedConfig(
          subGraph.nodes.filter((n) => n.id !== 'phone_number' && n.id !== 'primary_email')
        )
      );
    } else {
      setAttack({ type: 'email_hacked' });
    }
    setAnimationKey((prev) => prev + 1);
    setIsAnimating(true);
  };

  const getAttackDisplayName = (type?: AttackType): string => {
    if (!type) return 'Sim swap fraud';
    switch (type) {
      case 'sim_swap':
        return 'Sim swap fraud';
      case 'phone_stolen':
        return 'Stolen phone';
      case 'email_hacked':
        return 'Breached primary email';
      case 'password_leaked':
        return 'Leaked password';
    }
  };

  const topFixLabels = useMemo(() => {
    return rankedFixes.greedySequence;
  }, [rankedFixes]);

  const plainResult = useMemo(() => {
    if (!attack) return null;
    const exposedNames = cascade.fallen
      .filter((id) => id !== 'phone_number')
      .map((id) => subGraph.nodes.find((n) => n.id === id)?.name || id);
    const leakedNode = attack.targetServiceId
      ? subGraph.nodes.find((n) => n.id === attack.targetServiceId)
      : undefined;
    return buildPlainResult({
      attackType: attack.type,
      accountsFallen: cascade.blastRadius.accountsFallen,
      accountsTotal: cascade.blastRadius.accountsTotal,
      exposedAppNames: exposedNames,
      topFixNames: topFixLabels.slice(0, 3),
      accountPossessive: hasCustomizedSelection ? 'your' : 'these',
      leakedAppName: leakedNode?.name ?? 'this app',
      reusedCount: attack.reusedOn?.length ?? 0,
    });
  }, [attack, cascade, subGraph, topFixLabels, hasCustomizedSelection]);

  const handleDownloadShareCard = () => {
    downloadShareCard({
      attackName: getAttackDisplayName(attack?.type),
      accountsFallen: cascade.blastRadius.accountsFallen,
      accountsTotal: cascade.blastRadius.accountsTotal,
      accountsTakeover: cascade.blastRadius.accountsTakeover,
      accountsPartial: cascade.blastRadius.accountsPartial,
      topFixes: topFixLabels.slice(0, 3).map((id) => getHumanProtectionLabel(id, 'en')),
      activeProtectionsCount: enabledProtections.size,
    });
  };

  const handleExitStageMode = () => {
    if (typeof window !== 'undefined' && window.location.hash === '#stage') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setIsStageMode(false);
  };

  if (isStageMode) {
    return (
      <StageMode
        masterGraph={masterGraph}
        sampleAppIds={DEFAULT_PRESET_IDS.slice(0, 5)}
        profile={profile}
        getAttackDisplayName={getAttackDisplayName}
        onExit={handleExitStageMode}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#E6D3B3] text-[#1B2540]">
      <div className="print:hidden">
        <Header
          selectedCount={selectedIds.length}
          selectedIds={selectedIds}
          totalAvailable={masterGraph.nodes.length - 2}
          activeView={activeView}
          onViewChange={setActiveView}
          onOpenEmergency={handleOpenEmergency}
          onOpenMethodology={() => setIsMethodologyOpen(true)}
          aiMode={aiMode}
          onToggleAiMode={handleToggleAiMode}
          showAiNotice={showAiNotice}
          onDismissAiNotice={() => setShowAiNotice(false)}
          onDownloadShareCard={handleDownloadShareCard}
        />
        {aiMode && (
          <div
            data-ai-privacy-bar="true"
            className="w-full border-b border-[#EDC678] bg-[#FEF6E6] px-4 sm:px-6 py-2 text-sm text-[#7A4B00]"
          >
            <div className="max-w-[1440px] mx-auto">
              {AI_PRIVACY_SENTENCE}
            </div>
          </div>
        )}
      </div>

      <main
        className={`flex-1 w-full print:hidden ${
          activeView === 'game'
            ? 'p-0'
            : `max-w-[1440px] mx-auto px-4 sm:px-6 ${
                attack !== null ? 'py-1.5 lg:py-3 space-y-1.5 lg:space-y-2.5' : 'py-2.5 sm:py-3 space-y-2.5'
              }`
        }`}
      >
        {activeView === 'picker' ? (
          <AppPicker
            allNodes={masterGraph.nodes}
            selectedIds={selectedIds}
            onToggleService={handleToggleService}
            onApplyPreset={handleApplyPreset}
            onProceedToSim={() => {
              setHasCustomizedSelection(true);
              setActiveView('simulation');
            }}
            onAddCustomApp={handleAddCustomApp}
            aiMode={aiMode}
            profile={profile}
            onChangeProfile={setProfile}
          />
        ) : activeView === 'game' ? (
          <DefendTheChainGame
            baseGraph={masterGraph}
            onExitGame={() => setActiveView('simulation')}
          />
        ) : activeView === 'passwords' ? (
          <MyPasswordsPage
            isOfflineMode={isOfflineDemo}
            onBackToSimulator={() => setActiveView('simulation')}
          />
        ) : (
          <div className="space-y-2.5">
            {/* Mobile Compact Sticky Bar (< 56px) when attack is active */}
            {attack !== null && (
              <div
                data-mobile-sticky-bar="true"
                className="lg:hidden sticky top-0 z-40 h-11 px-3 rounded-xl border border-[#E6DFD5] bg-[#F7EEDD]/95 backdrop-blur-sm flex items-center justify-between gap-2 shadow-sm transition-colors motion-reduce:transition-none whitespace-nowrap overflow-hidden"
              >
                <div className="font-display font-bold text-sm text-[#1B2540] shrink-0">
                  <span className={cascade.blastRadius.accountsFallen > 0 ? 'text-[#9E2118] font-numeric' : 'text-[#14633E] font-numeric'}>
                    {cascade.blastRadius.accountsFallen}
                  </span>
                  /<span className="font-numeric">{cascade.blastRadius.accountsTotal}</span> exposed
                </div>
                <div className="flex items-center gap-1.5 text-sm shrink-0">
                  <span className="text-[#9E2118] font-semibold">
                    Taken over <strong className="font-numeric">{cascade.blastRadius.accountsTakeover}</strong>
                  </span>
                  <span className="text-[#D3C9BC]">·</span>
                  <span className="text-[#7A4B00] font-semibold">
                    PIN barrier <strong className="font-numeric">{cascade.blastRadius.accountsPartial}</strong>
                  </span>
                </div>
              </div>
            )}

            {/* Mobile Neutral Start: collapsed app summary row */}
            {attack === null && (
              <div className="lg:hidden">
                <div className="coach-card px-3.5 py-2 flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-[#1B2540]">
                    <span className="font-numeric">{selectedIds.length}</span> apps selected
                  </span>
                  <button
                    onClick={() => setActiveView('picker')}
                    className="text-sm font-bold text-[#0F6E8C] hover:underline cursor-pointer"
                  >
                    Change
                  </button>
                </div>
              </div>
            )}

            {/* Attack Vector Selection (single instance: top on both mobile and desktop) */}
            <section aria-label="Attack Vector Selection">
              <AttackBar
                currentAttack={attack}
                selectedServices={subGraph.nodes.filter(
                  (n) => n.id !== 'phone_number' && n.id !== 'primary_email'
                )}
                onSelectAttack={handleSelectAttack}
                onReplayCascade={handleReplayCascade}
                isAnimating={isAnimating}
              />
            </section>

            {/* Desktop 2-Column Grid / Mobile Sequential Flow (DOM order = mobile visual order) */}
            {(() => {
              const cascadeHeaderSection = (
                <section
                  key="cascade-header"
                  aria-label="Cascade Blast Radius Status"
                  className={
                    attack === null
                      ? 'hidden lg:block lg:col-span-5 xl:col-span-4 lg:col-start-8 xl:col-start-9 lg:row-start-1'
                      : 'lg:col-span-5 xl:col-span-4 lg:col-start-8 xl:col-start-9 lg:row-start-1'
                  }
                >
                  <CascadeHeader
                    cascade={cascade}
                    attack={attack}
                    enabledProtections={enabledProtections}
                    aiMode={aiMode}
                    graph={subGraph}
                    topFixNames={topFixLabels}
                    hasCustomizedSelection={hasCustomizedSelection}
                    hideActions={true}
                  />
                </section>
              );

              const plainResultSection = plainResult ? (
                <section
                  key="plain-result"
                  aria-label="In plain words"
                  className="lg:col-span-7 xl:col-span-8 lg:col-start-1 lg:row-start-1"
                >
                  <PlainResultBlock
                    result={plainResult}
                    onOpenEmergency={handleOpenEmergency}
                  />
                </section>
              ) : null;

              const explainActionsSection =
                attack !== null ? (
                  <section
                    key="explain-actions"
                    aria-label="Explain and share actions"
                    className="lg:col-span-5 xl:col-span-4 lg:col-start-8 xl:col-start-9 lg:row-start-2"
                  >
                    <CascadeExplainActions
                      cascade={cascade}
                      attack={attack}
                      aiMode={aiMode}
                      graph={subGraph}
                      topFixNames={topFixLabels}
                      accountPossessive={hasCustomizedSelection ? 'your' : 'these'}
                      activeProtectionsCount={enabledProtections.size}
                      selectedNodes={subGraph.nodes.filter((n) =>
                        selectedIds.includes(n.id)
                      )}
                      allProtections={allProtections}
                      enabledProtections={enabledProtections}
                      onSetProtections={handleSetProtections}
                      onOpenPersonalCard={handleOpenPersonalCard}
                      breachConfigured={breachConfigured && onlineMode}
                      onOpenBreachCheck={() => setIsBreachModalOpen(true)}
                      onlineMode={onlineMode}
                      onOpenPasswordCheck={() => setIsPasswordModalOpen(true)}
                      resetKey={JSON.stringify({
                        attack,
                        enabled: Array.from(enabledProtections).sort(),
                        selected: [...selectedIds].sort(),
                        schoolGoogleMode: profile.schoolGoogleMode,
                        schoolRecovery: profile.schoolRecovery,
                        whatsappRecovery: profile.whatsappRecovery,
                      })}
                      standalone={true}
                    />
                  </section>
                ) : null;

              const fixPanelSection = (
                <section
                  key="fix-panel"
                  aria-label="Fix Panel and Defense Protections"
                  className={`lg:col-span-5 xl:col-span-4 lg:col-start-8 xl:col-start-9 ${
                    attack === null ? 'lg:row-start-2 lg:mt-3' : 'lg:row-start-3 lg:mt-3'
                  }`}
                >
                  <FixPanel
                    graph={subGraph}
                    attack={attack}
                    cascade={cascade}
                    bundles={bundles}
                    rankedFixes={rankedFixes}
                    allProtections={allProtections}
                    enabledProtections={enabledProtections}
                    onToggleProtection={handleToggleProtection}
                    onApplyBundle={handleApplyBundle}
                    whatsappRecovery={profile.whatsappRecovery}
                    onChangeWhatsappRecovery={(mode) =>
                      setProfile((p) => ({ ...p, whatsappRecovery: mode }))
                    }
                    prioritizeUniquePasswords={
                      attack?.type === 'password_leaked' &&
                      Boolean(breachScenario?.prioritizeUniquePasswords)
                    }
                  />
                  {attack === null && (
                    <div className="mt-3 space-y-3">
                      <ScamStories
                        onSelectRiskyAttack={handleSelectAttackFromStory}
                        initialStoryId={storyOpenRequest.storyId}
                        openRequestSeq={storyOpenRequest.seq}
                      />
                      <MessageChecker
                        onOpenStory={(storyId) => {
                          setStoryOpenRequest((prev) => ({ storyId, seq: prev.seq + 1 }));
                          requestAnimationFrame(() => {
                            document
                              .querySelector('[data-scam-stories="true"]')
                              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          });
                        }}
                      />
                    </div>
                  )}
                  {attack !== null &&
                    storyMatchNotice &&
                    storyMatchNotice.attackType === attack.type && (
                      <div
                        data-scam-story-match="true"
                        className="mt-3 coach-card p-3.5 bg-[#E8F4F8]/70 border-[#A8D4E2] space-y-2"
                      >
                        <p className="text-sm font-bold text-[#1B2540]">
                          Closest match in this model:{' '}
                          <span className="text-[#0F6E8C]">
                            {getAttackDisplayName(storyMatchNotice.attackType)}
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setStoryMatchNotice(null);
                            setAttack(null);
                          }}
                          className="coach-btn px-3 py-1.5 text-sm font-semibold border border-[#D3C9BC] bg-white text-[#1B2540] hover:bg-[#FAF7F2] cursor-pointer"
                        >
                          Back
                        </button>
                      </div>
                    )}
                </section>
              );

              const graphSection = (
                <div
                  key="graph-section"
                  className={`lg:col-span-7 xl:col-span-8 lg:col-start-1 space-y-3 ${
                    attack === null
                      ? 'lg:row-start-1 lg:row-span-2'
                      : 'lg:row-start-2 lg:row-span-2 lg:mt-4'
                  }`}
                >
                  {/* Assumption & School Google Account Switcher (when Classroom or Meet selected) */}
                  {(selectedIds.includes('google_classroom') || selectedIds.includes('google_meet')) && (
                    <div className="coach-card px-3.5 py-2 border-[#A8D4E2] bg-[#E8F4F8]/40 space-y-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[#1B2540] font-semibold">
                          {profile.schoolGoogleMode === 'personal_gmail'
                            ? 'Assuming a personal Google account.'
                            : profile.schoolRecovery === 'admin_only'
                            ? 'Using a school Google account (admin-only reset).'
                            : profile.schoolRecovery === 'phone'
                            ? 'Using a school Google account (phone reset).'
                            : profile.schoolRecovery === 'email'
                            ? 'Using a school Google account (main email reset).'
                            : 'Using a school Google account (assumed: phone + email reset).'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowSchoolDrawer((v) => !v)}
                          className="text-sm font-bold text-[#0F6E8C] hover:underline cursor-pointer"
                        >
                          {showSchoolDrawer ? 'Done' : 'Change'}
                        </button>
                      </div>

                      {showSchoolDrawer && (
                        <div
                          data-school-google-question="true"
                          className="pt-2 border-t border-[#A8D4E2] space-y-2.5"
                        >
                          <div className="space-y-1.5">
                            <div className="font-display font-bold text-[#1B2540]">
                              Which Google account do you use for these?
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {(
                                [
                                  { id: 'personal_gmail', label: 'Personal Gmail' },
                                  { id: 'school_account', label: 'A school account' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    setProfile({ ...profile, schoolGoogleMode: opt.id })
                                  }
                                  className={`px-3 py-1 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                                    profile.schoolGoogleMode === opt.id
                                      ? 'bg-[#0F6E8C] text-white border-[#0F6E8C]'
                                      : 'bg-white text-[#1B2540] border-[#D3C9BC] hover:border-[#0F6E8C]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {profile.schoolGoogleMode === 'school_account' && (
                            <div className="space-y-1.5">
                              <div className="font-bold text-[#1B2540]">
                                If you forget your school password, how do you get back in?
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {(
                                  [
                                    { id: 'admin_only', label: 'Admin only' },
                                    { id: 'phone', label: 'My phone' },
                                    { id: 'email', label: 'My email (assumed to be your main email)' },
                                    { id: 'not_sure', label: 'Not sure' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      setProfile({ ...profile, schoolRecovery: opt.id })
                                    }
                                    className={`px-3 py-1 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                                      profile.schoolRecovery === opt.id
                                        ? 'bg-[#0F6E8C] text-white border-[#0F6E8C]'
                                        : 'bg-white text-[#1B2540] border-[#D3C9BC] hover:border-[#0F6E8C]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                              {profile.schoolRecovery === 'not_sure' && (
                                <p className="text-sm font-semibold text-[#7A4B00]">
                                  Assumed: phone + email
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {breachScenario && (
                    <div
                      data-breach-scenario-summary="true"
                      className={`coach-card p-3.5 sm:p-4 space-y-2 border ${
                        breachScenario.found
                          ? 'border-[#A5B4FC] bg-[#EEF2FF]/65'
                          : 'border-[#9CD9BA] bg-[#EAF7F0]/75'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold text-[#1B2540]">
                          Email check summary ·{' '}
                          <span data-breach-summary-count="true" className="font-numeric">
                            {breachScenario.breachCount}{' '}
                            {breachScenario.breachCount === 1 ? 'breach' : 'breaches'}
                          </span>
                        </div>
                        <button
                          type="button"
                          data-breach-clear-result="true"
                          onClick={() => setBreachResult(null)}
                          className="coach-btn px-3 py-1.5 text-sm font-semibold border border-[#D3C9BC] bg-white hover:bg-[#FAF7F2] text-[#1B2540] cursor-pointer"
                        >
                          Clear result
                        </button>
                      </div>

                      {breachScenario.topDataKinds.length > 0 && (
                        <p data-breach-summary-kinds="true" className="text-sm text-[#4B5568]">
                          Top data kinds:{' '}
                          <span className="font-semibold text-[#1B2540]">
                            {breachScenario.topDataKinds.join(', ')}
                          </span>
                        </p>
                      )}

                      <p
                        data-breach-summary-sentence="true"
                        className="text-sm font-semibold text-[#1B2540] leading-relaxed"
                      >
                        {breachScenario.primarySentence}
                      </p>

                      {breachScenario.extraLines.map((extraLine) => (
                        <p
                          key={extraLine}
                          data-breach-summary-extra="true"
                          className="text-sm font-semibold text-[#7A4B00] leading-relaxed"
                        >
                          {extraLine}
                        </p>
                      ))}
                    </div>
                  )}

                  <section aria-label="Account Recovery Graph Canvas">
                    <GraphCanvas
                      graph={subGraph}
                      cascade={cascade}
                      attack={attack}
                      enabledProtections={enabledProtections}
                      animationKey={animationKey}
                      onAnimationComplete={() => setIsAnimating(false)}
                      headingOverride={
                        attack?.type === 'email_hacked'
                          ? breachScenario?.flowchartHeadingOverride ?? null
                          : null
                      }
                    />
                  </section>
                </div>
              );

              return (
                <div
                  className={`grid grid-cols-1 lg:grid-cols-12 ${
                    attack !== null ? 'gap-1.5 lg:grid-rows-[auto_auto_1fr]' : 'gap-2.5 lg:grid-rows-[auto_1fr]'
                  } lg:gap-x-4 lg:gap-y-0 items-start`}
                >
                  {attack === null ? (
                    <>
                      {cascadeHeaderSection}
                      {graphSection}
                      {fixPanelSection}
                    </>
                  ) : (
                    <>
                      {cascadeHeaderSection}
                      {plainResultSection}
                      {explainActionsSection}
                      {fixPanelSection}
                      {graphSection}
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </main>

      <footer className="w-full border-t border-[#E6DFD5] py-5 px-4 text-sm text-[#4B5568] bg-[#F7EEDD] print:hidden">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div>
            <span className="font-display font-bold text-[#1B2540]">Domino</span> ·{' '}
            {aiMode
              ? AI_PRIVACY_SENTENCE
              : 'Runs in your browser. Nothing you choose leaves your device unless you use an optional online feature (email check, password leak check, AI), which is named when you use it.'}
          </div>
          <div>
            Verify account steps on each service&apos;s official help portal
          </div>
        </div>
      </footer>

      <EmergencyModal
        isOpen={isEmergencyOpen}
        onClose={() => {
          setIsEmergencyOpen(false);
          setOpenedCardFromLink(false);
        }}
        attackName={getAttackDisplayName(attack?.type)}
        emergencyActions={emergencyActions}
        openedFromSharedLink={openedCardFromLink}
        bestFirstMove={bestEmergencyFirstMove}
      />

      <StolenPhoneModal
        isOpen={isStolenModalOpen}
        onClose={() => setIsStolenModalOpen(false)}
        onOpenEmergencyCard={handleOpenEmergency}
        isOfflineDemo={isOfflineDemo}
      />

      <BreachCheckModal
        isOpen={isBreachModalOpen}
        onClose={() => setIsBreachModalOpen(false)}
        isOfflineMode={isOfflineDemo}
        returnFocusSelector='[data-attack-button="email_hacked"]'
        onBreachResult={handleBreachResult}
      />

      <PasswordCheckModal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
      />

      <MethodologyModal
        isOpen={isMethodologyOpen}
        onClose={() => setIsMethodologyOpen(false)}
        nodes={masterGraph.nodes}
      />
    </div>
  );
};
