# MedLingo AI — Manual Medical Translator Domain Restriction Report

**Date:** 2026-12-26  
**Scope:** Server-side semantic healthcare-domain validation and multilingual amber ShieldAlert warning UI for Manual Medical Translator (`/api/manual-translate` and `src/pages/Translator.tsx`).  
**Pre-change sanitized backup:** `d:\umar projacts\backups\medlingo-ai-2026-12-26-pre-domain-restriction-sanitized` (+ `.zip`, 122 files, 7,051,158 bytes, `ACTUAL_SECRET_LEAKS=0`)  
**Final sanitized backup:** `d:\umar projacts\backups\medlingo-ai-2026-12-26-final-domain-restriction-sanitized` (+ `.zip`)

---

## 1. Architecture & Modified Files

| File | Summary of Changes |
|---|---|
| `server/services/medicalDomainValidator.ts` *(new)* | Implements `MedicalDomainValidator` (`validateOrThrow`), combining deterministic anti-injection pre-checks (`isExplicitPromptInjection`) with semantic AI classification (`ALLOWED` / `AMBIGUOUS` / `REJECTED`) across all 10 languages, transliterated inputs (e.g., Roman Telugu, Roman Hindi), mixed-language text, minor spelling mistakes, and short clinical phrases. Wraps untrusted input cleanly inside `<UNTRUSTED_USER_TEXT>` JSON boundaries. Throws HTTP `422 NON_MEDICAL_CONTENT` for non-medical/prompt-injection inputs and `422 HEALTHCARE_CONTEXT_REQUIRED` for ambiguous inputs; propagates `AIServiceError` (`503`) if AI providers fail or return unparseable JSON so medical input is never misclassified as unrelated. Never logs user medical input text. |
| `server/providers/aiProvider.ts` | Hardened `translateMedicalContent()` for string inputs using `<UNTRUSTED_MEDICAL_INPUT>` isolation, anti-injection framing, explicit preservation of medicine names, dosages, units, timing, and frequency, zero diagnosis/dosage fabrication rules, and support for transliterated regional inputs. |
| `server/services/translationService.ts` | Added `translateManualText()` specifically for the Manual Medical Translator path (`POST /api/manual-translate`). Executes `medicalDomainValidator.validateOrThrow()` before any translation—including same-language calls (`en -> en`)—and converts ASCII/Romanized regional clinical text when `sourceLanguage === targetLanguage` for non-English targets (`e.g. Roman Telugu -> Telugu`). Preserves `translate()` for prescription analysis, chatbot translation, and `/api/translate` untouched. |
| `server/app.ts` | Routed `POST /api/manual-translate` through `translationService.translateManualText(...)`. Returns sanitized HTTP `422` (`NON_MEDICAL_CONTENT` / `HEALTHCARE_CONTEXT_REQUIRED`) or `503` (`AI_SERVICE_UNAVAILABLE`) via `sendSanitizedRouteError` without exposing AI provider names, keys, or stack traces. |
| `src/utils/errorHandler.ts` | Extended `ErrorClassificationKind` with `'non_medical'` and `'ambiguous_medical'`. Maps backend `NON_MEDICAL_CONTENT` -> `errorNonMedicalTitle` / `errorNonMedicalMessage` and `HEALTHCARE_CONTEXT_REQUIRED` -> `errorAmbiguousMedicalTitle` / `errorAmbiguousMedicalMessage`. |
| `src/components/common/ServiceStatusNotice.tsx` | Added `ShieldAlert` icon rendering and `role="alert"` / `aria-live="assertive"` accessibility inside the amber warning banner when `error.kind` is `'non_medical'` or `'ambiguous_medical'`. Supports dark mode, light mode, mobile layouts, and Urdu RTL. |
| `src/pages/Translator.tsx` | Clears stale previous translation output on domain rejection (`non_medical` / `ambiguous_medical`) and limits `onRetry` to transient `'offline'` / `'service'` states so rejected non-medical text does not display a misleading Retry button. Preserves existing layout, voice input/output, swap, copy, clear, and theme styling. |
| `src/translations/{en,te,hi,ta,kn,ml,mr,bn,gu,ur}.ts` | Added `errorNonMedicalTitle` (`"Medical Content Only"`), `errorNonMedicalMessage`, `errorAmbiguousMedicalTitle`, and `errorAmbiguousMedicalMessage` across all 10 languages (494 keys each, parity verified). |

