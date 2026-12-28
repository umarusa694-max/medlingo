import React, { useState, useEffect } from 'react';
import { 
  FileScan, 
  Camera, 
  UploadCloud, 
  Sparkles, 
  AlertCircle, 
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { FileUploader } from '../components/scanner/FileUploader';
import { CameraCapture } from '../components/scanner/CameraCapture';
import { PrescriptionResultCard } from '../components/scanner/PrescriptionResultCard';
import { ServiceStatusNotice } from '../components/common/ServiceStatusNotice';
import { resolveUserFacingError, sanitizeErrorForLog, UserFacingError } from '../utils/errorHandler';
import { releaseAllActiveCameras } from '../utils/cameraLifecycle';
import { PrescriptionAnalysisResult, HistoryItem } from '../types';
import { api } from '../services/api';

interface ScannerProps {
  initialHistoryItem?: HistoryItem | null;
}

export const Scanner: React.FC<ScannerProps> = ({ initialHistoryItem }) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { isOffline, checkConnection } = useConnectivity();

  const [inputMode, setInputMode] = useState<'upload' | 'camera'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cameraImageBase64, setCameraImageBase64] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState<string>('');
  const [analysisResult, setAnalysisResult] = useState<PrescriptionAnalysisResult | null>(null);
  const [activeRecord, setActiveRecord] = useState<HistoryItem | null>(initialHistoryItem || null);
  const [serviceError, setServiceError] = useState<UserFacingError | null>(null);

  // Release any active camera stream if Scanner unmounts or switches out of camera mode
  useEffect(() => {
    if (inputMode !== 'camera') {
      releaseAllActiveCameras();
    }
  }, [inputMode]);

  useEffect(() => {
    return () => {
      releaseAllActiveCameras();
    };
  }, []);

  // If navigated from history card, load directly
  useEffect(() => {
    if (initialHistoryItem && initialHistoryItem.analysis) {
      setActiveRecord(initialHistoryItem);
      setAnalysisResult(initialHistoryItem.analysis);
    }
  }, [initialHistoryItem]);

  const handleFileSelect = (file: File) => {
    setSelectedFile(file);
    setCameraImageBase64(null);
    setAnalysisResult(null);
    setServiceError(null);

    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
    } else {
      setPreviewUrl(null);
    }
  };

  const handleCameraCapture = (base64Data: string) => {
    setCameraImageBase64(base64Data);
    setSelectedFile(null);
    setPreviewUrl(base64Data);
    setInputMode('upload'); // show preview
    setAnalysisResult(null);
    setServiceError(null);
  };

  const handleRemove = () => {
    setSelectedFile(null);
    setCameraImageBase64(null);
    if (previewUrl && !previewUrl.startsWith('data:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setAnalysisResult(null);
    setActiveRecord(null);
    setServiceError(null);
  };

  const handleAnalyze = async () => {
    if (!selectedFile && !cameraImageBase64) return;
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setServiceError({
        kind: 'offline',
        titleKey: 'errorNoInternetTitle',
        messageKey: 'errorNoInternetMessage',
      });
      return;
    }

    setIsAnalyzing(true);
    setServiceError(null);
    setAnalysisStep(t('analyzingText'));

    try {
      const response = await api.analyzePrescription(
        {
          file: selectedFile || undefined,
          imageBase64: cameraImageBase64 || undefined,
        },
        (step) => setAnalysisStep(step)
      );

      if (response.success && response.data) {
        const rawPayload: any = response.data;
        const normalizedData: PrescriptionAnalysisResult = (rawPayload && rawPayload.data) ? rawPayload.data : rawPayload;
        setAnalysisResult(normalizedData);
        if (response.record) {
          setActiveRecord(response.record);
        }
      } else {
        throw new Error(response.message || t('analysisUnsuccessful'));
      }
    } catch (err: any) {
      console.error('[Scanner] Analysis failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
    } finally {
      setIsAnalyzing(false);
      setAnalysisStep('');
    }
  };

  const handleReset = () => {
    handleRemove();
  };

  return (
    <div className="space-y-8 animate-fade-in pb-4">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50">
              <FileScan className="w-5 h-5" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {t('scanHeading')}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t('scanSubtitle')}
          </p>
        </div>

        {analysisResult && (
          <button
            onClick={handleReset}
            className="self-start sm:self-center px-4 py-2.5 rounded-2xl bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-2 border border-slate-200 dark:border-slate-800 shadow-sm transition-all cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{t('scanAnotherPrescription')}</span>
          </button>
        )}
      </div>

      {/* Main Scanner Body */}
      {!analysisResult ? (
        <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
          {isOffline && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2.5">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t('offlineOnlineOnlyFeatureNotice')}</span>
            </div>
          )}
          {/* Method Selector: File Upload vs Camera */}
          <div className="flex items-center gap-2 p-1.5 bg-slate-100 dark:bg-slate-800/90 rounded-2xl max-w-sm">
            <button
              type="button"
              onClick={() => {
                releaseAllActiveCameras();
                setInputMode('upload');
              }}
              className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                inputMode === 'upload'
                  ? 'bg-white dark:bg-[#1e293b] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <UploadCloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{t('uploadDocumentTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('camera')}
              className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                inputMode === 'camera'
                  ? 'bg-white dark:bg-[#1e293b] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{t('cameraCaptureTab')}</span>
            </button>
          </div>

          {/* Error Banner */}
          <ServiceStatusNotice
            error={serviceError}
            onRetry={
              serviceError?.kind !== 'validation' && (selectedFile || cameraImageBase64) && !isOffline
                ? handleAnalyze
                : undefined
            }
            onDismiss={() => setServiceError(null)}
          />

          {/* Camera Viewfinder or File Uploader */}
          {inputMode === 'camera' ? (
            <CameraCapture
              onCapture={handleCameraCapture}
              onCancel={() => setInputMode('upload')}
            />
          ) : (
            <div className="space-y-6">
              <FileUploader
                selectedFile={
                  selectedFile ||
                  (cameraImageBase64
                    ? new File([], 'camera_snapshot.jpg', { type: 'image/jpeg' })
                    : null)
                }
                previewUrl={previewUrl}
                onFileSelect={handleFileSelect}
                onRemove={handleRemove}
                isAnalyzing={isAnalyzing}
              />

              {/* Action Button */}
              {(selectedFile || cameraImageBase64) && (
                <div className="pt-2 flex flex-col sm:flex-row items-center gap-4">
                  <button
                    type="button"
                    disabled={isAnalyzing || isOffline}
                    onClick={handleAnalyze}
                    className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2.5 transition-all hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isAnalyzing ? (
                      <>
                        <RefreshCw className="w-5 h-5 animate-spin" />
                        <span>{t('analyzingDocument')}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-5 h-5" />
                        <span>{t('analyzeBtn')}</span>
                      </>
                    )}
                  </button>

                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t('ocrAiNotice')}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Processing Visualizer Modal / Banner */}
          {isAnalyzing && (
            <div className="mt-8 p-6 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/50">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md">
                  <Sparkles className="w-4 h-4 animate-spin" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                    {t('clinicalAiInProgress')}
                  </h4>
                  <p className="text-xs text-blue-700 dark:text-blue-300 font-medium">
                    {analysisStep || t('analyzingText')}
                  </p>
                </div>
              </div>
              <div className="w-full bg-blue-200/80 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden mt-3">
                <div className="bg-blue-600 h-full rounded-full animate-pulse w-3/4" />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Results Section */
        <PrescriptionResultCard
          initialResult={analysisResult}
          record={activeRecord}
          onRecordUpdated={(updated) => {
            setActiveRecord(updated);
            setAnalysisResult(updated.analysis);
          }}
        />
      )}
    </div>
  );
};
