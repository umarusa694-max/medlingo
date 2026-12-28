import React, { useEffect, useState, useMemo } from 'react';
import {
  ClipboardCheck,
  Eye,
  FileText,
  RefreshCw,
  Building2,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  XCircle,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { api } from '../services/api';
import { HistoryItem, VerificationStatus } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { VerificationStatusBadge } from '../components/common/VerificationStatusBadge';
import { ServiceStatusNotice } from '../components/common/ServiceStatusNotice';
import { resolveUserFacingError, sanitizeErrorForLog, UserFacingError } from '../utils/errorHandler';
import { PharmacistReviewWorkspace } from '../components/pharmacist/PharmacistReviewWorkspace';

type QueueFilter = 'all' | VerificationStatus;

export const PharmacistDashboard: React.FC = () => {
  const { t } = useLanguage();
  const { isOffline, checkConnection } = useConnectivity();
  const [assigned, setAssigned] = useState<HistoryItem[]>([]);
  const [summary, setSummary] = useState({
    totalAssigned: 0,
    pendingCount: 0,
    clarificationCount: 0,
    verifiedCount: 0,
    rejectedCount: 0,
  });
  const [activeFilter, setActiveFilter] = useState<QueueFilter>('all');
  const [loading, setLoading] = useState(true);
  const [serviceError, setServiceError] = useState<UserFacingError | null>(null);
  const [selectedItem, setSelectedItem] = useState<HistoryItem | null>(null);

  useEffect(() => {
    loadQueue();
  }, []);

  const recomputeSummary = (items: HistoryItem[]) => ({
    totalAssigned: items.length,
    pendingCount: items.filter((r) => r.verificationStatus === 'pending_verification').length,
    clarificationCount: items.filter((r) => r.verificationStatus === 'needs_clarification').length,
    verifiedCount: items.filter((r) => r.verificationStatus === 'verified').length,
    rejectedCount: items.filter((r) => r.verificationStatus === 'rejected').length,
  });

  const loadQueue = async () => {
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setServiceError(null);
    try {
      const res = await api.getPharmacistAssigned();
      if (res.success && res.data) {
        const list = res.data.assignedPrescriptions || [];
        setAssigned(list);
        setSummary(res.data.summary || recomputeSummary(list));
      } else {
        throw new Error(res.message || t('rbacDeniedDesc'));
      }
    } catch (err: any) {
      console.error('[PharmacistDashboard] Queue load failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
    } finally {
      setLoading(false);
    }
  };

  const handleRecordUpdated = (updated: HistoryItem) => {
    setAssigned((prev) => {
      const next = prev.map((item) => (item.id === updated.id ? updated : item));
      setSummary(recomputeSummary(next));
      return next;
    });
    setSelectedItem(updated);
  };

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return assigned;
    return assigned.filter((item) => (item.verificationStatus || 'pending_verification') === activeFilter);
  }, [assigned, activeFilter]);

  if (selectedItem) {
    return (
      <PharmacistReviewWorkspace
        record={selectedItem}
        onBack={() => setSelectedItem(null)}
        onRecordUpdated={handleRecordUpdated}
      />
    );
  }

  return (
    <div className="space-y-8 animate-fade-in pb-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50">
              <ClipboardCheck className="w-5 h-5" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {t('pharmacistQueueHeading')}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t('pharmacistQueueSubtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={loadQueue}
          className="self-start sm:self-center px-4 py-2.5 rounded-2xl bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-2 border border-slate-200 dark:border-slate-800 shadow-sm cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('refresh')}</span>
        </button>
      </div>

      {/* Phase 4 Scope Notice */}
      <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 text-xs text-indigo-950 dark:text-indigo-200 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
        <div>
          <strong className="block font-bold mb-0.5">{t('pharmacistScopeGuardTitle')}</strong>
          <span>{t('pharmacistScopeGuardDesc')}</span>
        </div>
      </div>

      {isOffline && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2.5">
          <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t('offlineOnlineOnlyFeatureNotice')}</span>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setActiveFilter('all')}
          className={`text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer ${
            activeFilter === 'all'
              ? 'bg-slate-100 dark:bg-slate-800/90 border-blue-400 dark:border-blue-500 shadow-sm'
              : 'bg-white dark:bg-[#0f172a] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <span className="text-xs text-slate-500 dark:text-slate-400">{t('pharmacistTotalAssigned')}</span>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">{summary.totalAssigned}</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('pending_verification')}
          className={`text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer ${
            activeFilter === 'pending_verification'
              ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-400 dark:border-amber-600 shadow-sm'
              : 'bg-white dark:bg-[#0f172a] border-amber-200/80 dark:border-amber-900/50 hover:border-amber-400'
          }`}
        >
          <span className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {t('pharmacistPendingReview')}
          </span>
          <div className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1">{summary.pendingCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('needs_clarification')}
          className={`text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer ${
            activeFilter === 'needs_clarification'
              ? 'bg-orange-50/90 dark:bg-orange-950/40 border-orange-400 dark:border-orange-600 shadow-sm'
              : 'bg-white dark:bg-[#0f172a] border-orange-200/80 dark:border-orange-900/50 hover:border-orange-400'
          }`}
        >
          <span className="text-xs text-orange-700 dark:text-orange-300 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t('statusNeedsClarification')}
          </span>
          <div className="text-2xl font-black text-orange-700 dark:text-orange-300 mt-1">{summary.clarificationCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('verified')}
          className={`text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer ${
            activeFilter === 'verified'
              ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-600 shadow-sm'
              : 'bg-white dark:bg-[#0f172a] border-emerald-200/80 dark:border-emerald-900/50 hover:border-emerald-400'
          }`}
        >
          <span className="text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {t('pharmacistCompletedReviews')}
          </span>
          <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">{summary.verifiedCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('rejected')}
          className={`col-span-2 lg:col-span-1 text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer ${
            activeFilter === 'rejected'
              ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-400 dark:border-rose-600 shadow-sm'
              : 'bg-white dark:bg-[#0f172a] border-rose-200/80 dark:border-rose-900/50 hover:border-rose-400'
          }`}
        >
          <span className="text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1">
            <XCircle className="w-3.5 h-3.5" />
            {t('pharmacistRejectedCount')}
          </span>
          <div className="text-2xl font-black text-rose-700 dark:text-rose-300 mt-1">{summary.rejectedCount}</div>
        </button>
      </div>

      <ServiceStatusNotice
        error={serviceError}
        onRetry={!isOffline ? loadQueue : undefined}
        onDismiss={() => setServiceError(null)}
      />

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
          <span>{t('loading')}</span>
        </div>
      ) : filteredItems.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              onClick={() => setSelectedItem(item)}
              className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500/60 p-6 shadow-sm cursor-pointer transition-all space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="flex items-center gap-1 shrink-0">
                    <Calendar className="w-3.5 h-3.5" />
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                  <VerificationStatusBadge status={item.verificationStatus} />
                </div>

                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate">
                    {item.doctorName && item.doctorName !== 'Not Specified'
                      ? `Dr. ${item.doctorName}`
                      : t('resultPrescriptionSummary')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate mt-0.5">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.clinicOrHospital || t('resultClinic')}</span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {item.medicineNames.slice(0, 3).map((name, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                    >
                      {name}
                    </span>
                  ))}
                </div>

                {item.hasPharmacistCorrections && (
                  <span className="inline-block px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold border border-blue-200 dark:border-blue-800/60">
                    {t('pharmacistEditedBadge')}
                  </span>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-indigo-600 dark:text-indigo-400">
                <span className="flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" />
                  {t('reviewVerifyAction')}
                </span>
                <span>
                  {item.medicineCount} {t('medicinesBadge')}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-14 px-4 bg-white dark:bg-[#0f172a] rounded-3xl border border-dashed border-slate-200 dark:border-slate-800">
          <FileText className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-800 dark:text-white">{t('pharmacistNoAssignedTitle')}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            {t('pharmacistNoAssignedDesc')}
          </p>
        </div>
      )}
    </div>
  );
};
