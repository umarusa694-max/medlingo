import React, { useState, useEffect, useRef } from 'react';
import { Mail, Lock, LogIn, AlertCircle, WifiOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { offlineVault } from '../../services/offlineVault';
import { resolveUserFacingError, sanitizeErrorForLog } from '../../utils/errorHandler';

interface LoginProps {
  onNavigate: (tab: string) => void;
}

export const Login: React.FC<LoginProps> = ({ onNavigate }) => {
  const { t } = useLanguage();
  const {
    user,
    login,
    loginWithGoogle,
    resendVerificationEmail,
    refreshSessionProfile,
    isFirebaseReady,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [hasLocalVaults, setHasLocalVaults] = useState(false);
  const { isOffline, checkConnection } = useConnectivity();
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    offlineVault
      .getVaultCountSummary()
      .then((res) => {
        if (mountedRef.current) setHasLocalVaults(res.vaultCount > 0);
      })
      .catch(() => {});
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;

    setLoading(true);
    setError(null);
    setInfoMsg(null);
    try {
      const profile = await login(email, password);
      if (mountedRef.current && profile.emailVerified) {
        onNavigate('dashboard');
      }
    } catch (err: any) {
      if (mountedRef.current) {
        console.error('[Login] Sign-in failed:', sanitizeErrorForLog(err));
        const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
        setError(
          classified.kind === 'validation' && classified.safeDetail
            ? classified.safeDetail
            : `${t(classified.titleKey)} — ${t(classified.messageKey)}`
        );
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    setInfoMsg(null);
    try {
      const profile = await loginWithGoogle();
      if (mountedRef.current && profile.emailVerified) {
        onNavigate('dashboard');
      }
    } catch (err: any) {
      if (mountedRef.current) {
        console.error('[Login] Google sign-in failed:', sanitizeErrorForLog(err));
        const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
        setError(
          classified.kind === 'validation' && classified.safeDetail
            ? classified.safeDetail
            : `${t(classified.titleKey)} — ${t(classified.messageKey)}`
        );
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  };

  const handleResend = async () => {
    try {
      await resendVerificationEmail();
      setInfoMsg(t('verificationEmailResent'));
    } catch (err: any) {
      setError(err?.message || 'Could not resend verification email.');
    }
  };

  const handleRefreshVerification = async () => {
    setError(null);
    try {
      const verified = await refreshSessionProfile();
      if (verified) {
        onNavigate('dashboard');
      } else {
        setError(t('emailVerificationRequiredDesc'));
      }
    } catch (err: any) {
      setError(err?.message || 'Could not refresh verification status.');
    }
  };

  return (
    <div className="max-w-md mx-auto my-8 p-6 sm:p-8 bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl dark:shadow-2xl animate-fade-in transition-colors duration-200">
      <div className="text-center mb-6">
        <img
          src="/icons/icon-192.png"
          alt="MedLingo AI"
          width={64}
          height={64}
          className="w-16 h-16 rounded-2xl mx-auto mb-3 object-contain drop-shadow-md"
        />
        <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
          {t('welcomeBackTitle')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {t('welcomeBackSubtitle')}
        </p>
      </div>

      {!isFirebaseReady && (
        <div className="mb-4 p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="font-semibold">{t('firebaseNotConfiguredNotice')}</p>
        </div>
      )}

      {isOffline && (
        <div className="mb-4 p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">{t('offlineAuthDisabledTitle')}</p>
            <p className="text-[11px] mt-0.5">{t('offlineAuthDisabledDesc')}</p>
          </div>
        </div>
      )}

      {user && !user.emailVerified && (
        <div className="mb-4 p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-amber-900 dark:text-amber-200 text-xs space-y-2">
          <p className="font-semibold">{t('emailVerificationRequiredTitle')}</p>
          <p className="text-[11px]">{t('emailVerificationRequiredDesc')}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleResend}
              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
            >
              {t('resendVerificationBtn')}
            </button>
            <button
              type="button"
              onClick={handleRefreshVerification}
              className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 font-semibold cursor-pointer"
            >
              {t('iveVerifiedBtn')}
            </button>
          </div>
        </div>
      )}

      {infoMsg && (
        <div className="mb-4 p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 rounded-xl text-emerald-800 dark:text-emerald-200 text-xs">
          {infoMsg}
        </div>
      )}

      {error && (
        <div className="mb-4 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            {t('emailAddressLabel')}
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="patient@example.com"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 dark:focus:ring-emerald-900/30 outline-none text-xs sm:text-sm"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              {t('passwordLabel')}
            </label>
            <button
              type="button"
              onClick={() => onNavigate('forgot-password')}
              className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
            >
              {t('forgotPasswordLink')}
            </button>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 dark:focus:ring-emerald-900/30 outline-none text-xs sm:text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || isOffline}
          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>{loading ? t('signingIn') : t('signInBtn')}</span>
        </button>
      </form>

      {/* Google Sign-in */}
      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading || !isFirebaseReady || isOffline}
          className="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
          </svg>
          <span>{t('continueWithGoogle')}</span>
        </button>

        {(isOffline || hasLocalVaults) && (
          <button
            type="button"
            onClick={() => onNavigate('offline')}
            data-testid="open-offline-vault-btn"
            className="w-full py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 font-bold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{t('openOfflineSavedBtn')}</span>
          </button>
        )}
      </div>

      <p className="text-center text-xs text-slate-500 dark:text-slate-400 mt-6">
        {t('dontHaveAccount')}{' '}
        <button
          type="button"
          onClick={() => onNavigate('signup')}
          className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
        >
          {t('navSignUp')}
        </button>
      </p>
    </div>
  );
};
