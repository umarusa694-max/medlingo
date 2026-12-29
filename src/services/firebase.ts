import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import { 
  getAuth, 
  Auth, 
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  reload,
  onAuthStateChanged,
  User
} from 'firebase/auth';

const envProjectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim();
const isRetiredProject =
  envProjectId === 'medlingo-ai' ||
  envProjectId === 'delta-yew-l7k72' ||
  envProjectId === 'medlingo-52b0b';

// Public Firebase Web App config for active project (medlingo-1437f).
// Private Firebase Admin credentials remain strictly server-side via environment variables.
const firebaseConfig = {
  apiKey: !isRetiredProject && import.meta.env.VITE_FIREBASE_API_KEY
    ? import.meta.env.VITE_FIREBASE_API_KEY
    : 'AIzaSyBCyeYwXQ5lWMV5cGeEhbFz6PN9Gj9Wuno',
  authDomain: !isRetiredProject && import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
    ? import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
    : 'medlingo-1437f.firebaseapp.com',
  projectId: !isRetiredProject && envProjectId
    ? envProjectId
    : 'medlingo-1437f',
  storageBucket: !isRetiredProject && import.meta.env.VITE_FIREBASE_STORAGE_BUCKET
    ? import.meta.env.VITE_FIREBASE_STORAGE_BUCKET
    : 'medlingo-1437f.firebasestorage.app',
  messagingSenderId: !isRetiredProject && import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
    ? import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
    : '68428924338',
  appId: !isRetiredProject && import.meta.env.VITE_FIREBASE_APP_ID
    ? import.meta.env.VITE_FIREBASE_APP_ID
    : '1:68428924338:web:7bce295de66669feba90ab',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && 
  firebaseConfig.projectId && 
  firebaseConfig.apiKey !== 'your_firebase_api_key'
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
    console.log('[Firebase] Initialized successfully.');
  } catch (err) {
    console.warn('[Firebase] Initialization error (falling back to guest/demo mode):', err);
  }
} else {
  console.info('[Firebase] Config is empty. Guest/Local Auth Mode enabled.');
}

export { 
  app, 
  auth, 
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  reload,
  onAuthStateChanged,
};
export type { User };

