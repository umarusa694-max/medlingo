import Database from 'better-sqlite3';
import { db as defaultDb } from '../db/database.js';
import { CryptoService, cryptoService as defaultCrypto } from './cryptoService.js';

export type UserRole = 'patient' | 'pharmacist';

export interface AuthenticatedUserRecord {
  uid: string;
  email: string | null;
  displayName: string;
  role: UserRole;
  emailVerified: boolean;
  pharmacistLicenseVerified: boolean;
  licenseRevoked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export class UserService {
  private db: Database.Database;
  private crypto: CryptoService;

  constructor(database?: Database.Database, crypto?: CryptoService) {
    this.db = database || defaultDb;
    this.crypto = crypto || defaultCrypto;
  }

  /**
   * Upsert a verified Firebase user.
   * New public users ALWAYS default to 'patient'.
   * Only trusted server-side Firebase Admin custom claims (role === 'pharmacist')
   * or existing DB pharmacist status promoted by admin CLI can confer 'pharmacist'.
   */
  public syncVerifiedUser(params: {
    uid: string;
    email?: string | null;
    displayName?: string | null;
    emailVerified: boolean;
    trustedPharmacistClaim?: boolean;
  }): AuthenticatedUserRecord {
    const now = new Date().toISOString();
    const existing = this.getByUid(params.uid);

    const safeEmail = params.email ? params.email.trim().toLowerCase() : null;
    const emailEnc = safeEmail ? this.crypto.encrypt(safeEmail) : null;
    const emailHash = safeEmail ? this.crypto.hashIdentifier(safeEmail) : null;
    const safeDisplayName =
      (params.displayName || existing?.displayName || safeEmail?.split('@')[0] || 'User')
        .trim()
        .slice(0, 80);

    if (!existing) {
      const initialRole: UserRole = params.trustedPharmacistClaim ? 'pharmacist' : 'patient';
      const licenseVerified = params.trustedPharmacistClaim ? 1 : 0;

      this.db
        .prepare(`
          INSERT INTO users
            (uid, email_enc, email_hash, display_name, role, email_verified, pharmacist_license_verified, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          params.uid,
          emailEnc,
          emailHash,
          safeDisplayName,
          initialRole,
          params.emailVerified ? 1 : 0,
          licenseVerified,
          now,
          now
        );

      return this.getByUid(params.uid)!;
    }

    const isRevoked = Boolean(existing.licenseRevoked);
    const effectiveRole: UserRole =
      !isRevoked && (existing.role === 'pharmacist' || params.trustedPharmacistClaim)
        ? 'pharmacist'
        : 'patient';
    const licenseVerified =
      !isRevoked && (existing.pharmacistLicenseVerified || Boolean(params.trustedPharmacistClaim))
        ? 1
        : 0;

    this.db
      .prepare(`
        UPDATE users
        SET email_enc = COALESCE(?, email_enc),
            email_hash = COALESCE(?, email_hash),
            display_name = ?,
            role = ?,
            email_verified = ?,
            pharmacist_license_verified = ?,
            updated_at = ?
        WHERE uid = ?
      `)
      .run(
        emailEnc,
        emailHash,
        safeDisplayName,
        effectiveRole,
        params.emailVerified ? 1 : 0,
        licenseVerified,
        now,
        params.uid
      );

    return this.getByUid(params.uid)!;
  }

  public getByUid(uid: string): AuthenticatedUserRecord | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE uid = ?')
      .get(uid) as any;
    if (!row) return null;

    return {
      uid: row.uid,
      email: row.email_enc ? this.crypto.decrypt(row.email_enc) : null,
      displayName: row.display_name,
      role: row.role === 'pharmacist' ? 'pharmacist' : 'patient',
      emailVerified: Boolean(row.email_verified),
      pharmacistLicenseVerified: Boolean(row.pharmacist_license_verified) && !Boolean(row.license_revoked),
      licenseRevoked: Boolean(row.license_revoked),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  public updateDisplayName(uid: string, displayName: string): AuthenticatedUserRecord | null {
    const clean = displayName.trim().slice(0, 80);
    if (!clean) {
      throw new Error('Display name cannot be empty.');
    }
    this.db
      .prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE uid = ?')
      .run(clean, new Date().toISOString(), uid);
    return this.getByUid(uid);
  }

  /**
   * Trusted administrative promotion ONLY (called by CLI script, never HTTP endpoints)
   */
  public assignPharmacistRole(uid: string): AuthenticatedUserRecord {
    const existing = this.getByUid(uid);
    if (!existing) {
      throw new Error(`User "${uid}" not found in database. User must register/sign in first.`);
    }
    this.db
      .prepare(`
        UPDATE users
        SET role = 'pharmacist',
            pharmacist_license_verified = 1,
            license_revoked = 0,
            license_revoked_at = NULL,
            updated_at = ?
        WHERE uid = ?
      `)
      .run(new Date().toISOString(), uid);
    return this.getByUid(uid)!;
  }

  /**
   * Trusted administrative license revocation ONLY (downgrades to patient & revokes active assignments)
   */
  public revokePharmacistRole(uid: string): AuthenticatedUserRecord {
    const existing = this.getByUid(uid);
    if (!existing) {
      throw new Error(`User "${uid}" not found in database.`);
    }
    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      this.db
        .prepare(`
          UPDATE users
          SET role = 'patient',
              pharmacist_license_verified = 0,
              license_revoked = 1,
              license_revoked_at = ?,
              updated_at = ?
          WHERE uid = ?
        `)
        .run(now, now, uid);

      this.db
        .prepare(`
          UPDATE pharmacist_assignments
          SET status = 'revoked',
              updated_at = ?
          WHERE pharmacist_uid = ? AND status = 'active'
        `)
        .run(now, uid);

      this.db
        .prepare(`
          UPDATE prescriptions
          SET assigned_pharmacist_uid = NULL,
              updated_at = ?
          WHERE assigned_pharmacist_uid = ?
            AND verification_status IN ('pending_verification', 'needs_clarification')
        `)
        .run(now, uid);
    });
    tx();
    return this.getByUid(uid)!;
  }
}

export const userService = new UserService();
