# Phase 2 Report — Security, Bug Fixes & Core Functionality

**Project:** AI – Medical Translator (MedLingo AI)  
**Date:** 2026-12-22  
**Phase Status:** Completed (Pending User Approval for Phase 3)  

---

## 1. All Modified & Created Files

### Modified Backend & Config Files
- `.env.example` — Removed exposed `OPENROUTER_API_KEY` literal; added empty placeholder and documented `HOST=127.0.0.1` and `ALLOWED_ORIGINS`.
- `.gitignore` — Added `.env.*` (with `!.env.example`), `server/data/history.json`, `backups/`, `*.zip`, `test_prescription.jpeg`, and `public/test_prescription.jpeg`.
- `vite.config.ts` — Bound dev server (`127.0.0.1:5173`) and `/api` proxy (`127.0.0.1:3000`) to localhost by default.
- `server.ts` — Bound server to `HOST` defaulting to `127.0.0.1`; replaced wildcard CORS with configurable `ALLOWED_ORIGINS` allowlist; added security headers; added general (`120/min`) and AI (`20/min`) sliding-window rate limiters; added file magic-byte validation (`hasValidFileSignature`) and strict request validation; disabled `POST /api/configure-keys` (`403 ENDPOINT_DISABLED`); disabled unauthenticated `/api/history*` routes (`401 AUTH_REQUIRED`) until Phase 3 auth.
- `server/providers/types.ts` — Removed out-of-scope `diagnosis` field from `PrescriptionAnalysisResult`; added `verificationStatus: 'pending_verification'`.
- `server/providers/aiProvider.ts` — Updated `analyzePrescription`, `searchMedicine`, and `chat` prompts to forbid diagnosis, disease prediction, substitution, dosage modification, and guessing missing fields; added `"frequency"` and `"uncertaintyFlag"` explicitly to the extraction schema; updated `normalizePrescriptionResult` to preserve `'Not Specified'`, flag missing/uncertain fields, and enforce `verificationStatus: 'pending_verification'`.
- `server/services/prescriptionService.ts` — Removed `diagnosis` from `generateFallbackAnalysis`; enforced explicit `'Not Specified'` defaults and `verificationStatus: 'pending_verification'`.
- `server/services/historyService.ts` — Fixed `getAll(userId)` descending `createdAt` sorting, required non-empty `userId`, and eliminated matching records missing `userId` (existing `server/data/history.json` preserved intact on disk).

### Modified Frontend Files
- `src/types/index.ts` — Removed `diagnosis` and added `verificationStatus?: 'pending_verification'` on `PrescriptionAnalysisResult`.
- `src/components/common/VoiceButton.tsx` — Fixed `TS2304` by destructuring `languageCode = 'en'` in `VoiceInputButton`.
- `src/pages/MedicineSearch.tsx` — Passed `languageCode={language}` to `VoiceInputButton`.
- `src/services/api.ts` — Removed `configureKeys` call; typed `getHealth()` for `gemini`, `openrouter`, and `grok`; propagated HTTP `status` and `code` cleanly in `getHistory()` and `deleteHistory()`.
- `src/pages/Dashboard.tsx` — Fixed `const t = setTimeout(...)` shadowing (`heroTimer`); removed unverified `99%` Accuracy, `3s` Avg. Speed, and `"Clinical Grade"` labels; replaced with verified metrics (`10` Languages, `3` AI Provider Tiers, `10` Curated Drug Profiles, `2` Upload Formats); handled `401` history responses gracefully.
- `src/pages/Settings.tsx` — Displayed accurate status badges for all 3 providers (`gemini`, `openrouter`, `grok`) without exposing keys; replaced HTTP key submission form with read-only server configuration notice; added explicit Firebase-unconfigured and Guest non-secure notices plus Sign In button.
- `src/pages/Auth/Login.tsx` — Added explicit banner when Firebase is unconfigured and clarified Guest mode is temporary demo access (not secure auth).
- `src/pages/History.tsx` — Handled `401 AUTH_REQUIRED` cleanly with localized `Authenticated Access Required` panel instead of error state.
- `src/components/common/Navbar.tsx` — Restored `Translator` (`navTranslate`) in desktop and mobile navigation; added `Sign In` button for guest/unauthenticated sessions on desktop and mobile.
- `src/App.tsx` — Mounted `DisclaimerBanner` below `Navbar`.
- `src/components/scanner/PrescriptionResultCard.tsx` — Replaced `"Verified Clinical Analysis"` styling/copy with amber unverified badge (`AI-Extracted Prescription — Not Yet Verified`) and explicit pending verification notice.
- `src/translations/{en,te,hi,ta,kn,ml,mr,bn,gu,ur}.ts` — Updated `resultVerifiedAnalysis` and `aiDualEngineDesc` and added 14 new keys across all 10 dictionaries (`268` keys each, `0` missing, `0` extra).

