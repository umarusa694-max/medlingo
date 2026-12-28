import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, X, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { offlineVault } from '../../services/offlineVault';
import { useLanguage } from '../../context/LanguageContext';

interface OfflinePassphraseModalProps {
  isOpen: boolean;
  uid: string;
  email?: string;
  displayName?: string;
  onClose: () => void;
  onUnlocked: () => void | Promise<void>;
}

export const OfflinePassphraseModal: React.FC<OfflinePassphraseModalProps> = ({
  isOpen,
  uid,
  email,
  displayName,
  onClose,
  onUnlocked,
}) => {
  const { t } = useLanguage();
  const [hasExistingVault, setHasExistingVault] = useState<boolean | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !uid) return;
    setPassphrase('');
    setConfirmPassphrase('');
    setError(null);
    setHasExistingVault(null);
    offlineVault
      .hasVaultForUid(uid)
      .then((exists) => setHasExistingVault(exists))
      .catch(() => setHasExistingVault(false));
  }, [isOpen, uid]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (passphrase.trim().length < 6) {
      setError(t('offlinePassphraseMinLen'));
      return;
    }

    if (hasExistingVault === false && passphrase !== confirmPassphrase) {
      setError(t('passwordsMismatch'));
      return;
    }

    setSubmitting(true);
    try {
      await offlineVault.initializeOrUnlockForUser({
        uid,
        email,
        displayName,
        passphrase,
      });
      await onUnlocked();
      onClose();
    } catch (err: any) {
      setError(err?.message || t('offlineWrongPassphrase'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-[#0b1224]">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
              <Lock className="w-4 h-4" />
            </span>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              {hasExistingVault ? t('offlineUnlockTitle') : t('offlineSetupPassphraseTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label={t('close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>{t('offlineSetupPassphraseDesc')}</span>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              {t('offlinePassphraseLabel')}
            </label>
            <div className="relative">
              <input
                type={showPassphrase ? 'text' : 'password'}
                required
                minLength={6}
                autoFocus
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-900/30 outline-none text-xs sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                tabIndex={-1}
              >
                {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {hasExistingVault === false && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('offlineConfirmPassphraseLabel')}
              </label>
              <input
                type={showPassphrase ? 'text' : 'password'}
                required
                minLength={6}
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-900/30 outline-none text-xs sm:text-sm"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || hasExistingVault === null}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs shadow-sm cursor-pointer"
            >
              {submitting
                ? t('loading')
                : hasExistingVault
                  ? t('offlineUnlockBtn')
                  : t('offlineSaveEncryptedBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