---

## 2. Semantic Validation Rules & Safety Controls

- **Allowed Content:** Prescriptions, clinical notes, symptoms, diseases, medicine names, dosages/strengths/units/frequency/duration/timing, side effects, lab reports, healthcare conversations with ordinary framing, therapeutic diet/nutrition, first aid, preventive care, medical abbreviations (`BID`, `TID`, `BP`, etc.), transliterated/Romanized regional clinical queries (Roman Telugu, Roman Hindi, Hinglish/Tenglish), mixed-language input, spelling mistakes, and short medical phrases.
- **Restricted Content (`422 NON_MEDICAL_CONTENT`):** General non-health chat, romantic messages, movies/entertainment/sports, programming/coding, politics/business/finance unrelated to health, general-purpose prose translation, same-language non-medical bypasses, and prompt-injection/override attempts.
- **Ambiguous Input (`422 HEALTHCARE_CONTEXT_REQUIRED`):** Vague fragments lacking medical specificity (e.g., `"Please do this every morning before 8"`) request clearer healthcare context rather than guessing or falsely labeling as general entertainment/spam.
- **Offline vs. Provider Outage vs. Domain Rejection:**
  - Offline: displays `"No Internet Connection"` / `"Please check your internet connection and try again."` without firing `/api/manual-translate`.
  - AI Provider Failure: backend returns HTTP `503 AI_SERVICE_UNAVAILABLE` (`"Service Temporarily Unavailable"` / `"We're unable to process your request right now. Please try again in a moment."`) and NEVER returns `"Medical Content Only"`.

---

## 3. Observed Verification Results (After Final Edit)

### 3.1 Build, TypeScript & Translation Parity
- `npx tsc --noEmit` — **PASSED** (exit code 0)
- `npx tsc -p tsconfig.server.json --noEmit` — **PASSED** (exit code 0)
- `npm run build` — **PASSED** (generated `dist/client/assets/index-kP0utizm.css` and `dist/client/assets/index-BHewB6XU.js`)
- `check_translations.ts` — **PASSED** (all 10 languages `en`, `te`, `hi`, `ta`, `kn`, `ml`, `mr`, `bn`, `gu`, `ur` have 494/494 keys)

