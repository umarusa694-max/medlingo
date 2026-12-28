/**
 * Centralized, race-condition-safe camera MediaStream lifecycle manager.
 * Guarantees every active MediaStreamTrack is stopped and detached from <video>
 * across unmounts, backgrounding, navigation, sign-out, errors, and delayed permissions.
 */

const activeCameraStreams = new Set<MediaStream>();
let activeVideoElement: HTMLVideoElement | null = null;
let sessionEpoch = 0;

export function bumpCameraSessionEpoch(): number {
  sessionEpoch += 1;
  return sessionEpoch;
}

export function getCameraSessionEpoch(): number {
  return sessionEpoch;
}

export function getActiveCameraStreamCount(): number {
  return activeCameraStreams.size;
}

export function detachVideoElement(videoEl?: HTMLVideoElement | null): void {
  const target = videoEl || activeVideoElement;
  if (!target) return;

  try {
    target.pause();
  } catch {
    // Ignore pause errors on detached elements
  }

  try {
    const srcStream = target.srcObject as MediaStream | null;
    if (srcStream && typeof srcStream.getTracks === 'function') {
      srcStream.getTracks().forEach((track) => {
        try {
          if (track.readyState !== 'ended') {
            track.stop();
          }
        } catch {}
      });
      activeCameraStreams.delete(srcStream);
    }
  } catch {
    // Ignore track inspection errors
  }

  try {
    target.srcObject = null;
    target.removeAttribute('src');
  } catch {
    // Ignore DOM cleanup edge cases
  }

  if (target === activeVideoElement) {
    activeVideoElement = null;
  }
}

export function stopMediaStream(
  stream: MediaStream | null | undefined,
  videoEl?: HTMLVideoElement | null
): void {
  if (stream && typeof stream.getTracks === 'function') {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore already-ended tracks
      }
    });
    activeCameraStreams.delete(stream);
  }
  detachVideoElement(videoEl);
}

/**
 * Global failsafe cleanup invoked on cancel, capture, unmount, route navigation,
 * app minimize/backgrounding, tab/PWA close, sign-out, or initialization error.
 */
export function releaseAllActiveCameras(videoEl?: HTMLVideoElement | null): void {
  sessionEpoch += 1;

  for (const stream of Array.from(activeCameraStreams)) {
    try {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
    } catch {}
    activeCameraStreams.delete(stream);
  }

  detachVideoElement(videoEl);
  detachVideoElement(activeVideoElement);
}

export interface CameraRequestResult {
  stream: MediaStream | null;
  cancelled: boolean;
}

/**
 * Requests a single exclusive MediaStream for the given epoch token.
 * If the component unmounts, closes, minimizes, navigates, or starts a newer request
 * before getUserMedia resolves, the returned stream is immediately stopped and discarded.
 */
export async function requestExclusiveCameraStream(
  constraints: MediaStreamConstraints,
  expectedEpoch: number,
  videoEl?: HTMLVideoElement | null
): Promise<CameraRequestResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error('CAMERA_UNSUPPORTED');
  }

  if (expectedEpoch !== sessionEpoch) {
    return { stream: null, cancelled: true };
  }

  // Stop any previously active streams before acquiring a new one
  for (const existing of Array.from(activeCameraStreams)) {
    stopMediaStream(existing, videoEl);
  }

  const stream = await navigator.mediaDevices.getUserMedia(constraints);

  // Race-condition guard: permission may resolve AFTER user exited or hid the app
  if (expectedEpoch !== sessionEpoch) {
    stopMediaStream(stream, videoEl);
    return { stream: null, cancelled: true };
  }

  activeCameraStreams.add(stream);
  if (videoEl) {
    activeVideoElement = videoEl;
  }

  return { stream, cancelled: false };
}
