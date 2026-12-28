# MedLingo AI — Multilingual Health Assistant Chatbot Report

**Date:** 2026-12-24  
**Scope:** End-to-end diagnosis and implementation of complete 10-language support (`en, te, hi, ta, kn, ml, mr, bn, gu, ur`) across the Health Assistant frontend UI, backend `/api/chat` validation, emergency red-flag responses, AI provider cascade (`Gemini` / `OpenRouter` / `Grok`), voice Read Aloud / microphone STT locales, Urdu RTL layout, and empathetic structured medical guidance.

---

## 1. Root Causes Identified

Inspection across the frontend, API client, Express endpoint, and AI provider orchestrator traced why the chatbot previously responded only in English:

1. **Frontend API Client Omitted Language (`src/services/api.ts`, `src/pages/ChatAssistant.tsx`):**
   - `api.sendChat(messages, newMessage)` sent `{ messages, newMessage }` without passing the active `language` code from `LanguageContext`.
2. **Backend `/api/chat` & `ChatService` Had No Language Validation or Localization (`server/app.ts`, `server/services/chatService.ts`):**
   - `POST /api/chat` did not read or validate `language` / `targetLanguage` against the 10 supported language codes.
   - `ChatService.handleChat` matched emergency keywords strictly in English and returned hardcoded English warning replies and follow-up suggestions (`['Find emergency contacts', 'Hospital emergency triage advice']`).
3. **AI Provider Chat Prompt Lacked Output-Language Directives & Fallback Enforcement (`server/providers/aiProvider.ts`):**
   - `aiProvider.chat()` contained zero output-language instructions in `systemPrompt` or `userPrompt` and returned hardcoded English fallback follow-ups (`['Can you tell me about the side effects?', 'How should this medicine be taken?']`), causing Gemini, OpenRouter, and Grok to default to English or mirror English user queries even when a regional language was selected.
4. **Incomplete Chatbot UI Mid-Conversation Switch, Urdu RTL Mirroring & Non-Blocking Voice Input (`src/pages/ChatAssistant.tsx`, `src/components/common/VoiceButton.tsx`):**
   - Switching languages after turn 1 did not refresh the welcome/cleared bubble, `ChatAssistant` did not apply `dir={isRTL ? 'rtl' : 'ltr'}` or RTL input padding/icon placement for Urdu, `VoiceInputButton` used hardcoded English tooltips and browser `alert()` on unsupported browsers, and per-message `VoiceSpeakerButton` lacked message-specific `languageCode` tracking.

---

## 2. Modified & Created Files

### Created
- `server/services/chatLanguage.ts` — Single source of truth for the 10 supported chat languages (`CHAT_LANGUAGE_CATALOG`), `normalizeSupportedChatLanguage`, `resolveEffectiveChatLanguage` (keeps selected app language even for English queries unless the user explicitly asks to respond in another supported language), Unicode script verifier (`matchesTargetLanguageScript`), multilingual emergency detection (`isEmergencySymptomMessage`), and localized emergency responses & fallback follow-ups across all 10 languages.

### Modified
- `server/providers/types.ts` & `src/types/index.ts` — Added optional `languageCode` on `ChatResponse` / `ChatMessage` and `systemKey?: 'welcome' | 'cleared'` on `ChatMessage`.
- `server/providers/aiProvider.ts` — Updated `aiProvider.chat(conversationHistory, newMessage, selectedLanguageCode)` with strict output-language enforcement across Gemini, OpenRouter, and Grok, empathetic structured medical-communication instructions (plain explanations, practical self-care, red-flag signs, concise scannable formatting, no repetitive disclaimers, no diagnoses/prescribing), localized fallback follow-ups, and post-generation `matchesTargetLanguageScript` guard that translates via `translateMedicalContent` if an upstream fallback slips out of the target script.
- `server/services/chatService.ts` — Added `languageCode` parameter, explicit-language override resolution, and localized 10-language emergency warning responses.
- `server/app.ts` — Validated `language` / `targetLanguage` in `POST /api/chat` against the 10 supported codes (`400 UNSUPPORTED_LANGUAGE` on invalid codes; defaults to `'en'` when omitted) while keeping `/api/chat` isolated from private database prescription records.
- `src/services/api.ts` — Updated `api.sendChat(messages, newMessage, language)` to send `language` in the request payload.
- `src/pages/ChatAssistant.tsx` — Added Urdu RTL (`dir={isRTL ? 'rtl' : 'ltr'}`), RTL input/mic alignment, locale-formatted timestamps (`LANG_TO_BCP47[language]`), live mid-conversation greeting localization preserving prior messages, non-blocking inline voice notices, and per-message `VoiceSpeakerButton` language tagging.
- `src/components/common/VoiceButton.tsx` & `src/translations/*.ts` — Added localized microphone tooltips/error keys (`micStartTitle`, `micStopTitle`, `voiceInputUnsupported`, `micPermissionDenied`, `micNoSpeech`) across all 10 languages (`483` keys × `10` languages).

