import { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { userService as defaultUserService, UserService, AuthenticatedUserRecord, UserRole } from '../services/userService.js';
import { auditService as defaultAuditService, AuditService } from '../services/auditService.js';

export interface DecodedAuthToken {
  uid: string;
  email?: string;
  name?: string;
  email_verified?: boolean;
  role?: string;
  firebase?: {
    sign_in_provider?: string;
  };
}

export type TokenVerifierFn = (idToken: string) => Promise<DecodedAuthToken>;

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUserRecord;
    }
  }
}

let cachedAdminApp: App | null = null;
let adminInitChecked = false;
let lastAdminInitStatus = 'NOT_CHECKED';

function parseServiceAccountJson(raw: string): any {
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    try {
      const collapsed = cleaned.replace(/\r\n/g, '\\n').replace(/\n/g, '\\n').replace(/\r/g, '');
      parsed = JSON.parse(collapsed);
    } catch {
      // Support Base64-encoded service account JSON (safe from env-var quote/newline escaping)
      const decoded = Buffer.from(cleaned, 'base64').toString('utf8').trim();
      parsed = JSON.parse(decoded);
    }
  }
  if (typeof parsed === 'string') {
    parsed = JSON.parse(parsed);
  }
  if (parsed && typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
}

export function getFirebaseAdminInitStatus(): string {
  if (cachedAdminApp || getApps().length > 0) return 'OK';
  return lastAdminInitStatus;
}

export function getFirebaseAdminApp(): App | null {
  if (cachedAdminApp) return cachedAdminApp;
  const existingApps = getApps();
  if (existingApps.length > 0) {
    cachedAdminApp = existingApps[0];
    return cachedAdminApp;
  }
  if (adminInitChecked) return null;
  adminInitChecked = true;

  try {
    const serviceAccountPath = (
      process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      ''
    ).trim();

    if (serviceAccountPath) {
      const resolved = path.resolve(process.cwd(), serviceAccountPath);
      if (fs.existsSync(resolved)) {
        const serviceAccount = JSON.parse(fs.readFileSync(resolved, 'utf8'));
        cachedAdminApp = initializeApp({
          credential: cert(serviceAccount),
        });
        console.log('[FirebaseAdmin] Initialized from service account file.');
        return cachedAdminApp;
      }
    }

    const serviceAccountJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
    if (serviceAccountJson) {
      let parsed: any;
      try {
        parsed = parseServiceAccountJson(serviceAccountJson);
      } catch (parseErr: any) {
        lastAdminInitStatus = 'JSON_PARSE_ERROR';
        console.warn('[FirebaseAdmin] Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:', parseErr?.message || parseErr);
        return null;
      }
      try {
        cachedAdminApp = initializeApp({
          credential: cert(parsed),
        });
        lastAdminInitStatus = 'OK';
        console.log('[FirebaseAdmin] Initialized from FIREBASE_SERVICE_ACCOUNT_JSON.');
        return cachedAdminApp;
      } catch (certErr: any) {
        lastAdminInitStatus = 'CERT_INIT_ERROR';
        console.warn('[FirebaseAdmin] cert() init failed:', certErr?.message || certErr);
        return null;
      }
    }

    const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
    const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
    const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();

    if (projectId && clientEmail && privateKey) {
      cachedAdminApp = initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
      lastAdminInitStatus = 'OK';
      console.log('[FirebaseAdmin] Initialized from environment credentials.');
      return cachedAdminApp;
    }
    lastAdminInitStatus = serviceAccountPath ? 'FILE_NOT_FOUND' : 'MISSING_ENV';
  } catch (err: any) {
    lastAdminInitStatus = 'CERT_INIT_ERROR';
    console.warn('[FirebaseAdmin] Initialization warning:', err?.message || err);
  }

  return null;
}

export function isFirebaseAdminConfigured(): boolean {
  return Boolean(getFirebaseAdminApp());
}

