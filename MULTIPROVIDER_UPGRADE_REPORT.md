# MedLingo AI — Multi-Provider AI Architecture & Routing Upgrade Report

**Date:** 2026-12-28  
**Architecture:** Primary **Google Gemini** (`GEMINI_API_KEY`) → Secondary **OpenRouter** (`OPENROUTER_API_KEY`, free-tier only) → Tertiary **Groq** (`GROQ_API_KEY`, fast text-only inference)  
**Pre-change sanitized backup:** `d:\umar projacts\backups\medlingo-ai-2026-12-28-pre-multiprovider-sanitized` (+ `.zip`, 125 files, `ACTUAL_SECRET_LEAKS=0`)  
**Final sanitized backup:** `d:\umar projacts\backups\medlingo-ai-2026-12-28-final-multiprovider-sanitized` (+ `.zip`)

---

## 1. Environment Configuration & Security Findings

During inspection prior to editing, we found that `GEMINI_API_KEY` and the `gsk_...` Groq key (placed under `XAI_API_KEY`) were stored in `.env.example` rather than `.env`, leaving `.env` with only `OPENROUTER_API_KEY` active.  
- **Action taken:** Moved `GEMINI_API_KEY` and `GROQ_API_KEY` securely into `.env` alongside `OPENROUTER_API_KEY` (zero keys printed), restored `.env.example` to clean empty templates, sanitized the pre-change backup copy, updated `.gitignore` protections, and verified zero secret leakage in `dist/client`, logs, and backups.

---

## 2. Verified Live Free-Tier Models & Provider Status

Models verified against official provider `/models` endpoints and minimal live completions on 2026-12-28:

| Role | Provider | Env Var | Status | Verified Working Models | Multimodal Image Support |
|---|---|---|---|---|---|
| **Primary** | Google Gemini | `GEMINI_API_KEY` | **PASS (Active)** | `gemini-3.1-flash-lite` (primary), `gemini-3.1-flash-lite-preview`, `gemini-flash-lite-latest`, `gemini-3-flash-preview` | **Yes** (Vision + Text) |
| **Secondary** | OpenRouter (`:free` tier only) | `OPENROUTER_API_KEY` | **PASS (Active)** | `openrouter/free`, `particle-ai/particle-1:free`, `google/gemma-4-26b-a4b-it:free`, `google/gemma-4-31b-it:free`, `nvidia/nemotron-3.5-super-vl:free` (vision) | **Yes** (Vision + Text) |
| **Tertiary** | Groq | `GROQ_API_KEY` (also detects `gsk_` if placed in `XAI_API_KEY`) | **PASS (Active)** | `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b` | **No (Text-Only — images strictly blocked)** |

*(Deprecated/unavailable models removed: `gemini-1.5-flash`, `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro`.)*

---

## 3. Intelligent Routing, Safety & Resilience Implemented

- **Multimodal vs. Text-Only Separation:**
  - Calls with images (`analyzePrescription`) route strictly through multimodal providers (**Gemini Vision → OpenRouter `:free` Vision**). `invokeOpenAICompatible` explicitly refuses any image payload to `groq`, and the Groq tier is gated out whenever `imageBuffer` is present.
  - Text-only calls (translation, domain validation, chatbot, medicine lookup, medication education, teach-back quizzes) cascade cleanly through **Gemini → OpenRouter `:free` → Groq**.
  - When all multimodal Vision providers are transiently unavailable during `analyzePrescription` and local Tesseract OCR extracted `>= 25` readable characters, `analyzePrescription` attempts OCR-text-only structuring (never sending images to Groq) and forces `isUncertain = true` with an explicit pharmacist-verification notice.
- **Bounded Retries, Backoff & Cooldowns (No Infinite Loops):**
  - Per-provider request timeouts: Gemini `20s`, OpenRouter `22s`, Groq `15s`.
  - Bounded transient retries: at most `1` retry (`2` total attempts) on HTTP `408/429/500/502/503/504` or network timeouts using capped exponential backoff + jitter (`<= 2500ms`, honoring `Retry-After` up to `2500ms`).
  - Immediate fail-over (`0` retries) on permanent `400/401/403/404/413` errors or invalid auth keys.
  - Per-model `429` cooldown on OpenRouter so one rate-limited shared `:free` upstream model immediately fails over to the next `:free` candidate model rather than blocking OpenRouter.
- **Structured JSON Validation:** `validateCandidateText` with `{ expectJson: true }` validates non-empty parseable JSON objects before accepting any provider response, triggering automatic fallback on empty or malformed output.
- **Security Redaction:** Extended `SENSITIVE_ERR_RE` (`server/app.ts`) and `SENSITIVE_OR_TECHNICAL_PATTERN` (`src/utils/errorHandler.ts`) to redact/sanitize `groq` and `gsk_` tokens alongside `gemini`, `openrouter`, `AIzaSy`, and `sk-or-v1-`.

---

## 4. Modified Files

