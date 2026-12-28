# MedLingo AI — Health Assistant Per-Message Language Selector & Markdown Rendering Report

**Date:** 2026-12-24  
**Scope:** Dedicated per-message Languages/Translate selector beside Read Aloud on every AI response card, 10-language live translation via `/api/translate`, session-memory user-scoped caching, secure React Markdown rendering (eliminating raw `* **...**` tokens), independent chatbot language preference, Urdu RTL & mobile responsiveness, and offline guards.

---

## 1. Summary of Changes

### Newly Created Components
- `src/components/chat/SafeChatMarkdown.tsx` — Pure React JSX Markdown renderer (no `dangerouslySetInnerHTML`) rendering headings (`#`, `##`, `###`), bulleted lists (`* `, `- `, `• `), numbered lists (`1. `, `2. `), inline **bold** (`**...**`), *italics* (`*...*`), inline `` `code` ``, paragraphs, and per-message `dir` (`rtl` for Urdu, `ltr` otherwise).
- `src/components/chat/ChatMessageTranslateDropdown.tsx` — Accessible dropdown button (`role="menu"`, `role="menuitemradio"`, `ArrowDown`/`ArrowUp`/`Escape` keyboard support, outside-click dismiss, RTL alignment, dark/light glassmorphism, checkmark on selected language) containing all 10 supported languages in native script + English subtitles (`English`, `తెలుగు`, `हिन्दी`, `தமிழ்`, `ಕನ್ನಡ`, `മലയാളം`, `मराठी`, `বাংলা`, `ગુજરાતી`, `اردو`).

### Modified Files
- `src/pages/ChatAssistant.tsx` —
  - Placed `ChatMessageTranslateDropdown` immediately beside `VoiceSpeakerButton` (`Read Aloud`) on the right side of every AI response card.
  - Added independent `chatLanguage` state initialized from `useLanguage().language` (updating independently inside the chatbot without altering the main Navbar app language, while still tracking explicit global language changes).
  - Kept original `role === 'user'` messages and authoritative `originalContent` / `originalSuggestedFollowUps` intact; translating A -> B restores A instantaneously from memory, and translating A -> B -> C always translates from authoritative original A.
  - Cached translated replies & follow-up questions strictly in volatile session memory (`sessionTranslationCacheRef` keyed by `${user.uid || 'anon'}::${msgId}::${langCode}` and cleared on user identity changes) — never in `localStorage`, `sessionStorage`, IndexedDB, or Service Worker caches.
  - Added translating spinner indicator (`chatTranslatingMsg`), failure fallback preserving original text with a localized **Try Again** control (`chatTranslateFailed` + `retryBtn`), and offline guard displaying `"Please check your internet connection and try again."` (`errorNoInternetMessage`) without firing network requests.
  - Switched both `VoiceSpeakerButton` (`languageCode={msgLang}`) and `VoiceInputButton` (`languageCode={chatLanguage}`) cleanly to match the translated/selected speech locale.
- `src/services/api.ts` & `src/types/index.ts` — Added `api.translateChatMessage(...)` calling existing `/api/translate` and session-only tracking fields on `ChatMessage`.
- `server/providers/aiProvider.ts` & `server/services/translationService.ts` — Preserved clean Markdown formatting (`**bold**`, headings, bullets) and safety disclaimers/dosage units during translation, and validated structured `{ reply, suggestedFollowUps }` chatbot translations with target Unicode script verification (`matchesTargetLanguageScript`) and localized follow-up fallback (`getLocalizedFallbackFollowUps`).
- `src/translations/*.ts` — Added `chatTranslateBtn`, `chatTranslatingMsg`, `chatTranslateFailed`, and `chatActiveLanguageLabel` across all 10 languages (`487` keys × `10` languages, `PARITY_OK=true`).

---

## 2. Verification & Test Results

| Suite / Check | Result | Verified Details |
|---|---|---|
| `npx tsc --noEmit` & `npx tsc -p tsconfig.server.json --noEmit` | **Passed** | Zero TypeScript errors on frontend & backend |
| `npm run build` | **Passed** | Built `dist/client` (`index-C3S_kxUp.js`, `index-BBC7Y_gB.css`, precached by `sw.js`) & `dist/server` |
| 10-Language Dictionary Parity | **Passed** | `PARITY_OK=true`, `487` keys × `10` languages |
| `test_chat_translate_10_langs.mts` | **Passed (`10/10`)** | Real `/api/translate` AI translation of structured Markdown antibiotic reply (`500 mg`, bullets, bold) & 2 follow-ups into all 10 languages (`en, te, hi, ta, kn, ml, mr, bn, gu, ur`) |
| `e2e_chat_selector_live.mts` | **Passed (`5/5`)** | Real Chrome + Firebase Auth against built production PWA: formatted Markdown (`hasStrongOrList: true`, `hasRawBoldSymbols: false`), 10-option dropdown beside Read Aloud, Telugu translation keeping user English question & English Navbar independent, instant memory-cached restore to English (`zeroNetRestore: true`), subsequent reply uses dropdown language (`hi`) with zero PII in `localStorage`/`sessionStorage`/`CacheStorage`, `503` preservation + offline guard (`"Please check your internet connection and try again."`, zero network calls), keyboard navigation (`Enter`/`ArrowDown`/`Escape`), Urdu RTL (`hasRtlBubble: true`), Light theme, Mobile `390×844` zero overflow |
| Regression Suite Sweep | **Passed** | `e2e_pwa_rendering_fix_live.mts` (`8/8`), `test_phase4.mts` (`11/11`), `test_phase5.mts` (`8/8`), `test_phase6.mts` (`7/7`), `test_med_upgrade.mts` (`5/5`) |

### Visual Screenshots (Artifacts)
- `chat_selector_dropdown_dark.png` — Dark theme AI bubble showing clean Markdown bullets/bold text and the 10-language Translate dropdown positioned beside Read Aloud.
- `chat_selector_translated_telugu.png` — Translated Telugu AI card + Telugu follow-up pills while main application Navbar remains independently in English.
- `chat_selector_urdu_light_mobile.png` — Mobile (`390×844`) light theme Urdu RTL (`dir="rtl"`) translated card with zero horizontal overflow.

---

## 3. Remaining Limitations & Environment Notes

- Browser speech synthesis (`window.speechSynthesis`) voice playback for translated regional languages uses the corresponding BCP-47 locale (`te-IN`, `hi-IN`, `ur-PK`, etc.) and relies on OS/browser installed voices, showing a localized inline notice (`voiceUnavailableInLang`) if a voice is unavailable.
- During live AI calls, OpenRouter logs a `404` on `google/gemini-2.5-flash` before automatically succeeding via the configured fallback models (`server/.env` model preference only, never exposed to UI).
- Synthetic test users and temporary prescriptions were cleaned after verification (`AFTER_CLEANUP_USERS: 2`, `AFTER_CLEANUP_RX: 1`), and `npm run dev` remains running cleanly on `http://localhost:5173` & `http://127.0.0.1:3000`.
