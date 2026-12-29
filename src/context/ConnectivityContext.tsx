import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';

export type ConnectivityState = 'online' | 'offline' | 'reconnecting';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface ConnectivityContextType {
  status: ConnectivityState;
  isOnline: boolean;
  isOffline: boolean;
  lastOnlineCheck: string | null;
  checkConnection: () => Promise<boolean>;
  canInstallPwa: boolean;
  promptPwaInstall: () => Promise<boolean>;
}

const ConnectivityContext = createContext<ConnectivityContextType | undefined>(undefined);

export const ConnectivityProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<ConnectivityState>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online'
  );
  const [lastOnlineCheck, setLastOnlineCheck] = useState<string | null>(null);
  const [installPromptEvent, setInstallPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);

  const checkConnection = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatus('offline');
      return false;
    }

    setStatus((prev) => (prev === 'offline' ? 'reconnecting' : prev));
    const pingHealth = async (timeoutMs: number): Promise<boolean> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`/api/health?_ts=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        return res.ok;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      // Allow enough time for serverless cold starts and retry once before marking offline
      let reachable = false;
      try {
        reachable = await pingHealth(12000);
      } catch {
        reachable = await pingHealth(12000).catch(() => false);
      }

      if (reachable) {
        setStatus('online');
        setLastOnlineCheck(new Date().toISOString());
        return true;
      }
      setStatus('offline');
      return false;
    } catch {
      setStatus('offline');
      return false;
    }
  }, []);

  useEffect(() => {
    checkConnection();

    const handleOffline = () => {
      setStatus('offline');
    };
    const handleOnline = () => {
      setStatus('reconnecting');
      checkConnection();
    };
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkConnection();
      }
    }, 30000);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      clearInterval(interval);
    };
  }, [checkConnection]);

  const promptPwaInstall = async (): Promise<boolean> => {
    if (!installPromptEvent) return false;
    await installPromptEvent.prompt();
    const choice = await installPromptEvent.userChoice;
    setInstallPromptEvent(null);
    return choice.outcome === 'accepted';
  };

  return (
    <ConnectivityContext.Provider
      value={{
        status,
        isOnline: status === 'online',
        isOffline: status === 'offline',
        lastOnlineCheck,
        checkConnection,
        canInstallPwa: Boolean(installPromptEvent),
        promptPwaInstall,
      }}
    >
      {children}
    </ConnectivityContext.Provider>
  );
};

export const useConnectivity = () => {
  const ctx = useContext(ConnectivityContext);
  if (!ctx) {
    throw new Error('useConnectivity must be used within a ConnectivityProvider');
  }
  return ctx;
};
