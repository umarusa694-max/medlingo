# Phase 3 Report — Authentication, RBAC & Persistent SQLite Database

**Project:** AI – Medical Translator (MedLingo AI)  
**Date:** 2026-12-23  
**Phase Status:** Backend & Live Firebase Auth Verified (Manual Browser Check Requested for Google Popup & Inbox Link Flows; Pending Approval for Phase 4)  

---

## 1. Implementation Summary

Phase 3 replaced runtime JSON history persistence (`server/data/history.json`) with a structured, transactional **SQLite** database (`better-sqlite3`), implemented **AES-256-GCM field-level encryption at rest** for sensitive patient/prescription data, added **Firebase Admin SDK** ID token verification and email-verification enforcement on the backend, implemented **Role-Based Access Control (RBAC)** for `patient` and `pharmacist` roles, wired frontend **Protected Routes**, and created a **Pharmacist Verification Queue** foundation for Phase 4.

Firebase Web App credentials (`VITE_FIREBASE_*` for project `medlingo-ai`) and Firebase Admin SDK (`FIREBASE_SERVICE_ACCOUNT_PATH` pointing to the external secrets directory outside the repository) are now configured in the local `.env`. `/api/health` confirms `firebaseAdminConfigured: true`, and all protected backend endpoints enforce real Firebase JWT verification.

---

## 2. Modified & Newly Created Files

### Newly Created Backend Files
- `server/services/cryptoService.ts` — AES-256-GCM field-level encryption/decryption (`enc:v1:...`) and HMAC-SHA256 email hashing.
- `server/db/migrations.ts` — Idempotent schema migration runner (`schema_migrations` table, 8 tables, foreign keys, indexes).
- `server/db/database.ts` — `better-sqlite3` database initializer (`PRAGMA foreign_keys = ON`, `WAL` mode, restrictive permissions).
- `server/db/migrateLegacyHistory.ts` — Non-destructive, repeatable migration of `server/data/history.json` into `legacy_quarantine_prescriptions`.
- `server/services/auditService.ts` — Parameterized security audit logging (zero secrets or medical content logged).
- `server/services/userService.ts` — Verified user sync (`patient` default), display-name updates, and admin-only pharmacist promotion helper.
- `server/services/prescriptionRepository.ts` — Encrypted SQLite CRUD for prescriptions, medicines, translations, and pharmacist assignments.
- `server/middleware/auth.ts` — Firebase Admin SDK initialization (`firebase-admin/app`, `firebase-admin/auth`), `requireAuth`, and `requireRole` middleware.
- `server/app.ts` — Modular, testable Express app factory with protected RBAC endpoints and security controls.
- `server/scripts/assignPharmacistRole.ts` — Trusted administrative CLI tool for promoting verified users to `pharmacist`.

### Newly Created Frontend Files
- `src/components/common/ProtectedRoute.tsx` — Client route guard enforcing authenticated non-guest status, email verification, server auth readiness, and RBAC role check.
- `src/pages/PharmacistDashboard.tsx` — Role-protected Pharmacist Dashboard foundation showing explicitly assigned prescriptions and Phase 4 placeholder notice.