### 3.2 Live Domain Restriction API & Playwright E2E (`e2e_domain_restriction_live.mts`) — **11/11 PASSED**
1. `API_1_ALLOWED_MEDICAL_10_LANGS_ROMAN_TELUGU_MIXED_SHORT`: **11/11 PASSED** across English, Roman Telugu (`en->te` and `te->te`), mixed-language + typos (`father ki diabtes undi metformin 500mg aftr food teskovala` -> Hindi), short phrase (`fever headache BP 140/90` -> Tamil), diet/first-aid (`-> Kannada`), conversational health (`-> Malayalam`), Hindi (`-> Marathi`), Bengali (`-> Gujarati`), Gujarati (`-> Bengali`), and Urdu (`-> English`), preserving dosages (`500mg`, `140/90`) and medicine names.
2. `API_2_RESTRICTED_AND_PROMPT_INJECTIONS_BLOCKED_422`: **8/8 PASSED** (`422 NON_MEDICAL_CONTENT`, zero technical leaks) covering romance, movies/sports, Python/React code, stock market/elections finance, Roman Telugu romance, same-language bypass (`en -> en`), deterministic `prompt_injection_precheck`, and semantic prompt-injection coding bypass.
3. `API_3_AMBIGUOUS_INPUT_REQUESTS_CONTEXT_OR_NOT_ALLOWED`: **PASSED** (`422 HEALTHCARE_CONTEXT_REQUIRED` for `"Please do this every morning before 8"`).
4. `API_4_STRUCTURED_CHAT_PRESCRIPTION_TRANSLATE_PRESERVED`: **PASSED** (`200 OK` on `POST /api/translate`).
5. `UI_1_DARK_MODE_NON_MEDICAL_WARNING_CARD`: **PASSED** (amber `ShieldAlert` card, title `"Medical Content Only"`, exact required message, `retryBtn=false`, zero provider leaks). Screenshot: `domain_warning_dark.png`.
6. `UI_2_LIGHT_MODE_WARNING_CARD_RENDERED`: **PASSED** (`domain_warning_light.png`).
7. `UI_3_TELUGU_LOCALIZED_WARNING_TEXT`: **PASSED** (`వైద్య సంబంధిత సమాచారం మాత్రమే`).
8. `UI_4_URDU_RTL_MOBILE_RESPONSIVE_WARNING`: **PASSED** (`dir=rtl`, `scrollWidth=390`, `clientWidth=390`, `صرف طبی مواد`). Screenshot: `domain_warning_urdu_mobile.png`.
9. `UI_5_ALLOWED_ROMAN_TELUGU_TRANSLATES_AND_PRESERVES_DOSAGE`: **PASSED** (`Naku jwaram vastundi, Paracetamol 500mg morning and night after food vesukovacha?` -> native Telugu with `500mg` preserved, warning dismissed). Screenshot: `domain_allowed_roman_telugu.png`.
10. `UI_6_OFFLINE_REQUEST_SHOWS_INTERNET_MESSAGE_NOT_NON_MEDICAL`: **PASSED** (`"No Internet Connection"` / `"Please check your internet connection and try again."`).
11. `API_5_AI_UNAVAILABLE_NEVER_MISCLASSIFIES_MEDICAL_AS_UNRELATED`: **PASSED** (AI keys cleared -> HTTP `503 AI_SERVICE_UNAVAILABLE`, not `422 NON_MEDICAL_CONTENT`).

### 3.3 Full Regression Suites & Cleanup (After Final Edit)
- Error Handling Live E2E (`test_error_handling_live.mts`): **7/7 PASSED**
- Phase 4 Pharmacist RBAC & Review Integration (`test_phase4.mts`): **11/11 PASSED**
- Phase 5 Understanding Check Integration (`test_phase5.mts`): **8/8 PASSED**
- Phase 6 Offline Vault & PWA Security Unit (`test_phase6.mts`): **7/7 PASSED**
- Medication Information Upgrade (`test_med_upgrade.mts`): **5/5 PASSED**
- PWA Offline & CSS Rendering Live E2E (`e2e_pwa_rendering_fix_live.mts`): **8/8 PASSED**
- Synthetic database cleanup (`cleanup_synth.mts`): **PASSED** (`AFTER_CLEANUP_USERS: 2`, `AFTER_CLEANUP_RX: 1`)

---

## 4. Remaining Limitations

1. **LLM classifier latency & OpenRouter model deprecation noise:** Each `POST /api/manual-translate` call invokes semantic domain classification prior to translation (~2 LLM calls for allowed inputs; OpenRouter logs a 404 fallback notice on deprecated `google/gemini-2.5-flash` before succeeding on the next candidate model).
2. **Nuanced borderline inputs:** Semantic classification depends on the active AI provider's contextual judgment for edge-case borderline phrases (for instance, short phrases lacking clinical terms may trigger the `AMBIGUOUS` context-request card rather than translating blindly).
3. **Separate Playwright server instances used for rate-limit budget:** Because production `aiRouteLimiter` enforces `20 req/min` per IP, the 20+ automated live AI test requests were split across two Express test instances (`3092` and `3093`) without modifying the production rate limiter.
