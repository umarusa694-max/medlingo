# MedLingo AI — Complete Technical Audit & Master Project Report

> **Audit Date:** 2026-12-21  
> **Workspace:** `d:\umar projacts\clg projact`  
> **Audit Mode:** Read-only code inspection + non-destructive typecheck & endpoint verification  
> **Classification Legend:**
> - **[VERIFIED]**: Directly observed in source files, config files, TypeScript compiler output, Vite build output, or live API responses.
> - **[UNTESTED]**: Implemented in source code, not executed live during this audit (e.g., paid/external AI completions, WebRTC camera, Web Speech API, Firebase login).
> - **[GAP / INFERRED]**: Missing capability, documentation mismatch, or architectural inference from static analysis.

---

## 1. Project Title, Abstract, Objectives, and Problem Statement

- **Project Title:** MedLingo AI — AI-Powered Medical Prescription Translator (`index.html`, `package.json`, `README.md`)
- **Abstract [VERIFIED]:**  
  MedLingo AI is a full-stack healthcare accessibility web application built with React 18, TypeScript, Vite, Tailwind CSS, Express, Tesseract.js, Sharp, `pdf-parse`, and a three-tier multimodal LLM orchestrator (Google Gemini, OpenRouter, xAI Grok) with an offline regex fallback. It allows users to upload prescription images or PDFs (or capture via webcam), extract text and clinical structure, view medicine explanations, search drug profiles, translate prescriptions and free-form medical text into 10 languages, consult a guardrail-equipped healthcare chatbot, use browser voice input/output, and store analysis history locally.
- **Problem Statement [INFERRED from `README.md` & `src/translations/en.ts`]:**  
  Patients and caregivers often cannot read handwritten doctor prescriptions, understand Latin/clinical abbreviations (`OD`, `BD`, `TID`, `QID`, `AC`, `PC`, `HS`, `SOS`), or comprehend dosage instructions when prescriptions are in English while patients primarily read regional Indian languages.
- **Objectives [VERIFIED from codebase modules]:**
  1. Digitize printed and handwritten prescriptions from `JPG`, `PNG`, `WEBP`, and `PDF` files or live camera capture (`Scanner.tsx`, `CameraCapture.tsx`, `OCRService`, `PDFService`).
  2. Extract structured metadata (doctor, hospital/clinic, patient, date) and per-medicine breakdowns (generic ingredient, dosage, frequency, timing, duration, side effects, warnings) via multimodal AI (`AIProviderOrchestrator.analyzePrescription`).
  3. Translate medical outputs and arbitrary clinical text into 10 languages while keeping drug brand names, generic names, and units intact (`TranslationService`).
  4. Provide an educational drug reference (`MedicineService`) and a scope-restricted healthcare chatbot with emergency red-flag detection (`ChatService`).
  5. Improve accessibility with 10-language UI localization (including Urdu RTL), Dark/Light themes, Web Speech API voice input/readout, and browser Print-to-PDF support.

---

## 2. Complete Project Purpose and Intended Users

- **Purpose [VERIFIED]:** An educational and informational medical translation and literacy tool designed to help patients understand doctor orders and medication instructions. Explicitly positioned as **not** a diagnostic, prognostic, or prescribing medical device (`DisclaimerBanner.tsx`, `Footer.tsx`, `README.md`).
- **Intended Users:**
  - Patients seeking plain-language and native-language explanations of prescriptions and medicines.
  - Caregivers assisting family members with medication timings, warnings, and side effects.
  - Academic evaluators / examiners reviewing the project as a Final-Year B.Tech Major Project.

---

## 3. Technologies, Frameworks, Libraries, and AI Models Used

### Package Dependencies (`package.json`) [VERIFIED]
- **Frontend:**
  - `react` (`^18.3.1`), `react-dom` (`^18.3.1`)
  - `typescript` (`^5.7.3`)
  - `vite` (`^6.2.0`), `@vitejs/plugin-react` (`^4.3.4`)
  - `tailwindcss` (`^3.4.17`), `postcss` (`^8.5.3`), `autoprefixer` (`^10.4.20`)
  - `lucide-react` (`^1.16.0`)
  - `firebase` (`^11.3.1`) — `firebase/app`, `firebase/auth`
- **Backend:**
  - `express` (`^4.21.2`), `cors` (`^2.8.5`), `dotenv` (`^16.4.7`)
  - `multer` (`^1.4.5-lts.1`) — In-memory multipart uploads (`25MB` max)
  - `tesseract.js` (`^5.1.1`) — Local OCR (`eng.traineddata` at project root)
  - `sharp` (`^0.35.4`) — Image upscaling, grayscale conversion, normalization, sharpening
  - `pdf-parse` (`^1.1.1`) — Digital PDF text extraction
  - `uuid` (`^11.1.0`) — Record IDs
  - `tsx` (`^4.19.3`), `concurrently` (`^9.1.2`) — Dev workflow

### AI Providers & Models (`server/providers/aiProvider.ts`) [VERIFIED]
Three-tier cascade in `AIProviderOrchestrator.generateCompletion`:
1. **Primary — Google Gemini (`@google/generative-ai`):**
   - Model: `gemini-1.5-flash` (`temperature: 0.1`, `maxOutputTokens: 3000`, 25s timeout, supports `inlineData` image buffer).
2. **Secondary Fallback — OpenRouter (`https://openrouter.ai/api/v1/chat/completions`):**
   - Iterates sequentially across `candidateModels`:
     - `google/gemini-2.5-flash`
     - `google/gemini-2.5-flash-lite`
     - `google/gemini-3.5-flash-lite`
     - `google/gemini-3.8-flash`
     - `openrouter/auto`
   - Supports multimodal base64 `image_url` (`temperature: 0.1`, `max_tokens: 3000`, 25s timeout).
3. **Final Fallback — xAI Grok (`https://api.x.ai/v1/chat/completions`):**
   - Model: `grok-2-latest` (`temperature: 0.1`, `max_tokens: 2500`, 20s timeout).
4. **Offline Rule-Based Fallback (`PrescriptionService.generateFallbackAnalysis`):**
   - Line-by-line regex extraction when all AI providers fail or are unconfigured.

---

## 4. Complete Project Folder Structure

