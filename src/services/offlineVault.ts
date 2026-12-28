import { HistoryItem, PrescriptionAnalysisResult } from '../types';

export const OFFLINE_DB_NAME = 'medlingo_offline_vault_v1';
export const OFFLINE_DB_VERSION = 1;
export const STORE_VAULTS = 'vault_meta';
export const STORE_RECORDS = 'offline_prescriptions';

/**
 * Conservative offline expiry policy: 14 days from last verified server sync.
 */
export const OFFLINE_EXPIRY_DAYS = 14;
export const OFFLINE_EXPIRY_MS = OFFLINE_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
export const OFFLINE_INACTIVITY_LOCK_MS = 5 * 60 * 1000; // 5 minutes

const PBKDF2_ITERATIONS = 210000;

export interface OfflineVaultMeta {
  uid: string;
  emailHash: string | null;
  displayName: string;
  saltB64: string;
  verifierIvB64: string;
  verifierCiphertextB64: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredOfflineRecordRow {
  recordKey: string; // `${uid}::${prescriptionId}`
  uid: string;
  prescriptionId: string;
  savedAt: string;
  lastSyncedAt: string;
  expiresAt: string;
  sourceVersion: number;
  verificationStatus: 'verified';
  isStale: boolean;
  staleReason: string | null;
  ivB64: string;
  ciphertextB64: string;
}

export interface DecryptedOfflinePayload {
  prescription: HistoryItem;
  translations: Record<string, PrescriptionAnalysisResult>;
}

export interface OfflinePrescriptionView {
  prescriptionId: string;
  uid: string;
  savedAt: string;
  lastSyncedAt: string;
  expiresAt: string;
  sourceVersion: number;
  isStale: boolean;
  staleReason: string | null;
  isExpired: boolean;
  payload: DecryptedOfflinePayload | null;
}

/**
 * Strictly in-memory unlocked AES-256-GCM non-extractable CryptoKey.
 * Never persisted to IndexedDB, localStorage, or sessionStorage.
 */
let unlockedMemorySession: {
  uid: string;
  displayName: string;
  key: CryptoKey;
  unlockedAt: number;
} | null = null;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function sha256Hex(value: string): Promise<string> {
  const enc = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveVaultKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const rawPass = new TextEncoder().encode(passphrase);
  const baseKey = await crypto.subtle.importKey('raw', rawPass, 'PBKDF2', false, ['deriveKey']);
  return await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable
    ['encrypt', 'decrypt']
  );
}

async function encryptJson(
  key: CryptoKey,
  data: unknown,
  aad: string
): Promise<{ ivB64: string; ciphertextB64: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const aadBytes = new TextEncoder().encode(aad);
  const cipherBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aadBytes),
    },
    key,
    toArrayBuffer(encoded)
  );
  return {
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

async function decryptJson<T>(
  key: CryptoKey,
  ivB64: string,
  ciphertextB64: string,
  aad: string
): Promise<T> {
  const iv = base64ToBytes(ivB64);
  const ciphertext = base64ToBytes(ciphertextB64);
  const aadBytes = new TextEncoder().encode(aad);
  const plainBuf = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aadBytes),
    },
    key,
    toArrayBuffer(ciphertext)
  );
  const decoded = new TextDecoder().decode(plainBuf);
  return JSON.parse(decoded) as T;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VAULTS)) {
        const store = db.createObjectStore(STORE_VAULTS, { keyPath: 'uid' });
        store.createIndex('emailHash', 'emailHash', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        const recStore = db.createObjectStore(STORE_RECORDS, { keyPath: 'recordKey' });
        recStore.createIndex('uid', 'uid', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline vault database.'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed.'));
  });
}

