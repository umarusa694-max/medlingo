# MedLingo AI — PWA CSS & Offline Rendering Regression Fix Report

**Date:** 2026-12-24  
**Scope:** Root cause investigation and complete resolution of unstyled HTML, broken CSS/fonts, oversized branding icons, stale Service Worker cache poisoning, offline reconnect state mismatch, and obsolete `"Guest demo mode"` fallback messaging in the MedLingo AI PWA.

---

## 1. Root Causes Identified

Playwright inspection, CacheStorage dumps, Express static routing trace, and Vite bundle analysis identified **five interacting root causes**:

1. **Production Service Worker Never Registered When `.env` Contained `NODE_ENV=development` (`src/main.tsx`):**
   - `src/main.tsx` gated service worker registration behind `if (import.meta.env.PROD)`. Because `.env` sets `NODE_ENV=development`, `vite build` evaluated `import.meta.env.PROD` as `false` and compiled the development `unregister()` cleanup path into `dist/client/assets/index-*.js` instead of registering `/sw.js`.
2. **Hardcoded Precache Missing Compiled CSS/JS Bundles (`public/sw.js` & `vite.config.ts`):**
   - `public/sw.js` precached only `/`, `/index.html`, `/manifest.webmanifest`, favicons, and `/icons/*.png` — **never precaching `/assets/index-*.css` or `/assets/index-*.js`**. On initial install or offline cold start, CSS and JS bundles were absent from `CacheStorage` (`hasAnyCss: false`, `hasAnyJs: false`).
   - `CACHE_VERSION` (`'medlingo-static-v6.1.0'`) was static across builds, causing cached `index.html` to reference deleted CSS hashes after `vite build` (`emptyOutDir: true`).
3. **Express Wildcard SPA Fallback Poisoning CSS Cache with `text/html` (`server/app.ts`):**
   - Missing requests under `/assets/*` (such as a deleted old-build CSS file) fell through `express.static` to `app.get('*')`, returning `200 OK` with `dist/client/index.html` (`Content-Type: text/html; charset=UTF-8`).
   - `public/sw.js` previously cached any `200 OK` basic response without checking MIME type, storing `text/html` under `/assets/index-*.css` and causing browsers to reject the stylesheet, producing completely unstyled Times New Roman HTML and oversized `<img>` icons.
4. **False `"Guest demo mode"` / `"Authentication Required"` Box on Authenticated Offline Dashboard (`src/pages/Dashboard.tsx`, `src/translations/*.ts`):**
   - `Dashboard.tsx` required `isServerAuthReady` (`api.getHealth()`) before showing authenticated content in **Recent Prescriptions**. When a previously signed-in user opened the installed PWA offline (`user` restored locally by Firebase IndexedDB), `api.getHealth()` failed (`isServerAuthReady = false`), causing `Dashboard.tsx` to render `t('protectedRouteTitle')` (`"Authentication Required"`), `t('protectedRouteDesc')` (`"Guest demo mode cannot upload or access private prescription records..."`), and `"Sign In"`.
5. **Stale Offline-to-Online Server Auth Readiness (`src/context/AuthContext.tsx`, `src/App.tsx`):**
   - `AuthContext` checked `api.getHealth()` only once on mount (`[]`). Starting offline left `isServerAuthReady` stuck `false` even after reconnecting online. Additionally, API `cors()` ran globally before `express.static`, risking `403` JSON responses on `<link crossorigin>` / `<script type="module" crossorigin>` static requests from alternate localhost hostnames/ports.

---

## 2. Modified Files

- `vite.config.ts` — Added `medlingoPwaPrecachePlugin()`:
  - Defines compile-time `__MEDLINGO_IS_BUILD__` (`command === 'build'`) independently of `NODE_ENV` in `.env`.
  - On production build (`closeBundle`), hashes `dist/client/` static assets (`SHA-256`) to generate unique `CACHE_VERSION = 'medlingo-static-v6.2.0-<hash10>'` and injects all build-generated CSS, JS chunks, `index.html`, manifest, favicons, and icons into `dist/client/sw.js`.
  - On Vite dev server (`configureServer`), serves a pass-through cleanup SW that clears stale static caches while preserving IndexedDB so Vite HMR dev modules are never half-cached.
- `public/sw.js` — Implemented atomic installation (`{ cache: 'reload' }` + strict `hasExpectedMimeType` validation rejecting `text/html` disguised as `.css`/`.js`), old-cache deletion only after successful install activation (without touching IndexedDB), synchronized navigation HTML + asset verification before updating cached `/index.html`, and strict zero-API / zero-Auth caching guarantees.
- `src/main.tsx` — Switched registration to `__MEDLINGO_IS_BUILD__` with `document.readyState === 'complete'` handling, `updateViaCache: 'none'`, and clean controller update lifecycle in production (`vite build`) while unregistering dev SWs in Vite dev mode (`vite`).
- `server/app.ts` — Scoped `cors(...)` cleanly to `/api` routes, set `Cache-Control: no-cache, no-store, must-revalidate` on `sw.js`, `index.html`, and `manifest.webmanifest`, `immutable` caching on `/assets/*`, and returned `404 text/plain` for missing `/assets/*`, `/icons/*`, and static file extensions instead of falling back to `index.html`.
- `src/App.tsx` & `src/context/AuthContext.tsx` — Moved `ConnectivityProvider` above `AuthProvider` so `AuthContext` re-validates `/api/health` and re-hydrates verified profile state automatically whenever connectivity returns online.
- `src/pages/Dashboard.tsx` & `src/translations/*.ts` — Added offline connectivity detection in Dashboard's **Recent Prescriptions** section (`dashboard-offline-history-notice` + `"Open Offline Vault"` button), removed all `"Guest demo mode"` phrasing from `protectedRouteDesc`, and added `dashOfflineHistoryTitle`, `dashOfflineHistoryDesc`, and `openOfflineVaultBtn` across all 10 languages (`478` keys × `10` languages).
- `src/components/common/Navbar.tsx`, `src/pages/SplashScreen.tsx`, `src/pages/Auth/Login.tsx`, `src/pages/Auth/SignUp.tsx`, `src/pages/Settings.tsx`, `index.html` — Added explicit HTML `width`/`height` attributes to branding logos and `font-sans` on `<body>`.