Excluding `node_modules/`, `.git/`, and `dist/` [VERIFIED]:

```text
d:\umar projacts\clg projact\
├── .env                          # Local runtime environment variables (never commit)
├── .env.example                  # Environment variable template (contains leaked OpenRouter key - must clean)
├── .gitignore
├── .vscode/settings.json
├── eng.traineddata               # 5.2 MB Tesseract English traineddata
├── index.html                    # SPA root HTML
├── package.json
├── package-lock.json
├── postcss.config.js
├── README.md
├── server.ts                     # Express backend + production static file server
├── tailwind.config.js            # Custom animations & darkMode: 'class'
├── test_prescription.jpeg        # Sample test prescription image (duplicated in public/)
├── tsconfig.json                 # Frontend TS config
├── tsconfig.server.json          # Backend TS config -> dist/server
├── vite.config.ts                # Vite build -> dist/client & /api proxy to :3000
├── public/
│   ├── favicon.svg
│   └── test_prescription.jpeg
├── server/
│   ├── data/
│   │   ├── history.json          # Flat-file prescription history store
│   │   └── medicines.json        # 10 curated offline medicine profiles
│   ├── providers/
│   │   ├── aiProvider.ts         # Multi-provider AI orchestrator & prompt templates
│   │   └── types.ts              # Shared backend TypeScript interfaces
│   └── services/
│       ├── chatService.ts        # Emergency regex guardrail + AI chat wrapper
│       ├── historyService.ts     # JSON CRUD for history
│       ├── medicineService.ts    # Curated local DB lookup + AI lookup
│       ├── ocrService.ts         # Sharp preprocessing + Tesseract.js OCR
│       ├── pdfService.ts         # pdf-parse + raw JPEG stream extractor
│       ├── prescriptionService.ts# Pipeline orchestration + offline fallback
│       └── translationService.ts # 10-language medical translator
└── src/
    ├── App.tsx                   # Providers, state-based routing, splash toggle
    ├── index.css                 # Tailwind directives, animation classes, @media print CSS
    ├── main.tsx                  # ReactDOM entry
    ├── vite-env.d.ts
    ├── components/
    │   ├── common/
    │   │   ├── DisclaimerBanner.tsx      # Created, currently NOT rendered in App.tsx
    │   │   ├── FloatingAssistantButton.tsx
    │   │   ├── Footer.tsx
    │   │   ├── LanguageModal.tsx
    │   │   ├── Navbar.tsx
    │   │   └── VoiceButton.tsx           # VoiceInputButton & VoiceSpeakerButton
    │   └── scanner/
    │       ├── CameraCapture.tsx         # WebRTC live camera viewfinder
    │       ├── FileUploader.tsx          # Drag-drop / file upload + laser scan animation
    │       └── PrescriptionResultCard.tsx# Clinical breakdown, translation, TTS, print
    ├── context/
    │   ├── AuthContext.tsx               # Firebase Auth + auto guest user
    │   ├── LanguageContext.tsx           # 10-language dictionary + Urdu RTL
    │   └── ThemeContext.tsx              # Dark/Light theme persistence (`medlingo_theme`)
    ├── pages/
    │   ├── Dashboard.tsx
    │   ├── Scanner.tsx
    │   ├── MedicineSearch.tsx
    │   ├── Translator.tsx
    │   ├── ChatAssistant.tsx
    │   ├── History.tsx
    │   ├── Settings.tsx
    │   ├── SplashScreen.tsx
    │   └── Auth/
    │       ├── Login.tsx
    │       ├── SignUp.tsx
    │       └── ForgotPassword.tsx
    ├── services/
    │   ├── api.ts                        # Fetch client for /api/*
    │   └── firebase.ts                   # Firebase v11 SDK initialization
    ├── translations/
    │   ├── index.ts
    │   └── en.ts, te.ts, hi.ts, ta.ts, kn.ts, ml.ts, mr.ts, bn.ts, gu.ts, ur.ts
    ├── types/
    │   └── index.ts
    └── utils/
        └── speech.ts                     # Web Speech API helpers (STT & TTS)
```

---

## 5. Frontend Architecture and All Pages

- **Routing & State (`src/App.tsx`) [VERIFIED]:**
  - Uses **in-memory state routing** (`activeTab` state in `MainAppContent`, no `react-router-dom`).
  - Registers `window.__navigateToTab = handleNavigate`.
  - Provider tree: `ThemeProvider` -> `AuthProvider` -> `LanguageProvider` -> `MainAppContent`.
  - Displays `SplashScreen` on every full reload (`showSplash` initialized to `true`).
- **Pages (`src/pages/`):**
  1. `SplashScreen.tsx`: Animated startup screen with blobs, particles, grid lines, heartbeat logo, rotating status lines, and skip button.
  2. `Dashboard.tsx`: Typing-animation hero, animated stat counters, 3 primary feature cards (`scanner`, `search`, `history`), System Preferences card (`settings`), top 3 Recent Prescriptions, and Safety banner.
  3. `Scanner.tsx`: Upload vs Camera tab switcher, `FileUploader`, `CameraCapture`, processing banner, error alert, and `PrescriptionResultCard`. Supports loading an item from History/Dashboard via `initialHistoryItem`.
  4. `MedicineSearch.tsx`: Search input with `VoiceInputButton`, popular medicine chips from `/api/medicines/common`, full drug profile view, 10-language translation bar, and `VoiceSpeakerButton`.
  5. `Translator.tsx`: Source/target language `<select>` dropdowns, swap button, textarea with voice input, copy button, and TTS playback. *(Currently has NO link in `Navbar.tsx` or `Dashboard.tsx`.)*
  6. `ChatAssistant.tsx`: Message feed, suggested inquiries, emergency alert styling (`msg.isEmergency`), follow-up chips, voice input, and TTS readout. Opened via `FloatingAssistantButton`.
  7. `History.tsx`: User-filtered prescription cards, refresh, delete with `window.confirm`, and modal detail preview (`PrescriptionResultCard`).
  8. `Settings.tsx`: 10-language selector grid, User Profile & Sign Out, AI Engine Status (`/api/health`), dynamic API key form (Gemini & Grok only), and About block.
  9. `Auth/Login.tsx`, `Auth/SignUp.tsx`, `Auth/ForgotPassword.tsx`: Email/password, Google Sign-In, password reset, and Guest Access forms. *(Currently have NO entry link in `Navbar.tsx`.)*

