# MedLingo AI — Camera Lifecycle, Background Usage & Privacy Fix Report

**Date:** 2026-12-24  
**Scope:** Production fix for prescription scanner camera initialization, track release, race conditions, background/visibility privacy, and sign-out cleanup.  
**Pre-change sanitized backup:** `d:\umar projacts\backups\medlingo-ai-2026-12-24-pre-camera-fix-sanitized` (+ `.zip`, 120 files, 7,042,203 bytes, 0 secret leaks)  
**Final sanitized backup:** `d:\umar projacts\backups\medlingo-ai-2026-12-24-final-camera-fix-sanitized` (+ `.zip`, verified after report generation)

---

## 1. Root Cause Analysis

Inspection of the original `src/components/scanner/CameraCapture.tsx` identified four root causes for background camera persistence and leaked `MediaStreamTrack` instances:

1. **Stale React state closure on cleanup:** `CameraCapture` previously stored `stream` in `useState` and ran `useEffect(() => { startCamera(facingMode); return () => stopCamera(); }, [facingMode])`. Because `stopCamera()` closed over the initial `stream` (`null`) at effect setup time, unmounting or switching camera facing modes executed `stopCamera()` against `null`, leaving the underlying hardware `MediaStream` tracks in `readyState === "live"`.
2. **Automatic hardware activation on mount:** Switching to the `Camera Capture` tab immediately called `navigator.mediaDevices.getUserMedia(...)` on mount without waiting for an explicit user click on **Open Camera**.
3. **Missing async `getUserMedia` race-condition cancellation:** If a user navigated away, closed the scanner, flipped the camera, locked/minimized the app, or signed out while a `getUserMedia` permission prompt was still pending, the resolved `MediaStream` was orphaned or attached to an unmounted component without calling `track.stop()`.
4. **Missing page, lifecycle, and auth release hooks:** There were no deterministic cleanup handlers wired to `document.visibilitychange`, `pagehide`, `beforeunload`, `popstate`, capture errors, photo capture preview transition, scanner tab switch, route navigation, or `AuthContext.logout()`.

---

## 2. Architecture & Modified Files

| File | Change Summary |
|---|---|
| `src/utils/cameraLifecycle.ts` *(new)* | Centralized camera stream registry (`activeCameraStreams`) and monotonic `sessionEpoch` counter. Implements `bumpCameraSessionEpoch()`, `detachVideoElement()`, `stopMediaStream()`, `releaseAllActiveCameras()`, and `requestExclusiveCameraStream()`. Immediately stops resolved streams if the epoch advanced while `getUserMedia` was pending, stops any previous active streams before issuing new ones, and explicitly detaches `<video>` (`pause()`, `srcObject = null`, clear `onloadedmetadata`/`onerror`). |
| `src/components/scanner/CameraCapture.tsx` | Added explicit `idle` / `paused_hidden` gate requiring a click on **Open Camera** (`data-testid="open-camera-btn"`) before calling `getUserMedia` (no auto-start on mount or on foreground return). Tracks `streamRef`, `videoRef`, `viewStateRef`, and `mountedRef` (avoiding stale closures). Stops all active tracks immediately on capture (`takeSnapshot`), close/cancel button (`close-camera-btn`), retry/flip transitions, `<video>` error, `visibilitychange` (`document.hidden`), `pagehide`, `beforeunload`, `popstate`, React unmount, and auth sign-out. Uses mobile-compatible constraints (`{ facingMode: { ideal: mode } }` with fallback to `{ video: true }`) and `<video playsInline muted autoPlay>` for iOS Safari / Android compatibility. |
| `src/pages/Scanner.tsx` | Releases all active camera streams cleanly on unmount, when switching `inputMode` away from `'camera'`, and when clicking **Upload Document**. |
| `src/context/AuthContext.tsx` | Calls `releaseAllActiveCameras()` at the beginning of `logout()` before clearing session state or calling Firebase `signOut`. |
| `src/App.tsx` | Calls `releaseAllActiveCameras()` in `handleNavigate` when navigating away from `'scanner'` and inside the `popstate` handler. |
| `src/utils/translations.ts` | Added localized `openCameraBtn`, `cameraStoppedForPrivacy`, and `cameraUnsupportedNotice` keys across all 10 supported languages (`en`, `te`, `hi`, `ta`, `kn`, `ml`, `mr`, `bn`, `gu`, `ur`) with parity verified at 490 keys per language. |

---

## 3. Privacy & Camera Lifecycle Behavior Enforced

- **Explicit activation only:** Opening the Prescription Scanner (`Camera Capture` tab) renders the viewfinder gate (`Open Camera`) without calling `getUserMedia`.
- **Single-stream guarantee:** `requestExclusiveCameraStream` bumps the session epoch and releases any existing stream in `activeCameraStreams` before acquiring a new stream.
- **Immediate hardware release (`track.stop()`, `video.pause()`, `video.srcObject = null`) on:**
  - Close / Cancel button click
  - Photo capture completion (`takeSnapshot` releases the stream immediately upon capturing the still frame)
  - Switching back to `Upload Document`
  - Browser Back (`popstate`) and SPA route navigation away from `/scanner`
  - Component unmount
  - App minimize / tab switch (`document.visibilityState === 'hidden'`), transitioning to a privacy-paused state (`Camera was turned off for your privacy. Click Open Camera to resume.`) — **never auto-restarts when visible again**
  - Browser tab / installed PWA close (`pagehide` / `beforeunload`)
  - User Sign Out confirmation (`AuthContext.logout()`)
  - `getUserMedia` or `<video>` initialization/playback errors
