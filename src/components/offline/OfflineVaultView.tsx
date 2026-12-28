import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Lock,
  Unlock,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  Trash2,
  Clock,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Building2,
  User,
  Languages,
  RefreshCw,
} from 'lucide-react';
import {
  offlineVault,
  OfflinePrescriptionView,
  OFFLINE_EXPIRY_DAYS,
  OFFLINE_INACTIVITY_LOCK_MS,
} from '../../services/offlineVault';
import { useLanguage } from '../../context/LanguageContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { MedicationEducationCard } from '../scanner/MedicationEducationCard';
import { SupportedLanguage, MedicineItem } from '../../types';

interface OfflineVaultViewProps {
  currentUserUid?: string | null;
  currentUserEmail?: string | null;
  onBackToLogin?: () => void;
  onSyncRequested?: () => Promise<void>;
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

export const OfflineVaultView: React.FC<OfflineVaultViewProps> = ({
  currentUserUid,
  currentUserEmail,
  onBackToLogin,
  onSyncRequested,
}) => {
  const { t, language, isRTL } = useLanguage();
  const { isOnline } = useConnectivity();

  const initialSession = offlineVault.getUnlockedSessionInfo();
  const [unlockedUid, setUnlockedUid] = useState<string | null>(() => {
    if (!initialSession) return null;
    if (currentUserUid && initialSession.uid !== currentUserUid) return null;
    return initialSession.uid;
  });
  const [unlockedDisplayName, setUnlockedDisplayName] = useState<string | null>(() => {
    if (!initialSession) return null;
    if (currentUserUid && initialSession.uid !== currentUserUid) return null;
    return initialSession.displayName;
  });

  const [accountIdentifier, setAccountIdentifier] = useState(currentUserEmail || '');
  const [passphrase, setPassphrase] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [records, setRecords] = useState<OfflinePrescriptionView[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [selectedLangByRecord, setSelectedLangByRecord] = useState<Record<string, string>>({});
  const [syncing, setSyncing] = useState(false);

  const lastActivityRef = useRef<number>(Date.now());

  const loadUnlockedRecords = useCallback(async (uid: string) => {
    setLoadingRecords(true);
    try {
      const items = await offlineVault.listDecryptedRecordsForUid(uid);
      setRecords(items);
    } catch (err: any) {
      setUnlockError(err?.message || t('offlineWrongPassphrase'));
    } finally {
      setLoadingRecords(false);
    }
  }, [t]);

  useEffect(() => {
    if (unlockedUid) {
      loadUnlockedRecords(unlockedUid);
    } else {
      setRecords([]);
    }
  }, [unlockedUid, loadUnlockedRecords]);

  // Lock on inactivity after OFFLINE_INACTIVITY_LOCK_MS (5 minutes)
  useEffect(() => {
    if (!unlockedUid) return;
    lastActivityRef.current = Date.now();

    const bumpActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['mousemove', 'keydown', 'click', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, bumpActivity, { passive: true }));

    const timer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= OFFLINE_INACTIVITY_LOCK_MS) {
        offlineVault.lockVault();
        setUnlockedUid(null);
        setUnlockedDisplayName(null);
        setRecords([]);
        setUnlockError(t('offlineSessionAutoLocked'));
      }
    }, 10000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bumpActivity));
      window.clearInterval(timer);
    };
  }, [unlockedUid, t]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    setUnlocking(true);

    try {
      const res = await offlineVault.unlockOfflineWithCredentials({
        accountIdentifier: accountIdentifier || currentUserUid || '',
        passphrase,
      });

      if (currentUserUid && res.uid !== currentUserUid) {
        offlineVault.lockVault();
        throw new Error(t('offlineAccountMismatch'));
      }

      setUnlockedUid(res.uid);
      setUnlockedDisplayName(res.displayName);
      setPassphrase('');
    } catch (err: any) {
      setUnlockError(err?.message || t('offlineWrongPassphrase'));
    } finally {
      setUnlocking(false);
    }
  };

  const handleLockNow = () => {
    offlineVault.lockVault();
    setUnlockedUid(null);
    setUnlockedDisplayName(null);
    setRecords([]);
    setPassphrase('');
  };

  const handleDeleteOfflineCopy = async (prescriptionId: string) => {
    if (!unlockedUid) return;
    await offlineVault.deleteRecord(unlockedUid, prescriptionId);
    setRecords((prev) => prev.filter((r) => r.prescriptionId !== prescriptionId));
  };

  const handleManualReconnectSync = async () => {
    if (!onSyncRequested || !unlockedUid) return;
    setSyncing(true);
    try {
      await onSyncRequested();
      await loadUnlockedRecords(unlockedUid);
    } finally {
      setSyncing(false);
    }
  };

  if (!unlockedUid) {
    return (
      <div className="max-w-lg mx-auto my-6 p-6 sm:p-8 bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl animate-fade-in">
        {onBackToLogin && (
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('backToLogin')}</span>
          </button>
        )}

        <div className="flex flex-col items-center text-center mb-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3">
            <WifiOff className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
            {t('offlineUnlockTitle')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {t('offlineUnlockSubtitle')}
          </p>
        </div>

        <div className="mb-5 p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2.5 leading-relaxed">
          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong className="block font-bold mb-0.5">{t('offlineReadOnlyNoticeTitle')}</strong>
            <span>{t('offlineExpiryLimitationDesc').replace('{days}', String(OFFLINE_EXPIRY_DAYS))}</span>
          </div>
        </div>

        {unlockError && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{unlockError}</span>
          </div>
        )}

        <form onSubmit={handleUnlock} className="space-y-4">
          {!currentUserUid && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {t('emailAddressLabel')}
              </label>
              <input
                type="text"
                required
                value={accountIdentifier}
                onChange={(e) => setAccountIdentifier(e.target.value)}
                placeholder="patient@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-900/30 outline-none text-xs sm:text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t('offlinePassphraseLabel')}
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-900/30 outline-none text-xs sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={unlocking}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Unlock className="w-4 h-4" />
            <span>{unlocking ? t('loading') : t('offlineUnlockBtn')}</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{t('offlineReadOnlyBadge')}</span>
            </span>
            {unlockedDisplayName && (
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {unlockedDisplayName}
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('offlineVaultHeading')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('offlineVaultBannerDesc')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBackToLogin && (
            <button
              type="button"
              onClick={onBackToLogin}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('navLogin')}</span>
            </button>
          )}
          {isOnline && onSyncRequested && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleManualReconnectSync}
              className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{t('offlineSyncNow')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLockNow}
            className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{t('offlineLockBtn')}</span>
          </button>
        </div>
      </div>

      {/* Offline Limitations / Medical Safety Box */}
      <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div>
          <strong className="font-bold">{t('offlineOutdatedWarningTitle')}</strong>{' '}
          <span>{t('offlineOutdatedWarningDesc').replace('{days}', String(OFFLINE_EXPIRY_DAYS))}</span>
        </div>
      </div>

      {loadingRecords ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800">
          {t('loading')}
        </div>
      ) : records.length === 0 ? (
        <div className="p-10 text-center bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800 space-y-2">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            {t('offlineEmptyTitle')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t('offlineEmptyDesc')}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {records.map((entry) => {
            const activeLang = selectedLangByRecord[entry.prescriptionId] || 'en';
            const availableTranslationLangs = Object.keys(entry.payload?.translations || {});
            const baseAnalysis =
              entry.payload?.prescription?.reviewedAnalysis || entry.payload?.prescription?.analysis || null;
            const activeAnalysis =
              activeLang !== 'en' && entry.payload?.translations?.[activeLang]
                ? entry.payload.translations[activeLang]
                : baseAnalysis;

            return (
              <div
                key={entry.prescriptionId}
                className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden"
              >
                {/* Record Header */}
                <div className="px-6 py-4 bg-slate-50/80 dark:bg-[#0b1224] border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{t('verificationVerified')}</span>
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
                      v{entry.sourceVersion}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span>
                        {t('offlineLastSynced')}: {new Date(entry.lastSyncedAt).toLocaleString()}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      • {t('offlineExpiresOn')}: {new Date(entry.expiresAt).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {!entry.isExpired && availableTranslationLangs.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Languages className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <select
                          value={activeLang}
                          onChange={(e) =>
                            setSelectedLangByRecord((prev) => ({
                              ...prev,
                              [entry.prescriptionId]: e.target.value,
                            }))
                          }
                          className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none"
                        >
                          <option value="en">English (Original Verified)</option>
                          {availableTranslationLangs.map((code) => {
                            const info = LANGUAGES_LIST.find((l) => l.code === code);
                            return (
                              <option key={code} value={code}>
                                {info ? `${info.name} (${info.nativeName})` : code}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDeleteOfflineCopy(entry.prescriptionId)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('offlineRemoveBtn')}</span>
                    </button>
                  </div>
                </div>

                {/* Stale / Expired Safety States */}
                {entry.isExpired || !activeAnalysis ? (
                  <div className="p-6 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block font-bold mb-1">{t('offlineExpiredTitle')}</strong>
                      <p>{t('offlineExpiredDesc')}</p>
                    </div>
                  </div>
                ) : (
                  <div className="p-6 space-y-4">
                    {entry.isStale && (
                      <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <div>
                          <strong className="font-bold">{t('offlineStaleBannerTitle')}:</strong>{' '}
                          <span>{entry.staleReason || t('offlineStaleBannerDesc')}</span>
                        </div>
                      </div>
                    )}

                    {/* Metadata */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5">
                        <User className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <div>
                          <div className="text-[11px] text-slate-400">{t('resultDoctor')}</div>
                          <div className="font-bold text-slate-900 dark:text-white">
                            {activeAnalysis.prescriptionDetails?.doctorName || activeAnalysis.doctorName || t('notSpecified')}
                          </div>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5">
                        <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <div>
                          <div className="text-[11px] text-slate-400">{t('resultClinic')}</div>
                          <div className="font-bold text-slate-900 dark:text-white">
                            {activeAnalysis.prescriptionDetails?.hospitalName || activeAnalysis.clinicOrHospital || t('notSpecified')}
                          </div>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5">
                        <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <div>
                          <div className="text-[11px] text-slate-400">{t('resultDate')}</div>
                          <div className="font-bold text-slate-900 dark:text-white">
                            {activeAnalysis.prescriptionDetails?.prescriptionDate || activeAnalysis.date || t('notSpecified')}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Medicines */}
                    {(() => {
                      const medsList =
                        activeAnalysis.medicineAnalysis && activeAnalysis.medicineAnalysis.length > 0
                          ? activeAnalysis.medicineAnalysis
                          : activeAnalysis.medicines || [];
                      return (
                        <div className="space-y-3">
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {t('resultPrescribedMedications')} ({medsList.length})
                          </h4>
                          {medsList.map((med: MedicineItem, mIdx: number) => (
                            <MedicationEducationCard
                              key={mIdx}
                              med={med}
                              index={mIdx}
                              selectedLanguage={activeLang === 'en' ? language : activeLang}
                              isPharmacistReviewed={true}
                              t={t}
                              isRtl={isRTL || activeLang === 'ur'}
                            />
                          ))}
                        </div>
                      );
                    })()}

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3">
                      {t('understandingSafetyDisclaimer')}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
