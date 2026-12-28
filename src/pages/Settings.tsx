import React, { useState, useEffect } from 'react';
import { 
  Settings as SettingsIcon, 
  Globe, 
  Cpu, 
  User, 
  ShieldCheck, 
  RefreshCw, 
  LogIn,
  LogOut, 
  Info,
  AlertTriangle,
  Wifi,
  WifiOff,
  Lock,
  Trash2,
  Download,
  HardDrive
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { offlineVault, OFFLINE_EXPIRY_DAYS } from '../services/offlineVault';
import { api } from '../services/api';
import { EXACT_10_LANGUAGES } from '../components/common/LanguageModal';
import { SignOutModal } from '../components/common/SignOutModal';

export const Settings: React.FC = () => {
  const { language, setLanguage, t } = useLanguage();
  const { user, logout, isFirebaseReady, isServerAuthReady, refreshSessionProfile } = useAuth();
  const { status: connectivityStatus, canInstallPwa, promptPwaInstall, checkConnection } = useConnectivity();

  const [aiStatus, setAiStatus] = useState<{ gemini: boolean; openrouter: boolean; groq: boolean } | null>(null);
  const [serverAuthReady, setServerAuthReady] = useState<boolean>(isServerAuthReady);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [displayNameInput, setDisplayNameInput] = useState(user?.displayName || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [offlineSavedCount, setOfflineSavedCount] = useState(0);
  const [offlineVaultUnlocked, setOfflineVaultUnlocked] = useState(false);
  const [offlineStatusMsg, setOfflineStatusMsg] = useState<string | null>(null);
  const [isSignOutModalOpen, setIsSignOutModalOpen] = useState(false);

  const confirmLogout = async () => {
    await logout();
    setIsSignOutModalOpen(false);
    (window as any).__navigateToTab?.('login');
  };

  const refreshOfflineVaultSummary = async () => {
    if (!user?.uid) {
      setOfflineSavedCount(0);
      setOfflineVaultUnlocked(false);
      return;
    }
    try {
      const metas = await offlineVault.listSavedMetaForUid(user.uid);
      setOfflineSavedCount(metas.length);
      setOfflineVaultUnlocked(offlineVault.isVaultUnlockedFor(user.uid));
    } catch {
      setOfflineSavedCount(0);
    }
  };

  useEffect(() => {
    refreshOfflineVaultSummary();
  }, [user?.uid]);

  const handleLockOfflineVault = () => {
    offlineVault.lockVault();
    setOfflineVaultUnlocked(false);
    setOfflineStatusMsg(t('offlineVaultLockedMsg'));
  };

  const handleClearOfflineData = async () => {
    if (!user?.uid) return;
    if (!window.confirm(t('offlineClearConfirm'))) return;
    offlineVault.lockVault();
    await offlineVault.clearUserOfflineData(user.uid);
    setOfflineSavedCount(0);
    setOfflineVaultUnlocked(false);
    setOfflineStatusMsg(t('offlineClearedMsg'));
  };

  useEffect(() => {
    setDisplayNameInput(user?.displayName || '');
  }, [user?.displayName]);

  useEffect(() => {
    checkHealth();
  }, []);

  const checkHealth = async () => {
    setCheckingHealth(true);
    try {
      const res = await api.getHealth();
      if (res.aiProviders) {
        setAiStatus({
          gemini: Boolean(res.aiProviders.gemini),
          openrouter: Boolean(res.aiProviders.openrouter),
          groq: Boolean(res.aiProviders.groq ?? res.aiProviders.grok),
        });
      }
      if (res.auth) {
        setServerAuthReady(Boolean(res.auth.firebaseAdminConfigured));
      }
    } catch (err) {
      console.warn('Health check error:', err);
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayNameInput.trim()) return;
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await api.updateProfile(displayNameInput.trim());
      if (res.success) {
        await refreshSessionProfile();
        setProfileMsg(t('profileUpdatedMsg'));
      } else {
        setProfileMsg(res.message || t('error'));
      }
    } catch {
      setProfileMsg(t('error'));
    } finally {
      setSavingProfile(false);
    }
  };

  const navigateToLogin = () => {
    const nav = (window as any).__navigateToTab;
    if (typeof nav === 'function') {
      nav('login');
    }
  };

  return (
    <div className="space-y-8 animate-fade-in pb-4">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
            <SettingsIcon className="w-5 h-5" />
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('settingsHeading')}
          </h1>
        </div>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {t('settingsSubtitle')}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Display Language Settings: All 10 Supported Languages */}
        <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
            <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{t('preferredUiLang')}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('preferredUiLangDesc')}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
            {EXACT_10_LANGUAGES.map((opt) => (
              <button
                key={opt.code}
                onClick={() => setLanguage(opt.code)}
                className={`p-3 rounded-2xl text-xs font-bold transition-all border text-left cursor-pointer ${
                  language === opt.code
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md scale-[1.02]'
                    : 'bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <span className="block text-sm leading-tight">{opt.native}</span>
                <span className={`text-[10px] font-normal ${language === opt.code ? 'text-blue-100' : 'text-slate-400 dark:text-slate-400'}`}>
                  {opt.name}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* User Profile */}
        <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
            <User className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{t('profileSection')}</span>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t('displayNameLabel')}:</span>
              <strong className="text-xs text-slate-900 dark:text-white">{user?.displayName || user?.email || t('notSpecified')}</strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t('accountTypeLabel')}:</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                {user?.role === 'pharmacist' ? t('rolePharmacistBadge') : t('rolePatientBadge')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t('serverAuthStatusLabel')}:</span>
              <span className={`text-[11px] font-bold ${serverAuthReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {serverAuthReady ? t('connectedBadge') : t('notConfiguredBadge')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">{t('userIdLabel')}:</span>
              <span className="text-[10px] font-mono text-slate-400 dark:text-slate-400">{user?.uid || t('notSpecified')}</span>
            </div>
          </div>

          {user && !user.isGuest && user.emailVerified && serverAuthReady && (
            <form onSubmit={handleSaveProfile} className="flex items-center gap-2">
              <input
                type="text"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                maxLength={80}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none"
                placeholder={t('displayNameLabel')}
              />
              <button
                type="submit"
                disabled={savingProfile || !displayNameInput.trim()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {t('save')}
              </button>
            </form>
          )}
          {profileMsg && (
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">{profileMsg}</p>
          )}

          {!isFirebaseReady && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{t('firebaseNotConfiguredNotice')}</span>
            </div>
          )}

          {user && !user.isGuest && (
            <button
              type="button"
              onClick={() => setIsSignOutModalOpen(true)}
              data-testid="settings-logout-btn"
              className="w-full py-2.5 rounded-2xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{t('navLogout')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Offline Mode & Encrypted Vault Card */}
      <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                {t('offlineSettingsTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('offlineSettingsDesc').replace('{days}', String(OFFLINE_EXPIRY_DAYS))}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => checkConnection()}
            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {connectivityStatus === 'online' ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-500" />
            ) : connectivityStatus === 'reconnecting' ? (
              <RefreshCw className="w-3.5 h-3.5 text-amber-500 animate-spin" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-rose-500" />
            )}
            <span>
              {connectivityStatus === 'online'
                ? t('statusOnline')
                : connectivityStatus === 'reconnecting'
                  ? t('statusReconnecting')
                  : t('statusOffline')}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t('offlineSavedCountLabel')}:</span>
            <strong className="text-sm text-slate-900 dark:text-white">{offlineSavedCount}</strong>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t('offlineVaultStateLabel')}:</span>
            <strong className={offlineVaultUnlocked ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}>
              {offlineVaultUnlocked ? t('offlineUnlockedLabel') : t('offlineLockedLabel')}
            </strong>
          </div>
        </div>

        {offlineStatusMsg && (
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            {offlineStatusMsg}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {offlineVaultUnlocked && (
            <button
              type="button"
              onClick={handleLockOfflineVault}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{t('offlineLockBtn')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="clear-offline-data-btn"
            onClick={handleClearOfflineData}
            disabled={offlineSavedCount === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold text-xs disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t('clearOfflineDataBtn')}</span>
          </button>
          {canInstallPwa && (
            <button
              type="button"
              onClick={() => promptPwaInstall()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('pwaInstallBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* AI Provider Status & Server Configuration Notice */}
      <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                {t('aiProviderStatus')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('aiDualEngineDesc')}
              </p>
            </div>
          </div>

          <button
            onClick={checkHealth}
            disabled={checkingHealth}
            className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            title={t('refreshAiStatus')}
          >
            <RefreshCw className={`w-4 h-4 ${checkingHealth ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Status Indicators for Gemini, OpenRouter, and Groq */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-slate-900 dark:text-white text-xs">{t('geminiPrimary')}</span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300">
                  {t('primaryBadge')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t('geminiPrimaryDesc')}</p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
                aiStatus?.gemini
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60'
              }`}
            >
              {aiStatus?.gemini ? t('connectedBadge') : t('optionalBadge')}
            </span>
          </div>

          <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-slate-900 dark:text-white text-xs">{t('openrouterFallback')}</span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300">
                  {t('openrouterBadge')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t('openrouterFallbackDesc')}</p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
                aiStatus?.openrouter
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60'
              }`}
            >
              {aiStatus?.openrouter ? t('connectedBadge') : t('optionalBadge')}
            </span>
          </div>

          <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-slate-900 dark:text-white text-xs">{t('grokFallback')}</span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300">
                  {t('fallbackBadge')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t('grokFallbackDesc')}</p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
                aiStatus?.groq
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {aiStatus?.groq ? t('connectedBadge') : t('optionalBadge')}
            </span>
          </div>
        </div>

        {/* Secure Server-Side Key Configuration Notice */}
        <div className="p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{t('keysServerManagedTitle')}</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t('keysServerManagedDesc')}
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            GEMINI_API_KEY • OPENROUTER_API_KEY • GROQ_API_KEY
          </p>
        </div>
      </div>

      {/* App Information */}
      <div className="p-6 rounded-3xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-4">
        <img
          src="/icons/icon-192.png"
          alt="MedLingo AI"
          width={44}
          height={44}
          className="w-11 h-11 rounded-xl object-contain shrink-0 drop-shadow-sm"
        />
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold">
            <span>{t('aboutTitle')}</span>
          </div>
          <p className="leading-relaxed">
            {t('aboutDesc')}
          </p>
        </div>
      </div>

      <SignOutModal
        isOpen={isSignOutModalOpen}
        onCancel={() => setIsSignOutModalOpen(false)}
        onConfirm={confirmLogout}
      />
    </div>
  );
};
