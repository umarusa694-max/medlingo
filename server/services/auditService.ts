import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { db as defaultDb } from '../db/database.js';

export interface AuditEntryInput {
  actorUid?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType?: string | null;
  resourceId?: string | null;
  outcome: 'success' | 'denied' | 'error';
  ipAddress?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export class AuditService {
  private db: Database.Database;

  constructor(database?: Database.Database) {
    this.db = database || defaultDb;
  }

  /**
   * Persist security-relevant audit event without storing secrets or medical payloads
   */
  public log(entry: AuditEntryInput): void {
    try {
      const safeMeta = entry.metadata ? JSON.stringify(entry.metadata).slice(0, 500) : null;
      this.db
        .prepare(`
          INSERT INTO audit_logs
            (id, actor_uid, actor_role, action, resource_type, resource_id, outcome, ip_address, metadata_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          uuidv4(),
          entry.actorUid || null,
          entry.actorRole || null,
          entry.action.slice(0, 80),
          entry.resourceType || null,
          entry.resourceId || null,
          entry.outcome,
          entry.ipAddress || null,
          safeMeta,
          new Date().toISOString()
        );
    } catch (err) {
      console.error('[AuditService] Failed to write audit log:', err);
    }
  }
}

export const auditService = new AuditService();
