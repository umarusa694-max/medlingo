import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Camera, RefreshCw, X, Check, AlertCircle, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import {
  bumpCameraSessionEpoch,
  detachVideoElement,
  releaseAllActiveCameras,
  requestExclusiveCameraStream,
  stopMediaStream,
} from '../../utils/cameraLifecycle';

interface CameraCaptureProps {
  onCapture: (base64Image: string) => void;
  onCancel: () => void;
}

type CameraViewState = 'idle' | 'starting' | 'live' | 'captured' | 'paused_hidden' | 'error';

export const CameraCapture: React.FC<CameraCaptureProps> = ({ onCapture, onCancel }) => {
  const { t } = useLanguage();
  const { user } = useAuth();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef<boolean>(true);
  const activeEpochRef = useRef<number>(0);
  const viewStateRef = useRef<CameraViewState>('idle');

  const [viewState, setViewState] = useState<CameraViewState>('idle');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [privacyPausedNotice, setPrivacyPausedNotice] = useState<boolean>(false);

  const updateViewState = useCallback((next: CameraViewState) => {
    viewStateRef.current = next;
    setViewState(next);
  }, []);

  const stopCamera = useCallback((nextState?: CameraViewState) => {
    activeEpochRef.current = bumpCameraSessionEpoch();
    if (streamRef.current) {
      stopMediaStream(streamRef.current, videoRef.current);
      streamRef.current = null;
    } else {
      detachVideoElement(videoRef.current);
    }
    releaseAllActiveCameras(videoRef.current);

    if (mountedRef.current && nextState) {
      updateViewState(nextState);
    }
  }, [updateViewState]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      // Stop any existing camera stream cleanly before opening a new one
      stopCamera();
      if (!mountedRef.current) return;

      setError(null);
      setPrivacyPausedNotice(false);
      setCapturedImage(null);
      updateViewState('starting');

      const requestEpoch = bumpCameraSessionEpoch();
      activeEpochRef.current = requestEpoch;

      try {
        const res = await requestExclusiveCameraStream(
          {
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          },
          requestEpoch,
          videoRef.current
        );

        if (res.cancelled || !mountedRef.current || requestEpoch !== activeEpochRef.current) {
          if (res.stream) {
            stopMediaStream(res.stream, videoRef.current);
          }
          return;
        }

        const mediaStream = res.stream;
        if (!mediaStream) {
          stopCamera('error');
          setError(t('cameraAccessBlocked'));
          return;
        }

        // If the page became hidden or user signed out right as stream returned, terminate immediately
        if (document.visibilityState === 'hidden') {
          stopMediaStream(mediaStream, videoRef.current);
          setPrivacyPausedNotice(true);
          updateViewState('paused_hidden');
          return;
        }

        streamRef.current = mediaStream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = mediaStream;
          void videoEl.play().catch(() => {
            // Safari/headless may auto-play muted without explicit promise rejection handling
          });
        }

        if (mountedRef.current && requestEpoch === activeEpochRef.current) {
          updateViewState('live');
        } else {
          stopMediaStream(mediaStream, videoRef.current);
        }
      } catch (err: any) {
        console.error('[CameraCapture] Camera error:', err?.message || err);
        stopCamera('error');
        if (mountedRef.current) {
          const isUnsupported = err?.message === 'CAMERA_UNSUPPORTED';
          setError(isUnsupported ? t('cameraUnsupportedNotice') : t('cameraAccessBlocked'));
        }
      }
    },
    [stopCamera, t, updateViewState]
  );

  // Stop camera immediately on unmount, page backgrounding, tab/PWA close, or browser back
  useEffect(() => {
    mountedRef.current = true;

    const handleVisibilityChange = () => {
      if (document.hidden || document.visibilityState === 'hidden') {
        if (
          streamRef.current ||
          viewStateRef.current === 'starting' ||
          viewStateRef.current === 'live'
        ) {
          stopCamera('paused_hidden');
          if (mountedRef.current) {
            setPrivacyPausedNotice(true);
          }
        }
      }
      // Intentionally NEVER auto-restart when returning to 'visible' (explicit click required)
    };

    const handlePageExit = () => {
      stopCamera('idle');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);
    window.addEventListener('popstate', handlePageExit);

    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
      window.removeEventListener('popstate', handlePageExit);
      stopCamera();
    };
  }, [stopCamera]);

  // Immediately stop camera if the authenticated user signs out or becomes null
  useEffect(() => {
    if (!user || user.isGuest) {
      stopCamera('idle');
    }
  }, [user, stopCamera]);

  const handleOpenCameraClick = () => {
    startCamera(facingMode);
  };

  const switchCamera = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    if (viewState === 'live' || viewState === 'starting') {
      startCamera(nextMode);
    }
  };

  const takeSnapshot = () => {
    const video = videoRef.current;
    if (!video || !streamRef.current) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        stopCamera('error');
        setError(t('cameraAccessBlocked'));
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      setCapturedImage(dataUrl);
      // Immediately stop hardware camera stream upon snapshot capture
      stopCamera('captured');
    } catch (err: any) {
      console.error('[CameraCapture] Snapshot error:', err?.message || err);
      stopCamera('error');
      setError(t('cameraAccessBlocked'));
    }
  };

  const retake = () => {
    setCapturedImage(null);
    startCamera(facingMode);
  };

  const confirmCapture = () => {
    stopCamera('idle');
    if (capturedImage) {
      onCapture(capturedImage);
    }
  };

  const handleClose = () => {
    stopCamera('idle');
    onCancel();
  };

  return (
    <div
      data-testid="camera-capture-panel"
      className="bg-slate-900 text-white rounded-2xl overflow-hidden shadow-2xl p-4 sm:p-6 animate-fade-in border border-slate-700"
    >
      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Camera className="w-5 h-5 text-emerald-400" />
          <h3 className="font-bold text-sm sm:text-base">{t('cameraViewfinderTitle')}</h3>
        </div>
        <button
          type="button"
          data-testid="close-camera-btn"
          aria-label={t('close')}
          onClick={handleClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {error ? (
        <div className="my-6 space-y-4">
          <div className="p-4 bg-red-900/30 border border-red-700 rounded-xl text-red-200 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{t('cameraAccessBlocked')}</p>
              <p className="text-xs text-red-300 mt-1">{error}</p>
            </div>
          </div>
          <div className="flex justify-center">
            <button
              type="button"
              data-testid="open-camera-btn"
              onClick={handleOpenCameraClick}
              className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-lg shadow-blue-600/30 flex items-center gap-2 cursor-pointer"
            >
              <Camera className="w-5 h-5" />
              <span>{t('openCameraBtn')}</span>
            </button>
          </div>
        </div>
      ) : viewState === 'idle' || viewState === 'paused_hidden' ? (
        <div className="my-6 py-10 px-4 rounded-xl bg-slate-950/80 border border-slate-800 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-500/15 text-blue-400 border border-blue-500/30 flex items-center justify-center mx-auto">
            {privacyPausedNotice ? (
              <ShieldCheck className="w-7 h-7 text-amber-400" />
            ) : (
              <Camera className="w-7 h-7 text-blue-400" />
            )}
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-bold text-white">
              {privacyPausedNotice ? t('cameraStoppedForPrivacy') : t('alignPrescriptionBox')}
            </p>
            <p className="text-xs text-slate-400">{t('goodLightingHint')}</p>
          </div>
          <button
            type="button"
            data-testid="open-camera-btn"
            onClick={handleOpenCameraClick}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/30 transition-all hover:scale-105 cursor-pointer"
          >
            <Camera className="w-5 h-5" />
            <span>{t('openCameraBtn')}</span>
          </button>
        </div>
      ) : (
        <div className="relative my-4 rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center border-2 border-emerald-500/40">
          {!capturedImage ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onError={() => {
                  stopCamera('error');
                  setError(t('cameraAccessBlocked'));
                }}
                className="w-full h-full object-cover"
              />
              {/* Alignment Viewfinder Overlay */}
              <div className="absolute inset-6 border-2 border-dashed border-emerald-400/60 rounded-xl pointer-events-none flex flex-col items-center justify-between p-4">
                <span className="text-[11px] bg-slate-900/80 px-2 py-0.5 rounded text-emerald-300 backdrop-blur">
                  {t('alignPrescriptionBox')}
                </span>
                <span className="text-[10px] text-slate-400 bg-slate-900/80 px-2 py-0.5 rounded">
                  {t('goodLightingHint')}
                </span>
              </div>
            </>
          ) : (
            <img
              src={capturedImage}
              alt="Captured prescription"
              className="w-full h-full object-contain bg-slate-950"
            />
          )}
        </div>
      )}

      {/* Control Buttons */}
      <div className="flex items-center justify-center gap-4 pt-2">
        {viewState === 'live' || viewState === 'starting' ? (
          <>
            <button
              type="button"
              data-testid="flip-camera-btn"
              onClick={switchCamera}
              disabled={viewState !== 'live'}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{t('flipCamera')}</span>
            </button>
            <button
              type="button"
              data-testid="take-photo-btn"
              onClick={takeSnapshot}
              disabled={viewState !== 'live'}
              className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-emerald-600/40 flex items-center gap-2 hover:scale-105 transition-all cursor-pointer"
            >
              <Camera className="w-5 h-5" />
              <span>{t('takePhoto')}</span>
            </button>
          </>
        ) : capturedImage ? (
          <>
            <button
              type="button"
              data-testid="retake-photo-btn"
              onClick={retake}
              className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{t('retake')}</span>
            </button>
            <button
              type="button"
              data-testid="use-photo-btn"
              onClick={confirmCapture}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/30 flex items-center gap-2 transition-transform hover:scale-105 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{t('useThisPhoto')}</span>
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
};
