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
const isRetiredProject = envProjectId === 'medlingo-ai' || envProjectId === 'delta-yew-l7k72';

// Public Firebase Web App config for active project (medlingo-52b0b).
// Private Firebase Admin credentials remain strictly server-side via environment variables.
const firebaseConfig = {
  apiKey: !isRetiredProject && import.meta.env.VITE_FIREBASE_API_KEY
    ? import.meta.env.VITE_FIREBASE_API_KEY
    : 'AIzaSyBTo9te9-6wlERmR6SKQ3jMbobilshbTAY',
  authDomain: !isRetiredProject && import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
    ? import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
    : 'medlingo-52b0b.firebaseapp.com',
  projectId: !isRetiredProject && envProjectId
    ? envProjectId
    : 'medlingo-52b0b',
  storageBucket: !isRetiredProject && import.meta.env.VITE_FIREBASE_STORAGE_BUCKET
    ? import.meta.env.VITE_FIREBASE_STORAGE_BUCKET
    : 'medlingo-52b0b.firebasestorage.app',
  messagingSenderId: !isRetiredProject && import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
    ? import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
    : '641695098552',
  appId: !isRetiredProject && import.meta.env.VITE_FIREBASE_APP_ID
    ? import.meta.env.VITE_FIREBASE_APP_ID
    : '1:641695098552:web:eb1c8f1d42e81bc93f764d',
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