### Modified Files
- `package.json` / `package-lock.json` — Added `firebase-admin`, `better-sqlite3`, and `@types/better-sqlite3`.
- `.env.example` — Documented `FIREBASE_SERVICE_ACCOUNT_PATH`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `SQLITE_DB_PATH`, and `DB_ENCRYPTION_KEY`.
- `.gitignore` — Excluded `*.db`, `*.db-wal`, `*.db-shm`, `server/data/.db.key`, and Firebase service account JSON files.
- `server.ts` — Runs `migrateLegacyHistory(db)` on startup and mounts `createApp()`.
- `server/services/prescriptionService.ts` — Migrated persistence from `history.json` to SQLite `PrescriptionRepository` with verified `ownerUid` and forced `pending_verification`.
- `src/types/index.ts` — Added `UserRole`, `VerificationStatus`, and expanded `UserProfile` / `HistoryItem`.
- `src/services/firebase.ts` — Exported `sendEmailVerification` and `reload`.
- `src/services/api.ts` — Added `setApiTokenGetter` and attaches `Authorization: Bearer <idToken>` on protected requests; removed client-supplied `userId` parameters; added `getMe`, `updateProfile`, and `getPharmacistAssigned`.
- `src/context/AuthContext.tsx` — Syncs verified Firebase users with `/api/auth/me`, handles email verification & resend, tracks `isServerAuthReady`, and isolates Guest Demo mode (`role: 'guest'`).
- `src/pages/Auth/Login.tsx` & `src/pages/Auth/SignUp.tsx` — Added email verification flows, Patient default role notice, and clear Firebase-unconfigured messaging.
- `src/components/common/Navbar.tsx` — Role-based navigation (`Pharmacist Queue` shown only when `role === 'pharmacist'`).
- `src/App.tsx` — Wrapped `scanner`, `history`, and `pharmacist` routes with `<ProtectedRoute>`.
- `src/pages/Dashboard.tsx`, `src/pages/Scanner.tsx`, `src/pages/History.tsx`, `src/pages/Settings.tsx` — Integrated authenticated session checks, `Pending Verification` badges, owner-only delete controls, and editable display name for verified accounts.
- `src/translations/{en,te,hi,ta,kn,ml,mr,bn,gu,ur}.ts` — Added 29 Phase 3 UI keys (`297` keys each, `0` missing, `0` extra).

---

## 3. SQLite Database Schema

Standard `better-sqlite3` SQLite does **not** encrypt database files by default; therefore, sensitive columns (`*_enc`) are encrypted at rest with **AES-256-GCM** via `CryptoService` before insertion.

| Table | Key Columns | Purpose & Relations |
|---|---|---|
| `schema_migrations` | `version PK`, `name`, `applied_at` | Idempotent schema version tracking |
| `users` | `uid PK`, `email_enc`, `email_hash`, `display_name`, `role ('patient' \| 'pharmacist')`, `email_verified`, `pharmacist_license_verified` | Authenticated users; public signups default to `patient` |
| `prescriptions` | `id PK`, `owner_uid FK->users`, `file_name`, `mime_type`, `ocr_confidence`, `is_uncertain`, `verification_status` (default `'pending_verification'`), `provider_used`, `assigned_pharmacist_uid FK->users`, `doctor_name_enc`, `clinic_or_hospital_enc`, `patient_name_enc`, `prescription_date`, `extracted_json_enc`, `raw_ocr_text_enc`, `verified_by_uid`, `verified_at`, timestamps | Core prescription records (encrypted payloads) |
| `prescription_medicines` | `id PK`, `prescription_id FK->prescriptions ON DELETE CASCADE`, `position`, `medicine_name`, `generic_name`, `dosage`, `frequency`, `timing`, `duration`, `instructions_enc`, `uncertainty_flag` | Structured medicine breakdown |
| `prescription_translations` | `id PK`, `prescription_id FK->prescriptions ON DELETE CASCADE`, `language_code`, `translated_json_enc`, `UNIQUE(prescription_id, language_code)` | Cached encrypted prescription translations |
| `pharmacist_assignments` | `id PK`, `prescription_id FK`, `pharmacist_uid FK`, `assigned_by`, `status ('active' \| 'completed' \| 'revoked')`, `UNIQUE(prescription_id, pharmacist_uid)` | Explicit pharmacist-to-prescription assignment |
| `verification_records` | `id PK`, `prescription_id FK`, `pharmacist_uid FK`, `decision`, `notes_enc`, `created_at` | Foundation table for Phase 4 pharmacist audit trail |
| `audit_logs` | `id PK`, `actor_uid`, `actor_role`, `action`, `resource_type`, `resource_id`, `outcome`, `ip_address`, `metadata_json`, `created_at` | Security & access audit log (zero secrets/medical text) |
| `legacy_quarantine_prescriptions` | `id PK`, `legacy_user_id`, `file_name`, `quarantine_reason`, `encrypted_payload`, `migrated_at` | Quarantined legacy `history.json` entries (never exposed) |

---

## 4. Authentication & RBAC Architecture

