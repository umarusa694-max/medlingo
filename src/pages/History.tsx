import React, { useState, useEffect } from 'react';
import { 
  History as HistoryIcon, 
  Trash2, 
  Eye, 
  Calendar, 
  Building2, 
  FileText, 
  AlertCircle, 
  RefreshCw,
  X,
  Brain,
  Lock,
  WifiOff
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { api } from '../services/api';
import { HistoryItem } from '../types';
import { PrescriptionResultCard } from '../components/scanner/PrescriptionResultCard';
import { VerificationStatusBadge } from '../components/common/VerificationStatusBadge';
import { UnderstandingCheckModal } from '../components/understanding/UnderstandingCheckModal';
import { ServiceStatusNotice } from '../components/common/ServiceStatusNotice';
import { resolveUserFacingError, sanitizeErrorForLog, UserFacingError } from '../utils/errorHandler';

interface HistoryProps {
  onNavigateToScan?: () => void;
  onNavigateToOffline?: () => void;
}

export const History: React.FC<HistoryProps> = ({ onNavigateToScan, onNavigateToOffline }) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { isOffline, checkConnection } = useConnectivity();

  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedItem, setSelectedItem] = useState<HistoryItem | null>(null);
  const [understandingCheckItem, setUnderstandingCheckItem] = useState<HistoryItem | null>(null);
  const [serviceError, setServiceError] = useState<UserFacingError | null>(null);
  const [authRequired, setAuthRequired] = useState(false);

  useEffect(() => {
    loadHistory();
  }, [user]);

  const loadHistory = async () => {
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setLoading(false);
      setServiceError(null);
      return;
    }

    setLoading(true);
    setServiceError(null);
    setAuthRequired(false);
    try {
      const res = await api.getHistory();
      if (res.status === 401 || res.status === 503 || res.code === 'AUTH_REQUIRED' || res.code === 'AUTH_NOT_CONFIGURED') {
        setHistoryItems([]);
        setAuthRequired(true);
        return;
      }
      if (res.success && res.data) {
        setHistoryItems(res.data);
      } else {
        throw new Error(res.message || "We're unable to process your request right now. Please try again in a moment.");
      }
    } catch (err: any) {
      console.error('[History] Load failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(t('deleteConfirm'))) return;

    try {
      const res = await api.deleteHistory(id);
      if (res.success) {
        setHistoryItems((prev) => prev.filter((item) => item.id !== id));
        if (selectedItem?.id === id) {
          setSelectedItem(null);
        }
      }
    } catch (err) {
      console.error('Failed to delete history item:', err);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in pb-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/50">
              <HistoryIcon className="w-5 h-5" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {t('historyHeading')}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t('historySubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          {onNavigateToOffline && (
            <button
              type="button"
              onClick={onNavigateToOffline}
              className="px-4 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center gap-2 border border-amber-200 dark:border-amber-800/60 shadow-sm transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{t('openOfflineSavedBtn')}</span>
            </button>
          )}
          <button
            onClick={loadHistory}
            disabled={isOffline}
            className="px-4 py-2.5 rounded-2xl bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-2 border border-slate-200 dark:border-slate-800 shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{t('refresh')}</span>
          </button>
        </div>
      </div>

      {isOffline && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t('offlineOnlineOnlyFeatureNotice')}</span>
          </div>
          {onNavigateToOffline && (
            <button
              type="button"
              onClick={onNavigateToOffline}
              className="self-start sm:self-center px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0 cursor-pointer"
            >
              {t('openOfflineSavedBtn')}
            </button>
          )}
        </div>
      )}

      <ServiceStatusNotice
        error={serviceError}
        onRetry={!isOffline ? loadHistory : undefined}
        onDismiss={() => setServiceError(null)}
      />

      {authRequired && (
        <div className="p-6 rounded-3xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-950 dark:text-amber-200 space-y-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t('historyAuthRequiredTitle')}</span>
          </div>
          <p className="text-xs text-amber-900 dark:text-amber-300 leading-relaxed">
            {t('historyAuthRequiredDesc')}
          </p>
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="py-16 text-center text-xs text-slate-400 dark:text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-600 dark:text-emerald-400" />
          <span>{t('loadingHistory')}</span>
        </div>
      ) : authRequired ? null : historyItems.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {historyItems.map((item) => (
            <div
              key={item.id}
              onClick={() => setSelectedItem(item)}
              className="group bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/50 p-6 shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400 dark:text-slate-400 pb-3 border-b border-slate-100 dark:border-slate-800 mb-3">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold border border-emerald-200/60 dark:border-emerald-800/60">
                    {item.medicineCount} {t('medicinesBadge')}
                  </span>
                </div>

                <h3 className="font-extrabold text-slate-900 dark:text-white text-base mb-1 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                  {item.doctorName && item.doctorName !== 'Not Specified' ? `Dr. ${item.doctorName}` : t('resultPrescriptionSummary')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  <span className="truncate">{item.clinicOrHospital || t('resultClinic')}</span>
                </p>

                {/* Medicine Chips */}
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {item.medicineNames.map((name, i) => (
                    <span
                      key={i}
                      className="text-[11px] px-2.5 py-0.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t('viewDetails')}</span>
                </span>
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  {item.hasPharmacistCorrections && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                      {t('pharmacistEditedBadge')}
                    </span>
                  )}
                  <VerificationStatusBadge status={item.verificationStatus} />
                  {user?.role === 'patient' &&
                    item.verificationStatus === 'verified' &&
                    !item.analysis?.isUncertain && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setUnderstandingCheckItem(item);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold shadow-sm transition-colors cursor-pointer"
                      >
                        <Brain className="w-3 h-3" />
                        <span>{t('checkUnderstandingBtn')}</span>
                      </button>
                    )}
                  {user?.role === 'patient' && (
                    <button
                      type="button"
                      onClick={(e) => handleDelete(item.id, e)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      title={t('delete')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Empty State */
        <div className="text-center py-16 px-4 bg-white dark:bg-[#0f172a] rounded-3xl border border-dashed border-slate-200 dark:border-slate-800">
          <FileText className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800 dark:text-white mb-1">
            {t('noHistorySaved')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mb-6">
            {t('historyEmptyDesc')}
          </p>
          {onNavigateToScan && (
            <button
              onClick={onNavigateToScan}
              className="px-6 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-md shadow-emerald-500/25 transition-colors cursor-pointer"
            >
              {t('scanFirstPrescription')}
            </button>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="relative w-full max-w-4xl my-auto max-h-[90vh] overflow-y-auto rounded-3xl shadow-2xl bg-white dark:bg-[#0b1329] border border-transparent dark:border-slate-800">
            <button
              onClick={() => setSelectedItem(null)}
              className="absolute top-4 right-4 z-20 p-2 rounded-xl bg-slate-900/60 dark:bg-slate-800/80 hover:bg-slate-900 text-white transition-colors cursor-pointer"
              title={t('close')}
            >
              <X className="w-5 h-5" />
            </button>

            <PrescriptionResultCard
              initialResult={selectedItem.analysis}
              record={selectedItem}
              onRecordUpdated={(updated) => {
                setSelectedItem(updated);
                setHistoryItems((prev) =>
                  prev.map((it) => (it.id === updated.id ? updated : it))
                );
              }}
            />
          </div>
        </div>
      )}

      {understandingCheckItem && (
        <UnderstandingCheckModal
          isOpen={Boolean(understandingCheckItem)}
          onClose={() => setUnderstandingCheckItem(null)}
          record={understandingCheckItem}
        />
      )}
    </div>
  );
};