### Created Documentation
- `PHASE_2_REPORT.md` — This verification and handoff report.

---

## 2. Bugs Fixed

1. **`VoiceButton.tsx:38` (`TS2304` + Runtime Crash):** Added missing `languageCode = 'en'` prop destructure in `VoiceInputButton` and verified all 3 usages (`MedicineSearch.tsx`, `Translator.tsx`, `ChatAssistant.tsx`).
2. **`Dashboard.tsx:139` Shadowing & Unverified Metrics:** Renamed `const t` timer variable to `heroTimer` and removed static `99%` / `3s` / `Clinical Grade` claims.
3. **`Settings.tsx` & `api.ts` AI Status Desync:** Fixed `aiStatus` state to show `gemini`, `openrouter`, and `grok` independently from `/api/health`.
4. **`historyService.ts` Sort & Ownership Bug:** Restored descending `createdAt` sort when `userId` is supplied and blocked matching records with missing `userId`.
5. **Orphaned Navigation & Safety Components:** Wired `Translator.tsx`, `Login`/`SignUp`/`ForgotPassword`, and `DisclaimerBanner.tsx` into the active app shell.

---

## 3. Security & Medical Safety Improvements

- **Removed Credential Leak:** Stripped the hardcoded OpenRouter API key from `.env.example` and excluded `.env`, `server/data/history.json`, `backups/`, `*.zip`, and sample prescription images in `.gitignore`.
- **Disabled Public Key Modification:** `POST /api/configure-keys` now returns `403 ENDPOINT_DISABLED` and no longer writes to `.env`.
- **Restricted CORS & Localhost Binding:** Replaced `cors({ origin: '*' })` with `ALLOWED_ORIGINS` allowlist and bound Vite (`127.0.0.1:5173`) and Express (`127.0.0.1:3000`) to localhost by default.
- **Rate Limiting & Payload Validation:** Added `120/min` general API limit, `20/min` AI endpoint limit, magic-byte file signature verification, Multer error handling (`400`/`413`), and string/language input validation.
- **Locked Patient History:** `GET /api/history`, `GET /api/history/:id`, and `DELETE /api/history/:id` return `401 AUTH_REQUIRED` until Phase 3 authentication and ownership verification are implemented (without deleting existing records in `server/data/history.json`).
- **Medical AI Safety:** Removed `diagnosis` extraction, added explicit `frequency` schema field, prevented guessing missing fields, marked unreviewed AI extractions as `pending_verification` / `"AI-Extracted Prescription — Not Yet Verified"`, and preserved raw extraction text.

---

## 4. Before-and-After Verification Results

