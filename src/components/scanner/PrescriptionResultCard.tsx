import React, { useState } from 'react';
import { 
  Pill, 
  Clock, 
  Calendar, 
  AlertTriangle, 
  FileText, 
  Languages, 
  Printer, 
  CheckCircle2, 
  HelpCircle, 
  Sparkles,
  ChevronDown,
  ChevronUp,
  User,
  Building2,
  Stethoscope,
  Send,
  ShieldCheck,
  RefreshCw,
  History as HistoryIcon,
  XCircle,
  Upload,
  Brain,
  Download,
  BookmarkCheck,
  WifiOff,
} from 'lucide-react';
import { PrescriptionAnalysisResult, MedicineItem, SupportedLanguage, HistoryItem, PharmacistSummary, VerificationStatus } from '../../types';
import { api } from '../../services/api';
import { offlineVault } from '../../services/offlineVault';
import { VoiceSpeakerButton } from '../common/VoiceButton';
import { MedicationEducationCard } from './MedicationEducationCard';
import { VerificationStatusBadge } from '../common/VerificationStatusBadge';
import { ServiceStatusNotice } from '../common/ServiceStatusNotice';
import { resolveUserFacingError, sanitizeErrorForLog, UserFacingError } from '../../utils/errorHandler';
import { UnderstandingCheckModal } from '../understanding/UnderstandingCheckModal';
import { OfflinePassphraseModal } from '../offline/OfflinePassphraseModal';
import { useLanguage } from '../../context/LanguageContext';
import { translations, TranslationKeys, UILanguage } from '../../translations';
import { useAuth } from '../../context/AuthContext';
import { useConnectivity } from '../../context/ConnectivityContext';

interface PrescriptionResultCardProps {
  initialResult: PrescriptionAnalysisResult;
  record?: HistoryItem | null;
  onRecordUpdated?: (updated: HistoryItem) => void;
}

const LANGUAGES_LIST: SupportedLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
];