---

## 3. Real Browser & Regression Verification Results

All automated checks were executed against the compiled production build (`npm run build`) and real Google Chrome via Playwright after final edits:

| Verification Check / Suite | Result | Verified Details |
|---|---|---|
| `npx tsc --noEmit` | **Passed** | Frontend TypeScript clean |
| `npx tsc -p tsconfig.server.json --noEmit` | **Passed** | Backend TypeScript clean |
| `npm run build` | **Passed** | `dist/client/sw.js` generated (`medlingo-static-v6.2.0-b4ae0e1a3f`, 14 static shell URLs incl. `.css` & `.js`) |
| 10-Language Dictionary Parity | **Passed** | `PARITY_OK=true`, `478` keys × `10` languages, zero `"Guest demo"` occurrences |
| `e2e_pwa_rendering_fix_live.mts` (`PWA_1`–`PWA_8`) | **Passed (`8/8`)** | Server 404 on missing CSS/JS, `no-store` SW/HTML headers, legacy `v6.1.0` purged -> `v6.2.0-*` precached CSS (`text/css`) & JS, cold offline restart Dark `#020617` (`Inter`, card `#0f172a`, logo `40×40px`, no Guest message, offline notice), Light `#f8fafc` offline, Offline Vault passphrase unlock & rendered card, Mobile `390×844` zero overflow, Online reconnect restores history with `0` console/static errors, unauthenticated `/pharmacist` offline blocked to styled `/login` |
| `test_med_upgrade.mts` | **Passed (`5/5`)** | Dosage calculator, validation guards, encrypted education cache, pharmacist re-enrichment & invalidation |
| `test_phase4.mts` | **Passed (`11/11`)** | Pharmacist workflow, RBAC isolation, corrections, conflict locking, audit logs |
| `test_phase5.mts` | **Passed (`8/8`)** | Understanding check eligibility, safety fallback, grading, invalidation |
| `test_phase6.mts` | **Passed (`7/7`)** | PWA manifest, static-only SW rules, cached translation RBAC |
| `test_branding_pwa_live.mts` | **Passed (`6/6`)** | Asset dimensions, ICO, Splash/Login/Signup/Navbar/Settings icons, SW upgrade cache check |
| `e2e_phase6_live.mts` | **Passed (`10/10`)** | Service Worker control, encrypted IndexedDB vault, expiry, reconnect stale sync, mobile layout, logout wipe |
| `test_signout_modal_live.mts` | **Passed (`5/5`)** | Desktop/Mobile/Settings Sign Out modal, Urdu RTL, Cancel vs Confirm vault cleanup |
| `test_error_handling_live.mts` | **Passed (`7/7`)** | Standardized amber offline/service-unavailable notices with zero secret/provider leaks |
| `e2e_med_upgrade_live.mts` | **Passed (`7/7`)** | Medication cards, uncertain/unavailable gates, NIH links, Telugu/Urdu RTL, pharmacist re-enrichment, offline vault |

### Before vs. After Screenshots (Artifacts)
- **Before (`pwa_before_broken.png`):** Reproduced unstyled Times New Roman HTML, missing CSS due to non-precached `/assets/*.css` + HTML-poisoned CSS cache (`text/html; charset=UTF-8`), and `"Guest demo mode..."` message.
- **After Offline Dark (`pwa_after_offline_dark.png`):** Complete dark navy UI (`#020617` page, `#0f172a` cards, `Inter` typography, `40×40` 3D branding icon, clean offline banner, zero Guest text).
- **After Offline Light (`pwa_after_offline_light.png`):** Styled light theme (`#f8fafc` background) working cleanly offline.
- **After Offline Mobile (`pwa_after_offline_mobile.png`):** Responsive `390×844` offline vault layout with zero horizontal overflow.

---

## 4. Remaining Limitations & Manual Installed-PWA Verification Notes

1. **Pre-Existing Browser-Installed PWA Window Refresh:** Because the previously installed desktop PWA had cached an un-versioned/older client without running `vite build`'s new `medlingo-static-v6.2.0-*` service worker, an already-installed desktop PWA window should be opened once while connected to the updated production server (`npm run build && npm start` on `http://localhost:3000`) — or right-clicked -> **Uninstall** and re-installed from `http://localhost:3000` — so Chrome/Edge activates the fixed Service Worker cleanly. (If it was previously installed from Vite dev port `5173`, visiting `5173` while running `npm run dev` now automatically cleans up stale dev caches and unregisters dev SWs; true offline PWA installation must always target the production server port `:3000` where compiled `/assets/*.css` & `/assets/*.js` exist.)
2. **External Google Fonts When Completely Offline:** `<link href="https://fonts.googleapis.com/...">` is cross-origin and skipped by design; offline rendering falls back gracefully to local system sans-serif stacks (`Inter` when locally installed, otherwise `system-ui, -apple-system, sans-serif`) alongside all locally compiled Tailwind utilities in `/assets/index-*.css`.
3. **Database & Dev Server State:** Synthetic Playwright test users and prescriptions were cleaned automatically (`USER_COUNT: 2`, `RX_COUNT: 1`). Both development servers (`http://localhost:5173` and `http://127.0.0.1:3000`) remain running via `npm run dev`.
