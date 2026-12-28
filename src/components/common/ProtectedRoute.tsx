import React from 'react';
import { Lock, MailCheck, ShieldAlert, RefreshCw, LogIn } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { UserRole } from '../../types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: UserRole;
  onNavigateLogin: () => void;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  requiredRole,
  onNavigateLogin,
}) => {
  const { t } = useLanguage();
  const {
    user,
    loading,
    isFirebaseReady,
    isServerAuthReady,
    resendVerificationEmail,
    refreshSessionProfile,
  } = useAuth();

  if (loading) {
    return (
      <div className="py-20 text-center text-xs text-slate-500 dark:text-slate-400">
        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-3 text-blue-600 dark:text-blue-400" />
        <span>{t('loading')}</span>
      </div>
    );
  }

  // Block Guest / Unauthenticated users from private prescription routes
  if (!user || user.isGuest) {
    return (
      <div className="max-w-xl mx-auto my-8 p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 text-center">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          {t('protectedRouteTitle')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {t('protectedRouteDesc')}
        </p>

        {(!isFirebaseReady || !isServerAuthReady) && (
          <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-left text-xs text-amber-900 dark:text-amber-200">
            {t('firebaseSetupPendingNotice')}
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={onNavigateLogin}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{t('navLogin')}</span>
          </button>
        </div>
      </div>
    );
  }

  // Require email verification before accessing medical records
  if (!user.emailVerified) {
    return (
      <div className="max-w-xl mx-auto my-8 p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#0f172a] border border-amber-200 dark:border-amber-900/60 shadow-sm space-y-4 text-center">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
          <MailCheck className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          {t('emailVerificationRequiredTitle')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {t('emailVerificationRequiredDesc')}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => resendVerificationEmail().catch(() => {})}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
          >
            {t('resendVerificationBtn')}
          </button>
          <button
            type="button"
            onClick={() => refreshSessionProfile().catch(() => {})}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
          >
            {t('iveVerifiedBtn')}
          </button>
        </div>
      </div>
    );
  }

  // Enforce RBAC role if specified
  if (requiredRole && user.role !== requiredRole) {
    return (
      <div className="max-w-xl mx-auto my-8 p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#0f172a] border border-rose-200 dark:border-rose-900/50 shadow-sm space-y-3 text-center">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          {t('rbacDeniedTitle')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {t('rbacDeniedDesc')}
        </p>
      </div>
    );
  }

  return <>{children}</>;
};
