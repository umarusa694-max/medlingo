import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Save,
  FileText,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  Languages,
  RefreshCw,
  ShieldCheck,
  History as HistoryIcon,
  HelpCircle,
  Lock,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import {
  HistoryItem,
  PharmacistCorrectionPayload,
  PharmacistReviewDecision,
} from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { VerificationStatusBadge } from '../common/VerificationStatusBadge';
import { ServiceStatusNotice } from '../common/ServiceStatusNotice';
import { resolveUserFacingError, sanitizeErrorForLog, UserFacingError } from '../../utils/errorHandler';

interface PharmacistReviewWorkspaceProps {
  record: HistoryItem;
  onBack: () => void;
  onRecordUpdated: (updated: HistoryItem) => void;
}

interface EditableMedicineForm {
  medicineName: string;
  genericName: string;
  strength: string;
  dosage: string;
  frequency: string;
  timing: string;
  duration: string;
  doctorInstructions: string;
  uncertaintyFlag: boolean;
}

function buildInitialMedicines(record: HistoryItem): EditableMedicineForm[] {
  const source = record.reviewedAnalysis || record.analysis;
  const rawList =
    (source.medicineAnalysis && source.medicineAnalysis.length > 0
      ? source.medicineAnalysis
      : source.medicines) || [];

  return rawList.map((m) => ({
    medicineName: m.medicineName || m.name || '',
    genericName: m.genericName || 'Not Specified',
    strength: m.strength || '',
    dosage: m.dailyDose || m.dosage || 'Not Specified',
    frequency: m.frequency || 'Not Specified',
    timing: m.timing || 'Not Specified',
    duration: m.duration || 'Not Specified',
    doctorInstructions: m.doctorInstructions || '',
    uncertaintyFlag: Boolean(m.uncertaintyFlag),
  }));
}