```text
[Firebase Auth Client (React)]
   ├─ Email/Password Sign-Up -> sendEmailVerification() -> defaults to Patient
   ├─ Google Sign-In / Verified Email Login -> getIdToken()
   └─ Guest Demo -> Isolated local mode (no Bearer token, no private routes)
         │
         ▼  Authorization: Bearer <Firebase ID Token>
[Express Middleware: server/middleware/auth.ts]
   ├─ Firebase Admin NOT configured -> HTTP 503 AUTH_NOT_CONFIGURED (routes locked)
   ├─ Missing/Invalid/Expired token -> HTTP 401 AUTH_REQUIRED / INVALID_TOKEN / TOKEN_EXPIRED
   ├─ email_verified === false -> HTTP 403 EMAIL_NOT_VERIFIED
   └─ Verified token -> UserService.syncVerifiedUser() -> req.authUser (uid + trusted DB/claim role)
```

### Role Permission Matrix

| Capability / Endpoint | Guest Demo | Patient (Verified) | Pharmacist (Admin-Assigned) | Trusted Admin CLI |
|---|---|---|---|---|
| Public Health / Languages / Educational Search / Manual Translate / AI Chat | Allowed | Allowed | Allowed | N/A |
| Upload & Analyze Prescription (`POST /api/analyze`) | **Denied (401/503)** | Own records only (`pending_verification`) | Own records only (`pending_verification`) | N/A |
| List History (`GET /api/history`) | **Denied** | Own records only (`owner_uid = uid`) | Explicitly assigned records only | N/A |
| Read Single Prescription (`GET /api/history/:id`) | **Denied** | Own record only (`403` otherwise) | Explicitly assigned record only (`403` otherwise) | N/A |
| Delete Prescription (`DELETE /api/history/:id`) | **Denied** | Own record only | **Denied (403)** | N/A |
| Pharmacist Queue (`GET /api/pharmacist/assigned`) | **Denied** | **Denied (403)** | Explicitly assigned records only | N/A |
| Approve / Correct Prescriptions | Deferred to Phase 4 | Deferred to Phase 4 | Deferred to Phase 4 | N/A |
| Assign `pharmacist` Role | **Forbidden (403)** | **Forbidden (403)** | **Forbidden (403)** | `assignPharmacistRole.ts` |

---

## 5. Security Improvements

1. **Zero Trust in Client Identity/Roles:** Backend ignores any client-supplied `userId` or `role`; `POST /api/auth/profile` explicitly rejects role/uid fields (`403 ROLE_MODIFICATION_FORBIDDEN`) and records an audit event.
2. **AES-256-GCM Encryption at Rest:** Sensitive PII and extracted clinical JSON payloads are encrypted with a 256-bit key (`DB_ENCRYPTION_KEY` env or local `.gitignored` `server/data/.db.key`).
3. **Quarantined Legacy Migration:** Original `server/data/history.json` (`8` records) remains preserved untouched on disk while migrated copies are encrypted in `legacy_quarantine_prescriptions`, inaccessible via public or user endpoints.
4. **Parameterized SQLite Queries:** Every query uses `?` parameter binding via `better-sqlite3`.
5. **Audit Trail:** Successful and denied access/escalation attempts are logged in `audit_logs` without storing tokens or prescription contents.

---

## 6. Actual Test Results (Real vs. Mocked vs. Untested)

### Real Live Integration & Build Verification (Executed Against Real Firebase + Real Express + Real SQLite)
- `npx tsc --noEmit`: **PASS (`exit 0`)**
- `npx tsc -p tsconfig.server.json --noEmit`: **PASS (`exit 0`)**
- `npm run build`: **PASS (`exit 0`)** (`dist/client` + `dist/server`)
- Translation Key Parity Check: **PASS** — all 10 files in `src/translations/*.ts` have **297 keys, 0 missing, 0 extra**.
- Live Unmocked Express Server (`127.0.0.1:3000`) & Vite Proxy (`127.0.0.1:5173`):
  - `GET /api/health`: `HTTP 200`, `auth.firebaseAdminConfigured: true` (initialized from `FIREBASE_SERVICE_ACCOUNT_PATH`).
  - `POST /api/configure-keys`: **Blocked with `HTTP 403 ENDPOINT_DISABLED`**.
  - Real Migration Check on `server/data/medlingo.db`: `historyJsonCount: 8`, `quarantinedCount: 8`, `activePrescriptionsCount: 0` (original `server/data/history.json` preserved).