---

## 6. Backend Architecture and API Endpoints

- **Server Setup (`server.ts`) [VERIFIED]:**
  - Express listening on `0.0.0.0:${PORT || 3000}`.
  - `cors({ origin: '*', methods: ['GET', 'POST', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] })`.
  - JSON/URL-encoded body limit: `30mb`.
  - Multer `memoryStorage` limit: `25MB` (`jpg, jpeg, png, webp, pdf`).
  - Serves `dist/client` in production with SPA catch-all fallback (`!req.path.startsWith('/api')`).

### Endpoints Summary (`server.ts`) [VERIFIED]
| Method & Endpoint | Handler / Service | Audit Status |
|---|---|---|
| `GET /api/health` | `aiProvider.getStatus()` | **Verified live** (`200 OK`, `openrouter: true`) |
| `POST /api/configure-keys` | `aiProvider.updateKeys()` + writes `.env` | Implemented, untested live |
| `GET /api/languages` | `translationService.getSupportedLanguages()` | **Verified live** (`200 OK`, 10 languages) |
| `POST /api/analyze` | `prescriptionService.processPrescription()` | Implemented; past runs confirmed in `history.json` |
| `POST /api/translate` | `translationService.translate()` | Implemented, untested live |
| `POST /api/manual-translate` | `translationService.translate()` | Implemented, untested live |
| `POST /api/medicine-search` | `medicineService.getMedicineInfo()` | Implemented, untested live |
| `GET /api/medicines/common` | `medicineService.getCommonMedicines()` | **Verified live** (`200 OK`, 10 items) |
| `POST /api/chat` | `chatService.handleChat()` | Implemented, untested live |
| `GET /api/history` | `historyService.getAll(userId)` | Implemented; `history.json` contains 7 records |
| `GET /api/history/:id` | `historyService.getById(id)` | Implemented, untested live |
| `DELETE /api/history/:id` | `historyService.delete(id)` | Implemented, untested live |

---

## 7. Database, Storage, and Authentication Systems

- **Database [VERIFIED]:** No SQL or NoSQL database engine is used.
  - **History Storage:** Flat JSON file `server/data/history.json` via `HistoryService` (`fs.readFileSync`/`fs.writeFileSync`), capped at 100 entries globally. Currently contains 7 historical test entries across guest IDs.
  - **Medicine Reference:** Read-only JSON file `server/data/medicines.json` with 10 curated drug profiles.
  - **Browser `localStorage`:** `medlingo_theme`, `medlingo_language`, `medlingo_ui_lang`, `medlingo_guest_user`.
- **Authentication (`src/services/firebase.ts`, `src/context/AuthContext.tsx`) [VERIFIED]:**
  - Uses Firebase Client Auth (`email/password`, `GoogleAuthProvider` popup, password reset) only when `VITE_FIREBASE_API_KEY` and `VITE_FIREBASE_PROJECT_ID` are configured.
  - All 6 `VITE_FIREBASE_*` keys are currently empty in `.env`, so `isFirebaseConfigured` evaluates to `false`, and `AuthContext` auto-provisions a guest user (`uid: 'guest-<7chars>'`) in `localStorage`.
  - Backend routes do **not** validate Firebase ID tokens or enforce authentication.

---

## 8. Prescription Scanning and OCR Implementation

- **Workflow (`server/services/prescriptionService.ts`, `ocrService.ts`, `pdfService.ts`) [VERIFIED]:**
  1. Accepts `FormData` file (`FileUploader.tsx`) or base64 image (`CameraCapture.tsx`).
  2. **PDF Path (`PDFService.extractTextFromPDF`):**
     - Extracts digital text with `pdf-parse` (`> 20` chars -> `confidence: 95`).
     - Otherwise searches raw PDF bytes for JPEG streams (`0xff 0xd8 0xff` .. `0xff 0xd9`, `> 8KB`) and runs `OCRService.recognizeImage` on up to 5 pages.
     - Note: Does not rasterize PNG/FlateDecode PDFs and does not pass PDF page images to Vision AI (`isImage === false`).
  3. **Image Path (`OCRService.recognizeImage`):**
     - Preprocesses buffer with `sharp`: upscales `< 1800px` width to `1800px`, converts to grayscale, normalizes contrast, and sharpens.
     - Runs `tesseract.js` (`'eng'` worker with ASCII `tessedit_char_whitelist`). Swallows OCR exceptions so Vision AI can still execute.
  4. **AI Structuring (`AIProviderOrchestrator.analyzePrescription`):**
     - Sends image buffer (if image) + OCR text + confidence to Gemini/OpenRouter/Grok, decoding prescriptions and medical abbreviations (`OD`, `BD`, `TID`, `QID`, `SOS`, `AC`, `PC`, `HS`, `PO`, `Stat`) into normalized JSON.
  5. **Offline Fallback (`PrescriptionService.generateFallbackAnalysis`):**
     - Regex extraction when all AI providers fail, setting `isUncertain: true` and `providerUsed: 'offline_rules'`.

---

## 9. Medicine Identification and Medicine Search

- **Backend (`server/services/medicineService.ts`) [VERIFIED]:**
  - `getCommonMedicines()` serves the 10 curated medications from `server/data/medicines.json`.
  - `getMedicineInfo(query)` checks `medicines.json` via case-insensitive substring match on `name` or `genericName`; if absent, calls `aiProvider.searchMedicine(query)` for an AI-generated `MedicineDetail` JSON profile.
- **Frontend (`src/pages/MedicineSearch.tsx`) [VERIFIED]:**
  - Supports text search, `VoiceInputButton`, quick-chip clicks, 10-language profile translation via `/api/translate`, and `VoiceSpeakerButton`.

---

## 10. Translation System and Supported Languages

1. **Static UI Localization (`src/context/LanguageContext.tsx`, `src/translations/`) [VERIFIED]:**
   - Supports **10 languages**: `en` (English), `te` (Telugu), `hi` (Hindi), `ta` (Tamil), `kn` (Kannada), `ml` (Malayalam), `mr` (Marathi), `bn` (Bengali), `gu` (Gujarati), `ur` (Urdu).
   - Verified exact key parity across all 10 translation files: **253 keys each, 0 missing, 0 extra**.
   - Automatically applies `dir="rtl"` for Urdu (`ur`) and `dir="ltr"` for all others.
