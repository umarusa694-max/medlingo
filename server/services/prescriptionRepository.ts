import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { db as defaultDb } from '../db/database.js';
import { MedicineItem, PrescriptionAnalysisResult } from '../providers/types.js';
import { CryptoService, cryptoService as defaultCrypto } from './cryptoService.js';
import { UserRole } from './userService.js';
import { extractFormulation, calculateSafeDailyDose } from '../utils/dosageCalculator.js';

export type VerificationStatus =
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'needs_clarification';

export type PharmacistReviewDecision =
  | 'save_corrections'
  | 'approve'
  | 'reject'
  | 'needs_clarification';

export interface PharmacistSummary {
  uid: string;
  displayName: string;
  pharmacistLicenseVerified: boolean;
}

export interface CorrectionHistoryEntry {
  id: string;
  prescriptionId: string;
  verificationRecordId: string | null;
  pharmacistUid: string;
  pharmacistName: string;
  medicineIndex: number | null;
  fieldName: string;
  originalValue: string;
  correctedValue: string;
  reason: string | null;
  createdAt: string;
}

export interface VerificationRecordEntry {
  id: string;
  prescriptionId: string;
  pharmacistUid: string;
  reviewerName: string;
  decision: string;
  previousStatus: string;
  newStatus: string;
  notes: string | null;
  reviewedVersion: number;
  createdAt: string;
}

export interface CachedTranslationMeta {
  languageCode: string;
  sourceVersion: number;
  reviewStatusAtTranslation: VerificationStatus;
  isStale: boolean;
  invalidatedAt: string | null;
  createdAt: string;
}

export interface StoredPrescriptionRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  userId: string;
  fileName: string;
  doctorName: string;
  clinicOrHospital: string;
  patientName: string;
  date: string;
  medicineCount: number;
  medicineNames: string[];
  summary: string;
  verificationStatus: VerificationStatus;
  assignedPharmacistUid: string | null;
  assignedPharmacistName: string | null;
  verifiedByUid: string | null;
  verifiedAt: string | null;
  reviewedByUid: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  reviewedVersion: number;
  translationVersion: number;
  hasPharmacistCorrections: boolean;
  hasOriginalDocument: boolean;
  documentMimeType: string | null;
  analysis: PrescriptionAnalysisResult;
  originalAnalysis: PrescriptionAnalysisResult;
  reviewedAnalysis: PrescriptionAnalysisResult | null;
  corrections: CorrectionHistoryEntry[];
  verificationHistory: VerificationRecordEntry[];
  cachedTranslations: CachedTranslationMeta[];
  staleTranslationLanguages: string[];
}

export interface PharmacistCorrectionPayload {
  doctorName?: string;
  clinicOrHospital?: string;
  patientName?: string;
  date?: string;
  generalInstructions?: string;
  medicines?: Array<{
    medicineName: string;
    genericName?: string;
    strength?: string;
    dosage: string;
    frequency: string;
    timing: string;
    duration: string;
    doctorInstructions?: string;
    uncertaintyFlag?: boolean;
  }>;
}