export const offlineVault = {
  isVaultUnlockedFor(uid: string): boolean {
    return Boolean(unlockedMemorySession && unlockedMemorySession.uid === uid);
  },

  getUnlockedSessionInfo(): { uid: string; displayName: string; unlockedAt: number } | null {
    if (!unlockedMemorySession) return null;
    return {
      uid: unlockedMemorySession.uid,
      displayName: unlockedMemorySession.displayName,
      unlockedAt: unlockedMemorySession.unlockedAt,
    };
  },

  lockVault(): void {
    unlockedMemorySession = null;
  },

  async hasVaultForUid(uid: string): Promise<boolean> {
    const db = await openVaultDb();
    try {
      const tx = db.transaction(STORE_VAULTS, 'readonly');
      const meta = await reqPromise(tx.objectStore(STORE_VAULTS).get(uid));
      return Boolean(meta);
    } finally {
      db.close();
    }
  },

  async getVaultCountSummary(): Promise<{ vaultCount: number }> {
    if (typeof indexedDB === 'undefined') return { vaultCount: 0 };
    const db = await openVaultDb();
    try {
      const tx = db.transaction(STORE_VAULTS, 'readonly');
      const count = await reqPromise(tx.objectStore(STORE_VAULTS).count());
      return { vaultCount: count };
    } finally {
      db.close();
    }
  },

  async initializeOrUnlockForUser(params: {
    uid: string;
    email?: string | null;
    displayName?: string | null;
    passphrase: string;
  }): Promise<void> {
    const { uid, email, displayName, passphrase } = params;
    if (!uid) throw new Error('Authenticated user identity required.');
    if (!passphrase || passphrase.length < 6) {
      throw new Error('Offline passphrase must be at least 6 characters.');
    }

    const db = await openVaultDb();
    try {
      const existing = (await reqPromise(
        db.transaction(STORE_VAULTS, 'readonly').objectStore(STORE_VAULTS).get(uid)
      )) as OfflineVaultMeta | undefined;

      if (existing) {
        const key = await deriveVaultKey(passphrase, base64ToBytes(existing.saltB64));
        try {
          const verified = await decryptJson<{ magic: string; uid: string }>(
            key,
            existing.verifierIvB64,
            existing.verifierCiphertextB64,
            uid
          );
          if (verified?.magic !== 'MEDLINGO_VAULT_V1' || verified?.uid !== uid) {
            throw new Error('Invalid offline passphrase.');
          }
        } catch {
          throw new Error('Incorrect offline passphrase.');
        }

        unlockedMemorySession = {
          uid,
          displayName: existing.displayName || displayName || 'User',
          key,
          unlockedAt: Date.now(),
        };
        return;
      }

      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await deriveVaultKey(passphrase, salt);
      const verifier = await encryptJson(key, { magic: 'MEDLINGO_VAULT_V1', uid }, uid);
      const emailHash = email ? await sha256Hex(email.trim().toLowerCase()) : null;
      const now = new Date().toISOString();

      const meta: OfflineVaultMeta = {
        uid,
        emailHash,
        displayName: (displayName || email?.split('@')[0] || 'Patient').slice(0, 80),
        saltB64: bytesToBase64(salt),
        verifierIvB64: verifier.ivB64,
        verifierCiphertextB64: verifier.ciphertextB64,
        createdAt: now,
        updatedAt: now,
      };

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_VAULTS, 'readwrite');
        tx.objectStore(STORE_VAULTS).put(meta);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Could not initialize offline vault.'));
      });

      unlockedMemorySession = {
        uid,
        displayName: meta.displayName,
        key,
        unlockedAt: Date.now(),
      };
    } finally {
      db.close();
    }
  },

  /**
   * Fail-closed offline unlock using account email (or uid) + user-controlled passphrase.
   * Does NOT establish any online Firebase session.
   */
  async unlockOfflineWithCredentials(params: {
    accountIdentifier: string;
    passphrase: string;
  }): Promise<{ uid: string; displayName: string }> {
    const cleanId = params.accountIdentifier.trim().toLowerCase();
    if (!cleanId || !params.passphrase) {
      throw new Error('Account email and offline passphrase are required.');
    }

    const db = await openVaultDb();
    try {
      const idHash = await sha256Hex(cleanId);
      const allMeta = (await reqPromise(
        db.transaction(STORE_VAULTS, 'readonly').objectStore(STORE_VAULTS).getAll()
      )) as OfflineVaultMeta[];

      const match = allMeta.find(
        (m) => m.emailHash === idHash || m.uid.toLowerCase() === cleanId
      );
      if (!match) {
        throw new Error('Invalid offline credentials or no saved offline vault for this account.');
      }

      const key = await deriveVaultKey(params.passphrase, base64ToBytes(match.saltB64));
      try {
        const verified = await decryptJson<{ magic: string; uid: string }>(
          key,
          match.verifierIvB64,
          match.verifierCiphertextB64,
          match.uid
        );
        if (verified?.magic !== 'MEDLINGO_VAULT_V1' || verified?.uid !== match.uid) {
          throw new Error('Invalid offline credentials.');
        }
      } catch {
        throw new Error('Invalid offline credentials or no saved offline vault for this account.');
      }

      unlockedMemorySession = {
        uid: match.uid,
        displayName: match.displayName,
        key,
        unlockedAt: Date.now(),
      };
      return { uid: match.uid, displayName: match.displayName };
    } finally {
      db.close();
    }
  },

  /**
   * Encrypt and save a verified prescription & its verified translations into IndexedDB
   */
  async saveVerifiedPrescription(params: {
    uid: string;
    record: HistoryItem;
    translations?: Record<string, PrescriptionAnalysisResult>;
  }): Promise<void> {
    const { uid, record, translations = {} } = params;
    if (!unlockedMemorySession || unlockedMemorySession.uid !== uid) {
      throw new Error('Offline vault is locked. Please unlock with your offline passphrase first.');
    }
    if (record.verificationStatus !== 'verified' || record.analysis?.isUncertain) {
      throw new Error('Only pharmacist-verified prescriptions without uncertainty flags can be saved offline.');
    }

    const sanitizedRecord: HistoryItem = {
      id: record.id,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      fileName: record.fileName,
      doctorName: record.doctorName,
      clinicOrHospital: record.clinicOrHospital,
      patientName: record.patientName,
      date: record.date,
      medicineCount: record.medicineCount,
      medicineNames: record.medicineNames,
      summary: record.summary,
      verificationStatus: 'verified',
      reviewedByName: record.reviewedByName || null,
      reviewedAt: record.reviewedAt || null,
      reviewNotes: record.reviewNotes || null,
      reviewedVersion: record.reviewedVersion ?? 0,
      hasPharmacistCorrections: Boolean(record.hasPharmacistCorrections),
      analysis: {
        ...(record.reviewedAnalysis || record.analysis),
        verificationStatus: 'verified',
      },
      originalAnalysis: undefined,
      reviewedAnalysis: undefined,
    };

    const payload: DecryptedOfflinePayload = {
      prescription: sanitizedRecord,
      translations,
    };

    const recordKey = `${uid}::${record.id}`;
    const aad = `${uid}::${record.id}`;
    const enc = await encryptJson(unlockedMemorySession.key, payload, aad);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + OFFLINE_EXPIRY_MS).toISOString();

    const row: StoredOfflineRecordRow = {
      recordKey,
      uid,
      prescriptionId: record.id,
      savedAt: nowIso,
      lastSyncedAt: nowIso,
      expiresAt: expiresIso,
      sourceVersion: record.reviewedVersion ?? 0,
      verificationStatus: 'verified',
      isStale: false,
      staleReason: null,
      ivB64: enc.ivB64,
      ciphertextB64: enc.ciphertextB64,
    };

    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        tx.objectStore(STORE_RECORDS).put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to persist encrypted offline prescription.'));
      });
    } finally {
      db.close();
    }
  },

  async listSavedMetaForUid(uid: string): Promise<Array<Omit<StoredOfflineRecordRow, 'ivB64' | 'ciphertextB64'> & { isExpired: boolean }>> {
    if (!uid) return [];
    const db = await openVaultDb();
    try {
      const idx = db.transaction(STORE_RECORDS, 'readonly').objectStore(STORE_RECORDS).index('uid');
      const rows = (await reqPromise(idx.getAll(uid))) as StoredOfflineRecordRow[];
      const now = Date.now();
      return rows
        .map(({ ivB64: _iv, ciphertextB64: _ct, ...rest }) => ({
          ...rest,
          isExpired: now > Date.parse(rest.expiresAt),
        }))
        .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
    } finally {
      db.close();
    }
  },

  async listDecryptedRecordsForUid(uid: string): Promise<OfflinePrescriptionView[]> {
    if (!unlockedMemorySession || unlockedMemorySession.uid !== uid) {
      throw new Error('Offline vault is locked.');
    }
    const db = await openVaultDb();
    try {
      const idx = db.transaction(STORE_RECORDS, 'readonly').objectStore(STORE_RECORDS).index('uid');
      const rows = (await reqPromise(idx.getAll(uid))) as StoredOfflineRecordRow[];
      const now = Date.now();

      const results: OfflinePrescriptionView[] = [];
      for (const r of rows) {
        const isExpired = now > Date.parse(r.expiresAt);
        if (isExpired) {
          // Enforce expiry fail-closed: do not surface expired medical instructions
          results.push({
            prescriptionId: r.prescriptionId,
            uid: r.uid,
            savedAt: r.savedAt,
            lastSyncedAt: r.lastSyncedAt,
            expiresAt: r.expiresAt,
            sourceVersion: r.sourceVersion,
            isStale: r.isStale,
            staleReason: r.staleReason,
            isExpired: true,
            payload: null,
          });
          continue;
        }

        const payload = await decryptJson<DecryptedOfflinePayload>(
          unlockedMemorySession.key,
          r.ivB64,
          r.ciphertextB64,
          `${uid}::${r.prescriptionId}`
        );

        results.push({
          prescriptionId: r.prescriptionId,
          uid: r.uid,
          savedAt: r.savedAt,
          lastSyncedAt: r.lastSyncedAt,
          expiresAt: r.expiresAt,
          sourceVersion: r.sourceVersion,
          isStale: r.isStale,
          staleReason: r.staleReason,
          isExpired: false,
          payload,
        });
      }
      return results.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
    } finally {
      db.close();
    }
  },

  async markRecordStale(uid: string, prescriptionId: string, reason: string): Promise<void> {
    const db = await openVaultDb();
    try {
      const key = `${uid}::${prescriptionId}`;
      const row = (await reqPromise(
        db.transaction(STORE_RECORDS, 'readonly').objectStore(STORE_RECORDS).get(key)
      )) as StoredOfflineRecordRow | undefined;
      if (!row) return;
      row.isStale = true;
      row.staleReason = reason;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        tx.objectStore(STORE_RECORDS).put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  },

  async refreshSyncTimestamps(uid: string, prescriptionId: string): Promise<void> {
    const db = await openVaultDb();
    try {
      const key = `${uid}::${prescriptionId}`;
      const row = (await reqPromise(
        db.transaction(STORE_RECORDS, 'readonly').objectStore(STORE_RECORDS).get(key)
      )) as StoredOfflineRecordRow | undefined;
      if (!row) return;
      const nowMs = Date.now();
      row.lastSyncedAt = new Date(nowMs).toISOString();
      row.expiresAt = new Date(nowMs + OFFLINE_EXPIRY_MS).toISOString();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        tx.objectStore(STORE_RECORDS).put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  },

  async deleteRecord(uid: string, prescriptionId: string): Promise<void> {
    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_RECORDS, 'readwrite');
        tx.objectStore(STORE_RECORDS).delete(`${uid}::${prescriptionId}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  },

  /**
   * Clear offline records and vault metadata strictly for a specific user (called on logout)
   */
  async clearUserOfflineData(uid: string): Promise<void> {
    if (unlockedMemorySession?.uid === uid) {
      unlockedMemorySession = null;
    }
    if (typeof indexedDB === 'undefined' || !uid) return;
    const db = await openVaultDb();
    try {
      const idx = db.transaction(STORE_RECORDS, 'readonly').objectStore(STORE_RECORDS).index('uid');
      const rows = (await reqPromise(idx.getAll(uid))) as StoredOfflineRecordRow[];
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_RECORDS, STORE_VAULTS], 'readwrite');
        const recStore = tx.objectStore(STORE_RECORDS);
        for (const r of rows) {
          recStore.delete(r.recordKey);
        }
        tx.objectStore(STORE_VAULTS).delete(uid);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  },

  async clearAllOfflineData(): Promise<void> {
    unlockedMemorySession = null;
    if (typeof indexedDB === 'undefined') return;
    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_RECORDS, STORE_VAULTS], 'readwrite');
        tx.objectStore(STORE_RECORDS).clear();
        tx.objectStore(STORE_VAULTS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  },
};