- **Async race condition protection:** If `getUserMedia` resolves after `sessionEpoch` has been bumped (e.g., user closed, navigated, hid tab, or flipped camera while permission was pending), `requestExclusiveCameraStream` immediately invokes `stopMediaStream(stream)` on the returned stream and returns `{ stream: null, cancelled: true }`.

---

## 4. Verification & Test Results

> **Simulated vs. Physical Hardware Note:**  
> Live browser camera lifecycle tests were executed in automated Chromium with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`. This verifies browser `MediaDevices` / `MediaStream` / `MediaStreamTrack.readyState === 'ended'` / `<video>` `srcObject` / `paused` state programmatically in Chromium, whereas physical hardware camera LED indicators on Windows/macOS webcams, Android Chrome, iOS Safari, and installed standalone OS PWA windows must be observed on physical devices.

### 4.1 Build, TypeScript & Translation Parity
- `npx tsc --noEmit` — **PASSED** (exit code 0)
- `npx tsc -p tsconfig.server.json --noEmit` — **PASSED** (exit code 0)
- `npm run build` (`vite build` + `tsc -p tsconfig.server.json`) — **PASSED** (exit code 0; generated `dist/client/assets/index-CQQUV9CP.css` and `dist/client/assets/index-DbA-wanN.js`)
- 10-language dictionary parity (`check_translations.ts`) — **PASSED** (`en`, `te`, `hi`, `ta`, `kn`, `ml`, `mr`, `bn`, `gu`, `ur`: all 490 keys present)

### 4.2 Simulated Chromium Camera Lifecycle E2E (`e2e_camera_lifecycle_live.mts`) — **7/7 PASSED**
1. `CAM_1_NO_AUTO_START_UNTIL_EXPLICIT_OPEN_CAMERA`: Navigating to `Camera Capture` stays idle with `calls: 0`, `totalTracks: 0`, `liveCount: 0`, `videoHasSrcObject: false`, `videoPaused: true`.
2. `CAM_2_CAPTURE_STOPS_ALL_TRACKS_IMMEDIATELY`: Clicking `Open Camera` opens 1 live track (`live=1`); clicking `Capture Photo` immediately stops all tracks (`afterCapLive=0`, `allEnded=true`) while showing preview.
3. `CAM_3_REPEATED_OPEN_FLIP_CLOSE_AND_TAB_SWITCH_CLEANUP`: 6 sequential `getUserMedia` activations across repeated open/flip/close/upload-tab cycles maintain `maxConcurrentLive=1`, end at `liveCount=0`, `allEnded=true`, `videoHasSrcObject=false`, `videoPaused=true`.
4. `CAM_4_ROUTE_NAVIGATION_AND_BACK_BUTTON_CLEANUP`: Navigating via header link away from scanner leaves `afterNavLive=0`; returning, opening camera, and firing browser `history.back()` leaves `afterBackLive=0`.
5. `CAM_5_BACKGROUND_HIDDEN_STOPS_CAMERA_NO_AUTO_RESTART`: Simulating `document.hidden = true` + `visibilitychange` stops camera (`hiddenLive=0`); returning to foreground shows privacy notice (`notice=true`) and does not invoke `getUserMedia` again (`returnCallsSame=true`).
6. `CAM_6_DELAYED_GUM_RACE_CONDITION_AND_ERROR_CLEANUP`: Closing camera while a delayed `getUserMedia` promise is pending immediately invokes `track.stop()` upon promise resolution (`delayedStopped=true`, `liveAfterRace=0`); `NotAllowedError` rejection cleanly resets live stream count (`liveAfterErr=0`).
7. `CAM_7_SIGNOUT_RELEASES_ACTIVE_CAMERA_TRACKS`: Opening camera (`beforeSignOutLive=1`) and confirming Sign Out stops all active tracks (`afterSignOutLive=0`, `allEnded=true`).

Visual screenshots inspected cleanly: `camera_idle_gate.png` and `camera_privacy_paused.png`.

### 4.3 Regression Suites (All Passed After Final Edit)
- Phase 4 Integration (`test_phase4.mts`): **11/11 PASSED**
- Phase 5 Integration (`test_phase5.mts`): **8/8 PASSED**
- Phase 6 Unit & Offline Policy (`test_phase6.mts`): **7/7 PASSED**
- Medication Information Upgrade (`test_med_upgrade.mts`): **5/5 PASSED**
- Sign Out Confirmation Modal Live E2E (`test_signout_modal_live.mts`): **5/5 PASSED**
- PWA Offline & Asset Caching Live E2E (`e2e_pwa_rendering_fix_live.mts`): **8/8 PASSED**
- Synthetic test data cleanup (`cleanup_synth.mts`): **PASSED** (`AFTER_CLEANUP_USERS: 2`, `AFTER_CLEANUP_RX: 1`)

---

## 5. Remaining Limitations

1. **Physical hardware & mobile OS testing not directly automated:** Android Chrome, iOS Safari (especially `playsInline` / standalone home-screen PWA behavior), and physical webcam OS hardware LED shutoff latency were not tested on physical hardware devices; automated verification used Chromium's simulated camera stream.
2. **Hard process kill (`SIGKILL`) / sudden battery loss:** JavaScript `pagehide` / `beforeunload` cannot execute if the browser process crashes or is forcefully terminated at the OS level; OS media permission revocation handles hardware cleanup in those cases.
3. **Browser permission state persistence:** Once a user grants camera permission to an origin, the browser retains that origin permission; stopping tracks releases the active hardware session and turns off the active camera indicator without revoking site permission settings.
