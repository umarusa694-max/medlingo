import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { ConnectivityProvider, useConnectivity } from './context/ConnectivityContext';
import { Navbar } from './components/common/Navbar';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { FloatingAssistantButton } from './components/common/FloatingAssistantButton';
import { OfflineVaultView } from './components/offline/OfflineVaultView';
import { reconcileOfflineVaultOnReconnect } from './services/offlineSyncService';
import { releaseAllActiveCameras } from './utils/cameraLifecycle';
import { WifiOff, Lock } from 'lucide-react';

import { SplashScreen } from './pages/SplashScreen';
import { Dashboard } from './pages/Dashboard';
import { Scanner } from './pages/Scanner';
import { MedicineSearch } from './pages/MedicineSearch';
import { Translator } from './pages/Translator';
import { ChatAssistant } from './pages/ChatAssistant';
import { History } from './pages/History';
import { PharmacistDashboard } from './pages/PharmacistDashboard';
import { Settings } from './pages/Settings';
import { Login } from './pages/Auth/Login';
import { SignUp } from './pages/Auth/SignUp';
import { ForgotPassword } from './pages/Auth/ForgotPassword';
import { HistoryItem } from './types';

const AUTH_TABS = new Set(['login', 'signup', 'forgot-password']);
const UNAUTH_ALLOWED_TABS = new Set(['login', 'signup', 'forgot-password', 'offline']);
const PROTECTED_TABS = new Set([
  'dashboard',
  'scanner',
  'search',
  'translator',
  'chat',
  'history',
  'pharmacist',
  'settings',
  'offline',
]);

const TAB_TO_PATH: Record<string, string> = {
  login: '/login',
  signup: '/signup',
  'forgot-password': '/forgot-password',
  dashboard: '/dashboard',
  scanner: '/scanner',
  search: '/search',
  translator: '/translator',
  chat: '/chat',
  history: '/history',
  pharmacist: '/pharmacist',
  settings: '/settings',
  offline: '/offline',
};

function getTabFromPathname(pathname: string): string | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  if (!normalized || normalized === '/') return null;
  const segment = normalized.slice(1);
  if (segment === 'auth') return 'login';
  if (AUTH_TABS.has(segment) || PROTECTED_TABS.has(segment)) {
    return segment;
  }
  return 'dashboard';
}

