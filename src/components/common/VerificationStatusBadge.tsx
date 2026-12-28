import React from 'react';
import { Clock, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { VerificationStatus } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { TranslationKeys } from '../../translations';

interface VerificationStatusBadgeProps {
  status?: VerificationStatus;
  size?: 'xs' | 'sm';
  tOverride?: (key: TranslationKeys) => string;
}

export const VerificationStatusBadge: React.FC<VerificationStatusBadgeProps> = ({
  status = 'pending_verification',
  size = 'xs',
  tOverride,
}) => {
  const { t: contextT } = useLanguage();
  const t = tOverride || contextT;

  const textSize = size === 'sm' ? 'text-xs px-3 py-1' : 'text-[10px] px-2.5 py-0.5';

  switch (status) {
    case 'verified':
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 ${textSize}`}
        >
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>{t('statusVerified')}</span>
        </span>
      );
    case 'rejected':
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 ${textSize}`}
        >
          <XCircle className="w-3 h-3 shrink-0" />
          <span>{t('statusRejected')}</span>
        </span>
      );
    case 'needs_clarification':
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full font-bold bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800/60 ${textSize}`}
        >
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>{t('statusNeedsClarification')}</span>
        </span>
      );
    case 'pending_verification':
    default:
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 ${textSize}`}
        >
          <Clock className="w-3 h-3 shrink-0" />
          <span>{t('statusPendingVerification')}</span>
        </span>
      );
  }
};
