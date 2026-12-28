# MedLingo AI (`AI – Medical Translator`)

AI-assisted medical prescription scanner, multilingual patient explainer (10 languages including Urdu RTL), pharmacist verification workflow, interactive teach-back check, and encrypted read-only offline PWA vault.

> **Medical Disclaimer:** MedLingo AI is an informational and educational aid only. It does not provide medical diagnoses, prescribing advice, medicine substitutions, or clinical clearance, and never replaces a licensed pharmacist or physician.

---

## Key Capabilities

1. **Prescription Capture & Structured Extraction (`Scanner`):** Upload images (`JPG`, `PNG`, `WEBP`) or `PDF`s or use camera capture; extracts medicines, dosage, frequency, timing, duration, instructions, and uncertainty flags. New extractions default to `pending_verification`.
2. **Pharmacist Review & Correction (`PharmacistDashboard`):** Server-assigned verified pharmacists inspect side-by-side original encrypted prescription documents and raw OCR text, record field-level corrections with optimistic concurrency locking, and **Approve**, **Reject**, or **Request Clarification** with full audit trails.
3. **10-Language Patient Translation (`Translator` & `PrescriptionResultCard`):** Supports **English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, and Urdu (RTL)** across UI and prescription explanations, tracking whether translations come from pharmacist-verified records and invalidating stale translations upon pharmacist edits.
4. **Interactive Understanding Check (`UnderstandingCheckModal`):** Generates 3–5 grounded multiple-choice teach-back questions (with `"I don't know"`, TTS read-aloud, AI safety validation + deterministic fallback, encrypted server grading, and non-clearance summaries) strictly on verified, low-uncertainty prescriptions.
5. **Medicine Search, Medical Chat & Voice (`MedicineSearch`, `ChatAssistant`, `VoiceButton`):** Patient-friendly medicine explanations, prescription-scoped Q&A, Web Speech text-to-speech and speech-to-text.
6. **PWA & Encrypted Offline Vault (Phase 6):**
   - Versioned **static-only Service Worker** ([public/sw.js](file:///d:/umar%20projacts/clg%20projact/public/sw.js)) — never caches `/api*` calls or `Authorization` headers.
   - Explicit opt-in **"Save for Offline"** on verified prescriptions encrypts records client-side into IndexedDB using PBKDF2-SHA256 (`210,000` iterations) + non-extractable in-memory **AES-256-GCM** keys (`offlineVault.ts`).
   - Enforces fail-closed unlock, 14-day conservative expiry, 5-minute inactivity auto-lock, automatic IndexedDB cleanup on logout, offline guards disabling online AI/auth tools, and automatic reconnection reconciliation (`offlineSyncService.ts`).

---

## Prerequisites

- **Node.js:** `v20+` (verified on `v22.20.0`)
- **npm:** `v10+`
- **Firebase Project:** Web App credentials + Email/Password & Google Sign-In enabled + Service Account JSON for Firebase Admin SDK
- **At least one AI Provider Key (Server-Side):** `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, or `XAI_API_KEY`

---

## Installation & Configuration

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create local `.env` from sanitized template:**
   ```bash
   cp .env.example .env
   ```
   Fill in your local values inside `.env` (never commit `.env` or service account keys):
   - AI keys: `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, and/or `XAI_API_KEY`
   - Encryption secret (32-byte hex): `DB_ENCRYPTION_KEY=<64-char-hex>` (generate via `openssl rand -hex 32`)
   - Firebase Web (`VITE_FIREBASE_*`) variables
   - Firebase Admin (`FIREBASE_SERVICE_ACCOUNT_PATH=<path-to-private-json>` or `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`)

---

## Running Locally

### Development Mode (Vite + Express on localhost)
```bash
npm run dev
```
- **Frontend UI:** `http://localhost:5173` (or `http://127.0.0.1:5173`)
- **Backend API:** `http://127.0.0.1:3000`
- Check backend & Firebase Admin status: `GET http://127.0.0.1:3000/api/health`

### Production / PWA Offline Mode Test
Service Worker offline caching and production bundle optimization require the built production output:
```bash
npm run build
npm start
```
- Access the unified production server & PWA at `http://127.0.0.1:3000`.

---

## Role Provisioning (Patient vs Pharmacist)

- All public registrations via Sign Up default strictly to the **`patient`** role.
- To promote a verified pharmacist account securely through the trusted administrative workflow, run a local Firebase Admin + `userService.assignPharmacistRole(uid)` script against your verified pharmacist UID and set the Firebase custom claim `{ role: 'pharmacist' }`. Patients cannot self-promote.

---

## Verification & Checks

Run TypeScript checks and full build:
```bash
npx tsc --noEmit
npx tsc -p tsconfig.server.json --noEmit
npm run build
```

---

## Backup & Restoration Notes

Sanitized backups exclude `.env`, `secrets/`, `server/data/*.db*`, `node_modules/`, `dist/`, and test artifacts. To restore from a sanitized backup:
1. Extract the backup folder/ZIP into your project directory.
2. Run `npm install`.
3. Recreate `.env` from `.env.example` with fresh `DB_ENCRYPTION_KEY`, Firebase credentials, and AI keys.
4. Run `npm run build` and `npm run dev` (or `npm start`); SQLite schema migrations (`v1`–`v4`) initialize automatically on first startup.

---

## License & Evaluation Scope

Developed as a final-year B.Tech Software Engineering & AI Healthcare project (`AI – Medical Translator`). Not certified for autonomous clinical deployment.
