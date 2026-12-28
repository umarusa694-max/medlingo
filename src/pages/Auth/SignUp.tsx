import React, { useState } from 'react';
import { Mail, Lock, UserPlus, AlertCircle, WifiOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { resolveUserFacingError, sanitizeErrorForLog } from '../../utils/errorHandler';

interface SignUpProps {
  onNavigate: (tab: string) => void;
}

export const SignUp: React.FC<SignUpProps> = ({ onNavigate }) => {
  const { t } = useLanguage();
  const { signup, isFirebaseReady } = useAuth();
  const { isOffline, checkConnection } = useConnectivity();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await signup(email, password);
      if (res.verificationEmailSent) {
        setVerificationSent(true);
      } else {
        onNavigate('login');
      }
    } catch (err: any) {
      console.error('[SignUp] Registration failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setError(
        classified.kind === 'validation' && classified.safeDetail
          ? classified.safeDetail
          : `${t(classified.titleKey)} — ${t(classified.messageKey)}`
      );
    } finally {
      setLoading(false);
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
          {t('createAccountTitle')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {t('createAccountSubtitle')}
        </p>
      </div>

      {!isFirebaseReady && (
        <div className="mb-4 p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-amber-900 dark:text-amber-200 text-xs">
          {t('firebaseNotConfiguredNotice')}
        </div>
      )}

      {verificationSent ? (
        <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-3">
          <h3 className="font-bold text-emerald-900 dark:text-emerald-200 text-sm">
            {t('emailVerificationRequiredTitle')}
          </h3>
          <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
            {t('signupVerificationNotice')}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
          >
            {t('returnToLogin')}
          </button>
        </div>
      ) : (
        <>
          {error && (
            <div className="mb-4 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <p className="mb-4 text-[11px] text-slate-500 dark:text-slate-400 text-center">
            {t('signupPatientRoleNote')}
          </p>

          {isOffline && (
            <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t('offlineRegistrationDisabledDesc')}</span>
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
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            {t('passwordLabel')}
          </label>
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

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            {t('confirmPasswordLabel')}
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 dark:focus:ring-emerald-900/30 outline-none text-xs sm:text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || !isFirebaseReady || isOffline}
          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>{loading ? t('creatingAccount') : t('navSignUp')}</span>
        </button>
      </form>
        </>
      )}

      <p className="text-center text-xs text-slate-500 dark:text-slate-400 mt-6">
        {t('alreadyHaveAccount')}{' '}
        <button
          type="button"
          onClick={() => onNavigate('login')}
          className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
        >
          {t('navLogin')}
        </button>
      </p>
    </div>
  );
};