export class RepositoryHttpError extends Error {
  public status: number;
  public code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class PrescriptionRepository {
  private db: Database.Database;
  private crypto: CryptoService;

  constructor(database?: Database.Database, crypto?: CryptoService) {
    this.db = database || defaultDb;
    this.crypto = crypto || defaultCrypto;
  }

  /**
   * Persist newly analyzed prescription in SQLite with AES-256-GCM field encryption.
   * Preserves original AI extraction separately from future pharmacist review edits.
   * All new prescriptions strictly default to 'pending_verification'.
   */
  public savePrescription(
    ownerUid: string,
    analysis: PrescriptionAnalysisResult,
    metadata?: { fileName?: string; mimeType?: string; buffer?: Buffer }
  ): StoredPrescriptionRecord {
    const id = uuidv4();
    const now = new Date().toISOString();

    const safeAnalysis: PrescriptionAnalysisResult = {
      ...analysis,
      verificationStatus: 'pending_verification',
    };

    const medList =
      (safeAnalysis.medicineAnalysis && safeAnalysis.medicineAnalysis.length > 0
        ? safeAnalysis.medicineAnalysis
        : safeAnalysis.medicines) || [];

    const doctorName =
      safeAnalysis.prescriptionDetails?.doctorName || safeAnalysis.doctorName || 'Not Specified';
    const clinicOrHospital =
      safeAnalysis.prescriptionDetails?.hospitalName || safeAnalysis.clinicOrHospital || 'Not Specified';
    const patientName =
      safeAnalysis.prescriptionDetails?.patientName || safeAnalysis.patientName || 'Not Specified';
    const prescriptionDate =
      safeAnalysis.prescriptionDetails?.prescriptionDate || safeAnalysis.date || 'Not Specified';

    const insertPrescription = this.db.prepare(`
      INSERT INTO prescriptions (
        id, owner_uid, file_name, mime_type, ocr_confidence, is_uncertain,
        verification_status, provider_used, assigned_pharmacist_uid,
        doctor_name_enc, clinic_or_hospital_enc, patient_name_enc, prescription_date,
        extracted_json_enc, raw_ocr_text_enc,
        reviewed_json_enc, review_notes_enc, reviewed_by_uid, reviewed_at,
        reviewed_version, translation_version,
        verified_by_uid, verified_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMedicine = this.db.prepare(`
      INSERT INTO prescription_medicines (
        id, prescription_id, position, medicine_name, generic_name, strength,
        dosage, frequency, timing, duration, instructions_enc, uncertainty_flag, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertDocument = this.db.prepare(`
      INSERT INTO prescription_documents (
        prescription_id, mime_type, file_name, file_size, content_enc, created_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      insertPrescription.run(
        id,
        ownerUid,
        (metadata?.fileName || 'Prescription').slice(0, 120),
        (metadata?.mimeType || 'application/octet-stream').slice(0, 64),
        Math.round(safeAnalysis.ocrConfidence || 0),
        safeAnalysis.isUncertain ? 1 : 0,
        'pending_verification',
        safeAnalysis.providerUsed || 'fallback',
        null,
        this.crypto.encrypt(doctorName),
        this.crypto.encrypt(clinicOrHospital),
        this.crypto.encrypt(patientName),
        prescriptionDate,
        this.crypto.encrypt(JSON.stringify(safeAnalysis)),
        this.crypto.encrypt(safeAnalysis.extractedRawText || ''),
        null,
        null,
        null,
        null,
        0,
        1,
        null,
        null,
        now,
        now
      );

      medList.forEach((med, idx) => {
        insertMedicine.run(
          uuidv4(),
          id,
          idx + 1,
          med.medicineName || med.name || 'Uncertain',
          med.genericName || 'Not Specified',
          med.strength || '',
          med.dailyDose || med.dosage || 'Not Specified',
          med.frequency || 'Not Specified',
          med.timing || 'Not Specified',
          med.duration || 'Not Specified',
          this.crypto.encrypt(med.doctorInstructions || ''),
          med.uncertaintyFlag ? 1 : 0,
          now
        );
      });

      if (metadata?.buffer && metadata.buffer.length > 0) {
        insertDocument.run(
          id,
          (metadata.mimeType || 'application/octet-stream').slice(0, 64),
          (metadata.fileName || 'Prescription').slice(0, 120),
          metadata.buffer.length,
          this.crypto.encrypt(metadata.buffer.toString('base64')),
          now
        );
      }
    });

    tx();
    return this.hydrateRow(
      this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(id)
    )!;
  }

  /**
   * Patient access: strictly own prescriptions
   */
  public listForPatient(ownerUid: string): StoredPrescriptionRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM prescriptions WHERE owner_uid = ? ORDER BY created_at DESC')
      .all(ownerUid) as any[];
    return rows.map((r) => this.hydrateRow(r)!).filter(Boolean);
  }

  /**
   * Pharmacist access: strictly explicitly assigned prescriptions (active or completed)
   */
  public listAssignedForPharmacist(pharmacistUid: string): StoredPrescriptionRecord[] {
    const rows = this.db
      .prepare(`
        SELECT DISTINCT p.*
        FROM prescriptions p
        LEFT JOIN pharmacist_assignments pa
          ON pa.prescription_id = p.id
          AND pa.pharmacist_uid = ?
          AND pa.status IN ('active', 'completed')
        WHERE p.assigned_pharmacist_uid = ?
           OR pa.pharmacist_uid = ?
        ORDER BY p.created_at DESC
      `)
      .all(pharmacistUid, pharmacistUid, pharmacistUid) as any[];
    return rows.map((r) => this.hydrateRow(r)!).filter(Boolean);
  }

  /**
   * Publicly safe list of license-verified pharmacists (uid + displayName only, zero email/PII)
   */
  public listVerifiedPharmacists(): PharmacistSummary[] {
    const rows = this.db
      .prepare(`
        SELECT uid, display_name, pharmacist_license_verified
        FROM users
        WHERE role = 'pharmacist' AND pharmacist_license_verified = 1
        ORDER BY display_name ASC
      `)
      .all() as any[];

    return rows.map((r) => ({
      uid: r.uid,
      displayName: r.display_name,
      pharmacistLicenseVerified: Boolean(r.pharmacist_license_verified),
    }));
  }

  /**
   * Assign a prescription explicitly to a verified pharmacist (internal/CLI usage)
   */
  public assignToPharmacist(
    prescriptionId: string,
    pharmacistUid: string,
    assignedBy: string
  ): void {
    const pharmacist = this.db
      .prepare("SELECT uid, display_name, pharmacist_license_verified FROM users WHERE uid = ? AND role = 'pharmacist' AND pharmacist_license_verified = 1")
      .get(pharmacistUid) as any;
    if (!pharmacist) {
      throw new RepositoryHttpError(400, 'INVALID_PHARMACIST', 'Target user is not a verified pharmacist.');
    }

    const rx = this.db.prepare('SELECT id, verification_status, reviewed_version FROM prescriptions WHERE id = ?').get(prescriptionId) as any;
    if (!rx) {
      throw new RepositoryHttpError(404, 'NOT_FOUND', 'Prescription not found.');
    }
    if (rx.verification_status === 'verified' || rx.verification_status === 'rejected') {
      throw new RepositoryHttpError(
        409,
        'PRESCRIPTION_FINALIZED',
        `Cannot reassign a prescription that is already ${rx.verification_status}.`
      );
    }

    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      this.db
        .prepare("UPDATE pharmacist_assignments SET status = 'revoked', updated_at = ? WHERE prescription_id = ? AND pharmacist_uid != ? AND status = 'active'")
        .run(now, prescriptionId, pharmacistUid);

      this.db
        .prepare('UPDATE prescriptions SET assigned_pharmacist_uid = ?, updated_at = ? WHERE id = ?')
        .run(pharmacistUid, now, prescriptionId);

      this.db
        .prepare(`
          INSERT INTO pharmacist_assignments
            (id, prescription_id, pharmacist_uid, assigned_by, status, assigned_at, updated_at)
          VALUES (?, ?, ?, ?, 'active', ?, ?)
          ON CONFLICT(prescription_id, pharmacist_uid) DO UPDATE SET
            status = 'active',
            assigned_by = excluded.assigned_by,
            updated_at = excluded.updated_at
        `)
        .run(uuidv4(), prescriptionId, pharmacistUid, assignedBy, now, now);

      this.db
        .prepare(`
          INSERT INTO verification_records (
            id, prescription_id, pharmacist_uid, reviewer_name, decision,
            previous_status, new_status, reviewed_version, notes_enc, created_at
          ) VALUES (?, ?, ?, ?, 'assigned', ?, ?, ?, ?, ?)
        `)
        .run(
          uuidv4(),
          prescriptionId,
          pharmacistUid,
          pharmacist.display_name || 'Pharmacist',
          rx.verification_status,
          rx.verification_status,
          rx.reviewed_version || 0,
          this.crypto.encrypt(`Assigned to pharmacist ${pharmacist.display_name || pharmacistUid}`),
          now
        );
    });
    tx();
  }

  /**
   * Authorized server-side prescription assignment from HTTP endpoint.
   * - Patient may assign ONLY their own prescription to a verified pharmacist (or auto-select verified pharmacist).
   * - Currently assigned pharmacist may reassign/transfer to another verified pharmacist.
   */
  public assignPrescriptionByActor(params: {
    prescriptionId: string;
    actorUid: string;
    actorRole: UserRole;
    targetPharmacistUid?: string;
  }): StoredPrescriptionRecord {
    const rx = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(params.prescriptionId) as any;
    if (!rx) {
      throw new RepositoryHttpError(404, 'NOT_FOUND', 'Prescription record not found.');
    }

    if (params.actorRole === 'patient') {
      if (rx.owner_uid !== params.actorUid) {
        throw new RepositoryHttpError(403, 'FORBIDDEN', 'You can only assign your own prescriptions.');
      }
    } else {
      const assignment = this.db
        .prepare("SELECT 1 FROM pharmacist_assignments WHERE prescription_id = ? AND pharmacist_uid = ? AND status IN ('active', 'completed')")
        .get(params.prescriptionId, params.actorUid);
      if (rx.assigned_pharmacist_uid !== params.actorUid && !assignment && rx.owner_uid !== params.actorUid) {
        throw new RepositoryHttpError(403, 'FORBIDDEN', 'You are not assigned to this prescription.');
      }
    }

    if (rx.verification_status === 'verified' || rx.verification_status === 'rejected') {
      throw new RepositoryHttpError(
        409,
        'PRESCRIPTION_FINALIZED',
        `Cannot assign a prescription that is already ${rx.verification_status}.`
      );
    }

    let resolvedPharmacistUid = params.targetPharmacistUid?.trim() || '';
    if (!resolvedPharmacistUid) {
      // Auto-select verified pharmacist with smallest active queue
      const candidate = this.db
        .prepare(`
          SELECT u.uid, COUNT(pa.id) as active_count
          FROM users u
          LEFT JOIN pharmacist_assignments pa
            ON pa.pharmacist_uid = u.uid AND pa.status = 'active'
          WHERE u.role = 'pharmacist' AND u.pharmacist_license_verified = 1
          GROUP BY u.uid
          ORDER BY active_count ASC, u.created_at ASC
          LIMIT 1
        `)
        .get() as any;

      if (!candidate) {
        throw new RepositoryHttpError(
          404,
          'NO_VERIFIED_PHARMACIST',
          'No license-verified pharmacist is currently registered in the system.'
        );
      }
      resolvedPharmacistUid = candidate.uid;
    } else {
      const valid = this.db
        .prepare("SELECT uid FROM users WHERE uid = ? AND role = 'pharmacist' AND pharmacist_license_verified = 1")
        .get(resolvedPharmacistUid);
      if (!valid) {
        throw new RepositoryHttpError(
          400,
          'INVALID_PHARMACIST',
          'Selected target is not a license-verified pharmacist.'
        );
      }
    }

    this.assignToPharmacist(params.prescriptionId, resolvedPharmacistUid, params.actorUid);
    return this.hydrateRow(
      this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(params.prescriptionId)
    )!;
  }

  /**
   * Single prescription lookup with strict RBAC + ownership/assignment verification
   */
  public getByIdForActor(
    id: string,
    actorUid: string,
    actorRole: UserRole
  ): { record: StoredPrescriptionRecord | null; forbidden: boolean } {
    const row = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(id) as any;
    if (!row) {
      return { record: null, forbidden: false };
    }

    if (actorRole === 'patient') {
      if (row.owner_uid !== actorUid) {
        return { record: null, forbidden: true };
      }
      return { record: this.hydrateRow(row), forbidden: false };
    }

    // Pharmacist: allowed ONLY if explicitly assigned (or owns it personally)
    const assignment = this.db
      .prepare(
        "SELECT 1 FROM pharmacist_assignments WHERE prescription_id = ? AND pharmacist_uid = ? AND status IN ('active', 'completed')"
      )
      .get(id, actorUid);

    if (row.assigned_pharmacist_uid !== actorUid && !assignment && row.owner_uid !== actorUid) {
      return { record: null, forbidden: true };
    }

    return { record: this.hydrateRow(row), forbidden: false };
  }

  /**
   * Retrieve encrypted original document bytes for side-by-side review
   */
  public getDocumentForActor(
    prescriptionId: string,
    actorUid: string,
    actorRole: UserRole
  ): { document: { buffer: Buffer; mimeType: string; fileName: string } | null; forbidden: boolean; notFound: boolean } {
    const access = this.getByIdForActor(prescriptionId, actorUid, actorRole);
    if (access.forbidden) {
      return { document: null, forbidden: true, notFound: false };
    }
    if (!access.record) {
      return { document: null, forbidden: false, notFound: true };
    }

    const docRow = this.db
      .prepare('SELECT mime_type, file_name, content_enc FROM prescription_documents WHERE prescription_id = ?')
      .get(prescriptionId) as any;

    if (!docRow) {
      return { document: null, forbidden: false, notFound: true };
    }

    const base64 = this.crypto.decrypt(docRow.content_enc);
    return {
      document: {
        buffer: Buffer.from(base64, 'base64'),
        mimeType: docRow.mime_type,
        fileName: docRow.file_name,
      },
      forbidden: false,
      notFound: false,
    };
  }

  /**
   * Re-upload original prescription source document (owning patient only, non-finalized prescriptions)
   */
  public uploadSourceDocumentByOwner(params: {
    prescriptionId: string;
    actorUid: string;
    actorRole: UserRole;
    buffer: Buffer;
    mimeType: string;
    fileName: string;
  }): StoredPrescriptionRecord {
    const row = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(params.prescriptionId) as any;
    if (!row) {
      throw new RepositoryHttpError(404, 'NOT_FOUND', 'Prescription record not found.');
    }

    if (params.actorRole !== 'patient' || row.owner_uid !== params.actorUid) {
      throw new RepositoryHttpError(403, 'FORBIDDEN', 'Only the owning patient can re-upload a source prescription document.');
    }

    if (row.verification_status === 'verified' || row.verification_status === 'rejected') {
      throw new RepositoryHttpError(
        409,
        'PRESCRIPTION_FINALIZED',
        `Cannot modify source document on a prescription that is already ${row.verification_status}.`
      );
    }

    const now = new Date().toISOString();
    const safeMime = (params.mimeType || 'application/octet-stream').slice(0, 64);
    const safeName = (params.fileName || 'Prescription').slice(0, 120);
    const enc = this.crypto.encrypt(params.buffer.toString('base64'));

    const tx = this.db.transaction(() => {
      this.db
        .prepare(`
          INSERT INTO prescription_documents (prescription_id, mime_type, file_name, file_size, content_enc, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(prescription_id) DO UPDATE SET
            mime_type = excluded.mime_type,
            file_name = excluded.file_name,
            file_size = excluded.file_size,
            content_enc = excluded.content_enc,
            created_at = excluded.created_at
        `)
        .run(params.prescriptionId, safeMime, safeName, params.buffer.length, enc, now);

      this.db
        .prepare('UPDATE prescriptions SET file_name = ?, mime_type = ?, updated_at = ? WHERE id = ?')
        .run(safeName, safeMime, now, params.prescriptionId);
    });
    tx();

    return this.hydrateRow(
      this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(params.prescriptionId)
    )!;
  }

  /**
   * Delete prescription: ONLY the owning patient may delete their own record
   */
  public deleteByOwner(
    id: string,
    actorUid: string,
    actorRole: UserRole
  ): { deleted: boolean; forbidden: boolean; notFound: boolean } {
    const row = this.db.prepare('SELECT id, owner_uid FROM prescriptions WHERE id = ?').get(id) as any;
    if (!row) {
      return { deleted: false, forbidden: false, notFound: true };
    }

    if (actorRole !== 'patient' || row.owner_uid !== actorUid) {
      return { deleted: false, forbidden: true, notFound: false };
    }

    const res = this.db
      .prepare('DELETE FROM prescriptions WHERE id = ? AND owner_uid = ?')
      .run(id, actorUid);

    return { deleted: res.changes > 0, forbidden: false, notFound: false };
  }

  /**
   * Phase 4 Transactional Pharmacist Review, Correction & Verification
   * - Preserves extracted_json_enc (AI original) untouched
   * - Writes reviewed_json_enc separately
   * - Logs per-field corrections + verification_records
   * - Prevents duplicate/conflicting approvals or stale version races
   * - Invalidates outdated cached translations inside the same transaction
   */
  public submitPharmacistReview(params: {
    prescriptionId: string;
    pharmacistUid: string;
    pharmacistName: string;
    decision: PharmacistReviewDecision;
    notes?: string;
    corrections?: PharmacistCorrectionPayload;
    expectedVersion?: number;
  }): {
    record: StoredPrescriptionRecord;
    correctionsRecorded: number;
    invalidatedLanguages: string[];
  } {
    const { prescriptionId, pharmacistUid, pharmacistName, decision, notes, corrections, expectedVersion } = params;
    const trimmedNotes = (notes || '').trim().slice(0, 1500);

    if ((decision === 'reject' || decision === 'needs_clarification') && trimmedNotes.length < 5) {
      throw new RepositoryHttpError(
        400,
        'REVIEW_NOTES_REQUIRED',
        'A clear factual explanation (at least 5 characters) is required when rejecting or requesting clarification.'
      );
    }

    let invalidatedLanguages: string[] = [];
    let correctionsRecorded = 0;

    const tx = this.db.transaction(() => {
      const row = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(prescriptionId) as any;
      if (!row) {
        throw new RepositoryHttpError(404, 'NOT_FOUND', 'Prescription record not found.');
      }

      // Pharmacist must be explicitly assigned (never review unassigned records via API)
      const assignment = this.db
        .prepare("SELECT 1 FROM pharmacist_assignments WHERE prescription_id = ? AND pharmacist_uid = ? AND status IN ('active', 'completed')")
        .get(prescriptionId, pharmacistUid);

      if (row.assigned_pharmacist_uid !== pharmacistUid && !assignment) {
        throw new RepositoryHttpError(
          403,
          'NOT_ASSIGNED',
          'Access denied: this prescription is not assigned to you for pharmacist verification.'
        );
      }

      // Prevent duplicate or conflicting approvals/rejections
      const currentStatus = row.verification_status as VerificationStatus;
      if (currentStatus === 'verified') {
        throw new RepositoryHttpError(
          409,
          'ALREADY_VERIFIED',
          'This prescription has already been verified and is locked against duplicate or conflicting edits.'
        );
      }
      if (currentStatus === 'rejected') {
        throw new RepositoryHttpError(
          409,
          'ALREADY_REJECTED',
          'This prescription has already been rejected and cannot be modified or approved.'
        );
      }

      const currentVersion = Number(row.reviewed_version || 0);
      if (expectedVersion !== undefined && Number(expectedVersion) !== currentVersion) {
        throw new RepositoryHttpError(
          409,
          'VERSION_CONFLICT',
          'This prescription was updated concurrently. Please reload the latest record before submitting.'
        );
      }

      const baseAnalysis: PrescriptionAnalysisResult = JSON.parse(
        this.crypto.decrypt(row.reviewed_json_enc || row.extracted_json_enc)
      );

      const updatedAnalysis = this.applyCorrectionPayload(baseAnalysis, corrections);

      let newStatus: VerificationStatus = currentStatus;
      if (decision === 'approve') newStatus = 'verified';
      else if (decision === 'reject') newStatus = 'rejected';
      else if (decision === 'needs_clarification') newStatus = 'needs_clarification';

      const updatedMeds =
        (updatedAnalysis.medicineAnalysis && updatedAnalysis.medicineAnalysis.length > 0
          ? updatedAnalysis.medicineAnalysis
          : updatedAnalysis.medicines) || [];

      if (decision === 'approve' && updatedMeds.length === 0) {
        throw new RepositoryHttpError(
          400,
          'EMPTY_MEDICINES_CANNOT_APPROVE',
          'Cannot approve a prescription with zero transcribed medications. Reject or request clarification instead.'
        );
      }

      if (decision === 'approve') {
        const hasSourceDoc = this.db
          .prepare('SELECT 1 FROM prescription_documents WHERE prescription_id = ?')
          .get(prescriptionId);
        if (!hasSourceDoc) {
          throw new RepositoryHttpError(
            409,
            'SOURCE_DOCUMENT_REQUIRED',
            'Original prescription document is unavailable for this record. Patient must re-upload the source document before verification can be approved.'
          );
        }
      }

      const diffs = this.diffAnalyses(baseAnalysis, updatedAnalysis);
      correctionsRecorded = diffs.length;

      // Update uncertainty indicator based on remaining uncertain medicine items when pharmacist approves
      if (decision === 'approve') {
        const stillUncertain = updatedMeds.some((m) => Boolean(m.uncertaintyFlag));
        updatedAnalysis.isUncertain = stillUncertain;
      }
      updatedAnalysis.verificationStatus = newStatus;

      const now = new Date().toISOString();
      const nextVersion = currentVersion + 1;
      const shouldInvalidateTranslations = diffs.length > 0 || newStatus !== currentStatus;

      const updatedDoctorName =
        updatedAnalysis.prescriptionDetails?.doctorName || updatedAnalysis.doctorName || 'Not Specified';
      const updatedClinic =
        updatedAnalysis.prescriptionDetails?.hospitalName || updatedAnalysis.clinicOrHospital || 'Not Specified';
      const updatedPatient =
        updatedAnalysis.prescriptionDetails?.patientName || updatedAnalysis.patientName || 'Not Specified';
      const updatedDate =
        updatedAnalysis.prescriptionDetails?.prescriptionDate || updatedAnalysis.date || 'Not Specified';

      const nextTranslationVersion = shouldInvalidateTranslations
        ? Number(row.translation_version || 1) + 1
        : Number(row.translation_version || 1);

      const updateRes = this.db
        .prepare(`
          UPDATE prescriptions
          SET verification_status = ?,
              is_uncertain = ?,
              doctor_name_enc = ?,
              clinic_or_hospital_enc = ?,
              patient_name_enc = ?,
              prescription_date = ?,
              reviewed_json_enc = ?,
              review_notes_enc = ?,
              reviewed_by_uid = ?,
              reviewed_at = ?,
              reviewed_version = ?,
              translation_version = ?,
              verified_by_uid = CASE WHEN ? = 'verified' THEN ? ELSE verified_by_uid END,
              verified_at = CASE WHEN ? = 'verified' THEN ? ELSE verified_at END,
              updated_at = ?
          WHERE id = ? AND reviewed_version = ?
        `)
        .run(
          newStatus,
          updatedAnalysis.isUncertain ? 1 : 0,
          this.crypto.encrypt(updatedDoctorName),
          this.crypto.encrypt(updatedClinic),
          this.crypto.encrypt(updatedPatient),
          updatedDate,
          this.crypto.encrypt(JSON.stringify(updatedAnalysis)),
          trimmedNotes ? this.crypto.encrypt(trimmedNotes) : row.review_notes_enc,
          pharmacistUid,
          now,
          nextVersion,
          nextTranslationVersion,
          newStatus,
          pharmacistUid,
          newStatus,
          now,
          now,
          prescriptionId,
          currentVersion
        );

      if (updateRes.changes === 0) {
        throw new RepositoryHttpError(
          409,
          'VERSION_CONFLICT',
          'Concurrent update detected while saving pharmacist review.'
        );
      }

      // Sync normalized prescription_medicines table when medicines were edited
      if (diffs.some((d) => d.medicineIndex !== null)) {
        this.db.prepare('DELETE FROM prescription_medicines WHERE prescription_id = ?').run(prescriptionId);
        const insertMed = this.db.prepare(`
          INSERT INTO prescription_medicines (
            id, prescription_id, position, medicine_name, generic_name, strength,
            dosage, frequency, timing, duration, instructions_enc, uncertainty_flag, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        updatedMeds.forEach((med, idx) => {
          insertMed.run(
            uuidv4(),
            prescriptionId,
            idx + 1,
            med.medicineName || med.name || 'Uncertain',
            med.genericName || 'Not Specified',
            med.strength || '',
            med.dailyDose || med.dosage || 'Not Specified',
            med.frequency || 'Not Specified',
            med.timing || 'Not Specified',
            med.duration || 'Not Specified',
            this.crypto.encrypt(med.doctorInstructions || ''),
            med.uncertaintyFlag ? 1 : 0,
            now
          );
        });
      }

      // Verification record entry
      const verificationRecordId = uuidv4();
      const recordDecision =
        decision === 'approve'
          ? 'approved'
          : decision === 'reject'
            ? 'rejected'
            : decision === 'needs_clarification'
              ? 'needs_clarification'
              : 'corrected';

      this.db
        .prepare(`
          INSERT INTO verification_records (
            id, prescription_id, pharmacist_uid, reviewer_name, decision,
            previous_status, new_status, reviewed_version, notes_enc, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          verificationRecordId,
          prescriptionId,
          pharmacistUid,
          pharmacistName || 'Pharmacist',
          recordDecision,
          currentStatus,
          newStatus,
          nextVersion,
          trimmedNotes ? this.crypto.encrypt(trimmedNotes) : null,
          now
        );

      // Individual field correction diffs
      if (diffs.length > 0) {
        const insertCorrection = this.db.prepare(`
          INSERT INTO prescription_corrections (
            id, prescription_id, verification_record_id, pharmacist_uid, pharmacist_name,
            medicine_index, field_name, original_value_enc, corrected_value_enc, reason_enc, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const d of diffs) {
          insertCorrection.run(
            uuidv4(),
            prescriptionId,
            verificationRecordId,
            pharmacistUid,
            pharmacistName || 'Pharmacist',
            d.medicineIndex,
            d.fieldName,
            this.crypto.encrypt(d.originalValue),
            this.crypto.encrypt(d.correctedValue),
            trimmedNotes ? this.crypto.encrypt(trimmedNotes) : null,
            now
          );
        }
      }

      // Update pharmacist assignment lifecycle on terminal review
      if (newStatus === 'verified' || newStatus === 'rejected') {
        this.db
          .prepare(`
            UPDATE pharmacist_assignments
            SET status = 'completed', updated_at = ?
            WHERE prescription_id = ? AND pharmacist_uid = ? AND status = 'active'
          `)
          .run(now, prescriptionId, pharmacistUid);
      }

      // Invalidate outdated translations atomically
      if (shouldInvalidateTranslations) {
        const existingTranslations = this.db
          .prepare('SELECT language_code FROM prescription_translations WHERE prescription_id = ? AND is_stale = 0')
          .all(prescriptionId) as Array<{ language_code: string }>;
        invalidatedLanguages = existingTranslations.map((t) => t.language_code);

        this.db
          .prepare(`
            UPDATE prescription_translations
            SET is_stale = 1, invalidated_at = ?
            WHERE prescription_id = ?
          `)
          .run(now, prescriptionId);

        this.db
          .prepare(`
            UPDATE understanding_check_quizzes
            SET is_stale = 1, invalidated_at = ?
            WHERE prescription_id = ?
          `)
          .run(now, prescriptionId);

        this.db
          .prepare(`
            UPDATE understanding_check_attempts
            SET is_stale = 1
            WHERE prescription_id = ?
          `)
          .run(prescriptionId);
      }
    });

    tx();

    const updatedRecord = this.hydrateRow(
      this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(prescriptionId)
    )!;

    return {
      record: updatedRecord,
      correctionsRecorded,
      invalidatedLanguages,
    };
  }

  /**
   * Persist refreshed non-verified reference medication education onto reviewed_json_enc
   * after pharmacist corrections or re-enrichment.
   */
  public refreshReviewedEducation(
    prescriptionId: string,
    enrichedAnalysis: PrescriptionAnalysisResult
  ): StoredPrescriptionRecord | null {
    const row = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(prescriptionId) as any;
    if (!row) return null;
    const now = new Date().toISOString();
    const column = row.reviewed_json_enc ? 'reviewed_json_enc' : 'extracted_json_enc';
    this.db
      .prepare(`UPDATE prescriptions SET ${column} = ?, updated_at = ? WHERE id = ?`)
      .run(this.crypto.encrypt(JSON.stringify(enrichedAnalysis)), now, prescriptionId);
    return this.hydrateRow(
      this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(prescriptionId)
    );
  }

  /**
   * Retrieve fresh cached translation matching current reviewed_version and verification_status
   */
  public getFreshTranslation(
    prescriptionId: string,
    languageCode: string,
    expectedVersion: number,
    expectedStatus: VerificationStatus
  ): any | null {
    const row = this.db
      .prepare(`
        SELECT translated_json_enc, source_version, review_status_at_translation, is_stale
        FROM prescription_translations
        WHERE prescription_id = ? AND language_code = ?
      `)
      .get(prescriptionId, languageCode) as any;

    if (!row) return null;
    if (row.is_stale) return null;
    if (Number(row.source_version || 0) !== Number(expectedVersion)) return null;
    if (row.review_status_at_translation !== expectedStatus) return null;

    return JSON.parse(this.crypto.decrypt(row.translated_json_enc));
  }

  /**
   * Retrieve all fresh verified translations already cached for a verified prescription (no AI call)
   */
  public getFreshVerifiedTranslationsMap(
    prescriptionId: string,
    actorUid: string,
    actorRole: UserRole
  ): { translations: Record<string, any> | null; forbidden: boolean } {
    const access = this.getByIdForActor(prescriptionId, actorUid, actorRole);
    if (access.forbidden) {
      return { translations: null, forbidden: true };
    }
    if (!access.record || access.record.verificationStatus !== 'verified') {
      return { translations: null, forbidden: false };
    }

    const rows = this.db
      .prepare(`
        SELECT language_code, translated_json_enc, source_version, review_status_at_translation, is_stale
        FROM prescription_translations
        WHERE prescription_id = ? AND is_stale = 0 AND review_status_at_translation = 'verified'
      `)
      .all(prescriptionId) as any[];

    const translations: Record<string, any> = {};
    for (const r of rows) {
      if (Number(r.source_version || 0) === Number(access.record.reviewedVersion)) {
        translations[r.language_code] = JSON.parse(this.crypto.decrypt(r.translated_json_enc));
      }
    }

    return { translations, forbidden: false };
  }

  /**
   * Store translated prescription payload in prescription_translations with version & status stamp
   */
  public saveTranslation(
    prescriptionId: string,
    actorUid: string,
    actorRole: UserRole,
    languageCode: string,
    translatedPayload: any,
    options?: { sourceVersion?: number; reviewStatus?: VerificationStatus }
  ): { saved: boolean; forbidden: boolean } {
    const access = this.getByIdForActor(prescriptionId, actorUid, actorRole);
    if (access.forbidden) {
      return { saved: false, forbidden: true };
    }
    if (!access.record) {
      return { saved: false, forbidden: false };
    }

    const sourceVersion = options?.sourceVersion ?? access.record.reviewedVersion;
    const reviewStatus = options?.reviewStatus ?? access.record.verificationStatus;
    const stampedPayload =
      translatedPayload && typeof translatedPayload === 'object'
        ? { ...translatedPayload, verificationStatus: reviewStatus }
        : translatedPayload;

    const encrypted = this.crypto.encrypt(JSON.stringify(stampedPayload));
    const now = new Date().toISOString();

    this.db
      .prepare(`
        INSERT INTO prescription_translations (
          id, prescription_id, language_code, translated_json_enc,
          source_version, review_status_at_translation, is_stale, invalidated_at, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)
        ON CONFLICT(prescription_id, language_code) DO UPDATE SET
          translated_json_enc = excluded.translated_json_enc,
          source_version = excluded.source_version,
          review_status_at_translation = excluded.review_status_at_translation,
          is_stale = 0,
          invalidated_at = NULL,
          created_at = excluded.created_at
      `)
      .run(uuidv4(), prescriptionId, languageCode, encrypted, sourceVersion, reviewStatus, now);

    return { saved: true, forbidden: false };
  }

  private applyCorrectionPayload(
    base: PrescriptionAnalysisResult,
    corrections?: PharmacistCorrectionPayload
  ): PrescriptionAnalysisResult {
    const clone: PrescriptionAnalysisResult = JSON.parse(JSON.stringify(base));
    if (!corrections) return clone;

    const sanitizeText = (val: unknown, max = 300, fallback = 'Not Specified') => {
      if (typeof val !== 'string') return fallback;
      const trimmed = val.trim().slice(0, max);
      return trimmed || fallback;
    };

    if (corrections.doctorName !== undefined) {
      const val = sanitizeText(corrections.doctorName, 120);
      clone.doctorName = val;
      clone.prescriptionDetails = { ...(clone.prescriptionDetails || {}), doctorName: val };
    }
    if (corrections.clinicOrHospital !== undefined) {
      const val = sanitizeText(corrections.clinicOrHospital, 160);
      clone.clinicOrHospital = val;
      clone.prescriptionDetails = { ...(clone.prescriptionDetails || {}), hospitalName: val };
    }
    if (corrections.patientName !== undefined) {
      const val = sanitizeText(corrections.patientName, 120);
      clone.patientName = val;
      clone.prescriptionDetails = { ...(clone.prescriptionDetails || {}), patientName: val };
    }
    if (corrections.date !== undefined) {
      const val = sanitizeText(corrections.date, 80);
      clone.date = val;
      clone.prescriptionDetails = { ...(clone.prescriptionDetails || {}), prescriptionDate: val };
    }
    if (corrections.generalInstructions !== undefined) {
      const val = sanitizeText(corrections.generalInstructions, 1200, '');
      clone.generalInstructions = val;
      clone.prescriptionDetails = { ...(clone.prescriptionDetails || {}), instructions: val };
    }

    if (Array.isArray(corrections.medicines)) {
      const baseMeds: MedicineItem[] =
        (clone.medicineAnalysis && clone.medicineAnalysis.length > 0
          ? clone.medicineAnalysis
          : clone.medicines) || [];

      const updatedMeds: MedicineItem[] = corrections.medicines.map((edited, idx) => {
        const existing = baseMeds[idx];
        const medName = sanitizeText(edited.medicineName, 140, existing?.medicineName || existing?.name || 'Uncertain');
        const genericName = edited.genericName !== undefined
          ? sanitizeText(edited.genericName, 140, existing?.genericName || 'Not Specified')
          : (existing?.genericName || 'Not Specified');
        const strength = edited.strength !== undefined
          ? sanitizeText(edited.strength, 80, '')
          : (existing?.strength || '');
        const dosage = sanitizeText(edited.dosage, 120, existing?.dailyDose || existing?.dosage || 'Not Specified');
        const frequency = sanitizeText(edited.frequency, 120, existing?.frequency || 'Not Specified');
        const timing = sanitizeText(edited.timing, 120, existing?.timing || 'Not Specified');
        const duration = sanitizeText(edited.duration, 120, existing?.duration || 'Not Specified');
        const instructions = edited.doctorInstructions !== undefined
          ? sanitizeText(edited.doctorInstructions, 500, '')
          : (existing?.doctorInstructions || '');
        const uncertaintyFlag =
          typeof edited.uncertaintyFlag === 'boolean'
            ? edited.uncertaintyFlag
            : Boolean(existing?.uncertaintyFlag);

        const formulation =
          (edited as any).formulation !== undefined
            ? sanitizeText((edited as any).formulation, 80, extractFormulation(medName, dosage, instructions))
            : (existing?.formulation || extractFormulation(medName, dosage, instructions));
        const calculatedDailyDose = uncertaintyFlag
          ? null
          : calculateSafeDailyDose({ prescribedDose: dosage, frequency, strength });

        const prevName = String(existing?.medicineName || existing?.name || '').trim().toLowerCase();
        const prevGen = String(existing?.genericName || '').trim().toLowerCase();
        const identityOrUncertaintyChanged =
          medName.trim().toLowerCase() !== prevName ||
          genericName.trim().toLowerCase() !== prevGen ||
          Boolean(existing?.uncertaintyFlag) !== uncertaintyFlag;

        return {
          name: medName,
          medicineName: medName,
          genericName,
          strength,
          formulation,
          uses: identityOrUncertaintyChanged ? 'Not Specified' : (existing?.uses || 'Not Specified'),
          dosage,
          dailyDose: dosage,
          calculatedDailyDose,
          frequency,
          timing,
          duration,
          description: identityOrUncertaintyChanged ? 'Not Specified' : (existing?.description || existing?.shortDescription || ''),
          shortDescription: identityOrUncertaintyChanged ? 'Not Specified' : (existing?.shortDescription || existing?.description || ''),
          sideEffects: identityOrUncertaintyChanged ? [] : (existing?.sideEffects || []),
          warnings: identityOrUncertaintyChanged ? [] : (existing?.warnings || []),
          doctorInstructions: instructions,
          uncertaintyFlag,
          education: identityOrUncertaintyChanged || uncertaintyFlag ? undefined : existing?.education,
        };
      });

      clone.medicines = updatedMeds;
      clone.medicineAnalysis = updatedMeds;
      clone.prescriptionDetails = {
        ...(clone.prescriptionDetails || {}),
        medicineName: updatedMeds.map((m) => m.medicineName || m.name).join(', '),
      };
    }

    return clone;
  }

  private diffAnalyses(
    prev: PrescriptionAnalysisResult,
    next: PrescriptionAnalysisResult
  ): Array<{ medicineIndex: number | null; fieldName: string; originalValue: string; correctedValue: string }> {
    const diffs: Array<{
      medicineIndex: number | null;
      fieldName: string;
      originalValue: string;
      correctedValue: string;
    }> = [];

    const checkField = (
      medicineIndex: number | null,
      fieldName: string,
      a: unknown,
      b: unknown
    ) => {
      const sA = String(a ?? '').trim();
      const sB = String(b ?? '').trim();
      if (sA !== sB) {
        diffs.push({ medicineIndex, fieldName, originalValue: sA, correctedValue: sB });
      }
    };

    checkField(
      null,
      'doctorName',
      prev.prescriptionDetails?.doctorName || prev.doctorName,
      next.prescriptionDetails?.doctorName || next.doctorName
    );
    checkField(
      null,
      'clinicOrHospital',
      prev.prescriptionDetails?.hospitalName || prev.clinicOrHospital,
      next.prescriptionDetails?.hospitalName || next.clinicOrHospital
    );
    checkField(
      null,
      'patientName',
      prev.prescriptionDetails?.patientName || prev.patientName,
      next.prescriptionDetails?.patientName || next.patientName
    );
    checkField(
      null,
      'date',
      prev.prescriptionDetails?.prescriptionDate || prev.date,
      next.prescriptionDetails?.prescriptionDate || next.date
    );
    checkField(
      null,
      'generalInstructions',
      prev.prescriptionDetails?.instructions || prev.generalInstructions,
      next.prescriptionDetails?.instructions || next.generalInstructions
    );

    const prevMeds =
      (prev.medicineAnalysis && prev.medicineAnalysis.length > 0 ? prev.medicineAnalysis : prev.medicines) || [];
    const nextMeds =
      (next.medicineAnalysis && next.medicineAnalysis.length > 0 ? next.medicineAnalysis : next.medicines) || [];
    const maxLen = Math.max(prevMeds.length, nextMeds.length);

    for (let i = 0; i < maxLen; i++) {
      const p = prevMeds[i];
      const n = nextMeds[i];
      checkField(i, 'medicineName', p?.medicineName || p?.name || '', n?.medicineName || n?.name || '');
      checkField(i, 'genericName', p?.genericName || '', n?.genericName || '');
      checkField(i, 'strength', p?.strength || '', n?.strength || '');
      checkField(i, 'dosage', p?.dailyDose || p?.dosage || '', n?.dailyDose || n?.dosage || '');
      checkField(i, 'frequency', p?.frequency || '', n?.frequency || '');
      checkField(i, 'timing', p?.timing || '', n?.timing || '');
      checkField(i, 'duration', p?.duration || '', n?.duration || '');
      checkField(i, 'doctorInstructions', p?.doctorInstructions || '', n?.doctorInstructions || '');
      checkField(i, 'uncertaintyFlag', Boolean(p?.uncertaintyFlag), Boolean(n?.uncertaintyFlag));
    }

    return diffs;
  }

  private hydrateRow(row: any): StoredPrescriptionRecord | null {
    if (!row) return null;

    const originalRaw: PrescriptionAnalysisResult = JSON.parse(
      this.crypto.decrypt(row.extracted_json_enc)
    );
    const originalAnalysis: PrescriptionAnalysisResult = {
      ...originalRaw,
      verificationStatus: 'pending_verification',
    };

    const reviewedRaw: PrescriptionAnalysisResult | null = row.reviewed_json_enc
      ? JSON.parse(this.crypto.decrypt(row.reviewed_json_enc))
      : null;

    const verificationStatus = (row.verification_status || 'pending_verification') as VerificationStatus;

    const effectiveAnalysis: PrescriptionAnalysisResult = {
      ...(reviewedRaw || originalAnalysis),
      verificationStatus,
    };

    const reviewedAnalysis = reviewedRaw
      ? { ...reviewedRaw, verificationStatus }
      : null;

    const doctorName = this.crypto.decrypt(row.doctor_name_enc) || 'Not Specified';
    const clinicOrHospital = this.crypto.decrypt(row.clinic_or_hospital_enc) || 'Not Specified';
    const patientName = this.crypto.decrypt(row.patient_name_enc) || 'Not Specified';

    const medList =
      (effectiveAnalysis.medicineAnalysis && effectiveAnalysis.medicineAnalysis.length > 0
        ? effectiveAnalysis.medicineAnalysis
        : effectiveAnalysis.medicines) || [];
    const medicineNames = medList.map((m) => m.medicineName || m.name).filter(Boolean);
    const instructions =
      effectiveAnalysis.prescriptionDetails?.instructions || effectiveAnalysis.generalInstructions || '';

    // Lookup reviewer and assigned pharmacist display names
    const reviewerRow = row.reviewed_by_uid
      ? (this.db.prepare('SELECT display_name FROM users WHERE uid = ?').get(row.reviewed_by_uid) as any)
      : null;
    const assignedRow = row.assigned_pharmacist_uid
      ? (this.db.prepare('SELECT display_name FROM users WHERE uid = ?').get(row.assigned_pharmacist_uid) as any)
      : null;

    // Document metadata check (does not read encrypted binary payload on list)
    const docMeta = this.db
      .prepare('SELECT mime_type FROM prescription_documents WHERE prescription_id = ?')
      .get(row.id) as any;

    // Correction audit entries
    const correctionRows = this.db
      .prepare('SELECT * FROM prescription_corrections WHERE prescription_id = ? ORDER BY created_at DESC')
      .all(row.id) as any[];
    const corrections: CorrectionHistoryEntry[] = correctionRows.map((c) => ({
      id: c.id,
      prescriptionId: c.prescription_id,
      verificationRecordId: c.verification_record_id || null,
      pharmacistUid: c.pharmacist_uid,
      pharmacistName: c.pharmacist_name,
      medicineIndex: c.medicine_index !== null && c.medicine_index !== undefined ? Number(c.medicine_index) : null,
      fieldName: c.field_name,
      originalValue: c.original_value_enc ? this.crypto.decrypt(c.original_value_enc) : '',
      correctedValue: c.corrected_value_enc ? this.crypto.decrypt(c.corrected_value_enc) : '',
      reason: c.reason_enc ? this.crypto.decrypt(c.reason_enc) : null,
      createdAt: c.created_at,
    }));

    // Verification record timeline
    const verificationRows = this.db
      .prepare('SELECT * FROM verification_records WHERE prescription_id = ? ORDER BY created_at DESC')
      .all(row.id) as any[];
    const verificationHistory: VerificationRecordEntry[] = verificationRows.map((v) => ({
      id: v.id,
      prescriptionId: v.prescription_id,
      pharmacistUid: v.pharmacist_uid,
      reviewerName: v.reviewer_name || 'Pharmacist',
      decision: v.decision,
      previousStatus: v.previous_status || 'pending_verification',
      newStatus: v.new_status || verificationStatus,
      notes: v.notes_enc ? this.crypto.decrypt(v.notes_enc) : null,
      reviewedVersion: Number(v.reviewed_version || 0),
      createdAt: v.created_at,
    }));

    // Cached translation metadata
    const transRows = this.db
      .prepare(`
        SELECT language_code, source_version, review_status_at_translation, is_stale, invalidated_at, created_at
        FROM prescription_translations
        WHERE prescription_id = ?
      `)
      .all(row.id) as any[];

    const cachedTranslations: CachedTranslationMeta[] = transRows.map((tr) => ({
      languageCode: tr.language_code,
      sourceVersion: Number(tr.source_version || 0),
      reviewStatusAtTranslation: (tr.review_status_at_translation || 'pending_verification') as VerificationStatus,
      isStale: Boolean(tr.is_stale),
      invalidatedAt: tr.invalidated_at || null,
      createdAt: tr.created_at,
    }));

    const staleTranslationLanguages = cachedTranslations
      .filter((tr) => tr.isStale)
      .map((tr) => tr.languageCode);

    return {
      id: row.id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      userId: row.owner_uid,
      fileName: row.file_name || 'Prescription',
      doctorName,
      clinicOrHospital,
      patientName,
      date: row.prescription_date || effectiveAnalysis.date || 'Not Specified',
      medicineCount: medicineNames.length,
      medicineNames,
      summary: `${medicineNames.length} medication(s) extracted.${instructions && instructions !== 'Not Specified' ? ` ${instructions.slice(0, 80)}` : ''}`,
      verificationStatus,
      assignedPharmacistUid: row.assigned_pharmacist_uid || null,
      assignedPharmacistName: assignedRow?.display_name || null,
      verifiedByUid: row.verified_by_uid || null,
      verifiedAt: row.verified_at || null,
      reviewedByUid: row.reviewed_by_uid || null,
      reviewedByName: reviewerRow?.display_name || null,
      reviewedAt: row.reviewed_at || null,
      reviewNotes: row.review_notes_enc ? this.crypto.decrypt(row.review_notes_enc) : null,
      reviewedVersion: Number(row.reviewed_version || 0),
      translationVersion: Number(row.translation_version || 1),
      hasPharmacistCorrections: Boolean(reviewedAnalysis) || corrections.length > 0,
      hasOriginalDocument: Boolean(docMeta),
      documentMimeType: docMeta?.mime_type || null,
      analysis: effectiveAnalysis,
      originalAnalysis,
      reviewedAnalysis,
      corrections,
      verificationHistory,
      cachedTranslations,
      staleTranslationLanguages,
    };
  }
}

export const prescriptionRepository = new PrescriptionRepository();