export const PharmacistReviewWorkspace: React.FC<PharmacistReviewWorkspaceProps> = ({
  record,
  onBack,
  onRecordUpdated,
}) => {
  const { t } = useLanguage();
  const { isOffline, checkConnection } = useConnectivity();
  const effectiveSource = record.reviewedAnalysis || record.analysis;
  const originalAi = record.originalAnalysis || record.analysis;

  const isLocked =
    record.verificationStatus === 'verified' || record.verificationStatus === 'rejected';

  // Left-side document viewer state
  const [sourceTab, setSourceTab] = useState<'document' | 'ocr' | 'ai_original'>('document');
  const [docUrl, setDocUrl] = useState<string | null>(null);
  const [docMime, setDocMime] = useState<string | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  // Right-side editable transcription form state
  const [doctorName, setDoctorName] = useState(
    effectiveSource.prescriptionDetails?.doctorName || effectiveSource.doctorName || 'Not Specified'
  );
  const [clinicOrHospital, setClinicOrHospital] = useState(
    effectiveSource.prescriptionDetails?.hospitalName || effectiveSource.clinicOrHospital || 'Not Specified'
  );
  const [patientName, setPatientName] = useState(
    effectiveSource.prescriptionDetails?.patientName || effectiveSource.patientName || 'Not Specified'
  );
  const [prescriptionDate, setPrescriptionDate] = useState(
    effectiveSource.prescriptionDetails?.prescriptionDate || effectiveSource.date || 'Not Specified'
  );
  const [generalInstructions, setGeneralInstructions] = useState(
    effectiveSource.prescriptionDetails?.instructions || effectiveSource.generalInstructions || ''
  );
  const [medicines, setMedicines] = useState<EditableMedicineForm[]>(() =>
    buildInitialMedicines(record)
  );
  const [notes, setNotes] = useState(record.reviewNotes || '');

  // Action & feedback state
  const [submitting, setSubmitting] = useState(false);
  const [regeneratingTrans, setRegeneratingTrans] = useState(false);
  const [serviceError, setServiceError] = useState<UserFacingError | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [auditTab, setAuditTab] = useState<'corrections' | 'timeline'>('corrections');

  // Re-sync form when record version updates
  useEffect(() => {
    const src = record.reviewedAnalysis || record.analysis;
    setDoctorName(src.prescriptionDetails?.doctorName || src.doctorName || 'Not Specified');
    setClinicOrHospital(src.prescriptionDetails?.hospitalName || src.clinicOrHospital || 'Not Specified');
    setPatientName(src.prescriptionDetails?.patientName || src.patientName || 'Not Specified');
    setPrescriptionDate(src.prescriptionDetails?.prescriptionDate || src.date || 'Not Specified');
    setGeneralInstructions(src.prescriptionDetails?.instructions || src.generalInstructions || '');
    setMedicines(buildInitialMedicines(record));
    setNotes(record.reviewNotes || '');
  }, [record.id, record.reviewedVersion, record.verificationStatus]);

  // Fetch original encrypted prescription document securely
  useEffect(() => {
    let activeUrl: string | null = null;
    let cancelled = false;

    if (!record.hasOriginalDocument) {
      setDocUrl(null);
      setDocMime(null);
      return;
    }

    setDocLoading(true);
    api
      .fetchPrescriptionDocumentBlobUrl(record.id)
      .then((res) => {
        if (cancelled) {
          if (res?.objectUrl) URL.revokeObjectURL(res.objectUrl);
          return;
        }
        if (res) {
          activeUrl = res.objectUrl;
          setDocUrl(res.objectUrl);
          setDocMime(res.mimeType);
        } else {
          setDocUrl(null);
        }
      })
      .catch(() => {
        if (!cancelled) setDocUrl(null);
      })
      .finally(() => {
        if (!cancelled) setDocLoading(false);
      });

    return () => {
      cancelled = true;
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [record.id, record.hasOriginalDocument]);

  const updateMedField = (
    idx: number,
    field: keyof EditableMedicineForm,
    value: string | boolean
  ) => {
    setMedicines((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleReviewAction = async (decision: PharmacistReviewDecision) => {
    setServiceError(null);
    setSuccessMsg(null);

    if ((decision === 'reject' || decision === 'needs_clarification') && notes.trim().length < 5) {
      setServiceError({
        kind: 'validation',
        titleKey: 'errorActionRequiredTitle',
        messageKey: 'errorServiceUnavailableMessage',
        safeDetail: t('pharmacistNotesRequiredMsg'),
      });
      return;
    }

    if (decision === 'approve' && !window.confirm(t('pharmacistApproveConfirm'))) {
      return;
    }
    if (decision === 'reject' && !window.confirm(t('pharmacistRejectConfirm'))) {
      return;
    }

    const corrections: PharmacistCorrectionPayload = {
      doctorName,
      clinicOrHospital,
      patientName,
      date: prescriptionDate,
      generalInstructions,
      medicines: medicines.map((m) => ({
        medicineName: m.medicineName,
        genericName: m.genericName,
        strength: m.strength,
        dosage: m.dosage,
        frequency: m.frequency,
        timing: m.timing,
        duration: m.duration,
        doctorInstructions: m.doctorInstructions,
        uncertaintyFlag: m.uncertaintyFlag,
      })),
    };

    setSubmitting(true);
    try {
      const res = await api.submitPharmacistReview(record.id, {
        decision,
        notes: notes.trim() || undefined,
        corrections,
        expectedVersion: record.reviewedVersion ?? 0,
      });

      if (!res.success || !res.data) {
        throw new Error(res.message || t('error'));
      }

      onRecordUpdated(res.data);

      const staleNote =
        res.invalidatedLanguages && res.invalidatedLanguages.length > 0
          ? ` (${t('translationsInvalidatedNote')}: ${res.invalidatedLanguages.join(', ')})`
          : '';
      setSuccessMsg(`${t('pharmacistReviewSavedMsg')}${staleNote}`);
    } catch (err: any) {
      console.error('[PharmacistReviewWorkspace] Review failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegenerateTranslations = async () => {
    setServiceError(null);
    setSuccessMsg(null);
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setServiceError({
        kind: 'offline',
        titleKey: 'errorNoInternetTitle',
        messageKey: 'errorNoInternetMessage',
      });
      return;
    }
    setRegeneratingTrans(true);
    try {
      const res = await api.regeneratePrescriptionTranslations(record.id);
      if (!res.success || !res.data) {
        throw new Error(res.message || t('error'));
      }
      onRecordUpdated(res.data.record);
      setSuccessMsg(
        `${t('translationsRegeneratedSuccess')} (${res.data.regeneratedLanguages.join(', ') || '0'})`
      );
    } catch (err: any) {
      console.error('[PharmacistReviewWorkspace] Regenerate failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
    } finally {
      setRegeneratingTrans(false);
    }
  };

  const origMeds =
    (originalAi.medicineAnalysis && originalAi.medicineAnalysis.length > 0
      ? originalAi.medicineAnalysis
      : originalAi.medicines) || [];

  return (
    <div className="space-y-6 animate-fade-in pb-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-[#0f172a] p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
            title={t('backToQueue')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                {t('pharmacistWorkspaceTitle')}
              </h2>
              <VerificationStatusBadge status={record.verificationStatus} size="sm" />
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                v{record.reviewedVersion ?? 0}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {record.fileName} • {new Date(record.createdAt).toLocaleString()} • {t('resultConfidence')}:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {originalAi.ocrConfidence}%
              </strong>
            </p>
          </div>
        </div>
      </div>

      {/* Scope Boundary Banner */}
      <div className="p-4 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 text-xs text-indigo-950 dark:text-indigo-200 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
        <div>
          <strong className="block font-bold mb-0.5">{t('pharmacistScopeGuardTitle')}</strong>
          <span>{t('pharmacistScopeGuardDesc')}</span>
        </div>
      </div>

      {!record.hasOriginalDocument && !isLocked && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong className="block font-bold mb-0.5">{t('reuploadSourceRequiredTitle')}</strong>
            <span>{t('sourceDocRequiredToApprove')}</span>
          </div>
        </div>
      )}

      {isLocked && (
        <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-3">
          <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
          <span>
            {t('pharmacistRecordLockedMsg')}{' '}
            {record.reviewedByName && (
              <strong>
                ({record.reviewedByName}
                {record.reviewedAt ? ` • ${new Date(record.reviewedAt).toLocaleString()}` : ''})
              </strong>
            )}
          </span>
        </div>
      )}

      <ServiceStatusNotice
        error={serviceError}
        onDismiss={() => setServiceError(null)}
      />

      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Side-by-Side Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* LEFT PANE: Original Prescription + Raw OCR + Immutable AI Extraction */}
        <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4 lg:sticky lg:top-20">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{t('sideBySideOriginalTitle')}</span>
            </h3>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setSourceTab('document')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  sourceTab === 'document'
                    ? 'bg-white dark:bg-[#1e293b] text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('originalScanTab')}
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('ocr')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  sourceTab === 'ocr'
                    ? 'bg-white dark:bg-[#1e293b] text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('rawOcrTab')}
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('ai_original')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  sourceTab === 'ai_original'
                    ? 'bg-white dark:bg-[#1e293b] text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('originalAiTab')}
              </button>
            </div>
          </div>

          {sourceTab === 'document' && (
            <div className="space-y-3">
              {docLoading ? (
                <div className="py-16 text-center text-xs text-slate-400">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-500" />
                  <span>{t('loading')}</span>
                </div>
              ) : docUrl ? (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => setZoomed((z) => !z)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                    >
                      {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                      <span>{zoomed ? t('zoomReset') : t('zoomIn')}</span>
                    </button>
                    <a
                      href={docUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                    >
                      <span>{t('openFullDocument')}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  {/* Keep natural paper background for uploaded medical document without dark filters */}
                  {docMime === 'application/pdf' ? (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white">
                      <iframe
                        src={docUrl}
                        title={record.fileName || 'Original Prescription PDF'}
                        className="w-full h-[500px]"
                      />
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-auto bg-white p-2 max-h-[540px]">
                      <img
                        src={docUrl}
                        alt={record.fileName || 'Original Prescription'}
                        className={`mx-auto rounded-lg object-contain transition-transform duration-200 ${
                          zoomed ? 'w-[150%] max-w-none cursor-zoom-out' : 'w-full max-h-[500px] cursor-zoom-in'
                        }`}
                        onClick={() => setZoomed((z) => !z)}
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="py-12 px-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t('originalDocumentUnavailable')}
                </div>
              )}
            </div>
          )}

          {sourceTab === 'ocr' && (
            <div className="p-4 rounded-2xl bg-slate-900 text-emerald-400 font-mono text-xs whitespace-pre-wrap max-h-[480px] overflow-y-auto border border-slate-800">
              {originalAi.extractedRawText || t('noRawOcrText')}
            </div>
          )}

          {sourceTab === 'ai_original' && (
            <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="font-bold text-slate-800 dark:text-white block">{t('originalAiSnapshotLabel')}</span>
                <p className="text-slate-600 dark:text-slate-300">
                  {t('resultDoctor')}: {originalAi.prescriptionDetails?.doctorName || originalAi.doctorName || t('notSpecified')}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  {t('resultClinic')}: {originalAi.prescriptionDetails?.hospitalName || originalAi.clinicOrHospital || t('notSpecified')}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  {t('resultPatient')}: {originalAi.prescriptionDetails?.patientName || originalAi.patientName || t('notSpecified')}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  {t('resultDate')}: {originalAi.prescriptionDetails?.prescriptionDate || originalAi.date || t('notSpecified')}
                </p>
              </div>
              {origMeds.map((m, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="font-bold text-slate-900 dark:text-white">
                    #{idx + 1} {m.medicineName || m.name} {m.strength ? `(${m.strength})` : ''}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">
                    {t('resultDosage')}: {m.dailyDose || m.dosage} • {t('resultFrequency')}: {m.frequency} • {t('resultTiming')}: {m.timing} • {t('resultDuration')}: {m.duration}
                  </div>
                  {m.doctorInstructions && (
                    <div className="text-slate-500 dark:text-slate-400 italic">{m.doctorInstructions}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT PANE: Editable Transcription Verification Form */}
        <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-6">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>{t('pharmacistEditorTitle')}</span>
            </h3>
            {record.hasPharmacistCorrections && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                {t('pharmacistEditedBadge')}
              </span>
            )}
          </div>

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {t('resultDoctor')}
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {t('resultClinic')}
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={clinicOrHospital}
                onChange={(e) => setClinicOrHospital(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {t('resultPatient')}
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {t('resultDate')}
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={prescriptionDate}
                onChange={(e) => setPrescriptionDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              {t('resultDoctorInstructions')}
            </label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={generalInstructions}
              onChange={(e) => setGeneralInstructions(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
            />
          </div>

          {/* Medicine Items Transcription Editor */}
          <div className="space-y-4">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('resultPrescribedMedications')} ({medicines.length})
            </h4>

            {medicines.map((med, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                    #{idx + 1} {med.medicineName || t('notSpecified')}
                  </span>

                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isLocked}
                      checked={med.uncertaintyFlag}
                      onChange={(e) => updateMedField(idx, 'uncertaintyFlag', e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700 text-amber-600 focus:ring-amber-500"
                    />
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>{t('flagUncertainLabel')}</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      {t('medicineNameLabel')}
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.medicineName}
                      onChange={(e) => updateMedField(idx, 'medicineName', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      {t('strengthLabel')}
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.strength}
                      placeholder="e.g. 500 mg"
                      onChange={(e) => updateMedField(idx, 'strength', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-blue-500 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      {t('resultDosage')}
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.dosage}
                      onChange={(e) => updateMedField(idx, 'dosage', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      {t('resultFrequency')}
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.frequency}
                      onChange={(e) => updateMedField(idx, 'frequency', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      {t('resultTiming')}
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.timing}
                      onChange={(e) => updateMedField(idx, 'timing', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      {t('resultDuration')}
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.duration}
                      onChange={(e) => updateMedField(idx, 'duration', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                    {t('medicineInstructionsLabel')}
                  </label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={med.doctorInstructions}
                    onChange={(e) => updateMedField(idx, 'doctorInstructions', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 disabled:opacity-60"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Translation Status & Regeneration Panel */}
          {record.staleTranslationLanguages && record.staleTranslationLanguages.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2">
                <Languages className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold">{t('outdatedTranslationsTitle')}</strong>
                  <span>
                    {t('outdatedTranslationsDesc')}:{' '}
                    <strong>{record.staleTranslationLanguages.join(', ')}</strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={regeneratingTrans}
                onClick={handleRegenerateTranslations}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${regeneratingTrans ? 'animate-spin' : ''}`} />
                <span>{t('regenerateTranslationsBtn')}</span>
              </button>
            </div>
          )}

          {/* Review Notes */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t('pharmacistNotesLabel')}
            </label>
            <textarea
              rows={3}
              disabled={isLocked}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('pharmacistNotesPlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-blue-500 disabled:opacity-60"
            />
          </div>

          {/* Decision Buttons */}
          {!isLocked && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                disabled={submitting || isOffline}
                onClick={() => handleReviewAction('save_corrections')}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{t('saveCorrectionsBtn')}</span>
              </button>

              <button
                type="button"
                disabled={submitting || isOffline}
                onClick={() => handleReviewAction('needs_clarification')}
                className="py-2.5 px-4 rounded-xl bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/50 dark:hover:bg-orange-950/80 text-orange-800 dark:text-orange-300 border border-orange-200 dark:border-orange-800/60 font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <AlertTriangle className="w-4 h-4" />
                <span>{t('requestClarificationBtn')}</span>
              </button>

              <button
                type="button"
                disabled={submitting || isOffline}
                onClick={() => handleReviewAction('reject')}
                className="py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>{t('rejectPrescriptionBtn')}</span>
              </button>

              <button
                type="button"
                disabled={submitting || !record.hasOriginalDocument || isOffline}
                title={!record.hasOriginalDocument ? t('sourceDocRequiredToApprove') : undefined}
                onClick={() => handleReviewAction('approve')}
                className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('approveVerifyBtn')}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Audit & Correction History Timeline */}
      <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <HistoryIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{t('auditAndCorrectionsHeading')}</span>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setAuditTab('corrections')}
              className={`px-3 py-1 rounded-lg cursor-pointer ${
                auditTab === 'corrections'
                  ? 'bg-white dark:bg-[#1e293b] text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t('correctionsHistoryTab')} ({record.corrections?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setAuditTab('timeline')}
              className={`px-3 py-1 rounded-lg cursor-pointer ${
                auditTab === 'timeline'
                  ? 'bg-white dark:bg-[#1e293b] text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t('verificationTimelineTab')} ({record.verificationHistory?.length || 0})
            </button>
          </div>
        </div>

        {auditTab === 'corrections' ? (
          record.corrections && record.corrections.length > 0 ? (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {record.corrections.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="font-bold text-slate-800 dark:text-white">
                      {c.medicineIndex !== null ? `#${c.medicineIndex + 1} • ` : ''}
                      {c.fieldName}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="line-through text-rose-600 dark:text-rose-400">
                        {c.originalValue || '—'}
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {c.correctedValue || '—'}
                      </span>
                    </div>
                    {c.reason && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                        {c.reason}
                      </p>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 sm:text-right shrink-0">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">{c.pharmacistName}</div>
                    <div>{new Date(c.createdAt).toLocaleString()}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              {t('noCorrectionsYet')}
            </p>
          )
        ) : record.verificationHistory && record.verificationHistory.length > 0 ? (
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {record.verificationHistory.map((v) => (
              <div
                key={v.id}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold uppercase text-[10px]">
                      {v.decision}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {v.previousStatus} → <strong>{v.newStatus}</strong>
                    </span>
                    <span className="text-[10px] text-slate-400">v{v.reviewedVersion}</span>
                  </div>
                  {v.notes && (
                    <p className="text-slate-600 dark:text-slate-400">{v.notes}</p>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 sm:text-right shrink-0">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">{v.reviewerName}</div>
                  <div>{new Date(v.createdAt).toLocaleString()}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            {t('noVerificationEventsYet')}
          </p>
        )}
      </div>
    </div>
  );
};