2. **Dynamic AI Medical Translation (`server/services/translationService.ts`) [VERIFIED]:**
   - Powers `POST /api/translate` (structured JSON objects) and `POST /api/manual-translate` (free text).
   - Prompt instructs the LLM to preserve JSON schema keys, brand drug names, generic active ingredients, and dosage units (`mg`, `ml`).
   - Short-circuits when `sourceLanguageCode === targetLanguageCode`.

---

## 11. AI Chatbot Implementation

- **Backend Guardrail & Orchestration (`server/services/chatService.ts`, `server/providers/aiProvider.ts`) [VERIFIED]:**
  - `ChatService.handleChat(history, message)` validates non-empty input and first checks a backend regex guardrail:  
    `/(severe chest pain|cannot breathe|heart attack|stroke|suicide|kill myself|overdose|massive bleeding)/i`
  - If matched, it immediately returns an emergency response instructing the user to call **112 / 108** (India), **911** (USA/Canada), or **999** (UK) with `isEmergency: true`, bypassing the LLM.
  - Otherwise, calls `aiProvider.chat(history, trimmed)` with:
    - Strict healthcare-only scope rule (politely declines coding, finance, politics, games, etc.).
    - Educational-only medical disclaimer rule.
    - Secondary LLM-level emergency symptom detection.
    - Conversation context window truncated to the last **6 messages** (`conversationHistory.slice(-6)`).
    - Expected JSON output: `{ reply, isEmergency, suggestedFollowUps }` (gracefully falls back to raw text + default follow-ups if JSON parsing fails).
- **Frontend (`src/pages/ChatAssistant.tsx`, `src/components/common/FloatingAssistantButton.tsx`) [VERIFIED]:**
  - Accessible from the animated floating action button visible on every page except `chat`.
  - Dynamically refreshes its initial welcome message when the UI language changes (if only the welcome message is present).
  - Supports 4 localized suggested questions, clickable AI follow-up chips, rose emergency message styling, `VoiceInputButton`, `VoiceSpeakerButton` on assistant replies, and Clear Chat.
- **Status:** **[UNTESTED LIVE]** during this audit (relies on OpenRouter API at runtime; backend regex guardrail verified by code inspection).

---

## 12. Voice and Text-to-Speech Functionality

- **Implementation (`src/utils/speech.ts`, `src/components/common/VoiceButton.tsx`) [VERIFIED]:**
  - **100% browser-native Web Speech API** (no Whisper, Google Cloud TTS, or ElevenLabs).
  - **Text-to-Speech (`speakText`):** Uses `window.speechSynthesis` (`rate: 0.95`, `pitch: 1.0`), cancels active speech before speaking, maps 10 app codes (`en->en-US`, `te->te-IN`, `hi->hi-IN`, `ta->ta-IN`, `kn->kn-IN`, `ml->ml-IN`, `bn->bn-IN`, `mr->mr-IN`, `gu->gu-IN`, `ur->ur-PK`), and attempts to select an installed OS/browser voice matching that locale.
  - **Speech-to-Text (`createSpeechRecognizer`):** Uses `window.SpeechRecognition || window.webkitSpeechRecognition` (`interimResults: true`, `continuous: false`), handling `not-allowed` and `no-speech` error events.
- **CRITICAL VERIFIED BUG (`src/components/common/VoiceButton.tsx:18-38`):**
  - `VoiceInputButtonProps` declares `languageCode?: string`, and line 38 passes `languageCode` into `createSpeechRecognizer(languageCode, ...)`.
  - However, lines 18–21 destructure only `{ onTranscript, className = '' }` and **omit `languageCode`**.
  - Verified with `npx tsc --noEmit`: fails compilation with `src/components/common/VoiceButton.tsx(38,7): error TS2304: Cannot find name 'languageCode'`. At runtime, clicking any mic button (`MedicineSearch`, `Translator`, `ChatAssistant`) will throw a `ReferenceError`.
- **Untested Limitation:** Browser TTS/STT quality for Indian languages depends entirely on OS/browser voice packs installed on the user's device and requires HTTPS or `localhost` for microphone permissions.

---

## 13. PDF Generation and Download Functionality

- **Implementation (`src/components/scanner/PrescriptionResultCard.tsx:90-92, 154-161`, `src/index.css:59-67`) [VERIFIED]:**
  - **No dedicated PDF generation library exists** in `package.json` (no `jspdf`, `pdfmake`, `html2canvas`, `react-pdf`, or server-side PDF generator).
  - Clicking the **"Print / PDF"** button invokes `window.print()`.
  - `@media print` rules in `src/index.css` hide `header, footer, nav, button, .print:hidden` and override body colors to `background: white !important; color: black !important;`, delegating PDF creation to the browser's built-in "Save as PDF" print destination.
- **Gap:** On mobile browsers where "Save as PDF" via `window.print()` is inconsistent, or when exporting multi-script Indic text cleanly without OS print margin artifacts, a direct downloadable `.pdf` button is absent.

---

## 14. All Existing Features and Their Workflows