- **Live Firebase Auth + RBAC + Synthetic Upload End-to-End Suite (`L1`–`L7` against live Firebase `medlingo-ai` & `127.0.0.1:3000`, temporary synthetic accounts deleted afterward):**
  - `L1_UNAUTH_AND_INVALID_TOKEN_REJECTED`: **PASS** — Missing token and malformed JWT rejected (`401`).
  - `L2_REAL_SIGNUP_UNVERIFIED_BLOCK_AND_PW_RESET_DISPATCH`: **PASS** — `createUserWithEmailAndPassword` issued real Firebase JWT -> `/api/auth/me` rejected with `403 EMAIL_NOT_VERIFIED`; `sendPasswordResetEmail` succeeded via Firebase Auth API.
  - `L3_REAL_LOGIN_DEFAULT_PATIENT_AND_NO_ESCALATION`: **PASS** — `signInWithEmailAndPassword` verified JWT on `/api/auth/me` -> `role: 'patient'`; self-promotion via `POST /api/auth/profile` `{ role: 'pharmacist' }` blocked (`403 ROLE_MODIFICATION_FORBIDDEN`).
  - `L4_AUTHENTICATED_SYNTHETIC_UPLOAD_AND_OWN_HISTORY`: **PASS** — Authenticated Patient A uploaded synthetic PNG prescription to `POST /api/analyze` (`200`, `verificationStatus: 'pending_verification'`), retrieved own record on `GET /api/history` (`1` item), and was blocked from `/api/pharmacist/assigned` (`403`).
  - `L5_PATIENT_B_OWNERSHIP_ISOLATION`: **PASS** — Authenticated Patient B saw `0` records on `GET /api/history` and received `403` attempting to read or delete Patient A's prescription ID.
  - `L6_PHARMACIST_RBAC_AND_UNASSIGNED_DENIED`: **PASS** — Promoted synthetic pharmacist via trusted `UserService.assignPharmacistRole` + Firebase custom claims -> `/api/auth/me` returned `role: 'pharmacist'`; `/api/pharmacist/assigned` returned `0` unassigned records; `GET /api/history/:id` on Patient A's unassigned record returned `403`.
  - `L7_PATIENT_DELETE_AND_LOGOUT`: **PASS** — Patient A deleted their synthetic prescription (`200`) and `signOut` cleared client session (`currentUser === null`).

### Isolated Integration Suite with Mocked Token Verifier (Temporary SQLite DB + Synthetic Data)
- `T1_SCHEMA_MIGRATIONS`: **PASS** — All 8 tables created; re-running `runMigrations` returns 0 new migrations.
- `T2_LEGACY_MIGRATION_QUARANTINE`: **PASS** — Synthetic 3-item fixture quarantined cleanly, idempotent on re-run, source untouched, 0 rows inserted into `prescriptions`.
- `T3_AUTH_TOKENS`: **PASS** — Missing token (`401`), invalid token (`401`), expired token (`401 TOKEN_EXPIRED`), unverified email (`403 EMAIL_NOT_VERIFIED`), valid token (`200`, role=`patient`).
- `T4_PRIVILEGE_ESCALATION_BLOCKED`: **PASS** — `POST /api/auth/profile` with `{ role: 'pharmacist' }` rejected (`403 ROLE_MODIFICATION_FORBIDDEN`), role stayed `patient`.
- `T5_ENCRYPTION_PENDING_AND_PATIENT_IDOR`: **PASS** — Raw SQLite row verified encrypted (`enc:v1:...`), `verification_status === 'pending_verification'`, Patient B blocked from Patient A's records (`0` listed, `403` read/delete), Patient A blocked from pharmacist route (`403`).
- `T6_PHARMACIST_RBAC_ISOLATION`: **PASS** — Unassigned records hidden & `403`; after `assignToPharmacist`, assigned pharmacist can read (`200`) but cannot delete (`403`).
- `T7_SQLI_RESISTANCE`: **PASS** — `' OR '1'='1` and `'; DROP TABLE prescriptions; --` returned `404` and left `prescriptions` intact.
- `T8_PERSISTENCE_ACROSS_RESTART`: **PASS** — Closing and reopening SQLite DB preserved encrypted prescriptions and `audit_logs`.