export const PrescriptionResultCard: React.FC<PrescriptionResultCardProps> = ({
  initialResult,
  record,
  onRecordUpdated,
}) => {
  const { t, language, isRTL } = useLanguage();
  const { user } = useAuth();
  const { isOffline, checkConnection } = useConnectivity();
  const [viewMode, setViewMode] = useState<'reviewed' | 'original'>('reviewed');

  const activeSourceResult =
    viewMode === 'original' && record?.originalAnalysis
      ? record.originalAnalysis
      : (record?.analysis || initialResult);

  const effectiveStatus: VerificationStatus =
    viewMode === 'original'
      ? 'pending_verification'
      : (record?.verificationStatus || activeSourceResult.verificationStatus || 'pending_verification');

  const [result, setResult] = useState<PrescriptionAnalysisResult>(activeSourceResult);
  const [selectedLanguage, setSelectedLanguage] = useState<string>(language || 'en');
  const [pendingLanguage, setPendingLanguage] = useState<string | null>(null);
  const [lastFailedLang, setLastFailedLang] = useState<string | null>(null);
  const translateSeqRef = React.useRef(0);
  const [isTranslating, setIsTranslating] = useState(false);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [showCorrections, setShowCorrections] = useState(false);
  const [translationError, setTranslationError] = useState<UserFacingError | null>(null);
  const [showUnderstandingCheck, setShowUnderstandingCheck] = useState(false);
  const [translationMeta, setTranslationMeta] = useState<{
    regenerated?: boolean;
    cached?: boolean;
    reviewStatus?: string;
    sourceVersion?: number;
  } | null>(null);

  const cardLang: UILanguage =
    selectedLanguage in translations ? (selectedLanguage as UILanguage) : language;
  const cardIsRTL = cardLang === 'ur' || (cardLang === language && isRTL);
  const cardT = React.useCallback(
    (key: TranslationKeys): string => {
      return translations[cardLang]?.[key] || translations.en[key] || String(key);
    },
    [cardLang]
  );

  // Patient assignment state
  const [pharmacists, setPharmacists] = useState<PharmacistSummary[]>([]);
  const [selectedPharmacistUid, setSelectedPharmacistUid] = useState<string>('');
  const [assigning, setAssigning] = useState(false);
  const [assignMsg, setAssignMsg] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [reuploadingDoc, setReuploadingDoc] = useState(false);
  const [reuploadMsg, setReuploadMsg] = useState<string | null>(null);
  const [reuploadErr, setReuploadErr] = useState<string | null>(null);

  // Offline save state
  const [isSavedOffline, setIsSavedOffline] = useState(false);
  const [savingOffline, setSavingOffline] = useState(false);
  const [offlineSaveMsg, setOfflineSaveMsg] = useState<string | null>(null);
  const [offlineSaveErr, setOfflineSaveErr] = useState<string | null>(null);
  const [showOfflinePassphraseModal, setShowOfflinePassphraseModal] = useState(false);

  React.useEffect(() => {
    if (!user?.uid || !record?.id) {
      setIsSavedOffline(false);
      return;
    }
    offlineVault
      .listSavedMetaForUid(user.uid)
      .then((items) => {
        setIsSavedOffline(items.some((i) => i.prescriptionId === record.id));
      })
      .catch(() => setIsSavedOffline(false));
  }, [user?.uid, record?.id]);

  const performOfflineSave = async () => {
    if (!user?.uid || !record?.id) return;
    setSavingOffline(true);
    setOfflineSaveMsg(null);
    setOfflineSaveErr(null);
    try {
      let cachedTranslations: Record<string, PrescriptionAnalysisResult> = {};
      try {
        const transRes = await api.getCachedVerifiedTranslations(record.id);
        if (transRes.success && transRes.data) {
          cachedTranslations = transRes.data;
        }
      } catch {
        // Proceed with reviewed prescription snapshot even if no cached translations exist
      }
      await offlineVault.saveVerifiedPrescription({
        uid: user.uid,
        record,
        translations: cachedTranslations,
      });
      setIsSavedOffline(true);
      setOfflineSaveMsg(t('offlineSavedSuccess'));
    } catch (err: any) {
      setOfflineSaveErr(err?.message || t('error'));
    } finally {
      setSavingOffline(false);
    }
  };

  const handleSaveForOfflineClick = async () => {
    if (!user?.uid || !record?.id || isOffline) return;
    setOfflineSaveMsg(null);
    setOfflineSaveErr(null);
    if (!offlineVault.isVaultUnlockedFor(user.uid)) {
      setShowOfflinePassphraseModal(true);
      return;
    }
    await performOfflineSave();
  };

  const handleReuploadSource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !record?.id) return;
    setReuploadingDoc(true);
    setReuploadMsg(null);
    setReuploadErr(null);
    try {
      const res = await api.uploadPrescriptionDocument(record.id, file);
      if (!res.success || !res.data) {
        throw new Error(res.message || t('error'));
      }
      onRecordUpdated?.(res.data);
      setReuploadMsg(t('reuploadSourceSuccess'));
    } catch (err: any) {
      console.error('[PrescriptionResultCard] Reupload failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setReuploadErr(classified.kind === 'validation' && classified.safeDetail ? classified.safeDetail : t(classified.messageKey));
    } finally {
      setReuploadingDoc(false);
      e.target.value = '';
    }
  };

  // Load verified pharmacists list when viewing an unassigned pending patient prescription
  React.useEffect(() => {
    if (
      user?.role === 'patient' &&
      record?.id &&
      !record.assignedPharmacistUid &&
      (record.verificationStatus === 'pending_verification' ||
        record.verificationStatus === 'needs_clarification')
    ) {
      api
        .getVerifiedPharmacists()
        .then((res) => {
          if (res.success && res.data) {
            setPharmacists(res.data);
            if (res.data.length > 0) {
              setSelectedPharmacistUid((prev) => prev || res.data![0].uid);
            }
          }
        })
        .catch(() => {});
    }
  }, [user?.role, record?.id, record?.assignedPharmacistUid, record?.verificationStatus]);

  const handleAssignToPharmacist = async () => {
    if (!record?.id) return;
    setAssigning(true);
    setAssignError(null);
    setAssignMsg(null);
    try {
      const res = await api.assignPrescription(
        record.id,
        selectedPharmacistUid || undefined
      );
      if (!res.success || !res.data) {
        throw new Error(res.message || t('error'));
      }
      onRecordUpdated?.(res.data);
      setAssignMsg(
        `${t('assignedToPharmacistMsg')} ${res.data.assignedPharmacistName || ''}`.trim()
      );
    } catch (err: any) {
      console.error('[PrescriptionResultCard] Assign failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setAssignError(classified.kind === 'validation' && classified.safeDetail ? classified.safeDetail : t(classified.messageKey));
    } finally {
      setAssigning(false);
    }
  };

  const handleTranslate = async (langCode: string) => {
    const reqId = ++translateSeqRef.current;

    if (langCode === 'en') {
      setResult(activeSourceResult);
      setSelectedLanguage('en');
      setPendingLanguage(null);
      setLastFailedLang(null);
      setTranslationMeta(null);
      setTranslationError(null);
      setIsTranslating(false);
      return;
    }

    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setPendingLanguage(null);
      setLastFailedLang(langCode);
      setTranslationError({
        kind: 'offline',
        titleKey: 'errorNoInternetTitle',
        messageKey: 'errorNoInternetMessage',
      });
      return;
    }

    setPendingLanguage(langCode);
    setLastFailedLang(null);
    setIsTranslating(true);
    setTranslationError(null);

    try {
      const prescriptionIdForCache = viewMode === 'reviewed' ? record?.id : undefined;
      const res = await api.translatePrescription(
        activeSourceResult,
        langCode,
        'en',
        prescriptionIdForCache
      );
      if (reqId !== translateSeqRef.current) return;

      const translatedPayload = res?.data;
      const isValidStructured =
        res?.success &&
        translatedPayload &&
        typeof translatedPayload === 'object' &&
        (Array.isArray(translatedPayload.medicineAnalysis) || Array.isArray(translatedPayload.medicines));

      if (!isValidStructured) {
        throw new Error("We're unable to process your request right now. Please try again in a moment.");
      }

      setResult({
        ...translatedPayload,
        ocrConfidence: activeSourceResult.ocrConfidence,
        extractedRawText: activeSourceResult.extractedRawText,
        providerUsed: activeSourceResult.providerUsed,
      });
      setSelectedLanguage(langCode);
      setTranslationMeta({
        regenerated: Boolean(res.regenerated),
        cached: Boolean(res.cached),
        reviewStatus: res.reviewStatus || effectiveStatus,
        sourceVersion: res.sourceVersion,
      });
    } catch (err: any) {
      if (reqId !== translateSeqRef.current) return;
      console.error('[PrescriptionResultCard] Translation failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setLastFailedLang(langCode);
      setTranslationError(classified);
    } finally {
      if (reqId === translateSeqRef.current) {
        setIsTranslating(false);
        setPendingLanguage(null);
      }
    }
  };

  // Synchronize state when record, viewMode, initialResult, or application language changes
  React.useEffect(() => {
    if (language && language !== 'en') {
      handleTranslate(language);
    } else {
      translateSeqRef.current++;
      setResult(activeSourceResult);
      setSelectedLanguage('en');
      setPendingLanguage(null);
      setLastFailedLang(null);
      setTranslationMeta(null);
      setTranslationError(null);
      setIsTranslating(false);
    }
  }, [initialResult, record?.id, record?.reviewedVersion, record?.verificationStatus, viewMode, language]);


  const handlePrint = () => {
    window.print();
  };

  // Robust medicine extraction supporting medicineAnalysis, medicines, nested data, single object
  const rawMeds = (result as any)?.medicineAnalysis ?? 
    (result as any)?.medicines ?? 
    (result as any)?.data?.medicineAnalysis ?? 
    (result as any)?.data?.medicines ?? 
    (result as any)?.medicine ?? [];

  const medicines: MedicineItem[] = Array.isArray(rawMeds)
    ? rawMeds
    : (rawMeds && typeof rawMeds === 'object' ? [rawMeds] : []);


  // Compile full prescription text summary for Text-to-Speech in selectedLanguage
  const getAudioSummaryText = () => {
    const docName = result.prescriptionDetails?.doctorName || result.doctorName || cardT('medNotSpecifiedInRx');
    let summary = `${cardT('resultPrescriptionSummary')}. ${cardT('resultDoctor')}: ${docName}. `;
    if (medicines.length > 0) {
      summary += `${cardT('resultPrescribedMedications')}: ${medicines.length}. `;
      medicines.forEach((med, idx) => {
        const medName = med.medicineName || med.name;
        const dose = med.dailyDose || med.dosage || cardT('medNotSpecifiedInRx');
        const freq = med.frequency || cardT('medNotSpecifiedInRx');
        const timing = med.timing || cardT('medNotSpecifiedInRx');
        summary += `${idx + 1}: ${medName}. ${cardT('medPrescribedDoseLabel')}: ${dose}, ${freq}, ${timing}. `;
        if (med.calculatedDailyDose) {
          summary += `${cardT('medTotalDailyDoseLabel')}: ${med.calculatedDailyDose}. `;
        }
        if (med.education?.status === 'available' && med.education.quickSummary) {
          summary += `${med.education.quickSummary} `;
        }
      });
    }
    const generalInst = result.prescriptionDetails?.instructions || result.generalInstructions;
    if (generalInst) {
      summary += `${cardT('resultDoctorInstructions')}: ${generalInst}. `;
    }
    return summary;
  };

  return (
    <div dir={cardIsRTL ? 'rtl' : 'ltr'} className="bg-white dark:bg-[#0b1329] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden animate-fade-in print:border-none print:shadow-none transition-colors duration-200">
      {/* Top Clean Header */}
      <div className="bg-white dark:bg-[#0b1329] border-b border-slate-100 dark:border-slate-800 p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <VerificationStatusBadge status={effectiveStatus} size="sm" tOverride={cardT} />
              {record?.hasPharmacistCorrections && viewMode === 'reviewed' && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                  {cardT('pharmacistEditedBadge')}
                </span>
              )}
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {cardT('resultConfidence')}: <strong className="text-slate-900 dark:text-white">{result.ocrConfidence}%</strong>
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {cardT('resultPrescriptionSummary')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {cardT('resultSummaryDesc')}
            </p>
            {effectiveStatus === 'pending_verification' && (
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-2 font-medium">
                {cardT('pendingVerificationNotice')}
              </p>
            )}
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            {user?.role === 'patient' &&
              record?.id &&
              effectiveStatus === 'verified' &&
              !activeSourceResult.isUncertain &&
              viewMode === 'reviewed' && (
                <>
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => setShowUnderstandingCheck(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-sm shadow-blue-500/20 transition-colors print:hidden cursor-pointer"
                  >
                    <Brain className="w-3.5 h-3.5" />
                    <span>{t('checkUnderstandingBtn')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="save-for-offline-btn"
                    disabled={isOffline || savingOffline}
                    onClick={handleSaveForOfflineClick}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors print:hidden cursor-pointer disabled:opacity-50 ${
                      isSavedOffline
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {isSavedOffline ? (
                      <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    <span>
                      {savingOffline
                        ? t('loading')
                        : isSavedOffline
                          ? t('offlineSavedBadgeBtn')
                          : t('saveForOfflineBtn')}
                    </span>
                  </button>
                </>
              )}
            <VoiceSpeakerButton
              textToSpeak={getAudioSummaryText()}
              languageCode={selectedLanguage}
              tOverride={cardT}
              className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 cursor-pointer"
            />
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors print:hidden cursor-pointer"
              title={cardT('printPdf')}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{cardT('printPdf')}</span>
            </button>
          </div>
        </div>

        {offlineSaveMsg && (
          <div className="mt-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-semibold print:hidden">
            {offlineSaveMsg}
          </div>
        )}
        {offlineSaveErr && (
          <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 print:hidden">
            {offlineSaveErr}
          </div>
        )}
        {isOffline && (
          <div className="mt-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2 print:hidden">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{t('offlineOnlineOnlyFeatureNotice')}</span>
          </div>
        )}

        {/* Translation Language Selector Bar */}
        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <Languages className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{cardT('resultTranslateHeading')}:</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {LANGUAGES_LIST.map((lang) => {
              const isActive = selectedLanguage === lang.code && !pendingLanguage;
              const isLoadingLang = pendingLanguage === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  data-testid={`rx-lang-btn-${lang.code}`}
                  aria-pressed={isActive}
                  disabled={isTranslating || (isOffline && lang.code !== 'en')}
                  onClick={() => handleTranslate(lang.code)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm font-bold'
                      : isLoadingLang
                        ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/50'
                        : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isLoadingLang && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>{lang.nativeName}</span>
                </button>
              );
            })}
          </div>
        </div>

        {isTranslating && (
          <div data-testid="rx-translating-indicator" className="mt-3 text-xs text-blue-600 dark:text-blue-400 flex items-center gap-2 animate-pulse">
            <Sparkles className="w-3.5 h-3.5 animate-spin" />
            <span>{cardT('resultTranslating')}</span>
          </div>
        )}

        {/* Original AI vs Pharmacist-Reviewed Toggle */}
        {record?.hasPharmacistCorrections && record?.originalAnalysis && (
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 print:hidden">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {cardT('compareExtractionLabel')}:
            </span>
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('reviewed')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'reviewed'
                    ? 'bg-white dark:bg-[#1e293b] text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {cardT('pharmacistReviewedTab')}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('original')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'original'
                    ? 'bg-white dark:bg-[#1e293b] text-amber-600 dark:text-amber-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {cardT('originalAiTab')}
              </button>
            </div>
          </div>
        )}

        {/* Translation Review Status Stamp */}
        {selectedLanguage !== 'en' && !isTranslating && translationMeta && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] print:hidden">
            <span
              className={`px-2.5 py-0.5 rounded-full font-semibold border ${
                effectiveStatus === 'verified'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
              }`}
            >
              {effectiveStatus === 'verified'
                ? cardT('translationFromVerified')
                : cardT('translationFromUnverified')}
            </span>
            {translationMeta.regenerated && (
              <span className="px-2.5 py-0.5 rounded-full font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                {cardT('translationRegeneratedBadge')}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Pharmacist Verification / Clarification / Rejection Status Banner */}
      {viewMode === 'reviewed' && effectiveStatus === 'verified' && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900/50 p-4 text-emerald-900 dark:text-emerald-200 flex items-start gap-3 text-xs">
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <strong className="block font-bold">
              {cardT('verifiedByPharmacistBanner')}
              {record?.reviewedByName ? ` — ${record.reviewedByName}` : ''}
            </strong>
            {record?.reviewedAt && (
              <span className="text-[11px] opacity-85 block mt-0.5">
                {cardT('reviewedAtLabel')}: {new Date(record.reviewedAt).toLocaleString()}
              </span>
            )}
            {record?.reviewNotes && (
              <p className="mt-1 text-emerald-800 dark:text-emerald-300">{record.reviewNotes}</p>
            )}
          </div>
        </div>
      )}

      {viewMode === 'reviewed' && effectiveStatus === 'needs_clarification' && (
        <div className="bg-orange-50 dark:bg-orange-950/40 border-b border-orange-200 dark:border-orange-900/50 p-4 text-orange-900 dark:text-orange-200 flex items-start gap-3 text-xs">
          <AlertTriangle className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
          <div>
            <strong className="block font-bold">
              {cardT('clarificationNeededBanner')}
              {record?.reviewedByName ? ` — ${record.reviewedByName}` : ''}
            </strong>
            {record?.reviewNotes && (
              <p className="mt-1 text-orange-800 dark:text-orange-300">{record.reviewNotes}</p>
            )}
          </div>
        </div>
      )}

      {viewMode === 'reviewed' && effectiveStatus === 'rejected' && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/50 p-4 text-rose-900 dark:text-rose-200 flex items-start gap-3 text-xs">
          <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div>
            <strong className="block font-bold">
              {cardT('rejectedByPharmacistBanner')}
              {record?.reviewedByName ? ` — ${record.reviewedByName}` : ''}
            </strong>
            {record?.reviewNotes && (
              <p className="mt-1 text-rose-800 dark:text-rose-300">{record.reviewNotes}</p>
            )}
          </div>
        </div>
      )}

      {/* Legacy Prescription Missing Original Source Document Notice & Re-upload */}
      {user?.role === 'patient' &&
        record?.id &&
        record.hasOriginalDocument === false &&
        effectiveStatus !== 'verified' &&
        effectiveStatus !== 'rejected' && (
          <div className="bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 px-6 py-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
            <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block font-bold">{t('reuploadSourceRequiredTitle')}</strong>
                <span>{t('reuploadSourceRequiredDesc')}</span>
              </div>
            </div>
            <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
              <label className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
                {reuploadingDoc ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{t('reuploadSourceBtn')}</span>
                <input
                  type="file"
                  disabled={reuploadingDoc}
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleReuploadSource}
                  className="hidden"
                />
              </label>
              {reuploadMsg && <span className="text-emerald-700 dark:text-emerald-300 font-semibold">{reuploadMsg}</span>}
              {reuploadErr && <span className="text-rose-700 dark:text-rose-300 font-semibold">{reuploadErr}</span>}
            </div>
          </div>
        )}

      {/* Patient Action: Send to Pharmacist Review */}
      {user?.role === 'patient' &&
        record?.id &&
        (record.verificationStatus === 'pending_verification' ||
          record.verificationStatus === 'needs_clarification') && (
          <div className="bg-blue-50/60 dark:bg-blue-950/20 border-b border-blue-100 dark:border-slate-800 px-6 py-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
            {record.assignedPharmacistUid ? (
              <div className="flex items-center gap-2 text-blue-800 dark:text-blue-300 font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {t('assignedToPharmacistMsg')}{' '}
                  <strong>{record.assignedPharmacistName || t('rolePharmacistBadge')}</strong>
                </span>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
                  <Send className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="font-semibold">{t('requestPharmacistReviewPrompt')}</span>
                  {pharmacists.length > 1 && (
                    <select
                      value={selectedPharmacistUid}
                      onChange={(e) => setSelectedPharmacistUid(e.target.value)}
                      className="px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-white outline-none"
                    >
                      {pharmacists.map((ph) => (
                        <option key={ph.uid} value={ph.uid}>
                          {ph.displayName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={assigning}
                    onClick={handleAssignToPharmacist}
                    className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {assigning ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{t('sendToPharmacistBtn')}</span>
                  </button>
                </div>
              </>
            )}
            {assignMsg && <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{assignMsg}</span>}
            {assignError && <span className="text-rose-600 dark:text-rose-400 font-semibold">{assignError}</span>}
          </div>
        )}

      {translationError && (
        <div className="p-3 border-b border-amber-200/70 dark:border-amber-900/50">
          <ServiceStatusNotice
            error={translationError}
            onRetry={lastFailedLang && !isOffline ? () => handleTranslate(lastFailedLang) : undefined}
            onDismiss={() => setTranslationError(null)}
          />
        </div>
      )}

      {/* Uncertainty Notice if OCR Confidence is Low */}
      {result.isUncertain && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/50 p-4 text-amber-900 dark:text-amber-200 flex items-start gap-3 text-xs">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-amber-950 dark:text-amber-100 block">{cardT('resultUncertainNoticeTitle')}:</span>
            <p className="text-amber-800 dark:text-amber-300 mt-0.5">
              {cardT('resultUncertainNoticeDesc')}
            </p>
          </div>
        </div>
      )}

      <div className="p-6 sm:p-8 space-y-8">
        {/* Prescription Metadata Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-5 rounded-3xl bg-slate-50/70 dark:bg-[#0f172a] border border-slate-200/80 dark:border-slate-800">
          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400 dark:text-slate-400 flex items-center gap-1.5">
              <Stethoscope className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {cardT('resultDoctor')}
            </span>
            <p className="font-bold text-slate-900 dark:text-white text-sm">
              {result.prescriptionDetails?.doctorName || result.doctorName || cardT('notSpecified')}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400 dark:text-slate-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              {cardT('resultClinic')}
            </span>
            <p className="font-bold text-slate-900 dark:text-white text-sm">
              {result.prescriptionDetails?.hospitalName || result.clinicOrHospital || cardT('notSpecified')}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400 dark:text-slate-400 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              {cardT('resultPatient')}
            </span>
            <p className="font-bold text-slate-900 dark:text-white text-sm">
              {result.prescriptionDetails?.patientName || result.patientName || cardT('notSpecified')}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400 dark:text-slate-400 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
              {cardT('resultDate')}
            </span>
            <p className="font-bold text-slate-900 dark:text-white text-sm">
              {result.prescriptionDetails?.prescriptionDate || result.date || cardT('notSpecified')}
            </p>
          </div>
        </div>

        {/* Prescribed Medicines Section */}
        <div>
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <Pill className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-lg sm:text-xl tracking-tight">
                  {cardT('resultPrescribedMedications')} ({medicines.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {cardT('resultMedicationsDesc')}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {medicines.length > 0 ? (
              medicines.map((med: MedicineItem, idx: number) => (
                <MedicationEducationCard
                  key={idx}
                  med={med}
                  index={idx}
                  selectedLanguage={selectedLanguage}
                  isPharmacistReviewed={effectiveStatus === 'verified' && viewMode === 'reviewed'}
                  t={cardT}
                  isRtl={cardIsRTL}
                />
              ))
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 italic p-6 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center">
                {cardT('resultNoMedicinesIdentified')}
              </p>
            )}
          </div>
        </div>

        {/* Doctor Instructions & Advice */}
        {((result.prescriptionDetails?.instructions || result.generalInstructions) || (result.warningsAndAdvice && result.warningsAndAdvice.length > 0)) && (
          <div className="p-6 rounded-3xl bg-slate-50/80 dark:bg-[#0f172a] border border-slate-200/80 dark:border-slate-800">
            <h4 className="font-bold text-slate-900 dark:text-white text-sm mb-2 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {cardT('resultDoctorInstructions')}
            </h4>
            {(result.prescriptionDetails?.instructions || result.generalInstructions) && (
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-3">
                {result.prescriptionDetails?.instructions || result.generalInstructions}
              </p>
            )}

            {result.warningsAndAdvice && result.warningsAndAdvice.length > 0 && (
              <ul className="list-disc list-inside text-xs text-slate-600 dark:text-slate-400 space-y-1">
                {result.warningsAndAdvice.map((advice, i) => (
                  <li key={i}>{advice}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Pharmacist Correction Audit Panel */}
        {record?.corrections && record.corrections.length > 0 && (
          <div className="border border-blue-200/80 dark:border-blue-900/50 rounded-2xl overflow-hidden print:hidden">
            <button
              type="button"
              onClick={() => setShowCorrections(!showCorrections)}
              className="w-full px-5 py-3.5 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center justify-between text-xs font-semibold text-blue-900 dark:text-blue-200 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <HistoryIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>
                  {t('correctionsHistoryTab')} ({record.corrections.length})
                </span>
              </div>
              {showCorrections ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showCorrections && (
              <div className="p-4 bg-white dark:bg-slate-900/80 space-y-2.5 max-h-60 overflow-y-auto text-xs">
                {record.corrections.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold text-slate-800 dark:text-white">
                        {c.medicineIndex !== null ? `#${c.medicineIndex + 1} • ` : ''}
                        {c.fieldName}:{' '}
                      </span>
                      <span className="line-through text-rose-600 dark:text-rose-400 mr-1.5">
                        {c.originalValue || '—'}
                      </span>
                      <span className="text-slate-400 mr-1.5">→</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {c.correctedValue || '—'}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {c.pharmacistName} • {new Date(c.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Raw OCR Text Expandable Panel */}
        <div className="border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden print:hidden">
          <button
            onClick={() => setShowRawOcr(!showRawOcr)}
            className="w-full px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>{cardT('resultInspectRawOcr')}</span>
            </div>
            {showRawOcr ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showRawOcr && (
            <div className="p-4 bg-slate-900 dark:bg-black/90 text-emerald-400 font-mono text-xs whitespace-pre-wrap max-h-60 overflow-y-auto">
              {result.extractedRawText || 'No raw text available.'}
            </div>
          )}
        </div>
      </div>

      {record && (
        <UnderstandingCheckModal
          isOpen={showUnderstandingCheck}
          onClose={() => setShowUnderstandingCheck(false)}
          record={record}
          preferredLanguage={selectedLanguage}
        />
      )}

      {user?.uid && (
        <OfflinePassphraseModal
          isOpen={showOfflinePassphraseModal}
          uid={user.uid}
          email={user.email ?? undefined}
          displayName={user.displayName ?? undefined}
          onClose={() => setShowOfflinePassphraseModal(false)}
          onUnlocked={performOfflineSave}
        />
      )}
    </div>
  );
};
