export const VAULT_STORAGE_KEY = 'domino_my_passwords_vault_v1';
export const VAULT_CONSENT_KEY = 'domino_my_passwords_consent_v1';
export const PBKDF2_ITERATIONS = 600_000;
export const AUTO_LOCK_MS = 5 * 60 * 1000;
export const DAILY_CHECK_MS = 24 * 60 * 60 * 1000;
export const WEEKLY_CHECK_MS = 7 * 24 * 60 * 60 * 1000;

export const VAULT_RESULT_FOUND = 'Found in known leaks. Change this password.';
export const VAULT_RESULT_NOT_FOUND =
  'Not found in known leaks. This does not mean your accounts are safe.';

export type CheckSchedule = 'daily' | 'weekly';

export type VaultEntryCheckStatus =
  | 'unchecked'
  | 'found'
  | 'not-found'
  | 'error';

export interface VaultPasswordEntry {
  id: string;
  label: string;
  username: string;
  password: string;
  createdAt: number;
  updatedAt: number;
  lastCheckedAt: number | null;
  checkStatus: VaultEntryCheckStatus;
}

export interface VaultPayload {
  version: 1;
  schedule: CheckSchedule;
  entries: VaultPasswordEntry[];
}

export interface EncryptedVaultRecord {
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is not available in this browser.');
  }
  return subtle;
}

export function generateRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/**
 * Derives a non-extractable AES-GCM-256 key from a master password using PBKDF2-SHA256 (600,000 iterations).
 */
export async function deriveVaultKey(
  masterPassword: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(masterPassword),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts the vault payload with AES-GCM using a fresh 12-byte random IV on every call.
 */
export async function encryptVaultPayload(
  key: CryptoKey,
  payload: VaultPayload,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS
): Promise<EncryptedVaultRecord> {
  const subtle = getSubtleCrypto();
  const iv = generateRandomBytes(12);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded
  );

  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

/**
 * Creates a brand-new encrypted vault with a random 16-byte salt and random 12-byte IV.
 */
export async function createEncryptedVault(
  masterPassword: string,
  payload: VaultPayload
): Promise<{ record: EncryptedVaultRecord; key: CryptoKey; salt: Uint8Array }> {
  const salt = generateRandomBytes(16);
  const key = await deriveVaultKey(masterPassword, salt, PBKDF2_ITERATIONS);
  const record = await encryptVaultPayload(key, payload, salt, PBKDF2_ITERATIONS);
  return { record, key, salt };
}

/**
 * Unlocks an encrypted vault record with the user's master password.
 * Throws if the master password is wrong or the stored data was tampered with.
 */
export async function unlockEncryptedVault(
  masterPassword: string,
  record: EncryptedVaultRecord
): Promise<{ payload: VaultPayload; key: CryptoKey; salt: Uint8Array }> {
  const subtle = getSubtleCrypto();
  const salt = base64ToBytes(record.saltB64);
  const iv = base64ToBytes(record.ivB64);
  const ciphertext = base64ToBytes(record.ciphertextB64);
  const iterations =
    typeof record.iterations === 'number' && record.iterations >= 100_000
      ? record.iterations
      : PBKDF2_ITERATIONS;

  const key = await deriveVaultKey(masterPassword, salt, iterations);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
  } catch {
    throw new Error('Wrong master password.');
  }

  const parsed = JSON.parse(new TextDecoder().decode(plainBuffer)) as VaultPayload;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.entries)) {
    throw new Error('Stored vault data is invalid.');
  }

  return {
    payload: {
      version: 1,
      schedule: parsed.schedule === 'weekly' ? 'weekly' : 'daily',
      entries: parsed.entries,
    },
    key,
    salt,
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function readVaultConsent(storage: StorageLike | null = getDefaultStorage()): boolean {
  if (!storage) return false;
  return storage.getItem(VAULT_CONSENT_KEY) === 'true';
}

export function writeVaultConsent(
  agreed: boolean,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  if (agreed) {
    storage.setItem(VAULT_CONSENT_KEY, 'true');
  } else {
    storage.removeItem(VAULT_CONSENT_KEY);
  }
}

export function loadEncryptedVaultRecord(
  storage: StorageLike | null = getDefaultStorage()
): EncryptedVaultRecord | null {
  if (!storage) return null;
  const raw = storage.getItem(VAULT_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as EncryptedVaultRecord;
    if (
      parsed &&
      parsed.version === 1 &&
      typeof parsed.saltB64 === 'string' &&
      typeof parsed.ivB64 === 'string' &&
      typeof parsed.ciphertextB64 === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveEncryptedVaultRecord(
  record: EncryptedVaultRecord,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  storage.setItem(VAULT_STORAGE_KEY, JSON.stringify(record));
}

export function deleteAllVaultData(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  storage.removeItem(VAULT_STORAGE_KEY);
  storage.removeItem(VAULT_CONSENT_KEY);
}

export function getScheduleIntervalMs(schedule: CheckSchedule): number {
  return schedule === 'weekly' ? WEEKLY_CHECK_MS : DAILY_CHECK_MS;
}

export function isEntryDueForCheck(
  entry: Pick<VaultPasswordEntry, 'lastCheckedAt'>,
  schedule: CheckSchedule,
  nowMs: number = Date.now()
): boolean {
  if (entry.lastCheckedAt === null) return true;
  return nowMs - entry.lastCheckedAt >= getScheduleIntervalMs(schedule);
}

export function formatVaultCheckOutcome(status: VaultEntryCheckStatus): string {
  switch (status) {
    case 'found':
      return VAULT_RESULT_FOUND;
    case 'not-found':
      return VAULT_RESULT_NOT_FOUND;
    case 'error':
      return 'Could not check right now. Try again later.';
    default:
      return 'Not checked yet.';
  }
}