const MainAppContent: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { isOnline, isOffline } = useConnectivity();
  const { t } = useLanguage();
  const isAuthenticated = Boolean(user && !user.isGuest && user.emailVerified);

  const [splashCompleted, setSplashCompleted] = useState(false);
  const [requestedTab, setRequestedTab] = useState<string | null>(() =>
    getTabFromPathname(window.location.pathname)
  );
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<HistoryItem | null>(null);
  const [reconnectNotice, setReconnectNotice] = useState<string | null>(null);
  const lastSyncKeyRef = useRef<string | null>(null);

  const showSplash = !splashCompleted || authLoading;

  const runReconnectReconciliation = useCallback(async () => {
    if (!isAuthenticated || !user?.uid || !isOnline) return;
    try {
      const report = await reconcileOfflineVaultOnReconnect(user.uid);
      if (report.removedIds.length > 0 || report.markedStaleIds.length > 0) {
        setReconnectNotice(
          t('offlineReconnectNotice')
            .replace('{removed}', String(report.removedIds.length))
            .replace('{stale}', String(report.markedStaleIds.length))
        );
      }
    } catch {
      // Ignore transient reconciliation errors while connection stabilizes
    }
  }, [isAuthenticated, user?.uid, isOnline, t]);

  useEffect(() => {
    if (!isAuthenticated || !user?.uid || !isOnline) {
      lastSyncKeyRef.current = null;
      return;
    }
    const syncKey = `${user.uid}:online`;
    if (lastSyncKeyRef.current === syncKey) return;
    lastSyncKeyRef.current = syncKey;
    runReconnectReconciliation();
  }, [isAuthenticated, user?.uid, isOnline, runReconnectReconciliation]);

  const resolveAuthorizedTab = useCallback(
    (tab: string | null): string => {
      if (!isAuthenticated) {
        return tab && UNAUTH_ALLOWED_TABS.has(tab) ? tab : 'login';
      }
      if (!tab || AUTH_TABS.has(tab)) {
        return 'dashboard';
      }
      return PROTECTED_TABS.has(tab) ? tab : 'dashboard';
    },
    [isAuthenticated]
  );

  const effectiveTab = resolveAuthorizedTab(requestedTab);

  const handleNavigate = useCallback(
    (tab: string, extraData?: any) => {
      const normalized = tab === 'auth' ? 'login' : tab;
      const nextTab = resolveAuthorizedTab(normalized);

      if (nextTab !== 'scanner') {
        releaseAllActiveCameras();
      }

      if (nextTab === 'scanner' && extraData?.historyItem) {
        setSelectedHistoryItem(extraData.historyItem);
      } else {
        setSelectedHistoryItem(null);
      }

      setRequestedTab(nextTab);
      const nextPath = TAB_TO_PATH[nextTab] || '/login';
      if (window.location.pathname !== nextPath) {
        window.history.pushState({ tab: nextTab }, '', nextPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [resolveAuthorizedTab]
  );

  useEffect(() => {
    (window as any).__navigateToTab = handleNavigate;
  }, [handleNavigate]);

  // Keep URL synchronized after splash & auth resolution without flicker or loops
  useEffect(() => {
    if (showSplash) return;
    const targetPath = TAB_TO_PATH[effectiveTab] || '/login';
    if (window.location.pathname !== targetPath) {
      window.history.replaceState({ tab: effectiveTab }, '', targetPath);
    }
    if (requestedTab !== effectiveTab) {
      setRequestedTab(effectiveTab);
    }
  }, [showSplash, effectiveTab, requestedTab]);

  // Handle browser back/forward buttons while enforcing auth gating
  useEffect(() => {
    const onPopState = () => {
      releaseAllActiveCameras();
      const pathTab = getTabFromPathname(window.location.pathname);
      setSelectedHistoryItem(null);
      setRequestedTab(pathTab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (showSplash) {
    return <SplashScreen onComplete={() => setSplashCompleted(true)} />;
  }

  const renderActivePage = () => {
    if (!isAuthenticated) {
      switch (effectiveTab) {
        case 'offline':
          return (
            <OfflineVaultView
              onBackToLogin={() => handleNavigate('login')}
            />
          );
        case 'signup':
          return <SignUp onNavigate={handleNavigate} />;
        case 'forgot-password':
          return <ForgotPassword onNavigate={handleNavigate} />;
        case 'login':
        default:
          return <Login onNavigate={handleNavigate} />;
      }
    }

    switch (effectiveTab) {
      case 'offline':
        return (
          <OfflineVaultView
            currentUserUid={user?.uid}
            currentUserEmail={user?.email}
            onSyncRequested={runReconnectReconciliation}
          />
        );
      case 'dashboard':
        return <Dashboard onNavigate={handleNavigate} />;
      case 'scanner':
        return (
          <ProtectedRoute onNavigateLogin={() => handleNavigate('login')}>
            <Scanner initialHistoryItem={selectedHistoryItem} />
          </ProtectedRoute>
        );
      case 'search':
        return (
          <ProtectedRoute onNavigateLogin={() => handleNavigate('login')}>
            <MedicineSearch />
          </ProtectedRoute>
        );
      case 'translator':
        return (
          <ProtectedRoute onNavigateLogin={() => handleNavigate('login')}>
            <Translator />
          </ProtectedRoute>
        );
      case 'chat':
        return (
          <ProtectedRoute onNavigateLogin={() => handleNavigate('login')}>
            <ChatAssistant />
          </ProtectedRoute>
        );
      case 'history':
        return (
          <ProtectedRoute onNavigateLogin={() => handleNavigate('login')}>
            <History
              onNavigateToScan={() => handleNavigate('scanner')}
              onNavigateToOffline={() => handleNavigate('offline')}
            />
          </ProtectedRoute>
        );
      case 'pharmacist':
        return (
          <ProtectedRoute requiredRole="pharmacist" onNavigateLogin={() => handleNavigate('login')}>
            <PharmacistDashboard />
          </ProtectedRoute>
        );
      case 'settings':
        return (
          <ProtectedRoute onNavigateLogin={() => handleNavigate('login')}>
            <Settings />
          </ProtectedRoute>
        );
      default:
        return <Dashboard onNavigate={handleNavigate} />;
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 text-slate-800 dark:bg-[#020617] dark:text-slate-100 transition-colors duration-200">
      <Navbar activeTab={effectiveTab} setActiveTab={handleNavigate} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-6">
        {isOffline && isAuthenticated && effectiveTab !== 'offline' && (
          <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t('offlineOnlineOnlyFeatureNotice')}</span>
            </div>
            <button
              type="button"
              data-testid="open-offline-vault-btn"
              onClick={() => handleNavigate('offline')}
              className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{t('openOfflineSavedBtn')}</span>
            </button>
          </div>
        )}
        {reconnectNotice && (
          <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
            <span>{reconnectNotice}</span>
            <button
              type="button"
              onClick={() => setReconnectNotice(null)}
              className="font-bold text-amber-800 dark:text-amber-300 hover:underline shrink-0 cursor-pointer"
            >
              {t('close')}
            </button>
          </div>
        )}
        <div key={effectiveTab} className="animate-fade-in-up">
          {renderActivePage()}
        </div>
      </main>

      {isAuthenticated && effectiveTab !== 'chat' && (
        <FloatingAssistantButton onClick={() => handleNavigate('chat')} />
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ConnectivityProvider>
        <AuthProvider>
          <LanguageProvider>
            <MainAppContent />
          </LanguageProvider>
        </AuthProvider>
      </ConnectivityProvider>
    </ThemeProvider>
  );
};

export default App;