| Check | Before Phase 2 | After Phase 2 (Verified) |
|---|---|---|
| `npx tsc --noEmit` | **FAIL (`exit 2`)** — `TS2304` in `VoiceButton.tsx:38` | **PASS (`exit 0`)** |
| `npx tsc -p tsconfig.server.json --noEmit` | PASS (`exit 0`) | **PASS (`exit 0`)** |
| `npm run build` | PASS (`exit 0`) | **PASS (`exit 0`)** (`dist/client` + `dist/server`) |
| 10-Language Key Parity | 253 keys each | **268 keys each, 0 missing, 0 extra** |
| `.env.example` Secret Scan | **FAIL** — literal `sk-or-v1-...` on line 3 | **PASS** — 0 secrets matched |
| `POST /api/configure-keys` | Allowed public `.env` overwrite (`200`) | **BLOCKED (`HTTP 403 ENDPOINT_DISABLED`)** |
| `GET/DELETE /api/history*` | Allowed unauthenticated access (`200`) | **BLOCKED (`HTTP 401 AUTH_REQUIRED`)** |
| Untrusted CORS Origin (`https://untrusted-site.example`) | Allowed (`*`) | **BLOCKED (`HTTP 403`)** |
| `POST /api/medicine-search` Rate Limiter (22 calls) | Unlimited | **PASS** — 20× `200`, then `HTTP 429` |
| `POST /api/analyze` Invalid Signature Bytes | Passed to Sharp/AI | **BLOCKED (`HTTP 400`)** |
| `POST /api/analyze` (Synthetic PNG Rx) | `diagnosis` present, no `verificationStatus` | **PASS (`HTTP 200`)** — `verificationStatus: 'pending_verification'`, `hasDiagnosisField: false`, `frequency` populated |
| `POST /api/manual-translate` (`en->te`) & `/api/translate` (`hi`) | Tested/working | **PASS (`HTTP 200`)** — preserves `500mg` and JSON structure |
| `POST /api/chat` (Emergency & Non-Emergency Synthetic) | Untested in Phase 1 | **PASS (`HTTP 200`)** — emergency `isEmergency: true`; normal `isEmergency: false` |
| Vite Dev Proxy (`127.0.0.1:5173` -> `:3000`) | Bound to `0.0.0.0` / `host: true` | **PASS (`HTTP 200`)** on `127.0.0.1:5173` |
| Existing `server/data/history.json` Records | 7 records on disk | **Preserved** (`7` pre-existing records intact + 1 synthetic test run) |

### Untested Features (Clearly Distinguished)
- **Live Browser UI & Mobile Viewport (`1280x800` / `390x844`):** **NOT EXECUTED** in Chrome DevTools because Chrome remote debugging was unavailable (`DevToolsActivePort` missing). Desktop/mobile navigation, dark/light theme visual switch, and Urdu RTL rendering in live DOM remain to be visually confirmed in your browser.
- **Browser Web Speech API (Mic STT & Audio TTS) & WebRTC Camera:** **NOT EXECUTED** in live browser (requires interactive browser microphone/camera permissions).
- **Live Firebase Sign-In / Sign-Up / Reset:** **NOT EXECUTED** (all `VITE_FIREBASE_*` variables are currently `<EMPTY>` in `.env`).

---

## 5. Remaining Limitations & Manual Owner Steps

### Remaining Technical Limitations (Planned for Phases 3–6)
1. **Authentication & RBAC (Phase 3):** Firebase Admin token verification, `patient`/`pharmacist` roles, and database migration away from flat-file `history.json` are not yet implemented (history endpoints remain locked at `401`).
2. **Pharmacist Verification UI (Phase 4):** Prescription results currently display as unverified drafts; editing/verification queue UI is planned for Phase 4.
3. **Prescription-Grounded Chatbot & Patient Understanding Checks (Phase 5):** Chatbot is healthcare-scoped but not yet bound to a selected prescription; comprehension checks are not yet built.
4. **Offline Access & Non-JPEG Scanned PDFs (Phase 6):** Offline PWA/IndexedDB verified-prescription cache and rasterization for non-JPEG scanned PDFs remain pending.
5. **Bundle Size:** Production client JS bundle is `1,041.11 kB` (can be reduced with `React.lazy` route splitting later).

### Manual Action Required from Project Owner
1. **URGENT — Revoke & Rotate Exposed OpenRouter Key:** Because an OpenRouter API key previously existed in `.env.example` line 3, manually revoke that key in your OpenRouter dashboard and generate a fresh key for your private `.env` file.
2. **Optional Additional AI Keys in `.env`:** Add `GEMINI_API_KEY` and/or `XAI_API_KEY` directly in `.env` on the server if you want Primary/Final fallback redundancy alongside OpenRouter.
3. **Firebase Client Config (Before Phase 3):** Populate `VITE_FIREBASE_*` keys in `.env` when ready to enable real Firebase Sign-In.
4. **Verify UI in Browser:** Open `http://127.0.0.1:5173/` (or `http://localhost:5173/`) on desktop and mobile sizes to verify `Translator`, `Sign In`, `DisclaimerBanner`, `Settings`, `History`, Urdu RTL, and microphone input.

---

## 6. Phase 3 Readiness Assessment

**READY FOR PHASE 3** pending user approval. TypeScript compilation (`tsc --noEmit` + `tsc -p tsconfig.server.json --noEmit`), full production build (`npm run build`), security hardening, medical safety guardrails, and all backend API contract checks pass cleanly.