export function createAuthMiddleware(options?: {
  tokenVerifier?: TokenVerifierFn;
  users?: UserService;
  audit?: AuditService;
}) {
  const users = options?.users || defaultUserService;
  const audit = options?.audit || defaultAuditService;

  const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || null;

    let verifier: TokenVerifierFn | null = options?.tokenVerifier || null;
    if (!verifier) {
      const app = getFirebaseAdminApp();
      if (!app) {
        return res.status(503).json({
          success: false,
          code: 'AUTH_NOT_CONFIGURED',
          message:
            'Firebase Admin authentication is not configured on the server. Protected routes remain locked until Firebase Admin credentials are configured.',
        });
      }
      verifier = async (token: string) => {
        const decoded = await getAuth(app).verifyIdToken(token, true);
        return decoded as DecodedAuthToken;
      };
    }

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      audit.log({
        action: 'auth_missing_token',
        resourceType: 'route',
        resourceId: req.path,
        outcome: 'denied',
        ipAddress: ip,
      });
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        message: 'Authentication token is required.',
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        message: 'Authentication token cannot be empty.',
      });
    }

    try {
      const decoded = await verifier(token);
      if (!decoded || !decoded.uid) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_TOKEN',
          message: 'Invalid authentication token.',
        });
      }

      if (!decoded.email_verified) {
        audit.log({
          actorUid: decoded.uid,
          action: 'auth_unverified_email_blocked',
          resourceType: 'route',
          resourceId: req.path,
          outcome: 'denied',
          ipAddress: ip,
        });
        return res.status(403).json({
          success: false,
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your email address before accessing protected medical records.',
        });
      }

      const synced = users.syncVerifiedUser({
        uid: decoded.uid,
        email: decoded.email || null,
        displayName: decoded.name || null,
        emailVerified: Boolean(decoded.email_verified),
        trustedPharmacistClaim: decoded.role === 'pharmacist',
      });

      req.authUser = synced;
      next();
    } catch (err: any) {
      const code = err?.code === 'auth/id-token-expired' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
      audit.log({
        action: 'auth_token_verification_failed',
        resourceType: 'route',
        resourceId: req.path,
        outcome: 'denied',
        ipAddress: ip,
        metadata: { reason: code },
      });
      return res.status(401).json({
        success: false,
        code,
        message:
          code === 'TOKEN_EXPIRED'
            ? 'Your session has expired. Please sign in again.'
            : 'Invalid or revoked authentication token.',
      });
    }
  };

  const requireRole = (...allowedRoles: UserRole[]) => {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.authUser) {
        return res.status(401).json({
          success: false,
          code: 'AUTH_REQUIRED',
          message: 'Authentication required.',
        });
      }

      if (!allowedRoles.includes(req.authUser.role)) {
        audit.log({
          actorUid: req.authUser.uid,
          actorRole: req.authUser.role,
          action: 'rbac_access_denied',
          resourceType: 'route',
          resourceId: req.path,
          outcome: 'denied',
          ipAddress: req.ip || req.socket.remoteAddress || null,
          metadata: { requiredRoles: allowedRoles.join(',') },
        });
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'You do not have permission to access this resource.',
        });
      }

      if (allowedRoles.includes('pharmacist') && req.authUser.role === 'pharmacist' && !req.authUser.pharmacistLicenseVerified) {
        audit.log({
          actorUid: req.authUser.uid,
          actorRole: req.authUser.role,
          action: 'pharmacist_license_revoked_denied',
          resourceType: 'route',
          resourceId: req.path,
          outcome: 'denied',
          ipAddress: req.ip || req.socket.remoteAddress || null,
        });
        return res.status(403).json({
          success: false,
          code: 'PHARMACIST_LICENSE_NOT_VERIFIED',
          message: 'Your pharmacist license verification is not active or has been revoked.',
        });
      }

      next();
    };
  };

  return { requireAuth, requireRole };
}

export const defaultAuthMiddleware = createAuthMiddleware();