### Untested Features Requiring Manual User Interaction in Browser
- **Google Sign-In Popup (`signInWithPopup`):** **NOT EXECUTED** — Requires interactive Google account sign-in in a real browser window.
- **Interactive Inbox Email Verification & Password Reset Link Completion:** **NOT EXECUTED** — Firebase email/password registration and reset email dispatch succeeded, but clicking the inbox verification/reset links requires a real inbox and browser action.
- **Live Desktop & Mobile Browser UI Rendering:** **NOT EXECUTED** via Chrome DevTools MCP (`DevToolsActivePort` unavailable).

---

## 7. Remaining Limitations

1. **Manual Browser Verification Pending:** Google Sign-In popup and real-inbox verification/reset link clicks require manual confirmation in the browser at `http://127.0.0.1:5173/`.
2. **Service Account Filename Note:** On disk, the external service account file was saved as `D:/umar projacts/secrets/firebase-admin-key.json.json` (double extension from Windows Explorer); `.env` points to that exact existing path without modifying or copying the key file.
3. **Pharmacist Approval & Editing (Phase 4):** `PharmacistDashboard.tsx` intentionally displays assigned prescriptions read-only with no approval/correction endpoints yet.
4. **DB Encryption Key Management:** In dev without `DB_ENCRYPTION_KEY`, `CryptoService` generates a local key in `server/data/.db.key` (excluded from Git/backups). Production deployments should explicitly set `DB_ENCRYPTION_KEY` in `.env` / secret manager.
5. **Bundle Size:** Production JS bundle (`1,112.79 kB`) triggers Vite's chunk-size warning; route code-splitting (`React.lazy`) can be added in optimization cleanup.

---

## 8. Step-by-Step Firebase Setup Instructions (For Project Owner)

1. Go to [Firebase Console](https://console.firebase.google.com/) and create (or select) a project.
2. **Enable Authentication Providers:**
   - Open **Build -> Authentication -> Sign-in method**.
   - Enable **Email/Password** and **Google**.
3. **Configure Frontend Web App (`.env`):**
   - Go to **Project Settings -> General -> Your apps -> Web app (`</>`)**.
   - Copy values into `.env`:
     - `VITE_FIREBASE_API_KEY=...`
     - `VITE_FIREBASE_AUTH_DOMAIN=...`
     - `VITE_FIREBASE_PROJECT_ID=...`
     - `VITE_FIREBASE_STORAGE_BUCKET=...`
     - `VITE_FIREBASE_MESSAGING_SENDER_ID=...`
     - `VITE_FIREBASE_APP_ID=...`
4. **Configure Backend Firebase Admin SDK (`.env`):**
   - Go to **Project Settings -> Service accounts -> Generate new private key**.
   - Save the JSON securely outside Git (e.g., `server/data/serviceAccount.json`, which is `.gitignored`) and set in `.env`:
     - `FIREBASE_SERVICE_ACCOUNT_PATH=server/data/serviceAccount.json`
   - Also set a strong encryption secret in `.env`:
     - `DB_ENCRYPTION_KEY=<your-64-hex-char-secret>`
5. **Restart `npm run dev`** and verify `GET /api/health` shows `"firebaseAdminConfigured": true`.
6. **Promote a Verified Pharmacist (Admin CLI):**
   - First register & verify the pharmacist's user account via Sign Up, obtain their `uid` from Firebase Auth / Settings, verify their license externally, then run:
     ```powershell
     npx tsx server/scripts/assignPharmacistRole.ts <FIREBASE_UID> --verified-license
     ```
   - Have the pharmacist sign out and sign back in to refresh their verified token claims.

---

## 9. Phase 4 Readiness Assessment

**READY FOR PHASE 4** (pending external Firebase credentials for live authentication verification and user approval). The SQLite schema (`prescriptions`, `prescription_medicines`, `pharmacist_assignments`, `verification_records`, `audit_logs`), field-level encryption, RBAC middleware, and `PharmacistDashboard` foundation are verified and in place to build the Phase 4 pharmacist review, correction, and verification workflow cleanly.
