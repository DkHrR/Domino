import React, { useState, useEffect } from 'react';
import { ProfileSettings, ServiceNode } from '../types/graph';
import { CATEGORY_METADATA, formatMechanism } from '../utils/formatters';
import { draftAppWithAI } from '../utils/aiClient';
import { findDuplicateService } from '../utils/appMatcher';
import { VerificationBadge } from './VerificationBadge';
import { ALLOWED_CATEGORIES, ServiceCategory, validateAppDraft } from '../engine/appValidator';
import {
  Check,
  Lock,
  Search,
  Sparkles,
  Smartphone,
  Mail,
  Layers,
  ArrowRight,
  PlusCircle,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

interface AppPickerProps {
  allNodes: ServiceNode[];
  selectedIds: string[];
  onToggleService: (id: string) => void;
  onApplyPreset: (ids: string[]) => void;
  onProceedToSim: () => void;
  onAddCustomApp: (newNode: ServiceNode) => void;
  aiMode: boolean;
  profile: ProfileSettings;
  onChangeProfile: (next: ProfileSettings) => void;
}

const QUICK_DEMO_PRESET_IDS = [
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

const TEACHER_PRESET_IDS = [
  'whatsapp',
  'google_classroom',
  'google_meet',
  'zoom',
  'phonepe',
  'google_pay',
  'digilocker',
  'amazon',
  'instagram',
];

export const AppPicker: React.FC<AppPickerProps> = ({
  allNodes,
  selectedIds,
  onToggleService,
  onApplyPreset,
  onProceedToSim,
  onAddCustomApp,
  aiMode,
  profile,
  onChangeProfile,
}) => {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');

  const [showAddApp, setShowAddApp] = useState(false);
  const [appNameInput, setAppNameInput] = useState('');
  const [isDrafting, setIsDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [duplicateMatch, setDuplicateMatch] = useState<ServiceNode | null>(null);
  const [activeDraft, setActiveDraft] = useState<{
    id: string;
    name: string;
    category: ServiceCategory;
    resetVia: string[];
    supportedProtections: string[];
    secondSecret: boolean;
    loggedInOnPhone: boolean;
    source: 'ai' | 'manual';
  } | null>(null);

  const coreNodes = allNodes.filter(
    (n) => n.id === 'phone_number' || n.id === 'primary_email'
  );
  const serviceNodes = allNodes.filter(
    (n) => n.id !== 'phone_number' && n.id !== 'primary_email'
  );

  const filteredServices = serviceNodes.filter((node) => {
    const matchesSearch =
      node.name.toLowerCase().includes(search.toLowerCase()) ||
      node.id.toLowerCase().includes(search.toLowerCase());
    const matchesCategory =
      activeCategory === 'all' || node.category === activeCategory;
    return matchesSearch && matchesCategory;
  });

  const categories = ['all', ...Array.from(new Set(serviceNodes.map((n) => n.category)))];

  const handleSelectAll = () => onApplyPreset(serviceNodes.map((n) => n.id));
  const handleClear = () => onApplyPreset([]);
  const handleQuickDemoPreset = () => onApplyPreset(QUICK_DEMO_PRESET_IDS);
  const handleTeacherPreset = () => onApplyPreset(TEACHER_PRESET_IDS);

  useEffect(() => {
    if (!showAddApp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddApp(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddApp]);

  const handleDraftApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = appNameInput.trim();
    if (!trimmed) return;

    setDraftError(null);
    setDuplicateMatch(null);
    setActiveDraft(null);

    const existingMatch = findDuplicateService(trimmed, allNodes);
    if (existingMatch) {
      setDuplicateMatch(existingMatch);
      return;
    }

    setIsDrafting(true);

    const existingIds = allNodes.map((n) => n.id);
    const res = await draftAppWithAI(trimmed, existingIds, aiMode);

    setIsDrafting(false);
    if (res.success && res.draft) {
      setActiveDraft({
        ...res.draft,
        source: 'ai',
      });
      setDraftError(null);
    } else {
      const fallbackId =
        appNameInput.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'custom_app';
      setActiveDraft({
        id: fallbackId,
        name: appNameInput.trim(),
        category: 'commerce',
        resetVia: [], // NOTHING pre-ticked!
        supportedProtections: [],
        secondSecret: false,
        loggedInOnPhone: false,
        source: 'manual',
      });
      setDraftError('Gemini unavailable. Please select your recovery methods manually.');
    }
  };

  const handleConfirmDraft = () => {
    if (!activeDraft) return;

    if (activeDraft.resetVia.length === 0) {
      setDraftError('Please select at least one recovery method for this app');
      return;
    }

    const existingIds = allNodes.map((n) => n.id);
    const validated = validateAppDraft(activeDraft, existingIds);

    if (!validated.success || !validated.data) {
      setDraftError(validated.error || "Couldn't validate this app: please check your selections");
      return;
    }

    const newNode: ServiceNode = {
      ...validated.data,
      sourceNote:
        validated.data.source === 'ai'
          ? 'Added via AI draft and user confirmation'
          : 'Added via user manual entry',
    };

    onAddCustomApp(newNode);
    setActiveDraft(null);
    setAppNameInput('');
    setShowAddApp(false);
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5">
      {/* Intro Card */}
      <div className="coach-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="text-sm font-bold text-[#0F6E8C]">
              Step 1 of 2 · Choose your apps
            </span>
            <h2 className="font-display text-2xl font-bold text-[#1B2540] mt-0.5">
              Select the services you use
            </h2>
            <p className="text-sm text-[#4B5568] mt-1 max-w-2xl">
              Your mobile SIM and primary email are always included because other accounts rely on
              them for password resets. No usernames or passwords are ever asked for.
            </p>
            <p className="text-sm font-semibold text-[#0F6E8C] mt-1">
              A teaching model. It never looks at your real accounts.
            </p>
          </div>

          <button
            onClick={onProceedToSim}
            className="coach-btn flex items-center justify-center gap-2 px-5 py-3 bg-[#0F6E8C] hover:bg-[#0B566E] text-white font-display font-bold text-base shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Proceed to simulation</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Presets Bar */}
        <div className="pt-4 border-t border-[#E6DFD5] flex flex-wrap items-center gap-2 text-sm">
          <span className="text-[#4B5568] font-semibold flex items-center gap-1">
            <Sparkles className="w-4 h-4 text-[#0F6E8C]" /> Presets:
          </span>
          <button
            onClick={handleQuickDemoPreset}
            className="coach-btn px-3 py-1.5 bg-[#E8F4F8] border border-[#A8D4E2] text-[#0F6E8C] hover:bg-[#D8ECF3] font-bold transition-colors cursor-pointer"
          >
            Quick demo (<span className="font-numeric">9</span> apps)
          </button>
          <button
            onClick={handleTeacherPreset}
            className="coach-btn px-3 py-1.5 bg-[#EAF7F0] border border-[#9CD9BA] text-[#14633E] hover:bg-[#DCF1E5] font-bold transition-colors cursor-pointer"
          >
            Teacher
          </button>
          <button
            onClick={handleSelectAll}
            className="coach-btn px-3 py-1.5 bg-[#FAF7F2] border border-[#D3C9BC] text-[#1B2540] hover:bg-[#F3EFE8] font-semibold transition-colors cursor-pointer"
          >
            Select all (<span className="font-numeric">{serviceNodes.length}</span> apps)
          </button>
          <button
            onClick={handleClear}
            className="coach-btn px-3 py-1.5 bg-white border border-[#E6DFD5] text-[#4B5568] hover:text-[#1B2540] font-semibold transition-colors cursor-pointer"
          >
            Clear selection
          </button>
          <button
            onClick={() => setShowAddApp(!showAddApp)}
            className="coach-btn px-3 py-1.5 bg-white border border-[#0F6E8C] text-[#0F6E8C] hover:bg-[#E8F4F8] font-bold transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add an app I use</span>
          </button>

          <div className="ml-auto text-[#4B5568] font-semibold">
            Selected: <span className="text-[#0F6E8C] font-bold font-numeric">{selectedIds.length}</span> of{' '}
            <span className="font-numeric">{serviceNodes.length}</span> services (+{' '}
            <span className="font-numeric">2</span> core keys)
          </div>
        </div>
      </div>

      {/* Add an app I use panel */}
      {showAddApp && (
        <div className="coach-card p-5 border-[#A8D4E2] bg-[#E8F4F8]/40 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-lg text-[#1B2540]">
                Add an app I use
              </h3>
              <p className="text-sm text-[#4B5568]">
                Enter an app name (for example Zerodha, Cred, or Blinkit). If AI mode is unavailable, you can fill in the recovery methods manually.
              </p>
            </div>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-white border border-[#A8D4E2] text-[#0F6E8C] font-bold shrink-0">
              User-confirmed
            </span>
          </div>

          <form onSubmit={handleDraftApp} className="flex flex-col sm:flex-row gap-2 max-w-lg">
            <input
              type="text"
              value={appNameInput}
              onChange={(e) => {
                setAppNameInput(e.target.value);
                if (duplicateMatch) setDuplicateMatch(null);
                if (draftError) setDraftError(null);
              }}
              placeholder="Enter app name (e.g. Zerodha Kite, Cred, Groww)..."
              disabled={isDrafting}
              className="flex-1 px-3.5 py-2 bg-white border border-[#D3C9BC] rounded-xl text-sm text-[#1B2540] placeholder-[#5E687B] focus:outline-none focus:border-[#0F6E8C]"
            />
            <button
              type="submit"
              disabled={isDrafting || !appNameInput.trim()}
              className="coach-btn px-4 py-2 bg-[#0F6E8C] hover:bg-[#0B566E] text-white font-bold text-sm transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              {isDrafting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Estimating...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Draft app</span>
                </>
              )}
            </button>
          </form>
          <p data-add-app-privacy="true" className="text-sm text-[#4B5568]">
            Type only an app name. Do not type passwords or personal details.
          </p>

          {duplicateMatch && (
            <div
              role="status"
              className="p-3 rounded-xl bg-[#FEF6E6] border border-[#EDC678] text-sm text-[#7A4B00] font-semibold flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Already in your list: <strong>{duplicateMatch.name}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!selectedIds.includes(duplicateMatch.id)) {
                    onToggleService(duplicateMatch.id);
                  }
                  setDuplicateMatch(null);
                  setAppNameInput('');
                  setShowAddApp(false);
                }}
                className="coach-btn px-3 py-1 bg-[#0F6E8C] hover:bg-[#0B566E] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Select {duplicateMatch.name}
              </button>
            </div>
          )}

          {draftError && (
            <div className="p-3 rounded-xl bg-[#FEF0EE] border border-[#F2B5AE] text-sm text-[#9E2118] font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{draftError}</span>
            </div>
          )}

          {activeDraft && (
            <div className="coach-card p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DFD5] pb-3">
                <div className="flex items-center gap-2">
                  <span className="font-display font-bold text-base text-[#1B2540]">
                    Draft for: {activeDraft.name}
                  </span>
                  {activeDraft.source === 'ai' ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[#E8F4F8] text-[#0F6E8C] border border-[#A8D4E2] font-bold">
                      AI-estimated, unverified
                    </span>
                  ) : (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[#FEF6E6] text-[#7A4B00] border border-[#EDC678] font-bold">
                      Your entry, unverified
                    </span>
                  )}
                </div>
                <span className="text-sm text-[#4B5568]">
                  {activeDraft.source === 'manual'
                    ? 'Manual entry: select at least one recovery method below'
                    : 'Review and edit checkboxes below before confirming'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="space-y-2">
                  <label className="text-[#1B2540] font-bold block">
                    This app lets you reset credentials via:
                  </label>
                  <div className="space-y-1.5 pl-1">
                    {[
                      { id: 'phone_otp', label: 'SMS code' },
                      { id: 'email_link', label: 'Email link' },
                      { id: 'other_account:primary_email', label: 'Google sign-in' },
                      { id: 'other_account:facebook', label: 'Facebook login' },
                    ].map((mech) => {
                      const isChecked = activeDraft.resetVia.includes(mech.id);
                      return (
                        <label key={mech.id} className="flex items-center gap-2 cursor-pointer text-[#1B2540]">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              setActiveDraft({
                                ...activeDraft,
                                resetVia: e.target.checked
                                  ? [...activeDraft.resetVia, mech.id]
                                  : activeDraft.resetVia.filter((id) => id !== mech.id),
                              });
                            }}
                            className="w-4 h-4 accent-[#0F6E8C] rounded"
                          />
                          <span>{mech.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-[#1B2540] font-bold block mb-1">
                      Category:
                    </label>
                    <select
                      value={activeDraft.category}
                      onChange={(e) =>
                        setActiveDraft({ ...activeDraft, category: e.target.value as ServiceCategory })
                      }
                      className="w-full px-3 py-1.5 bg-white border border-[#D3C9BC] rounded-xl text-sm text-[#1B2540]"
                    >
                      {ALLOWED_CATEGORIES.filter((c) => c !== 'core').map((cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORY_METADATA[cat]?.label ?? cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 cursor-pointer text-[#1B2540]">
                      <input
                        type="checkbox"
                        checked={activeDraft.secondSecret}
                        onChange={(e) =>
                          setActiveDraft({ ...activeDraft, secondSecret: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#0F6E8C] rounded"
                      />
                      <span>Requires secondary PIN or MPIN for transactions</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-[#1B2540]">
                      <input
                        type="checkbox"
                        checked={activeDraft.loggedInOnPhone}
                        onChange={(e) =>
                          setActiveDraft({ ...activeDraft, loggedInOnPhone: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#0F6E8C] rounded"
                      />
                      <span>Usually stays signed in on phone</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E6DFD5]">
                <button
                  type="button"
                  onClick={() => {
                    setActiveDraft(null);
                    setShowAddApp(false);
                  }}
                  className="coach-btn px-3 py-1.5 text-sm text-[#4B5568] hover:text-[#1B2540] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDraft}
                  className="coach-btn px-4 py-1.5 bg-[#0F6E8C] hover:bg-[#0B566E] text-white font-bold text-sm transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm &amp; add app</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Locked Core Recovery Roots */}
      <div className="space-y-2">
        <div className="text-sm font-bold text-[#4B5568]">
          Core recovery keys (always included)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {coreNodes.map((core) => (
            <div
              key={core.id}
              className="coach-card p-4 border-[#A8D4E2] bg-[#E8F4F8]/40 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-[#A8D4E2] flex items-center justify-center text-[#0F6E8C] shrink-0">
                  {core.id === 'phone_number' ? (
                    <Smartphone className="w-5 h-5" />
                  ) : (
                    <Mail className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-[#1B2540] text-base">
                      {core.name}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-white text-[#0F6E8C] border border-[#A8D4E2] font-semibold">
                      Core key
                    </span>
                  </div>
                  <p className="text-sm text-[#4B5568] mt-0.5">
                    {core.id === 'phone_number'
                      ? 'SIM card and SMS codes'
                      : 'Primary Gmail recovery inbox'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#0F6E8C] bg-white px-2.5 py-1 rounded-xl border border-[#A8D4E2] shrink-0">
                <Lock className="w-3.5 h-3.5" />
                <span>Always on</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Optional School Google Account Question when Classroom or Meet is selected */}
      {(selectedIds.includes('google_classroom') || selectedIds.includes('google_meet')) && (
        <div
          data-school-google-question="true"
          className="coach-card p-4 border-[#A8D4E2] bg-[#E8F4F8]/40 space-y-3"
        >
          <div className="space-y-2">
            <h3 className="font-display font-bold text-base text-[#1B2540]">
              Which Google account do you use for these?
            </h3>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'personal_gmail', label: 'Personal Gmail' },
                  { id: 'school_account', label: 'A school account' },
                ] as const
              ).map((opt) => {
                const active = profile.schoolGoogleMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeProfile({ ...profile, schoolGoogleMode: opt.id })
                    }
                    className={`px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0F6E8C] text-white border-[#0F6E8C]'
                        : 'bg-white text-[#1B2540] border-[#D3C9BC] hover:border-[#0F6E8C]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {profile.schoolGoogleMode === 'school_account' && (
            <div className="space-y-2 pt-2 border-t border-[#A8D4E2]">
              <h4 className="text-sm font-bold text-[#1B2540]">
                If you forget your school password, how do you get back in?
              </h4>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'admin_only', label: 'Admin only' },
                    { id: 'phone', label: 'My phone' },
                    { id: 'email', label: 'My email (assumed to be your main email)' },
                    { id: 'not_sure', label: 'Not sure' },
                  ] as const
                ).map((opt) => {
                  const active = profile.schoolRecovery === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChangeProfile({ ...profile, schoolRecovery: opt.id })
                      }
                      className={`px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0F6E8C] text-white border-[#0F6E8C]'
                          : 'bg-white text-[#1B2540] border-[#D3C9BC] hover:border-[#0F6E8C]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {profile.schoolRecovery === 'not_sure' && (
                <p className="text-xs font-semibold text-[#7A4B00]">
                  Assumed: phone + email
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
        <div className="relative w-full sm:w-80 lg:w-96 shrink-0">
          <Search className="w-4 h-4 text-[#5E687B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search apps (e.g. UPI, Classroom, Zoom)..."
            className="w-full pl-10 pr-4 py-2 bg-white border border-[#D3C9BC] rounded-xl text-sm text-[#1B2540] placeholder-[#5E687B] focus:outline-none focus:border-[#0F6E8C]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-sm min-w-0">
          <Layers className="w-4 h-4 text-[#4B5568] shrink-0 hidden sm:inline" />
          {categories.map((cat) => {
            const label = cat === 'all' ? 'All' : CATEGORY_METADATA[cat]?.label ?? cat;
            return (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1 rounded-xl transition-colors whitespace-nowrap cursor-pointer font-semibold ${
                  activeCategory === cat
                    ? 'bg-[#0F6E8C] text-white'
                    : 'text-[#4B5568] hover:text-[#1B2540] bg-white border border-[#E6DFD5]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Services Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {filteredServices.map((node) => {
          const isSelected = selectedIds.includes(node.id);
          const meta = CATEGORY_METADATA[node.category] ?? {
            label: node.category,
            color: '#475569',
          };
          const isAiCustom = node.source === 'ai';

          return (
            <div
              key={node.id}
              tabIndex={0}
              role="checkbox"
              aria-checked={isSelected}
              onClick={() => onToggleService(node.id)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onToggleService(node.id);
                }
              }}
              className={`coach-card p-4 flex flex-col justify-between cursor-pointer select-none ${
                isSelected
                  ? 'border-[#0F6E8C] bg-white ring-1 ring-[#0F6E8C]/20'
                  : 'border-[#E6DFD5] bg-white/75 opacity-85 hover:opacity-100 hover:border-[#D3C9BC]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className="text-xs font-bold px-2 py-0.5 rounded-full border"
                    style={{
                      borderColor: '#E6DFD5',
                      color: meta.color,
                      backgroundColor: '#FAF7F2',
                    }}
                  >
                    {meta.label}
                  </span>
                  {node.source === 'manual' ? (
                    <span className="text-xs text-[#7A4B00] font-semibold">
                      Your entry
                    </span>
                  ) : isAiCustom ? (
                    <span className="text-xs text-[#0F6E8C] font-semibold">
                      AI-estimated
                    </span>
                  ) : (
                    <VerificationBadge serviceId={node.id} title={node.name} stopPropagation />
                  )}
                </div>

                <h3 className="font-display font-bold text-base text-[#1B2540]">
                  {node.name}
                </h3>

                <div className="mt-2.5 text-sm text-[#4B5568] space-y-1">
                  <div>
                    <span className="font-semibold text-[#1B2540]">Resets:</span>{' '}
                    {node.resetVia.map(formatMechanism).join(' · ')}
                  </div>
                  {node.secondSecret && (
                    <div className="text-sm text-[#7A4B00] font-semibold">
                      Uses a separate UPI PIN or MPIN (barrier, not a guarantee)
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-2.5 border-t border-[#E6DFD5] flex items-center justify-between">
                <span className="text-sm font-semibold text-[#4B5568]">
                  {isSelected ? 'Included' : 'Not included'}
                </span>
                <div
                  className={`w-5 h-5 rounded-md flex items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-[#0F6E8C] text-white'
                      : 'border border-[#D3C9BC] bg-[#FAF7F2]'
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