---

## 3. Verification & Test Results

| Check / Suite | Scope | Actual Result |
|---|---|---|
| `npx tsc --noEmit` | Frontend TypeScript compilation | **Passed** |
| `npx tsc -p tsconfig.server.json --noEmit` | Backend TypeScript compilation | **Passed** |
| `npm run build` | Vite production bundle + Server TS compilation | **Passed** |
| 10-Language Dictionary Parity | Key parity across `en, te, hi, ta, kn, ml, mr, bn, gu, ur` | **Passed (`483` keys × `10` languages, `PARITY_OK=true`)** |
| `test_chat_multilingual.mts` | Validation, explicit override, 10-language emergency checks, fallback script enforcement, sanitized `503`, **live AI chat in all 10 languages**, and cross-language queries (`en -> te` and `te -> en`) | **Passed (`7/7`, live AI `10/10` languages passing)** |
| `e2e_chat_multilingual_live.mts` | Real Chrome + Firebase Auth E2E: Telugu UI + English query -> Telugu AI reply (`438` Telugu chars), mid-conversation switch to Hindi preserving context + Hindi reply (`437` Hindi chars), Urdu RTL (`dir="rtl"`), localized Read Aloud & mic controls, Light/Dark themes, Mobile `390×844` overflow=0, and localized offline disablement | **Passed (`4/4`)** |
| `test_phase4.mts` | Pharmacist workflow, RBAC isolation, corrections, conflict lock, audit logs | **Passed (`11/11`)** |
| `test_phase5.mts` | Patient understanding check eligibility, fallback safety, grading | **Passed (`8/8`)** |
| `test_phase6.mts` | PWA manifest, static-only SW rules, cached translation RBAC | **Passed (`7/7`)** |
| `test_med_upgrade.mts` | Dosage calculator, education validation, cache, invalidation | **Passed (`5/5`)** |
| `test_error_handling_live.mts` | Standardized amber offline/unavailable error notices | **Passed (`7/7`)** |
| `test_signout_modal_live.mts` | Sign Out confirmation modal across views & RTL | **Passed (`5/5`)** |
| `e2e_pwa_rendering_fix_live.mts` | Offline PWA CSS/JS precaching, cold restart, reconnect & route auth | **Passed (`8/8`)** |

### Screenshots Captured (Artifacts)
- `chat_telugu_reply.png` — Telugu UI with English query answered in Telugu script.
- `chat_mid_switch_hindi.png` — Active conversation switched from Telugu to Hindi preserving earlier turn + Telugu follow-up chips and answering the next turn in Hindi.
- `chat_urdu_rtl_dark.png` — Urdu RTL (`dir="rtl"`) dark mode layout, mirrored bubbles/controls, and Urdu Read Aloud button.
- `chat_mobile_light.png` — Responsive `390×844` light theme layout with zero horizontal overflow.

---

## 4. Remaining Limitations

1. **Voice Synthesis & Microphone Hardware Availability:** `VoiceSpeakerButton` and `VoiceInputButton` pass exact BCP-47 locales (`en-US`, `te-IN`, `hi-IN`, `ta-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `bn-IN`, `gu-IN`, `ur-PK`); actual audio playback and speech recognition accuracy depend on the user's browser/OS installed voice packs and microphone permissions, falling back gracefully to localized inline notices when unavailable (such as headless browsers).
2. **Upstream Model Configuration Notice:** In live runs, OpenRouter skipped `google/gemini-2.5-flash` (`404` deprecated upstream) and succeeded cleanly via subsequent OpenRouter cascade models; server logs record the cascade without exposing provider details to users.
3. **Database & Dev Server Hygiene:** Synthetic Playwright test records were cleaned (`AFTER_CLEANUP_USERS: 2`, `AFTER_CLEANUP_RX: 1`), and `npm run dev` remains running cleanly (`http://localhost:5173` and `http://127.0.0.1:3000`).