| # | Feature | End-to-End Workflow |
|---|---|---|
| 1 | **Animated Splash Gate** | `App.tsx` renders `SplashScreen.tsx` -> progress reaches 100% (~2.4–2.9s) or user clicks Skip -> mounts `ThemeProvider` -> `AuthProvider` -> `LanguageProvider` -> `MainAppContent`. |
| 2 | **Dashboard Hub** | `Dashboard.tsx` fetches `GET /api/history?userId=...`, displays top 3 scans, typing hero, counters, and navigation cards for Scanner, Medicine Search, History, and Settings. |
| 3 | **Prescription Scanner** | `Scanner.tsx` accepts file upload (`FileUploader`) or webcam frame (`CameraCapture`) -> `POST /api/analyze` -> `PDFService`/`OCRService` -> `AIProviderOrchestrator` (or offline fallback) -> `HistoryService.save` -> displays `PrescriptionResultCard`. |
| 4 | **Result Inspection & Translation** | `PrescriptionResultCard.tsx` shows metadata cards, medication cards, uncertainty warnings, expandable raw OCR text, 10-language re-translation (`POST /api/translate`), TTS (`speakText`), and `window.print()`. |
| 5 | **Medicine Search** | `MedicineSearch.tsx` loads chips via `GET /api/medicines/common`; search triggers `POST /api/medicine-search` (`medicines.json` -> AI fallback); supports translation + TTS. |
| 6 | **Manual Translator** | `Translator.tsx` sends `{ text, targetLanguage, sourceLanguage }` to `POST /api/manual-translate`; includes swap, copy, TTS, and voice input *(page currently unreachable from UI navigation)*. |
| 7 | **Health Assistant Chatbot** | `FloatingAssistantButton` opens `ChatAssistant.tsx` -> sends history + message to `POST /api/chat` -> backend emergency regex -> AI completion -> renders reply, follow-up chips, and TTS. |
| 8 | **Prescription History** | `History.tsx` calls `GET /api/history?userId=...`, renders cards, opens modal `PrescriptionResultCard`, and deletes via `DELETE /api/history/:id`. |
| 9 | **Settings & AI Keys** | `Settings.tsx` switches 10 UI languages, shows profile/Sign Out, polls `GET /api/health`, and submits Gemini/Grok keys to `POST /api/configure-keys`. |
| 10 | **Global Language & Theme** | `Navbar.tsx` opens `LanguageModal.tsx` (glassmorphism search + 10-language grid) and toggles `ThemeContext` (`dark`/`light` in `localStorage`). |
| 11 | **Auth Flows** | `AuthContext` manages Firebase Email/Google/Reset or auto-guest mode; `Login.tsx`, `SignUp.tsx`, `ForgotPassword.tsx` handle UI *(currently unreachable from `Navbar.tsx`)*. |

---

## 15. Fully Working Features

1. **Express Server & Health Telemetry [VERIFIED LIVE]:** `GET /api/health` returns `200 OK` with active provider flags (`openrouter: true`, `gemini: false`, `grok: false`).
2. **Supported Languages API & Common Medicines API [VERIFIED LIVE]:** `GET /api/languages` and `GET /api/medicines/common` return valid 10-item JSON payloads.
3. **10-Language UI Localization + Urdu RTL [VERIFIED]:** `LanguageContext` + all 10 `src/translations/*.ts` files share 253/253 exact keys; switching languages updates UI strings, applies `dir="rtl"` for Urdu, and persists to `localStorage`.
4. **Dark & Light Theme System [VERIFIED]:** `ThemeContext` toggles `.dark` on `<html>`, persists `medlingo_theme`, and applies consistent dark/light surfaces across components.
5. **History File Persistence [VERIFIED]:** `HistoryService` reads/writes `server/data/history.json` (7 valid stored runs confirmed, including OpenRouter extractions and offline fallback runs).
6. **Production Frontend Build & Backend Typecheck [VERIFIED]:** `npm run build:client` builds `dist/client/` cleanly; `npx tsc -p tsconfig.server.json --noEmit` exits `0`.

---

## 16. Partially Working Features

1. **Prescription Scanning & Multi-Provider AI (`prescriptionService.ts`, `aiProvider.ts`):**
   - Image scanning works when OpenRouter is configured (verified by prior records in `history.json`), **but** Gemini (`GEMINI_API_KEY`) and Grok (`XAI_API_KEY`) are unconfigured (`<EMPTY>` in `.env`), leaving no true multi-provider redundancy right now.
   - PDF scanning extracts digital text (`pdf-parse`) and raw embedded JPEG streams (`extractJpegsFromPdf`), **but** fails on non-JPEG scanned PDFs (e.g., FlateDecode/PNG/CCITT) and never passes PDF page images to Vision AI (`sample_prescription.pdf` in `history.json` degraded to `offline_rules` with `ocrConfidence: 10`).
2. **Settings AI Configuration (`Settings.tsx`, `api.ts`):**
   - Polls health and updates Gemini/Grok keys, **but** provides **no input field for `OPENROUTER_API_KEY`** (even though `server.ts` supports `openrouterKey` and `.env` currently depends on OpenRouter).
   - `Settings.tsx:59-62` overwrites `primaryGemini` with `res.status.geminiConfigured` instead of `res.status.primaryGemini`, causing the UI badge to incorrectly flip from "Connected" to "Set Key Below" whenever OpenRouter is active without Gemini.
3. **History Query & User Scoping (`historyService.ts`):**
   - `getAll(userId)` filters records, **but** includes records with falsy/missing `userId` (`!item.userId || item.userId === userId`) and **omits `.sort(...)`** in the `if (userId)` branch (only sorting when `userId` is omitted).
   - Clearing browser `localStorage` generates a new random `guest-<id>`, orphaning previous guest history.
4. **Authentication System (`AuthContext.tsx`, `Auth/*`):**
   - Guest mode works automatically; Firebase auth code is written, **but** all `VITE_FIREBASE_*` keys are empty and no navigation UI links to Login/SignUp.
5. **Multilingual Dashboard (`Dashboard.tsx`):**
   - Most text uses `t(...)`, **but** hero badge, `TypingText` phrases, and `StatBadge` labels remain hardcoded in English.

---

## 17. Broken or Incomplete Features

1. **Voice Input (`VoiceInputButton` in `src/components/common/VoiceButton.tsx:18-38`) — BROKEN:**
   - Missing `languageCode` in destructured props causes `npx tsc --noEmit` to fail (`TS2304`) and triggers a runtime `ReferenceError` when triggered.
2. **Manual Medical Translator (`src/pages/Translator.tsx`) — UNREACHABLE FROM UI:**
   - Complete page + `/api/manual-translate` endpoint exist, **but** neither `Navbar.tsx` nor `Dashboard.tsx` renders any link or button to navigate to `'translator'`.
3. **Login / SignUp / ForgotPassword (`src/pages/Auth/*`) — UNREACHABLE FROM UI:**
   - Routed in `App.tsx`, **but** no button in `Navbar.tsx` opens `'login'` or `'signup'`. Clicking Logout in `Navbar` or `Settings` sets `user = null` while leaving the user on the current page.
