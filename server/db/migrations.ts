import Database from 'better-sqlite3';

export interface Migration {
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_rbac_prescriptions_audit_schema',
    up: (db: Database.Database) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          uid TEXT PRIMARY KEY,
          email_enc TEXT,
          email_hash TEXT,
          display_name TEXT NOT NULL DEFAULT 'User',
          role TEXT NOT NULL CHECK(role IN ('patient', 'pharmacist')) DEFAULT 'patient',
          email_verified INTEGER NOT NULL DEFAULT 0,
          pharmacist_license_verified INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS prescriptions (
          id TEXT PRIMARY KEY,
          owner_uid TEXT NOT NULL,
          file_name TEXT,
          mime_type TEXT,
          ocr_confidence INTEGER NOT NULL DEFAULT 0,
          is_uncertain INTEGER NOT NULL DEFAULT 1,
          verification_status TEXT NOT NULL CHECK(verification_status IN ('pending_verification', 'verified', 'rejected', 'needs_clarification')) DEFAULT 'pending_verification',
          provider_used TEXT NOT NULL,
          assigned_pharmacist_uid TEXT,
          doctor_name_enc TEXT,
          clinic_or_hospital_enc TEXT,
          patient_name_enc TEXT,
          prescription_date TEXT,
          extracted_json_enc TEXT NOT NULL,
          raw_ocr_text_enc TEXT,
          verified_by_uid TEXT,
          verified_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (owner_uid) REFERENCES users(uid) ON DELETE CASCADE,
          FOREIGN KEY (assigned_pharmacist_uid) REFERENCES users(uid) ON DELETE SET NULL,
          FOREIGN KEY (verified_by_uid) REFERENCES users(uid) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS prescription_medicines (
          id TEXT PRIMARY KEY,
          prescription_id TEXT NOT NULL,
          position INTEGER NOT NULL,
          medicine_name TEXT NOT NULL,
          generic_name TEXT,
          dosage TEXT,
          frequency TEXT,
          timing TEXT,
          duration TEXT,
          instructions_enc TEXT,
          uncertainty_flag INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS prescription_translations (
          id TEXT PRIMARY KEY,
          prescription_id TEXT NOT NULL,
          language_code TEXT NOT NULL,
          translated_json_enc TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE(prescription_id, language_code),
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS pharmacist_assignments (
          id TEXT PRIMARY KEY,
          prescription_id TEXT NOT NULL,
          pharmacist_uid TEXT NOT NULL,
          assigned_by TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('active', 'completed', 'revoked')) DEFAULT 'active',
          assigned_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(prescription_id, pharmacist_uid),
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
          FOREIGN KEY (pharmacist_uid) REFERENCES users(uid) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS verification_records (
          id TEXT PRIMARY KEY,
          prescription_id TEXT NOT NULL,
          pharmacist_uid TEXT NOT NULL,
          decision TEXT NOT NULL CHECK(decision IN ('pending', 'approved', 'corrected', 'flagged')),
          notes_enc TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
          FOREIGN KEY (pharmacist_uid) REFERENCES users(uid) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          actor_uid TEXT,
          actor_role TEXT,
          action TEXT NOT NULL,
          resource_type TEXT,
          resource_id TEXT,
          outcome TEXT NOT NULL CHECK(outcome IN ('success', 'denied', 'error')),
          ip_address TEXT,
          metadata_json TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS legacy_quarantine_prescriptions (
          id TEXT PRIMARY KEY,
          legacy_user_id TEXT,
          file_name TEXT,
          quarantine_reason TEXT NOT NULL,
          encrypted_payload TEXT NOT NULL,
          migrated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_users_email_hash ON users(email_hash);
        CREATE INDEX IF NOT EXISTS idx_prescriptions_owner_created ON prescriptions(owner_uid, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_prescriptions_assigned ON prescriptions(assigned_pharmacist_uid);
        CREATE INDEX IF NOT EXISTS idx_prescriptions_status ON prescriptions(verification_status);
        CREATE INDEX IF NOT EXISTS idx_medicines_prescription ON prescription_medicines(prescription_id, position);
        CREATE INDEX IF NOT EXISTS idx_translations_prescription ON prescription_translations(prescription_id);
        CREATE INDEX IF NOT EXISTS idx_assignments_pharmacist ON pharmacist_assignments(pharmacist_uid, status);
        CREATE INDEX IF NOT EXISTS idx_verification_prescription ON verification_records(prescription_id);
        CREATE INDEX IF NOT EXISTS idx_audit_actor_created ON audit_logs(actor_uid, created_at DESC);
      `);
    },
  },
  {
    version: 2,
    name: 'phase4_pharmacist_verification_corrections_documents',
    up: (db: Database.Database) => {
      // Encrypted original uploaded documents for side-by-side pharmacist review
      db.exec(`
        CREATE TABLE IF NOT EXISTS prescription_documents (
          prescription_id TEXT PRIMARY KEY,
          mime_type TEXT NOT NULL,
          file_name TEXT NOT NULL,
          file_size INTEGER NOT NULL,
          content_enc TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE
        );
      `);

      // Add Phase 4 review & translation version columns to prescriptions cleanly
      const rxCols = (db.prepare('PRAGMA table_info(prescriptions)').all() as Array<{ name: string }>).map(
        (c) => c.name
      );
      if (!rxCols.includes('reviewed_json_enc')) {
        db.exec('ALTER TABLE prescriptions ADD COLUMN reviewed_json_enc TEXT;');
      }
      if (!rxCols.includes('review_notes_enc')) {
        db.exec('ALTER TABLE prescriptions ADD COLUMN review_notes_enc TEXT;');
      }
      if (!rxCols.includes('reviewed_by_uid')) {
        db.exec('ALTER TABLE prescriptions ADD COLUMN reviewed_by_uid TEXT;');
      }
      if (!rxCols.includes('reviewed_at')) {
        db.exec('ALTER TABLE prescriptions ADD COLUMN reviewed_at TEXT;');
      }
      if (!rxCols.includes('reviewed_version')) {
        db.exec('ALTER TABLE prescriptions ADD COLUMN reviewed_version INTEGER NOT NULL DEFAULT 0;');
      }
      if (!rxCols.includes('translation_version')) {
        db.exec('ALTER TABLE prescriptions ADD COLUMN translation_version INTEGER NOT NULL DEFAULT 1;');
      }

      // Add strength column to prescription_medicines
      const medCols = (
        db.prepare('PRAGMA table_info(prescription_medicines)').all() as Array<{ name: string }>
      ).map((c) => c.name);
      if (!medCols.includes('strength')) {
        db.exec('ALTER TABLE prescription_medicines ADD COLUMN strength TEXT;');
      }

      // Track translation staleness & reviewed version per language
      const transCols = (
        db.prepare('PRAGMA table_info(prescription_translations)').all() as Array<{ name: string }>
      ).map((c) => c.name);
      if (!transCols.includes('source_version')) {
        db.exec('ALTER TABLE prescription_translations ADD COLUMN source_version INTEGER NOT NULL DEFAULT 0;');
      }
      if (!transCols.includes('review_status_at_translation')) {
        db.exec(
          "ALTER TABLE prescription_translations ADD COLUMN review_status_at_translation TEXT NOT NULL DEFAULT 'pending_verification';"
        );
      }
      if (!transCols.includes('is_stale')) {
        db.exec('ALTER TABLE prescription_translations ADD COLUMN is_stale INTEGER NOT NULL DEFAULT 0;');
      }
      if (!transCols.includes('invalidated_at')) {
        db.exec('ALTER TABLE prescription_translations ADD COLUMN invalidated_at TEXT;');
      }

      // Rebuild verification_records to expand decision values and store status transitions
      db.exec(`
        CREATE TABLE IF NOT EXISTS verification_records_v2 (
          id TEXT PRIMARY KEY,
          prescription_id TEXT NOT NULL,
          pharmacist_uid TEXT NOT NULL,
          reviewer_name TEXT NOT NULL DEFAULT 'Pharmacist',
          decision TEXT NOT NULL CHECK(decision IN ('pending', 'assigned', 'approved', 'corrected', 'rejected', 'needs_clarification', 'flagged')),
          previous_status TEXT NOT NULL DEFAULT 'pending_verification',
          new_status TEXT NOT NULL DEFAULT 'pending_verification',
          reviewed_version INTEGER NOT NULL DEFAULT 0,
          notes_enc TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
          FOREIGN KEY (pharmacist_uid) REFERENCES users(uid) ON DELETE RESTRICT
        );

        INSERT INTO verification_records_v2 (
          id, prescription_id, pharmacist_uid, decision, notes_enc, created_at
        )
        SELECT id, prescription_id, pharmacist_uid, decision, notes_enc, created_at
        FROM verification_records;

        DROP TABLE verification_records;
        ALTER TABLE verification_records_v2 RENAME TO verification_records;
        CREATE INDEX IF NOT EXISTS idx_verification_prescription ON verification_records(prescription_id, created_at DESC);
      `);

      // Detailed per-field correction history table (encrypted original vs corrected values)
      db.exec(`
        CREATE TABLE IF NOT EXISTS prescription_corrections (
          id TEXT PRIMARY KEY,
          prescription_id TEXT NOT NULL,
          verification_record_id TEXT,
          pharmacist_uid TEXT NOT NULL,
          pharmacist_name TEXT NOT NULL,
          medicine_index INTEGER,
          field_name TEXT NOT NULL,
          original_value_enc TEXT,
          corrected_value_enc TEXT,
          reason_enc TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
          FOREIGN KEY (verification_record_id) REFERENCES verification_records(id) ON DELETE SET NULL,
          FOREIGN KEY (pharmacist_uid) REFERENCES users(uid) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_corrections_prescription ON prescription_corrections(prescription_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_translations_stale ON prescription_translations(prescription_id, is_stale);
      `);
    },
  },
  {
    version: 3,
    name: 'phase4_user_license_revocation_guard',
    up: (db: Database.Database) => {
      const userCols = (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map(
        (c) => c.name
      );
      if (!userCols.includes('license_revoked')) {
        db.exec('ALTER TABLE users ADD COLUMN license_revoked INTEGER NOT NULL DEFAULT 0;');
      }
      if (!userCols.includes('license_revoked_at')) {
        db.exec('ALTER TABLE users ADD COLUMN license_revoked_at TEXT;');
      }
    },
  },
  {
    version: 4,
    name: 'phase5_patient_understanding_checks',
    up: (db: Database.Database) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS understanding_check_quizzes (
          id TEXT PRIMARY KEY,
          prescription_id TEXT NOT NULL,
          owner_uid TEXT NOT NULL,
          source_version INTEGER NOT NULL,
          language_code TEXT NOT NULL,
          quiz_json_enc TEXT NOT NULL,
          generation_mode TEXT NOT NULL CHECK(generation_mode IN ('ai_validated', 'deterministic_fallback')),
          is_stale INTEGER NOT NULL DEFAULT 0,
          invalidated_at TEXT,
          created_at TEXT NOT NULL,
          UNIQUE(prescription_id, source_version, language_code),
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
          FOREIGN KEY (owner_uid) REFERENCES users(uid) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS understanding_check_attempts (
          id TEXT PRIMARY KEY,
          quiz_id TEXT NOT NULL,
          prescription_id TEXT NOT NULL,
          owner_uid TEXT NOT NULL,
          source_version INTEGER NOT NULL,
          language_code TEXT NOT NULL,
          total_questions INTEGER NOT NULL,
          correct_count INTEGER NOT NULL,
          dont_know_count INTEGER NOT NULL DEFAULT 0,
          answers_json_enc TEXT NOT NULL,
          is_stale INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          FOREIGN KEY (quiz_id) REFERENCES understanding_check_quizzes(id) ON DELETE CASCADE,
          FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
          FOREIGN KEY (owner_uid) REFERENCES users(uid) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_ucq_rx_ver_lang ON understanding_check_quizzes(prescription_id, source_version, language_code);
        CREATE INDEX IF NOT EXISTS idx_uca_owner_rx ON understanding_check_attempts(owner_uid, prescription_id, created_at DESC);
      `);
    },
  },
  {
    version: 5,
    name: 'phase_med_upgrade_education_cache',
    up: (db: Database.Database) => {
      const medCols = (
        db.prepare('PRAGMA table_info(prescription_medicines)').all() as Array<{ name: string }>
      ).map((c) => c.name);
      if (!medCols.includes('formulation')) {
        db.exec('ALTER TABLE prescription_medicines ADD COLUMN formulation TEXT;');
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS medication_education_cache (
          cache_key TEXT PRIMARY KEY,
          normalized_drug_name TEXT NOT NULL,
          language_code TEXT NOT NULL,
          education_version INTEGER NOT NULL DEFAULT 1,
          source_names_json TEXT NOT NULL,
          retrieved_at TEXT NOT NULL,
          payload_enc TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_med_edu_drug_lang
          ON medication_education_cache(normalized_drug_name, language_code);
      `);
    },
  },
];

export function runMigrations(db: Database.Database): number[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedStmt = db.prepare('SELECT version FROM schema_migrations');
  const appliedVersions = new Set<number>(
    (appliedStmt.all() as Array<{ version: number }>).map((r) => r.version)
  );

  const newlyApplied: number[] = [];
  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }
    const tx = db.transaction(() => {
      migration.up(db);
      insertMigration.run(migration.version, migration.name, new Date().toISOString());
    });
    tx();
    newlyApplied.push(migration.version);
  }

  return newlyApplied;
}
