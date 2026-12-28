import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { 
  auth, 
  googleProvider,
  isFirebaseConfigured,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  reload,
  onAuthStateChanged,
  User,
} from '../services/firebase';
import { api, setApiTokenGetter } from '../services/api';
import { offlineVault } from '../services/offlineVault';
import { useConnectivity } from './ConnectivityContext';
import { releaseAllActiveCameras } from '../utils/cameraLifecycle';
import { UserProfile } from '../types';

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  isFirebaseReady: boolean;
  isServerAuthReady: boolean;
  login: (email: string, pass: string) => Promise<UserProfile>;
  signup: (email: string, pass: string) => Promise<{ verificationEmailSent: boolean }>;
  loginWithGoogle: () => Promise<UserProfile>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshSessionProfile: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const GUEST_STORAGE_KEY = 'medlingo_guest_user';

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isOnline } = useConnectivity();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [firebaseUserObj, setFirebaseUserObj] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isServerAuthReady, setIsServerAuthReady] = useState(false);

  // Register token getter using live Firebase currentUser and reactive state
  useEffect(() => {
    setApiTokenGetter(async () => {
      const current = firebaseUserObj || auth?.currentUser || null;
      if (!current) return null;
      return await current.getIdToken();
    });
  }, [firebaseUserObj]);

  // Check and re-check server Firebase Admin readiness whenever connectivity comes online
  useEffect(() => {
    if (!isOnline) {
      setIsServerAuthReady(false);
      return;
    }
    let cancelled = false;
    api
      .getHealth()
      .then(async (res) => {
        if (cancelled) return;
        const ready = Boolean(res?.auth?.firebaseAdminConfigured);
        setIsServerAuthReady(ready);
        if (ready && firebaseUserObj && firebaseUserObj.emailVerified) {
          await hydrateVerifiedBackendProfile(firebaseUserObj);
        }
      })
      .catch(() => {
        if (!cancelled) setIsServerAuthReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline, firebaseUserObj?.uid]);

  const hydrateVerifiedBackendProfile = async (fbUser: User): Promise<UserProfile> => {
    setFirebaseUserObj(fbUser);
    // Bind token getter synchronously before calling api.getMe() so first login immediately sends JWT
    setApiTokenGetter(async () => await fbUser.getIdToken());

    if (!fbUser.emailVerified) {
      const unverifiedProfile: UserProfile = {
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
        isGuest: false,
        role: 'patient',
        emailVerified: false,
        pharmacistLicenseVerified: false,
      };
      setUser(unverifiedProfile);
      return unverifiedProfile;
    }

    try {
      const me = await api.getMe();
      if (me.success && me.data) {
        const verifiedProfile: UserProfile = {
          uid: me.data.uid,
          email: me.data.email,
          displayName: me.data.displayName,
          isGuest: false,
          role: me.data.role,
          emailVerified: me.data.emailVerified,
          pharmacistLicenseVerified: me.data.pharmacistLicenseVerified,
        };
        setUser(verifiedProfile);
        return verifiedProfile;
      }
    } catch {
      // Backend auth may be unconfigured
    }

    const fallbackProfile: UserProfile = {
      uid: fbUser.uid,
      email: fbUser.email,
      displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
      isGuest: false,
      role: 'patient',
      emailVerified: fbUser.emailVerified,
      pharmacistLicenseVerified: false,
    };
    setUser(fallbackProfile);
    return fallbackProfile;
  };

  useEffect(() => {
    localStorage.removeItem(GUEST_STORAGE_KEY);
    if (auth) {
      const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
        if (fbUser) {
          localStorage.removeItem(GUEST_STORAGE_KEY);
          const sessionInfo = offlineVault.getUnlockedSessionInfo();
          if (sessionInfo && sessionInfo.uid !== fbUser.uid) {
            offlineVault.lockVault();
          }
          await hydrateVerifiedBackendProfile(fbUser);
        } else {
          offlineVault.lockVault();
          setFirebaseUserObj(null);
          setUser(null);
        }
        setLoading(false);
      });
      return () => unsubscribe();
    } else {
      setFirebaseUserObj(null);
      setUser(null);
      setLoading(false);
    }
  }, []);

  const login = async (email: string, pass: string): Promise<UserProfile> => {
    if (!auth) {
      throw new Error('Firebase Authentication is not configured yet.');
    }
    const cred = await signInWithEmailAndPassword(auth, email, pass);
    localStorage.removeItem(GUEST_STORAGE_KEY);
    return await hydrateVerifiedBackendProfile(cred.user);
  };

  const signup = async (email: string, pass: string): Promise<{ verificationEmailSent: boolean }> => {
    if (!auth) {
      throw new Error('Firebase Authentication is not configured yet.');
    }
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    localStorage.removeItem(GUEST_STORAGE_KEY);
    let verificationEmailSent = false;
    try {
      await sendEmailVerification(cred.user);
      verificationEmailSent = true;
    } catch {
      verificationEmailSent = false;
    }
    await hydrateVerifiedBackendProfile(cred.user);
    return { verificationEmailSent };
  };

  const loginWithGoogle = async (): Promise<UserProfile> => {
    if (!auth || !googleProvider) {
      throw new Error('Firebase Google Authentication is not configured yet.');
    }
    const cred = await signInWithPopup(auth, googleProvider);
    localStorage.removeItem(GUEST_STORAGE_KEY);
    return await hydrateVerifiedBackendProfile(cred.user);
  };

  const resetPassword = async (email: string) => {
    if (!auth) {
      throw new Error('Firebase Authentication is not configured yet.');
    }
    await sendPasswordResetEmail(auth, email);
  };

  const resendVerificationEmail = async () => {
    if (!firebaseUserObj) {
      throw new Error('Please sign in first to resend verification email.');
    }
    await sendEmailVerification(firebaseUserObj);
  };

  const refreshSessionProfile = async (): Promise<boolean> => {
    if (!firebaseUserObj) return false;
    await reload(firebaseUserObj);
    const refreshed = await hydrateVerifiedBackendProfile(firebaseUserObj);
    return Boolean(refreshed.emailVerified);
  };

  const logout = async () => {
    releaseAllActiveCameras();
    const uidToClear = user?.uid || firebaseUserObj?.uid || null;
    localStorage.removeItem(GUEST_STORAGE_KEY);
    offlineVault.lockVault();
    if (uidToClear) {
      await offlineVault.clearUserOfflineData(uidToClear);
    }
    if (auth) {
      await signOut(auth);
    }
    setFirebaseUserObj(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isFirebaseReady: isFirebaseConfigured,
        isServerAuthReady,
        login,
        signup,
        loginWithGoogle,
        resetPassword,
        resendVerificationEmail,
        refreshSessionProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