4. **Top Clinical Disclaimer Banner (`src/components/common/DisclaimerBanner.tsx`) — UNUSED / ORPHANED:**
   - Implemented with dark mode support, **but** never imported or rendered in `App.tsx`.
5. **True PDF File Generation — INCOMPLETE:**
   - Relies strictly on `window.print()`; no programmatic `.pdf` download exists.

---

## 18. Mock Data, Hardcoded Responses, and Placeholder Functionality

- **Hardcoded Dashboard KPIs (`src/pages/Dashboard.tsx:257-263`):**
  - `99% Accuracy` and `3s Avg. Speed` are static numeric constants fed into `useCounter()`, **not** derived from benchmarks or API timing telemetry.
- **Hardcoded English UI Copy (`Dashboard.tsx:213, 223-228`, `SplashScreen.tsx:10-15, 51-127`, `Footer.tsx:23`):**
  - Typing animation phrases, `"AI-Powered • Multi-Language • Clinical Grade"`, splash loading status lines, and `"Client-side sandbox verified"` badge are static strings.
- **Curated Local Medicine Dataset (`server/data/medicines.json` + `MedicineSearch.tsx:55-63`):**
  - 10 static drug JSON objects in `medicines.json` plus a 7-item hardcoded fallback array inside `MedicineSearch.tsx`'s `catch` block.
- **Deterministic Fallbacks (`ChatService`, `PrescriptionService`, `AuthContext`):**
  - Hardcoded emergency helpline message in `chatService.ts:17-28`.
  - Rule-based regex medicine extraction in `prescriptionService.ts:93-174`.
  - Synthetic guest user (`guest@medlingo.local`) in `AuthContext.tsx:73-78`.
- **Hardcoded Referer (`aiProvider.ts:171`):**
  - `'HTTP-Referer': 'http://localhost:3000'` sent on OpenRouter calls even in non-local deployments.

---

## 19. Existing Errors, Bugs, and Performance Issues

