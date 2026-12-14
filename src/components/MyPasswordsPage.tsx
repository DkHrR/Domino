import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  KeyRound,
  Lock,
  Unlock,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Clock,
  WifiOff,
  ArrowLeft,
} from 'lucide-react';
import { checkPasswordPwned } from '../utils/pwnedPasswords';
import {
  AUTO_LOCK_MS,
  CheckSchedule,
  createEncryptedVault,
  deleteAllVaultData,
  encryptVaultPayload,
  formatVaultCheckOutcome,
  isEntryDueForCheck,
  loadEncryptedVaultRecord,
  PBKDF2_ITERATIONS,
  readVaultConsent,
  saveEncryptedVaultRecord,
  unlockEncryptedVault,
  VaultPasswordEntry,
  VaultPayload,
  writeVaultConsent,
} from '../utils/passwordVault';

interface MyPasswordsPageProps {
  isOfflineMode: boolean;
  onBackToSimulator: () => void;
}

export const HIBP_PASSWORDS_LINK = 'https://haveibeenpwned.com/Passwords';

export const MyPasswordsPage: React.FC<MyPasswordsPageProps> = ({
  isOfflineMode,
  onBackToSimulator,
}) => {
  const [hasConsent, setHasConsent] = useState<boolean>(() => {
    const existing = loadEncryptedVaultRecord();
    return Boolean(existing) || readVaultConsent();
  });
  const [vaultExists, setVaultExists] = useState<boolean>(() =>
    Boolean(loadEncryptedVaultRecord())
  );
  const [consentChecked, setConsentChecked] = useState(false);

  // Create master password form state (never persisted)
  const [newMaster, setNewMaster] = useState('');
  const [confirmMaster, setConfirmMaster] = useState('');
  const [showNewMaster, setShowNewMaster] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  // Unlock form state
  const [unlockInput, setUnlockInput] = useState('');
  const [showUnlockInput, setShowUnlockInput] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  // Unlocked session state (key + plaintext entries exist ONLY in memory while unlocked)
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [entries, setEntries] = useState<VaultPasswordEntry[]>([]);
  const [schedule, setSchedule] = useState<CheckSchedule>('weekly');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());

  // Add / Edit entry form
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [entryLabel, setEntryLabel] = useState('');
  const [entryUsername, setEntryUsername] = useState('');
  const [entryPassword, setEntryPassword] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Leak check & delete-all state
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [checkingEntryIds, setCheckingEntryIds] = useState<Set<string>>(new Set());
  const [checkBanner, setCheckBanner] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  // Cryptographic session refs (non-extractable CryptoKey + salt)
  const cryptoKeyRef = useRef<CryptoKey | null>(null);
  const saltRef = useRef<Uint8Array | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const checkAbortRef = useRef<AbortController | null>(null);
  const isUnlockedRef = useRef(isUnlocked);
  const scheduleRef = useRef(schedule);
  const entriesRef = useRef(entries);

  isUnlockedRef.current = isUnlocked;
  scheduleRef.current = schedule;
  entriesRef.current = entries;

  const consentCheckboxId = useId();
  const createMasterId = useId();
  const confirmMasterId = useId();
  const unlockMasterId = useId();
  const entryLabelId = useId();
  const entryUsernameId = useId();
  const entryPasswordId = useId();

  const clearInMemorySecrets = useCallback(() => {
    checkAbortRef.current?.abort();
    checkAbortRef.current = null;
    cryptoKeyRef.current = null;
    saltRef.current = null;
    isUnlockedRef.current = false;
    entriesRef.current = [];
    setIsUnlocked(false);
    setEntries([]);
    setRevealedIds(new Set());
    setIsFormOpen(false);
    setEditingId(null);
    setEntryLabel('');
    setEntryUsername('');
    setEntryPassword('');
    setShowFormPassword(false);
    setFormError(null);
    setUnlockInput('');
    setShowUnlockInput(false);
    setIsCheckingAll(false);
    setCheckingEntryIds(new Set());
  }, []);

  const lockVault = useCallback(
    (reason?: 'timeout' | 'manual') => {
      clearInMemorySecrets();
      if (reason === 'timeout') {
        setLockNotice('Locked after 5 minutes without activity. Enter your master password to unlock.');
      } else {
        setLockNotice(null);
      }
    },
    [clearInMemorySecrets]
  );

  // Persist encrypted payload with a new random IV on every save
  const persistPayload = useCallback(
    async (nextEntries: VaultPasswordEntry[], nextSchedule: CheckSchedule) => {
      const key = cryptoKeyRef.current;
      const salt = saltRef.current;
      if (!key || !salt) return;
      const payload: VaultPayload = {
        version: 1,
        schedule: nextSchedule,
        entries: nextEntries,
      };
      const record = await encryptVaultPayload(key, payload, salt, PBKDF2_ITERATIONS);
      saveEncryptedVaultRecord(record);
    },
    []
  );

  // 5-minute auto-lock while unlocked
  useEffect(() => {
    if (!isUnlocked) return;
    lastActivityRef.current = Date.now();

    const recordActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const events: Array<keyof WindowEventMap> = [
      'mousedown',
      'keydown',
      'touchstart',
      'input',
      'click',
    ];
    for (const ev of events) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }

    const timer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= AUTO_LOCK_MS) {
        lockVault('timeout');
      }
    }, 15_000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, recordActivity);
      }
      window.clearInterval(timer);
    };
  }, [isUnlocked, lockVault]);

  // Clear in-memory keys/passwords if user leaves the My passwords page
  useEffect(() => {
    return () => {
      checkAbortRef.current?.abort();
      cryptoKeyRef.current = null;
      saltRef.current = null;
    };
  }, []);

  const runChecksForEntries = useCallback(
    async (targetEntries: VaultPasswordEntry[], dueOnly: boolean) => {
      if (!isUnlockedRef.current) return;
      if (isOfflineMode) {
        setCheckBanner('Offline mode is on. Leak checks are paused and no external requests are made.');
        return;
      }

      const candidates = dueOnly
        ? targetEntries.filter((e) => isEntryDueForCheck(e, scheduleRef.current))
        : targetEntries;

      if (candidates.length === 0) return;

      checkAbortRef.current?.abort();
      const controller = new AbortController();
      checkAbortRef.current = controller;

      setIsCheckingAll(true);
      setCheckBanner(null);
      setCheckingEntryIds(new Set(candidates.map((c) => c.id)));

      const resultsMap = new Map<string, { status: VaultPasswordEntry['checkStatus']; checkedAt: number }>();

      for (const item of candidates) {
        if (controller.signal.aborted || !isUnlockedRef.current) break;
        const outcome = await checkPasswordPwned(item.password, controller.signal);
        if (controller.signal.aborted || !isUnlockedRef.current) break;
        resultsMap.set(item.id, {
          status:
            outcome.status === 'found'
              ? 'found'
              : outcome.status === 'not-found'
              ? 'not-found'
              : 'error',
          checkedAt: Date.now(),
        });
      }

      if (controller.signal.aborted || !isUnlockedRef.current) {
        setIsCheckingAll(false);
        setCheckingEntryIds(new Set());
        return;
      }

      const updated = entriesRef.current.map((entry) => {
        const res = resultsMap.get(entry.id);
        if (!res) return entry;
        return {
          ...entry,
          checkStatus: res.status,
          lastCheckedAt: res.checkedAt,
        };
      });

      setEntries(updated);
      await persistPayload(updated, scheduleRef.current);
      setIsCheckingAll(false);
      setCheckingEntryIds(new Set());

      const hadError = Array.from(resultsMap.values()).some((r) => r.status === 'error');
      if (hadError) {
        setCheckBanner('Some entries could not be checked right now. Please try again when online.');
      }
    },
    [isOfflineMode, persistPayload]
  );

  // Periodic scheduled check while app is open and unlocked
  useEffect(() => {
    if (!isUnlocked || isOfflineMode) return;
    const dueTimer = window.setInterval(() => {
      if (
        isUnlockedRef.current &&
        !isOfflineMode &&
        entriesRef.current.some((e) => isEntryDueForCheck(e, scheduleRef.current))
      ) {
        void runChecksForEntries(entriesRef.current, true);
      }
    }, 60_000);
    return () => window.clearInterval(dueTimer);
  }, [isUnlocked, isOfflineMode, runChecksForEntries]);

  const handleAgreeConsent = () => {
    if (!consentChecked) return;
    writeVaultConsent(true);
    setHasConsent(true);
    setLockNotice(null);
  };

  const handleCreateVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    if (newMaster.length < 8) {
      setSetupError('Please use at least 8 characters for your master password.');
      return;
    }
    if (newMaster !== confirmMaster) {
      setSetupError('The two passwords do not match.');
      return;
    }

    setIsWorking(true);
    try {
      const initialPayload: VaultPayload = {
        version: 1,
        schedule: 'weekly',
        entries: [],
      };
      const { record, key, salt } = await createEncryptedVault(newMaster, initialPayload);
      saveEncryptedVaultRecord(record);
      cryptoKeyRef.current = key;
      saltRef.current = salt;
      setNewMaster('');
      setConfirmMaster('');
      setVaultExists(true);
      setEntries([]);
      setSchedule('weekly');
      setIsUnlocked(true);
      lastActivityRef.current = Date.now();
    } catch {
      setSetupError('Could not set up encryption in this browser.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    const record = loadEncryptedVaultRecord();
    if (!record) {
      setVaultExists(false);
      return;
    }
    if (unlockInput.length === 0) {
      setUnlockError('Enter your master password.');
      return;
    }

    setIsWorking(true);
    try {
      const { payload, key, salt } = await unlockEncryptedVault(unlockInput, record);
      cryptoKeyRef.current = key;
      saltRef.current = salt;
      setUnlockInput('');
      setShowUnlockInput(false);
      setLockNotice(null);
      setEntries(payload.entries);
      setSchedule(payload.schedule);
      setIsUnlocked(true);
      isUnlockedRef.current = true;
      scheduleRef.current = payload.schedule;
      entriesRef.current = payload.entries;
      lastActivityRef.current = Date.now();

      if (
        !isOfflineMode &&
        payload.entries.some((item) => isEntryDueForCheck(item, payload.schedule))
      ) {
        void runChecksForEntries(payload.entries, true);
      }
    } catch {
      setUnlockError('Wrong master password.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedLabel = entryLabel.trim();
    if (!trimmedLabel) {
      setFormError('Enter an account or app name.');
      return;
    }
    if (entryPassword.length === 0) {
      setFormError('Enter a password to store.');
      return;
    }

    const now = Date.now();
    let nextEntries: VaultPasswordEntry[];

    if (editingId) {
      nextEntries = entries.map((item) => {
        if (item.id !== editingId) return item;
        const passwordChanged = item.password !== entryPassword;
        return {
          ...item,
          label: trimmedLabel,
          username: entryUsername.trim(),
          password: entryPassword,
          updatedAt: now,
          checkStatus: passwordChanged ? 'unchecked' : item.checkStatus,
          lastCheckedAt: passwordChanged ? null : item.lastCheckedAt,
        };
      });
    } else {
      const created: VaultPasswordEntry = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `pw_${now}_${Math.random().toString(36).slice(2, 8)}`,
        label: trimmedLabel,
        username: entryUsername.trim(),
        password: entryPassword,
        createdAt: now,
        updatedAt: now,
        lastCheckedAt: null,
        checkStatus: 'unchecked',
      };
      nextEntries = [created, ...entries];
    }

    setEntries(nextEntries);
    await persistPayload(nextEntries, schedule);

    setIsFormOpen(false);
    setEditingId(null);
    setEntryLabel('');
    setEntryUsername('');
    setEntryPassword('');
    setShowFormPassword(false);
  };

  const handleStartEdit = (entry: VaultPasswordEntry) => {
    setEditingId(entry.id);
    setEntryLabel(entry.label);
    setEntryUsername(entry.username);
    setEntryPassword(entry.password);
    setShowFormPassword(false);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleDeleteEntry = async (id: string) => {
    const nextEntries = entries.filter((item) => item.id !== id);
    setEntries(nextEntries);
    setRevealedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (editingId === id) {
      setIsFormOpen(false);
      setEditingId(null);
      setEntryLabel('');
      setEntryUsername('');
      setEntryPassword('');
    }
    await persistPayload(nextEntries, schedule);
  };

  const handleChangeSchedule = async (nextSchedule: CheckSchedule) => {
    setSchedule(nextSchedule);
    await persistPayload(entries, nextSchedule);
  };

  const handleToggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleDeleteEverything = () => {
    clearInMemorySecrets();
    deleteAllVaultData();
    setVaultExists(false);
    setHasConsent(false);
    setConsentChecked(false);
    setConfirmDeleteAll(false);
    setNewMaster('');
    setConfirmMaster('');
    setSetupError(null);
    setUnlockError(null);
    setLockNotice(null);
    setCheckBanner(null);
  };

  return (
    <section
      data-my-passwords-page="true"
      aria-label="My passwords"
      className="max-w-4xl mx-auto py-3 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#E8F4F8] border border-[#A8D4E2] flex items-center justify-center text-[#0F6E8C] shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1B2540]">
              My passwords
            </h2>
            <p className="text-sm text-[#4B5568]">
              Encrypted on this device only. Master password is never stored or sent.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToSimulator}
          className="coach-btn inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#D3C9BC] bg-white hover:border-[#0F6E8C] text-[#1B2540] text-sm font-semibold cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to Simulator</span>
        </button>
      </div>

      {/* STATE 1: Feature OFF until user reads explanation and agrees */}
      {!hasConsent && (
        <div data-passwords-state="off" className="coach-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF7F2] border border-[#D3C9BC] text-sm font-bold text-[#4B5568]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Currently off</span>
            </span>
          </div>

          <div className="space-y-2 text-sm text-[#1B2540] leading-relaxed">
            <p>
              <strong>How My passwords works:</strong> your entries are encrypted in this browser with Web Crypto{' '}
              <strong>AES-GCM</strong> using a key derived from your master password (
              <strong>PBKDF2-SHA256</strong>, <span className="font-numeric">600,000</span> iterations, a random salt, and a new random IV on every save).
            </p>
            <p>
              Everything is stored only on this device. Your master password and unencrypted passwords are never saved to disk or sent anywhere.
            </p>
            <p>
              When you check for leaks, your browser hashes each password with <strong>SHA-1</strong> and sends only the first{' '}
              <strong className="font-numeric">5</strong> hash characters to Have I Been Pwned (with{' '}
              <code>Add-Padding: true</code>) and compares results locally. No API key is needed.
            </p>
          </div>

          <div className="rounded-xl border border-[#EDC678] bg-[#FEF6E6] p-3.5 flex items-start gap-2.5 text-sm text-[#7A4B00]">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <p className="font-semibold leading-snug">
              Important warning: If you forget your master password, your saved entries cannot be recovered.
            </p>
          </div>

          <label
            htmlFor={consentCheckboxId}
            className="flex items-start gap-2.5 text-sm text-[#1B2540] cursor-pointer select-none"
          >
            <input
              id={consentCheckboxId}
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#0F6E8C] cursor-pointer shrink-0"
            />
            <span className="font-semibold">
              I have read this explanation, understand that entries stay only on this device, and know that forgotten master passwords cannot be recovered.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-passwords-agree-btn="true"
              disabled={!consentChecked}
              onClick={handleAgreeConsent}
              className="coach-btn px-4 py-2 text-sm font-bold bg-[#0F6E8C] hover:bg-[#0B566E] text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              Turn on My passwords
            </button>
          </div>
        </div>
      )}

      {/* STATE 2: Agreed, create master password */}
      {hasConsent && !vaultExists && (
        <form
          data-passwords-state="create"
          onSubmit={handleCreateVault}
          className="coach-card p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="font-display text-lg font-bold text-[#1B2540] flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#0F6E8C] shrink-0" />
              <span>Create a master password</span>
            </h3>
            <button
              type="button"
              onClick={handleDeleteEverything}
              className="text-sm font-semibold text-[#4B5568] hover:text-[#1B2540] underline cursor-pointer"
            >
              Turn off
            </button>
          </div>

          <div className="rounded-xl border border-[#EDC678] bg-[#FEF6E6] p-3.5 flex items-start gap-2.5 text-sm text-[#7A4B00]">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <p className="font-semibold leading-snug">
              We never store or send your master password. If you forget it, saved entries cannot be recovered.
            </p>
          </div>

          <div className="space-y-3 max-w-md">
            <div className="space-y-1">
              <label htmlFor={createMasterId} className="block text-sm font-bold text-[#1B2540]">
                Master password (at least 8 characters)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={createMasterId}
                  type={showNewMaster ? 'text' : 'password'}
                  value={newMaster}
                  onChange={(e) => setNewMaster(e.target.value)}
                  autoComplete="new-password"
                  className="w-full px-3 py-2 rounded-xl border border-[#D3C9BC] bg-white text-sm text-[#1B2540]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewMaster((v) => !v)}
                  className="coach-btn px-3 py-2 border border-[#D3C9BC] bg-[#FAF7F2] text-sm font-semibold text-[#1B2540] cursor-pointer shrink-0"
                  aria-label={showNewMaster ? 'Hide master password' : 'Show master password'}
                >
                  {showNewMaster ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor={confirmMasterId} className="block text-sm font-bold text-[#1B2540]">
                Confirm master password
              </label>
              <input
                id={confirmMasterId}
                type={showNewMaster ? 'text' : 'password'}
                value={confirmMaster}
                onChange={(e) => setConfirmMaster(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3 py-2 rounded-xl border border-[#D3C9BC] bg-white text-sm text-[#1B2540]"
              />
            </div>

            {setupError && (
              <p role="alert" className="text-sm font-bold text-[#9E2118]">
                {setupError}
              </p>
            )}

            <button
              type="submit"
              disabled={isWorking}
              className="coach-btn px-4 py-2 text-sm font-bold bg-[#0F6E8C] hover:bg-[#0B566E] text-white disabled:opacity-50 cursor-pointer"
            >
              {isWorking ? 'Creating encrypted vault…' : 'Create encrypted vault'}
            </button>
          </div>
        </form>
      )}

      {/* STATE 3: Vault exists, currently locked */}
      {hasConsent && vaultExists && !isUnlocked && (
        <div data-passwords-state="locked" className="coach-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-[#0F6E8C] shrink-0" />
            <h3 className="font-display text-lg font-bold text-[#1B2540]">
              Unlock My passwords
            </h3>
          </div>

          {lockNotice && (
            <p className="rounded-xl border border-[#EDC678] bg-[#FEF6E6] px-3.5 py-2.5 text-sm font-semibold text-[#7A4B00]">
              {lockNotice}
            </p>
          )}

          <p className="text-sm text-[#4B5568]">
            Enter your master password to decrypt your entries on this device. Your master password is never stored or sent.
          </p>

          <form onSubmit={handleUnlockVault} className="space-y-3 max-w-md">
            <div className="space-y-1">
              <label htmlFor={unlockMasterId} className="block text-sm font-bold text-[#1B2540]">
                Master password
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={unlockMasterId}
                  type={showUnlockInput ? 'text' : 'password'}
                  value={unlockInput}
                  onChange={(e) => setUnlockInput(e.target.value)}
                  autoComplete="current-password"
                  className="w-full px-3 py-2 rounded-xl border border-[#D3C9BC] bg-white text-sm text-[#1B2540]"
                />
                <button
                  type="button"
                  onClick={() => setShowUnlockInput((v) => !v)}
                  className="coach-btn px-3 py-2 border border-[#D3C9BC] bg-[#FAF7F2] text-sm font-semibold text-[#1B2540] cursor-pointer shrink-0"
                  aria-label={showUnlockInput ? 'Hide master password' : 'Show master password'}
                >
                  {showUnlockInput ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {unlockError && (
              <p role="alert" className="text-sm font-bold text-[#9E2118]">
                {unlockError}
              </p>
            )}

            <button
              type="submit"
              disabled={isWorking}
              className="coach-btn px-4 py-2 text-sm font-bold bg-[#0F6E8C] hover:bg-[#0B566E] text-white disabled:opacity-50 cursor-pointer"
            >
              {isWorking ? 'Unlocking…' : 'Unlock'}
            </button>
          </form>

          <div className="pt-3 border-t border-[#E6DFD5]">
            {!confirmDeleteAll ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(true)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#9E2118] hover:underline cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Delete everything</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold text-[#9E2118]">
                  Forgot master password or want to erase this vault? This removes all stored entries from this device.
                </span>
                <button
                  type="button"
                  onClick={handleDeleteEverything}
                  className="coach-btn px-3 py-1.5 bg-[#9E2118] text-white font-bold cursor-pointer"
                >
                  Yes, delete everything
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(false)}
                  className="coach-btn px-3 py-1.5 border border-[#D3C9BC] bg-white text-[#1B2540] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STATE 4: Unlocked Vault */}
      {hasConsent && vaultExists && isUnlocked && (
        <div data-passwords-state="unlocked" className="space-y-4">
          {/* Status & Schedule Bar */}
          <div className="coach-card p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EAF7F0] border border-[#9CD9BA] text-[#14633E] text-sm font-bold">
                  <Unlock className="w-3.5 h-3.5 shrink-0" />
                  <span>Unlocked on this device</span>
                </span>
                <span className="inline-flex items-center gap-1 text-sm text-[#4B5568] font-semibold">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Auto-locks after 5 minutes</span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => lockVault('manual')}
                className="coach-btn inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#D3C9BC] bg-[#FAF7F2] hover:border-[#0F6E8C] text-sm font-bold text-[#1B2540] cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Lock now</span>
              </button>
            </div>

            <div className="pt-3 border-t border-[#E6DFD5] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-bold text-[#1B2540]">Check schedule:</span>
                <div className="inline-flex rounded-xl border border-[#E6DFD5] p-0.5 bg-[#FAF7F2]">
                  {(['daily', 'weekly'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => void handleChangeSchedule(opt)}
                      aria-pressed={schedule === opt}
                      className={`px-3 py-1 rounded-lg text-sm cursor-pointer transition-colors ${
                        schedule === opt
                          ? 'bg-[#0F6E8C] text-white font-bold shadow-xs'
                          : 'text-[#1B2540] hover:bg-white font-semibold'
                      }`}
                    >
                      {opt === 'daily' ? 'Daily' : 'Weekly'}
                    </button>
                  ))}
                </div>
                <span className="text-sm text-[#4B5568]">
                  Due checks run only while the app is open and unlocked.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-check-now-btn="true"
                  disabled={isCheckingAll || entries.length === 0 || isOfflineMode}
                  onClick={() => void runChecksForEntries(entries, false)}
                  className="coach-btn inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F6E8C] hover:bg-[#0B566E] text-white text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${isCheckingAll ? 'animate-spin' : ''}`} />
                  <span>{isCheckingAll ? 'Checking…' : 'Check now'}</span>
                </button>
                <button
                  type="button"
                  data-add-password-btn="true"
                  onClick={() => {
                    setEditingId(null);
                    setEntryLabel('');
                    setEntryUsername('');
                    setEntryPassword('');
                    setShowFormPassword(false);
                    setFormError(null);
                    setIsFormOpen(true);
                  }}
                  className="coach-btn inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#A8D4E2] bg-[#E8F4F8] hover:bg-[#D8ECF3] text-[#0F6E8C] text-sm font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Add password</span>
                </button>
              </div>
            </div>

            {isOfflineMode && (
              <div
                data-passwords-offline-notice="true"
                className="rounded-xl border border-[#EDC678] bg-[#FEF6E6] px-3.5 py-2.5 flex items-center gap-2 text-sm font-semibold text-[#7A4B00]"
              >
                <WifiOff className="w-4 h-4 shrink-0" />
                <span>Offline mode is on. Leak checks are paused and no external requests are made.</span>
              </div>
            )}

            {checkBanner && (
              <p className="rounded-xl border border-[#EDC678] bg-[#FEF6E6] px-3.5 py-2 text-sm font-semibold text-[#7A4B00]">
                {checkBanner}
              </p>
            )}
          </div>

          {/* Add / Edit Form */}
          {isFormOpen && (
            <form
              onSubmit={handleSaveEntry}
              className="coach-card p-4 sm:p-5 space-y-3 border-[#A8D4E2]"
            >
              <h3 className="font-display text-base font-bold text-[#1B2540]">
                {editingId ? 'Edit saved password' : 'Add a password to check'}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor={entryLabelId} className="block text-sm font-bold text-[#1B2540]">
                    Account or app name
                  </label>
                  <input
                    id={entryLabelId}
                    type="text"
                    value={entryLabel}
                    onChange={(e) => setEntryLabel(e.target.value)}
                    placeholder="e.g. Main email"
                    className="w-full px-3 py-2 rounded-xl border border-[#D3C9BC] bg-white text-sm text-[#1B2540]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor={entryUsernameId} className="block text-sm font-bold text-[#1B2540]">
                    Email or username (optional)
                  </label>
                  <input
                    id={entryUsernameId}
                    type="text"
                    value={entryUsername}
                    onChange={(e) => setEntryUsername(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3 py-2 rounded-xl border border-[#D3C9BC] bg-white text-sm text-[#1B2540]"
                  />
                </div>
              </div>

              <div className="space-y-1 max-w-md">
                <label htmlFor={entryPasswordId} className="block text-sm font-bold text-[#1B2540]">
                  Password
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={entryPasswordId}
                    type={showFormPassword ? 'text' : 'password'}
                    value={entryPassword}
                    onChange={(e) => setEntryPassword(e.target.value)}
                    autoComplete="off"
                    className="w-full px-3 py-2 rounded-xl border border-[#D3C9BC] bg-white text-sm text-[#1B2540]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFormPassword((v) => !v)}
                    className="coach-btn px-3 py-2 border border-[#D3C9BC] bg-[#FAF7F2] text-sm font-semibold text-[#1B2540] cursor-pointer shrink-0"
                    aria-label={showFormPassword ? 'Hide password' : 'Show password'}
                  >
                    {showFormPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-sm font-bold text-[#9E2118]">
                  {formError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="coach-btn px-4 py-2 bg-[#0F6E8C] hover:bg-[#0B566E] text-white text-sm font-bold cursor-pointer"
                >
                  Save entry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingId(null);
                    setFormError(null);
                  }}
                  className="coach-btn px-3.5 py-2 border border-[#D3C9BC] bg-white text-[#1B2540] text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Entries List */}
          {entries.length === 0 ? (
            <div className="coach-card p-6 text-center space-y-2 text-sm text-[#4B5568]">
              <p className="font-semibold text-[#1B2540]">
                No passwords added yet.
              </p>
              <p>
                Click &ldquo;Add password&rdquo; above to store an entry encrypted on this device and check whether it appears in known leaks.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {entries.map((entry) => {
                const isRevealed = revealedIds.has(entry.id);
                const isCheckingThis = checkingEntryIds.has(entry.id);
                const outcomeText = isCheckingThis
                  ? 'Checking…'
                  : formatVaultCheckOutcome(entry.checkStatus);

                return (
                  <div
                    key={entry.id}
                    data-password-entry={entry.id}
                    className="coach-card p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-display text-base font-bold text-[#1B2540]">
                          {entry.label}
                        </h4>
                        {entry.username && (
                          <p className="text-sm text-[#4B5568]">{entry.username}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleReveal(entry.id)}
                          aria-label={
                            isRevealed
                              ? `Hide password for ${entry.label}`
                              : `Show password for ${entry.label}`
                          }
                          className="coach-btn inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#D3C9BC] bg-[#FAF7F2] hover:border-[#0F6E8C] text-sm font-semibold text-[#1B2540] cursor-pointer"
                        >
                          {isRevealed ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5 shrink-0" />
                              <span>Hide</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span>Show</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(entry)}
                          aria-label={`Edit ${entry.label}`}
                          className="coach-btn inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#D3C9BC] bg-white hover:border-[#0F6E8C] text-sm font-semibold text-[#1B2540] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 shrink-0" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteEntry(entry.id)}
                          aria-label={`Delete ${entry.label}`}
                          className="coach-btn inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#F2B5AE] bg-[#FEF0EE] hover:bg-[#FDE2DF] text-sm font-semibold text-[#9E2118] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    <div className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E6DFD5] text-sm text-[#1B2540] font-semibold break-all">
                      {isRevealed ? entry.password : '••••••••••••'}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span
                        data-entry-check-status={entry.checkStatus}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${
                          entry.checkStatus === 'found'
                            ? 'bg-[#FEF0EE] border-[#F2B5AE] text-[#9E2118]'
                            : entry.checkStatus === 'not-found'
                            ? 'bg-[#EAF7F0] border-[#9CD9BA] text-[#14633E]'
                            : 'bg-[#FAF7F2] border-[#E6DFD5] text-[#4B5568]'
                        }`}
                      >
                        {entry.checkStatus === 'found' ? (
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                        ) : entry.checkStatus === 'not-found' ? (
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                        ) : (
                          <KeyRound className="w-4 h-4 shrink-0" />
                        )}
                        <span>{outcomeText}</span>
                      </span>

                      {entry.lastCheckedAt && (
                        <span className="text-sm text-[#4B5568]">
                          Last checked: {new Date(entry.lastCheckedAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Delete Everything Control */}
          <div className="coach-card p-4 border-[#F2B5AE] bg-[#FFF8F7] flex flex-wrap items-center justify-between gap-3">
            {!confirmDeleteAll ? (
              <>
                <p className="text-sm text-[#4B5568]">
                  Remove all encrypted entries and turn off My passwords on this device.
                </p>
                <button
                  type="button"
                  data-delete-everything-btn="true"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="coach-btn inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#F2B5AE] bg-[#FEF0EE] hover:bg-[#FDE2DF] text-sm font-bold text-[#9E2118] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Delete everything</span>
                </button>
              </>
            ) : (
              <div className="w-full flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-bold text-[#9E2118]">
                  Erase all entries and delete the encrypted vault from this device?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-confirm-delete-everything="true"
                    onClick={handleDeleteEverything}
                    className="coach-btn px-3.5 py-1.5 bg-[#9E2118] text-white font-bold cursor-pointer"
                  >
                    Yes, delete everything
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(false)}
                    className="coach-btn px-3.5 py-1.5 border border-[#D3C9BC] bg-white text-[#1B2540] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Attribution Footer */}
      <div className="coach-card px-4 py-3 text-sm text-[#4B5568] flex flex-wrap items-center justify-between gap-2">
        <span>
          Leak checks send only the first 5 SHA-1 characters locally to{' '}
          <a
            href={HIBP_PASSWORDS_LINK}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-bold text-[#0F6E8C] underline underline-offset-2 hover:text-[#0B566E]"
          >
            <span>Have I Been Pwned</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>{' '}
          (with <code>Add-Padding: true</code>, zero-count entries ignored, no API key).
        </span>
      </div>
    </section>
  );
};
