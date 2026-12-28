import React from 'react';
import { WifiOff, AlertTriangle, ShieldAlert, RefreshCw, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { UserFacingError } from '../../utils/errorHandler';

interface ServiceStatusNoticeProps {
  error: UserFacingError | null;
  onRetry?: () => void;
  onDismiss?: () => void;
  className?: string;
}

export const ServiceStatusNotice: React.FC<ServiceStatusNoticeProps> = ({
  error,
  onRetry,
  onDismiss,
  className = '',
}) => {
  const { t, isRTL } = useLanguage();

  if (!error) return null;

  const isOfflineErr = error.kind === 'offline';
  const isDomainWarning = error.kind === 'non_medical' || error.kind === 'ambiguous_medical';
  const titleText = t(error.titleKey);
  const bodyText =
    error.kind === 'validation' && error.safeDetail
      ? error.safeDetail
      : t(error.messageKey);

  return (
    <div
      dir={isRTL ? 'rtl' : 'ltr'}
      role={isDomainWarning ? 'alert' : 'status'}
      aria-live={isDomainWarning ? 'assertive' : 'polite'}
      data-testid="service-status-notice"
      data-error-kind={error.kind}
      className={`rounded-2xl border p-4 text-xs flex items-start justify-between gap-3 shadow-sm transition-all animate-fade-in ${
        isOfflineErr
          ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200/90 dark:border-amber-800/60 text-amber-950 dark:text-amber-100'
          : 'bg-amber-50/85 dark:bg-amber-950/35 border-amber-300/80 dark:border-amber-700/60 text-amber-950 dark:text-amber-100'
      } ${className}`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="p-2 rounded-xl bg-amber-100/90 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5">
          {isOfflineErr ? (
            <WifiOff className="w-4 h-4" />
          ) : isDomainWarning ? (
            <ShieldAlert className="w-4 h-4" />
          ) : (
            <AlertTriangle className="w-4 h-4" />
          )}
        </div>
        <div className="min-w-0 space-y-0.5">
          <strong className="block font-bold text-xs sm:text-sm text-amber-950 dark:text-amber-100">
            {titleText}
          </strong>
          <p className="text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
            {bodyText}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{t('retryBtn')}</span>
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 rounded-lg text-amber-700/70 dark:text-amber-300/70 hover:text-amber-950 dark:hover:text-white hover:bg-amber-200/40 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
            aria-label={t('close')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