1. **Client TypeScript Failure [VERIFIED]:** `npx tsc --noEmit` exits with code `2` at `src/components/common/VoiceButton.tsx(38,7): error TS2304: Cannot find name 'languageCode'`. (`vite build` masks this because Vite uses esbuild without running `tsc`.)
2. **Variable Shadowing (`src/pages/Dashboard.tsx:139`):** `const t = setTimeout(...)` shadows the `t` translation function inside `useEffect`.
3. **Settings Status Desync (`src/pages/Settings.tsx:59-62` & `src/services/api.ts:23-28`):** `configureKeys` sends only `(geminiKey, xaiKey)` and sets `primaryGemini: res.status.geminiConfigured`, breaking the OpenRouter status indicator.
4. **History Sort Bug (`server/services/historyService.ts:61-65`):** Passing `userId` skips `.sort(...)` by `createdAt` descending.
5. **Sequential Invalid Model Probing (`server/providers/aiProvider.ts:138-144`):** `candidateModels` includes unverified/likely invalid OpenRouter slugs (`google/gemini-3.5-flash-lite`, `google/gemini-3.8-flash`), adding unnecessary failed HTTP requests and timeout latency before falling back to `openrouter/auto`.
6. **Tesseract Worker Churn (`server/services/ocrService.ts:63-91`):** Spawns and destroys a `tesseract.js` worker on every single image or PDF page, adding substantial startup latency per scan.
7. **Blocking File I/O & Global Cap (`server/services/historyService.ts`):** Synchronous `readFileSync` / `writeFileSync` on `history.json` blocks the Node event loop and enforces a 100-item global cap across all users.
8. **Large Client JS Bundle (`vite build` output) [VERIFIED]:** `dist/client/assets/index-*.js` is **1,006.14 kB** (over Vite's 500 kB warning limit) because all pages load eagerly without `React.lazy`.
9. **Code Duplication & Stale Docs:**
   - Language arrays are duplicated across `MedicineSearch.tsx`, `Translator.tsx`, `PrescriptionResultCard.tsx`, `LanguageModal.tsx`, and `translationService.ts`.
   - `test_prescription.jpeg` is duplicated in project root and `public/`.
   - `README.md` is outdated (omits OpenRouter, states 3 UI languages instead of 10).

---

## 20. Required API Keys and External Services (No Secrets Exposed)

### Environment Variables (`.env` & `.env.example`) [VERIFIED]
- `PORT` — Express port (`<SET>`, `3000`)
- `NODE_ENV` — Runtime environment (`<SET>`)
- `OPENROUTER_API_KEY` — OpenRouter API key (`<SET>` in `.env`) — **Security Alert:** `.env.example` line 3 contains a literal key string (`sk-or-v1-...`) that must be removed and revoked/rotated immediately.
- `GEMINI_API_KEY` — Google Gemini API key (`<EMPTY>` in `.env`)
- `XAI_API_KEY` — xAI Grok API key (`<EMPTY>` in `.env`)
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` — Firebase Web Auth config (all `<EMPTY>` in `.env`)

### External Services
- Google Gemini API (`generativelanguage.googleapis.com` via `@google/generative-ai`)
- OpenRouter API (`openrouter.ai`)
- xAI Grok API (`api.x.ai`)
- Firebase Authentication (`firebase/auth`)
- Google Fonts CDN (`fonts.googleapis.com`)

---

## 21. Security, Patient Privacy, and Medical Safety Issues

### Security Risks [VERIFIED]
1. **Exposed Credential in `.env.example`:** Hardcoded `OPENROUTER_API_KEY` on line 3 of `.env.example` risks credential leakage in Git/ZIP submissions.
2. **Unauthenticated `.env` Write Endpoint (`server.ts:88-126`):** `POST /api/configure-keys` requires zero authentication and writes raw request body values into `.env` via regex/concatenation (vulnerable to unauthorized takeover and `.env` newline injection).
3. **Broken Access Control (IDOR) on History (`server.ts:322-357`):** `GET /api/history`, `GET /api/history/:id`, and `DELETE /api/history/:id` perform no token verification; any caller can enumerate or delete records by ID or query string `userId`.
4. **Wildcard CORS & Missing Hardening:** `cors({ origin: '*' })` combined with no `helmet`, no rate limiting (`express-rate-limit`), and `30mb` JSON payloads exposes AI APIs to quota abuse.

### Patient Privacy Risks [VERIFIED]
- `server/data/history.json` persists patient names, doctor names, hospital names, diagnoses, medications, and raw OCR text in **unencrypted plaintext** on disk.
- Prescription images are transmitted to external third-party LLM APIs without an explicit data-processing consent gate or PII masking.

### Medical Safety Risks [VERIFIED]
- `DisclaimerBanner.tsx` is not mounted in `App.tsx`.
- `"Verified Clinical Analysis"` badge (`PrescriptionResultCard.tsx:133`) overstates reliability since outputs are unverified LLM inferences.
- No deterministic validation against an authoritative drug database (e.g., RxNorm / OpenFDA) or multi-drug interaction checking exists for extracted prescription lists.

---

## 22. Verification of Advertised Accuracy, Speed, and Clinical-Grade Claims

| Claim in UI (`Dashboard.tsx`, `PrescriptionResultCard.tsx`) | Verified Reality |
|---|---|
| **`99%` Accuracy** | **Unverified / Static Hardcoded Value.** No accuracy test suite or ground-truth evaluation exists. Observed `history.json` OCR confidence for `images (2).jpeg` was `25%` (Vision AI handled decoding) and `10%` for `sample_prescription.pdf`. |
| **`3s` Avg. Speed** | **Unverified / Static Hardcoded Value.** No latency logging exists; real pipeline executes Sharp + Tesseract worker startup + up to 25s AI calls. |
| **`Clinical Grade` / `Verified Clinical Analysis`** | **Marketing Label Only.** Outputs are generated by general-purpose LLMs without clinical validation or regulatory certification. |
| **`10+` AI Languages** | **Verified as exactly 10 languages** (`en, te, hi, ta, kn, ml, mr, bn, gu, ur`). |

---

## 23. Feature-Wise Completion Status with Evidence

| Feature | Status | Evidence |
|---|---|---|
| Dev/Build Pipeline & Server Boot | **Complete** | `package.json`, `vite.config.ts`, `tsconfig.server.json` (client Vite build + server `tsc` pass) |
| Health, Languages & Common Medicines APIs | **Complete** | Live `GET /api/health`, `/api/languages`, `/api/medicines/common` verified `200 OK` |
| 10-Language UI Localization + RTL | **Complete** | `LanguageContext.tsx`, 10 files × 253 keys verified |
| Dark / Light Theme System | **Complete** | `ThemeContext.tsx`, `index.css`, `tailwind.config.js` |
| Image Prescription OCR + Vision AI | **Working (OpenRouter)** | `PrescriptionService`, `OCRService`, `AIProviderOrchestrator`; 5 prior OpenRouter entries in `history.json` |
| PDF Prescription Parsing | **Partial** | `PDFService` parses digital PDFs & raw JPEG streams; fails non-JPEG scans |
| Camera Capture | **Implemented (Untested live)** | `CameraCapture.tsx` |
| Medicine Search | **Partial (Local verified, AI untested)** | `MedicineService`, `medicines.json`, `MedicineSearch.tsx` |
| AI Chatbot + Emergency Guardrail | **Implemented (Untested live)** | `ChatService`, `ChatAssistant.tsx`, `FloatingAssistantButton.tsx` |
| History Management | **Partial** | `HistoryService`, `History.tsx` (no auth check, missing sort in `userId` branch) |
| Voice STT & TTS | **Broken (STT) / Untested (TTS)** | `VoiceButton.tsx:38` fails `tsc --noEmit` (`TS2304`) |
| Manual Translator | **Orphaned UI** | `Translator.tsx` + `/api/manual-translate` exist; no nav link |
| Firebase Auth (`Login`/`SignUp`/`Reset`) | **Incomplete / Unreachable** | `VITE_FIREBASE_*` empty; no nav link in `Navbar.tsx` |
| Print / PDF Export | **Minimal** | `window.print()` + `@media print` only |
| Settings Key Management | **Incomplete** | Lacks `OPENROUTER_API_KEY` field & mis-maps `primaryGemini` on save |
| Disclaimer Banner | **Orphaned** | `DisclaimerBanner.tsx` never mounted in `App.tsx` |

---

## 24. Remaining Development Tasks in Priority Order

1. **[P0 — Critical Fixes & Security]:**
   - Fix `VoiceInputButton` in `src/components/common/VoiceButton.tsx` by destructuring `languageCode = 'en'`.
   - Remove the literal `OPENROUTER_API_KEY` from `.env.example` and rotate/revoke that key on OpenRouter.
   - Disable or protect `POST /api/configure-keys` in production (never allow unauthenticated writes to `.env`).
2. **[P1 — Wiring & Core Functional Bugs]:**
   - Add navigation buttons in `Navbar.tsx` and/or `Dashboard.tsx` for **Translator** (`'translator'`) and **Sign In / Sign Up** (`'login'`/`'signup'`).
   - Mount `DisclaimerBanner.tsx` inside `App.tsx` and handle clean post-logout redirection.
   - Fix `HistoryService.getAll(userId)` sorting and prevent matching records with missing `userId`.
   - Update `Settings.tsx` + `src/services/api.ts` to support `openrouterKey` and fix `aiStatus` state updates.
3. **[P2 — Performance, Reliability & Honesty]:**
   - Remove invalid OpenRouter model IDs from `aiProvider.ts` `candidateModels`.
   - Reuse a persistent `tesseract.js` worker in `ocrService.ts`.
   - Support rasterizing non-JPEG scanned PDFs (`pdfjs-dist` or direct multimodal PDF support).
   - Implement `React.lazy` + `Suspense` route code-splitting in `App.tsx`.
   - Localize hardcoded English strings in `Dashboard.tsx` & `SplashScreen.tsx`, and replace static `"99% Accuracy"` / `"3s Speed"` / `"Verified Clinical Analysis"` copy with honest, verifiable labels.
4. **[P3 — Production & B.Tech Excellence]:**
   - Replace `history.json` with SQLite (`better-sqlite3`) or Firestore + `firebase-admin` token middleware.
   - Add true downloadable PDF export (`jspdf` / `html2pdf.js`) and automated test suite (`vitest` + `supertest`).

---

## 25. Localhost Setup and Execution Commands

From `d:\umar projacts\clg projact`:

```powershell
# Install dependencies (already installed)
npm install

# Run full-stack development servers (Express :3000 + Vite :5173)
npm run dev
# Frontend: http://localhost:5173/
# Backend:  http://localhost:3000/api/health

# Run TypeScript checks
npx tsc --noEmit
npx tsc -p tsconfig.server.json --noEmit

# Build & run production server
npm run build
npm start
```

---

## 26. Testing and Deployment Requirements

- **Testing Gap:** Zero automated unit, integration, or E2E tests currently exist. Add `vitest` + `supertest` tests for backend routes (`/api/health`, `/api/languages`, `/api/medicines/common`, `/api/analyze`, `/api/translate`, `/api/chat`, `/api/history`) and a repeatable synthetic benchmark on 10–20 sample prescriptions to measure real accuracy and latency for project documentation.
- **Deployment Requirements:**
  - `npm run build` outputs `dist/client` and `dist/server`; `server.ts` serves static assets on `process.env.PORT` (`0.0.0.0`), making it compatible with Render, Railway, or Docker.
  - Persistent database (SQLite volume or Firestore) is required on platforms with ephemeral filesystems so `history.json` is not wiped on restart.
  - HTTPS is mandatory in production for WebRTC (`CameraCapture`) and Web Speech API (`SpeechRecognition`).

---

## 27. Recommendations for a High-Quality Final-Year B.Tech Project

1. **Empirical Benchmark Table:** Evaluate OCR-only vs. Sharp + Multimodal Vision AI on 15–20 synthetic prescriptions (printed, cursive, blurred) and publish actual Precision/Recall/F1 and latency measurements in your thesis and UI.
2. **Medication Schedule Visualizer:** Convert `OD`/`BD`/`TID`/`AC`/`PC`/`HS` timings into a visual Morning / Afternoon / Evening / Night timeline card.
3. **Multi-Drug Interaction Checker:** Cross-check extracted medications in a prescription against each other (and `medicines.json` / OpenFDA) to flag pairwise interactions.
4. **Real Auth + Database Isolation:** Add `firebase-admin` token verification + SQLite/Firestore so user histories are genuinely private and persistent.
5. **Responsible Medical UI Wording:** Change `"Verified Clinical Analysis"` to `"AI-Assisted Prescription Summary (Verify with Pharmacist)"`.

---

## 28. Complete End-to-End System Workflow

```text
[Browser Client (React 18 + Vite :5173)]
   ├─ AuthContext (Firebase Auth or Local Guest UID)
   ├─ ThemeContext (Dark/Light via localStorage.medlingo_theme)
   └─ LanguageContext (10 UI Languages + Urdu RTL)
        │
        ▼
[User Uploads Image/PDF or Captures Webcam Frame -> POST /api/analyze]
        │
        ▼
[Express Backend (:3000) -> PrescriptionService]
   ├─ PDF:   PDFService (pdf-parse text layer -> fallback JPEG stream extractor -> OCR)
   └─ Image: OCRService (Sharp grayscale/normalize/sharpen/upscale -> Tesseract.js 'eng')
        │
        ▼
[AIProviderOrchestrator.analyzePrescription]
   ├─ 1. Google Gemini (gemini-1.5-flash)
   ├─ 2. OpenRouter (multimodal candidateModels -> openrouter/auto)
   ├─ 3. xAI Grok (grok-2-latest)
   └─ 4. Fallback: Offline regex extractor (isUncertain=true, providerUsed='offline_rules')
        │
        ▼
[HistoryService.save -> server/data/history.json]
        │
        ▼
[PrescriptionResultCard]
   ├─ Clinical Breakdown + Medicine Cards + Raw OCR Toggle
   ├─ 10-Language Re-Translation (POST /api/translate)
   ├─ Browser TTS Readout (window.speechSynthesis)
   └─ Print / Save as PDF (window.print())
```

---

## 29. Prioritized Project Continuation Roadmap

- **Sprint 1 — Stabilization & Security (1–2 Days):**
  - Fix `VoiceInputButton` `languageCode` prop (`src/components/common/VoiceButton.tsx`) so `npx tsc --noEmit` passes cleanly.
  - Remove and rotate the leaked OpenRouter key in `.env.example`.
  - Lock down `POST /api/configure-keys` and fix `Settings.tsx` OpenRouter key support.
  - Wire `Translator` and `Login`/`SignUp` links in `Navbar.tsx`; mount `DisclaimerBanner.tsx`; fix `HistoryService.getAll(userId)` sorting.
- **Sprint 2 — Performance & PDF/OCR Robustness (2–3 Days):**
  - Clean `candidateModels` in `aiProvider.ts` and implement persistent Tesseract worker pooling in `ocrService.ts`.
  - Add scanned PDF page rasterization so non-JPEG PDFs work with Vision AI.
  - Add `React.lazy` code-splitting in `App.tsx`, `express-rate-limit` on `/api/*`, and localize remaining `Dashboard.tsx` / `SplashScreen.tsx` strings.
- **Sprint 3 — B.Tech Evaluation & Advanced Features (1–2 Weeks):**
  - Migrate `history.json` to SQLite or Firestore with `firebase-admin` JWT middleware.
  - Add a Morning/Afternoon/Evening/Night dosage schedule visualizer, pairwise drug interaction checker, and Unicode-safe `jspdf` export.
  - Add `vitest` + `supertest` automated tests and complete a documented prescription accuracy/latency evaluation for final viva defense.

---

## Final Project Completion Assessment Summary

- **Overall Readiness:** **~75% Functional Prototype / ~55% Production-Ready Academic Release.**
- **Core Strengths:** Clean modular service architecture, working 3-tier AI fallback cascade, full 10-language UI parity (253 keys each + Urdu RTL), polished Dark/Light UI with animations, and working image prescription extraction via OpenRouter.
- **Immediate Blockers:** `tsc --noEmit` fails on `VoiceButton.tsx`, `.env.example` leaks an API key, `Translator` and `Auth` pages are unreachable from the Navbar, `DisclaimerBanner` is unused, OpenRouter configuration is missing from Settings UI, and static `"99% Accuracy"` / `"3s Speed"` claims lack empirical verification.
