import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { CryptoService, cryptoService as defaultCrypto } from '../services/cryptoService.js';

export interface MigrationSummary {
  totalRead: number;
  quarantinedCount: number;
  skippedAlreadyMigrated: number;
  sourceExists: boolean;
}

/**
 * Repeatable, non-destructive migration of legacy server/data/history.json.
 * - Never deletes or modifies the original history.json file.
 * - Quarantines legacy/guest records with unverified ownership so they are
 *   never auto-assigned to newly registered users or exposed publicly.
 */
export function migrateLegacyHistory(
  db: Database.Database,
  options?: {
    historyJsonPath?: string;
    crypto?: CryptoService;
  }
): MigrationSummary {
  const crypto = options?.crypto || defaultCrypto;
  const jsonPath =
    options?.historyJsonPath ||
    path.resolve(process.cwd(), 'server/data/history.json');

  if (!fs.existsSync(jsonPath)) {
    return {
      totalRead: 0,
      quarantinedCount: 0,
      skippedAlreadyMigrated: 0,
      sourceExists: false,
    };
  }

  const rawText = fs.readFileSync(jsonPath, 'utf8');
  let items: any[] = [];
  try {
    const parsed = JSON.parse(rawText);
    items = Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[LegacyMigration] Invalid history.json format; skipping migration:', err);
    return {
      totalRead: 0,
      quarantinedCount: 0,
      skippedAlreadyMigrated: 0,
      sourceExists: true,
    };
  }

  const checkQuarantine = db.prepare(
    'SELECT 1 FROM legacy_quarantine_prescriptions WHERE id = ?'
  );
  const checkPrescriptions = db.prepare(
    'SELECT 1 FROM prescriptions WHERE id = ?'
  );
  const insertQuarantine = db.prepare(`
    INSERT OR IGNORE INTO legacy_quarantine_prescriptions
      (id, legacy_user_id, file_name, quarantine_reason, encrypted_payload, migrated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertAudit = db.prepare(`
    INSERT INTO audit_logs
      (id, actor_uid, actor_role, action, resource_type, resource_id, outcome, ip_address, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let quarantinedCount = 0;
  let skippedAlreadyMigrated = 0;
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const legacyId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : uuidv4();

      if (checkQuarantine.get(legacyId) || checkPrescriptions.get(legacyId)) {
        skippedAlreadyMigrated++;
        continue;
      }

      const legacyUserId = typeof item.userId === 'string' ? item.userId.trim() : '';
      const reason =
        !legacyUserId || legacyUserId === 'guest' || legacyUserId.startsWith('guest-') || legacyUserId.startsWith('synthetic-')
          ? 'unverified_legacy_guest_or_missing_owner'
          : 'unverified_pre_auth_legacy_record';

      const encryptedPayload = crypto.encrypt(JSON.stringify(item));
      const res = insertQuarantine.run(
        legacyId,
        legacyUserId || null,
        typeof item.fileName === 'string' ? item.fileName.slice(0, 120) : 'legacy_record',
        reason,
        encryptedPayload,
        now
      );

      if (res.changes > 0) {
        quarantinedCount++;
      }
    }

    if (quarantinedCount > 0) {
      insertAudit.run(
        uuidv4(),
        'system',
        'system',
        'legacy_history_migration',
        'legacy_quarantine_prescriptions',
        null,
        'success',
        '127.0.0.1',
        JSON.stringify({ totalRead: items.length, quarantinedCount }),
        now
      );
    }
  });

  tx();

  return {
    totalRead: items.length,
    quarantinedCount,
    skippedAlreadyMigrated,
    sourceExists: true,
  };
}
