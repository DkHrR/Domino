import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AUTO_LOCK_MS,
  createEncryptedVault,
  deleteAllVaultData,
  encryptVaultPayload,
  formatVaultCheckOutcome,
  isEntryDueForCheck,
  loadEncryptedVaultRecord,
  PBKDF2_ITERATIONS,
  readVaultConsent,
  saveEncryptedVaultRecord,
  StorageLike,
  unlockEncryptedVault,
  VAULT_CONSENT_KEY,
  VAULT_RESULT_FOUND,
  VAULT_RESULT_NOT_FOUND,
  VAULT_STORAGE_KEY,
  VaultPayload,
  writeVaultConsent,
} from '../src/utils/passwordVault';
import { checkPasswordPwned, sha1HexUpper } from '../src/utils/pwnedPasswords';
import { MyPasswordsPage, HIBP_PASSWORDS_LINK } from '../src/components/MyPasswordsPage';

function makeMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    setItem(k: string, v: string) {
      store.set(k, v);
    },
    removeItem(k: string) {
      store.delete(k);
    },
  };
}

describe('My passwords encrypted local vault & Pwned Passwords check', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('encrypts with PBKDF2-SHA256 (600000 iterations), random salt, new IV on every save, and stores no plain passwords', async () => {
    const storage = makeMemoryStorage();
    const master = 'Correct-Horse-Master-99!';
    const entryPassword = 'UltraSecretEntryPassword#42';

    const payload: VaultPayload = {
      version: 1,
      schedule: 'daily',
      entries: [
        {
          id: 'e1',
          label: 'Primary Email',
          username: 'teacher@example.edu',
          password: entryPassword,
          createdAt: 1000,
          updatedAt: 1000,
          lastCheckedAt: null,
          checkStatus: 'unchecked',
        },
      ],
    };

    const { record: rec1, key, salt } = await createEncryptedVault(master, payload);
    saveEncryptedVaultRecord(rec1, storage);

    expect(rec1.kdf).toBe('PBKDF2-SHA256');
    expect(rec1.iterations).toBe(600000);
    expect(PBKDF2_ITERATIONS).toBe(600000);
    expect(rec1.saltB64.length).toBeGreaterThan(10);
    expect(rec1.ivB64.length).toBeGreaterThan(10);

    const rawStored = storage.getItem(VAULT_STORAGE_KEY) ?? '';
    expect(rawStored.length).toBeGreaterThan(20);
    expect(rawStored).not.toContain(master);
    expect(rawStored).not.toContain(entryPassword);
    expect(rawStored).not.toContain('teacher@example.edu');
    expect(rawStored).not.toContain('Primary Email');

    // Second save must generate a brand-new random IV even for identical payload
    const rec2 = await encryptVaultPayload(key, payload, salt);
    expect(rec2.ivB64).not.toBe(rec1.ivB64);

    // Distinct vault creation generates a distinct random salt
    const { record: otherSaltRec } = await createEncryptedVault(master, payload);
    expect(otherSaltRec.saltB64).not.toBe(rec1.saltB64);
  });

  it('fails to unlock with a wrong master password and succeeds with the correct one', async () => {
    const storage = makeMemoryStorage();
    const master = 'Right-Master-Key-2026!';
    const secretEntry = 'Entry-Pass-777!';

    const { record } = await createEncryptedVault(master, {
      version: 1,
      schedule: 'weekly',
      entries: [
        {
          id: 'e2',
          label: 'Bank App',
          username: 'user@bank.example',
          password: secretEntry,
          createdAt: 2000,
          updatedAt: 2000,
          lastCheckedAt: 2000,
          checkStatus: 'not-found',
        },
      ],
    });
    saveEncryptedVaultRecord(record, storage);
    const loaded = loadEncryptedVaultRecord(storage)!;
    expect(loaded).not.toBeNull();

    await expect(unlockEncryptedVault('Wrong-Master-Key!', loaded)).rejects.toThrow(
      /Wrong master password/i
    );

    const unlocked = await unlockEncryptedVault(master, loaded);
    expect(unlocked.payload.schedule).toBe('weekly');
    expect(unlocked.payload.entries).toHaveLength(1);
    expect(unlocked.payload.entries[0].password).toBe(secretEntry);

    writeVaultConsent(true, storage);
    expect(readVaultConsent(storage)).toBe(true);
    deleteAllVaultData(storage);
    expect(storage.getItem(VAULT_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(VAULT_CONSENT_KEY)).toBeNull();
  }, 15000);

  it('sends only 5 SHA-1 prefix characters with Add-Padding: true and ignores zero-count entries', async () => {
    const samplePassword = 'MyTestPassword!2026';
    const fullHash = await sha1HexUpper(samplePassword);
    const prefix = fullHash.slice(0, 5);
    const suffix = fullHash.slice(5);
    expect(prefix).toHaveLength(5);
    expect(fullHash).toHaveLength(40);

    const fetchMock = vi.fn(async () => ({
      ok: true,
      text: async () => `${suffix}:0\n00000000000000000000000000000000000:12`,
    }));
    vi.stubGlobal('fetch', fetchMock);

    const zeroResult = await checkPasswordPwned(samplePassword);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe(`https://api.pwnedpasswords.com/range/${prefix}`);
    expect(calledUrl).not.toContain(suffix);
    expect(calledUrl).not.toContain(samplePassword);
    expect((calledInit.headers as Record<string, string>)['Add-Padding']).toBe('true');

    // Count 0 must be ignored -> not-found
    expect(zeroResult.status).toBe('not-found');
    expect(formatVaultCheckOutcome('not-found')).toBe(VAULT_RESULT_NOT_FOUND);

    // Positive count -> found
    fetchMock.mockResolvedValueOnce({
      ok: true,
      text: async () => `${suffix}:5\n`,
    });
    const foundResult = await checkPasswordPwned(samplePassword);
    expect(foundResult.status).toBe('found');
    expect(formatVaultCheckOutcome('found')).toBe(VAULT_RESULT_FOUND);
  });

  it('calculates daily/weekly due checks and auto-lock timeout properly', () => {
    expect(AUTO_LOCK_MS).toBe(5 * 60 * 1000);
    const now = 10_000_000_000;
    const twelveHoursAgo = now - 12 * 60 * 60 * 1000;
    const twoDaysAgo = now - 48 * 60 * 60 * 1000;
    const eightDaysAgo = now - 8 * 24 * 60 * 60 * 1000;

    expect(isEntryDueForCheck({ lastCheckedAt: null }, 'weekly', now)).toBe(true);
    expect(isEntryDueForCheck({ lastCheckedAt: twelveHoursAgo }, 'daily', now)).toBe(false);
    expect(isEntryDueForCheck({ lastCheckedAt: twoDaysAgo }, 'daily', now)).toBe(true);
    expect(isEntryDueForCheck({ lastCheckedAt: twoDaysAgo }, 'weekly', now)).toBe(false);
    expect(isEntryDueForCheck({ lastCheckedAt: eightDaysAgo }, 'weekly', now)).toBe(true);
  });

  it('renders My passwords page off by default with explanation, unrecoverable warning, and HIBP credit link', () => {
    const html = renderToStaticMarkup(
      React.createElement(MyPasswordsPage, {
        isOfflineMode: true,
        onBackToSimulator: () => {},
      })
    );
    expect(html).toContain('data-passwords-state="off"');
    expect(html).toContain('Currently off');
    expect(html).toContain('600,000');
    expect(html).toContain('cannot be recovered');
    expect(html).toContain(HIBP_PASSWORDS_LINK);
    expect(html).toContain('Have I Been Pwned');
    expect(html).toContain('Add-Padding: true');
  });
});