| File | Summary |
|---|---|
| `.env` | Configured `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, and `GROQ_API_KEY` locally (excluded from Git/backups). |
| `.env.example` | Sanitized back to clean empty template placeholders with `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`. |
| `server/providers/aiProvider.ts` | Replaced SDK/deprecated models with verified REST endpoints, free-tier multimodal/text routing, strict text-only Groq isolation, bounded exponential backoff, per-model/provider cooldowns, `{ expectJson }` response validation, and OCR-text fallback when Vision is down. |
| `server/services/medicalDomainValidator.ts` | Enabled `{ expectJson: true }` in semantic classification calls. |
| `server/services/medicationEducationService.ts` | Enabled `{ expectJson: true }` in FDA/DailyMed label summarization calls. |
| `server/services/understandingCheckService.ts` | Enabled `{ expectJson: true }` in quiz question generation calls. |
| `server/app.ts` | Updated `/api/health` (`aiProviders.groq`) and added `groq`/`gsk_` to `SENSITIVE_ERR_RE`. |
| `src/utils/errorHandler.ts` | Added `groq` and `gsk_` to error sanitization & log redaction patterns. |
| `src/services/api.ts` | Added `groq?: boolean` to `getHealth()` response type. |
| `src/pages/Settings.tsx` | Updated 3rd AI provider indicator from `xAI Grok` (`XAI_API_KEY`) to `Groq AI` (`GROQ_API_KEY`). |
| `src/translations/*.ts` | Localized `Groq` / `GROQ_API_KEY` labels across all 10 language files (`494` keys parity verified). |

---

## 5. PASS / FAIL Test Results Summary (After Final Edit)

| Test Suite / Case | Result | Details |
|---|---|---|
| `check_translations.ts` (10-language parity) | **PASS** | 494/494 keys across `en, te, hi, ta, kn, ml, mr, bn, gu, ur` |
| `npx tsc --noEmit` & `npx tsc -p tsconfig.server.json --noEmit` | **PASS** | Exit code 0 (client & server TypeScript) |
| `npm run build` | **PASS** | Generated `dist/client/assets/index-DB46t5Yb.css` & `index-Cd2oVD3o.js` + `dist/server` |
| `P1_GEMINI_TEXT_AND_MULTIMODAL_VISION` | **PASS** | Live text + vision via `gemini-3.1-flash-lite` |
| `P2_OPENROUTER_FREE_TEXT_AND_MULTIMODAL_VISION` | **PASS** | Live text (`openrouter/free`) + vision (`google/gemma-4-31b-it:free` after upstream 503/429 cascade) |
| `P3_GROQ_TEXT_WORKS_AND_NEVER_RECEIVES_IMAGES` | **PASS** | Text via `openai/gpt-oss-120b`; image payload blocked (`AIServiceError`, 0 requests sent) |
| `FB1_GEMINI_FAIL_CASCADES_TO_OPENROUTER_TEXT_AND_VISION` | **PASS** | Cascaded to `openrouter/free` text & `particle-ai/particle-1:free` vision |
| `FB2_ALL_VISION_FAIL_CASCADES_TO_GROQ_TEXT_AND_OCR_ONLY_RX_FALLBACK` | **PASS** | Text cascaded to `groq/openai/gpt-oss-120b`; Rx OCR-only fallback flagged `isUncertain=true` |
| `FB3_RATE_LIMIT_429_BOUNDED_RETRY_AND_COOLDOWN_CASCADE` | **PASS** | 2 bounded Gemini attempts (`429`) before cooldown + cascade to OpenRouter |
| `FB4_ALL_PROVIDERS_FAIL_THROWS_503_NO_SECRET_LEAK` | **PASS** | Returned sanitized `503 AI_SERVICE_UNAVAILABLE` with 0 leaked keys |
| `INT_1` `/api/health` | **PASS** | Reported `{ gemini: true, openrouter: true, groq: true }` with 0 secrets |
| `INT_2` & `INT_3` Image + Scanned PDF Analysis | **PASS** | Both extracted `Paracetamol`, `Amoxicillin` with `pending_verification` |
| `INT_4` 10-Language Prescription Translation | **PASS** | **10/10** languages validated native script & preserved drug names/dosages |
| `INT_5` Chatbot + Live Medicine Search | **PASS** | Hindi chatbot reply (`744` chars) + live `Montelukast` lookup (`Leukotriene Receptor Antagonist`) |
| `UI_1` Settings Provider Status (Playwright) | **PASS** | All 3 connected providers + `GROQ_API_KEY` rendered, 0 key leaks |
| Regression Suites (`Phase 4`, `Phase 5`, `Phase 6`, `Med Upgrade`, `PWA E2E`) | **PASS** | Phase 4: `11/11`, Phase 5: `8/8`, Phase 6: `7/7`, Med Upgrade: `5/5`, PWA E2E: `8/8` |

---

## 6. Remaining Issues / Notes

1. **Shared OpenRouter `:free` rate limits:** Free upstream vision models (`gemma-4`, `particle-1:free`, `nemotron-3.5-super-vl:free`) frequently return transient HTTP `429`/`503` during peak hours; primary Google Gemini handles multimodal vision reliably (`1.4–2.0s`), with Groq OCR-text fallback when all vision endpoints are saturated.
2. **Gemini free-tier demand spikes:** Transient `503` `"high demand"` spikes can occur on Gemini; our bounded retry + OpenRouter/Groq cascade recovered automatically in live testing.
3. **Production Deployment Note:** `.env` stays local-only (`!committed`). Before deploying to Cloud Run / Render / Railway, set `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DB_ENCRYPTION_KEY`, `ALLOWED_ORIGINS`, and Firebase Admin credentials via the host's secret manager.
