# AI – Medical Translator (MedLingo AI) — Finalized Project Scope

**Document Version:** 1.0 (Phase 1 Baseline)  
**Date:** 2026-12-22  
**Project Title:** AI – Medical Translator *(continuing existing MedLingo AI codebase)*  
**Scope Status:** Finalized College Major Project Specification  

---

## 1. Purpose & Clinical Boundary

**AI – Medical Translator (MedLingo AI)** is an educational and patient-accessibility web application that helps patients and caregivers read, verify, translate, and understand doctor prescriptions across 10 languages, supported by pharmacist verification workflows, medicine information lookup, voice assistance, patient comprehension checks, and secure offline access to verified prescriptions.

> **Strict Safety Principle:** This system is an assistive translation and comprehension tool. It does **not** diagnose conditions, predict diseases, prescribe medicines, substitute drugs, alter prescribed dosages, schedule reminders, or auto-approve uncertain extractions.

---

## 2. Finalized In-Scope Requirements (12 Core Features)

| ID | Finalized Requirement | Target Behavior & Scope Boundaries |
|---|---|---|
| **R1** | **Prescription upload through images, PDFs, and camera** | Accept `JPG`, `JPEG`, `PNG`, `WEBP`, digital/scanned `PDF`, and live WebRTC camera snapshots with clear file validation and size limits. |
| **R2** | **OCR and AI-assisted handwriting recognition** | Image preprocessing (`sharp`), local OCR (`tesseract.js`), PDF text/page extraction, and multimodal Vision AI decoding with fallback resilience and explicit confidence/uncertainty flags. |
| **R3** | **Structured medicine, dosage, frequency, and instruction extraction** | Extract prescription metadata (doctor, clinic/hospital, patient, date) and structured per-medicine fields (`medicineName`, `genericName`, `uses`, `dosage`, `frequency`, `timing`, `duration`, `doctorInstructions`, `warnings`, `sideEffects`, `uncertaintyFlag`) without inferring diagnoses. |
| **R4** | **Medical translation into 10 supported languages** | Translate both structured prescriptions and manual medical text into `en`, `te`, `hi`, `ta`, `kn`, `ml`, `mr`, `bn`, `gu`, `ur` (with RTL support for Urdu) while preserving drug brand/generic names and clinical units. |
| **R5** | **Pharmacist verification and correction** | Dedicated pharmacist workflow/role to review AI-extracted prescriptions, edit/correct misread medicine names, dosages, frequencies, timings, and instructions, mark uncertain items, and explicitly transition records from `pending_verification` to `verified` (never auto-approved). |
| **R6** | **Medicine information search** | Educational drug lookup backed by curated local drug profiles (`server/data/medicines.json`) + AI educational fallback, translatable across all 10 languages. |
| **R7** | **Interactive prescription-based AI chatbot** | Healthcare-scoped conversational assistant grounded in the user's active or verified prescription context, enforcing medical disclaimers and emergency red-flag triage (`112`/`108`/`911`/`999`). |
| **R8** | **Speech-to-text and text-to-speech assistance** | Browser Web Speech API voice input (STT) and read-aloud audio output (TTS) across supported languages for accessibility. |
| **R9** | **Patient understanding checks** | Interactive comprehension checks (e.g., short per-prescription/per-medicine confirmation questions or teach-back verification prompts) ensuring the patient understands dosage, timing, and key warnings before acknowledging receipt. |
| **R10** | **Secure offline access to previously verified prescriptions** | Client-side offline storage/caching (e.g., IndexedDB + PWA/Service Worker or encrypted browser store) scoped to authenticated users, strictly limited to prescriptions **explicitly verified** by a pharmacist. |
| **R11** | **Secure authentication, role-based access, and prescription history** | Authenticated access (Firebase Auth + backend ID token verification) with role-based access control (`patient`, `pharmacist`) and user-scoped persistent prescription history. |
| **R12** | **Responsive desktop and mobile interface** | Clean, accessible Dark/Light themed responsive UI across desktop, tablet, and mobile viewports without redesigning the established MedLingo AI visual identity. |

---

## 3. Explicitly Excluded Features (Out of Scope)

The following features are **strictly excluded** from design, prompts, APIs, and UI:

1. **Medication schedules and reminders** — No alarm clocks, push notifications, calendar reminders, or automated dose-time planners.
2. **Medical diagnosis and disease prediction** — Do not infer, display, or predict patient diseases/diagnoses from symptoms or prescriptions.
3. **Automatic prescription generation** — Never generate new prescriptions or recommend new medications.
4. **Medicine substitutions and dosage modifications** — Never suggest generic/brand swaps or calculate/alter prescribed doses. *(Pharmacist corrections only fix transcription errors against the doctor's written order.)*
5. **Automatic approval of uncertain medical information** — Low-confidence or AI-extracted prescriptions must never be labeled "Verified" automatically; explicit human pharmacist sign-off is required.

---

## 4. Phase 1 Gap Summary Against Finalized Scope (Baseline)

- **Existing & Reusable:** Express + Vite/React/TS architecture (`server.ts`, `src/App.tsx`), 3-tier AI orchestrator (`server/providers/aiProvider.ts`), Sharp + Tesseract OCR (`server/services/ocrService.ts`), digital PDF + raw JPEG extraction (`server/services/pdfService.ts`), 10-language UI localization with 253/253 key parity + Urdu RTL (`src/translations/`, `src/context/LanguageContext.tsx`), Dark/Light theme (`src/context/ThemeContext.tsx`), `CameraCapture.tsx`, `FileUploader.tsx`, `MedicineSearch.tsx`, `Translator.tsx`, `ChatAssistant.tsx`, `History.tsx`, `LanguageModal.tsx`.
- **Broken / Incomplete in Current Baseline:**
  - `VoiceInputButton` fails `npx tsc --noEmit` (`src/components/common/VoiceButton.tsx:38`, missing `languageCode` prop).
  - `Translator.tsx` and `src/pages/Auth/*` exist but have no navigation entry in `Navbar.tsx`.
  - `DisclaimerBanner.tsx` is implemented but unused in `App.tsx`.
  - `Settings.tsx` lacks OpenRouter key configuration and mis-maps `primaryGemini` on save.
  - `.env.example` contains a hardcoded OpenRouter API key that must be removed and rotated.
  - Backend routes lack authentication, RBAC, and ownership checks; history uses unencrypted flat-file `server/data/history.json` with a sorting bug in `getAll(userId)`.
  - `PrescriptionResultCard.tsx` prematurely displays `"Verified Clinical Analysis"` on unverified AI output, and `PrescriptionAnalysisResult` includes an out-of-scope `diagnosis` field.
- **Not Yet Implemented:**
  - **R5** Pharmacist verification & correction workflow + audit metadata.
  - **R7** Prescription-context grounding inside `ChatAssistant.tsx` + `/api/chat`.
  - **R9** Patient understanding checks.
  - **R10** Secure offline access to previously verified prescriptions.
  - **R11** Role-based access control (`patient` / `pharmacist`) + server-side auth verification.

---

## 5. Architecture & Implementation Principles

1. **Preserve Existing Visual Identity:** Retain current layout, Dark/Light theme tokens, and MedLingo AI components; wire missing pages cleanly without redesigning the site.
2. **Safety-First Terminology:** Replace `"Verified Clinical Analysis"` on unverified scans with an explicit `"AI-Extracted — Pending Pharmacist Verification"` state until a pharmacist approves/corrects it.
3. **Zero Secret/PII Leakage:** Never commit `.env`, real keys, or real patient prescriptions; use synthetic prescriptions for all testing.
