import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import Database from 'better-sqlite3';

import { aiProvider, AIServiceError } from './providers/aiProvider.js';
import { prescriptionService } from './services/prescriptionService.js';
import { medicineService } from './services/medicineService.js';
import { translationService, isStructuredTranslationLocalized } from './services/translationService.js';
import { MedicationEducationService } from './services/medicationEducationService.js';
import { chatService } from './services/chatService.js';
import { normalizeSupportedChatLanguage, SUPPORTED_CHAT_LANG_CODES } from './services/chatLanguage.js';
import { db as defaultDb } from './db/database.js';
import { CryptoService, cryptoService as defaultCrypto } from './services/cryptoService.js';
import { UserService } from './services/userService.js';
import { AuditService } from './services/auditService.js';
import {
  PrescriptionRepository,
  PharmacistReviewDecision,
  RepositoryHttpError,
} from './services/prescriptionRepository.js';
import { UnderstandingCheckService } from './services/understandingCheckService.js';
import { createAuthMiddleware, isFirebaseAdminConfigured, getFirebaseAdminInitStatus, TokenVerifierFn } from './middleware/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CreateAppOptions {
  database?: Database.Database;
  crypto?: CryptoService;
  tokenVerifier?: TokenVerifierFn;
  serveClientDist?: boolean;
}

function createRateLimiter(maxRequests: number, windowMs: number, message: string) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'local';
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      return res.status(429).json({
        success: false,
        message,
      });
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

function hasValidFileSignature(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 4) return false;
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return true;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
}

const SENSITIVE_ERR_RE =
  /gemini|openrouter|groq|grok|x\.ai|xai_|gsk_|generativelanguage|api[\s_-]?key|quota|rate[\s_-]?limit|all ai providers|no ai provider|billing|sqlite|firebase-admin|econn|enotfound|etimedout|stack|http:\/\/|https:\/\/|\.env\b/i;

function sendSanitizedRouteError(
  res: Response,
  error: unknown,
  logLabel: string,
  fallbackMessage = "We're unable to process your request right now. Please try again in a moment."
) {
  const rawMsg = error instanceof Error ? error.message : String(error || 'Unknown error');
  const redactedForLog = rawMsg.replace(/(AIzaSy|sk-or-v1-|xai-|Bearer\s+)[A-Za-z0-9._-]+/gi, '[REDACTED]');
  console.error(`[${logLabel}] Error:`, redactedForLog);

  if (error instanceof RepositoryHttpError) {
    return res.status(error.status).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }

  if (error instanceof AIServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: "We're unable to process your request right now. Please try again in a moment.",
    });
  }

  const safeMsg =
    rawMsg && !SENSITIVE_ERR_RE.test(rawMsg) && rawMsg.length <= 180
      ? rawMsg
      : fallbackMessage;

  return res.status(503).json({
    success: false,
    code: 'SERVICE_UNAVAILABLE',
    message: safeMsg,
  });
}

export function createApp(options?: CreateAppOptions) {
  const database = options?.database || defaultDb;
  const crypto = options?.crypto || defaultCrypto;
  const userSvc = new UserService(database, crypto);
  const auditSvc = new AuditService(database);
  const rxRepo = new PrescriptionRepository(database, crypto);
  const ucSvc = new UnderstandingCheckService(database, crypto);
  const medEduSvc = new MedicationEducationService(database, crypto);
  const { requireAuth, requireRole } = createAuthMiddleware({
    tokenVerifier: options?.tokenVerifier,
    users: userSvc,
    audit: auditSvc,
  });

  const app = express();

  const defaultOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ];
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const vercelOrigins = [
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '',
  ].filter(Boolean);
  const trustedOrigins = new Set([
    ...(allowedOrigins.length > 0 ? allowedOrigins : defaultOrigins),
    ...vercelOrigins,
  ]);

  const generalApiLimiter = createRateLimiter(
    120,
    60 * 1000,
    'Too many API requests. Please wait a moment and try again.'
  );
  const aiRouteLimiter = createRateLimiter(
    20,
    60 * 1000,
    'AI processing rate limit exceeded. Please wait a minute before trying again.'
  );

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 25 * 1024 * 1024,
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      const allowedMime = [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'application/pdf',
      ];
      if (allowedMime.includes(file.mimetype) && /\.(jpe?g|png|webp|pdf)$/i.test(file.originalname)) {
        cb(null, true);
      } else if (allowedMime.includes(file.mimetype) && file.originalname === 'blob') {
        cb(null, true);
      } else {
        cb(new Error('Invalid file type. Supported formats: JPG, PNG, WEBP, and PDF.'));
      }
    },
  });

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(
    '/api',
    cors({
      origin: (origin, callback) => {
        if (!origin || trustedOrigins.has(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Origin not allowed by CORS policy: ${origin}`));
        }
      },
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '30mb' }));
  app.use(express.urlencoded({ extended: true, limit: '30mb' }));
  app.use('/api', generalApiLimiter);

  app.use((req, _res, next) => {
    console.log(`[API] ${req.method} ${req.path}`);
    next();
  });

  // ============================================================
  // PUBLIC HEALTH, LANGUAGES & EDUCATIONAL DEMO ROUTES
  // ============================================================

  app.get('/api/health', (_req: Request, res: Response) => {
    const status = aiProvider.getStatus();
    res.json({
      success: true,
      status: 'healthy',
      timestamp: new Date().toISOString(),
      aiProviders: {
        gemini: status.geminiConfigured,
        openrouter: status.openrouterConfigured,
        groq: status.groqConfigured,
        grok: status.grokConfigured,
        primaryGemini: status.primaryGemini,
        fallbackGrok: status.fallbackGrok,
      },
      auth: {
        firebaseAdminConfigured: isFirebaseAdminConfigured(),
        status: getFirebaseAdminInitStatus(),
      },
    });
  });

  app.post('/api/configure-keys', (_req: Request, res: Response) => {
    return res.status(403).json({
      success: false,
      code: 'ENDPOINT_DISABLED',
      message: 'Runtime API key modification over HTTP is disabled. Configure API keys securely on the server via .env.',
    });
  });

  app.get('/api/languages', (_req: Request, res: Response) => {
    res.json({
      success: true,
      data: translationService.getSupportedLanguages(),
    });
  });

  app.get('/api/medicines/common', (_req: Request, res: Response) => {
    res.json({
      success: true,
      data: medicineService.getCommonMedicines(),
    });
  });

  app.post('/api/medicine-search', aiRouteLimiter, async (req: Request, res: Response) => {
    try {
      const { name } = req.body || {};
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Medicine name is required.',
        });
      }
      if (name.trim().length > 120) {
        return res.status(400).json({
          success: false,
          message: 'Medicine query exceeds 120 characters.',
        });
      }
      const details = await medicineService.getMedicineInfo(name.trim());
      res.json({ success: true, data: details });
    } catch (error: any) {
      return sendSanitizedRouteError(
        res,
        error,
        'API /api/medicine-search',
        "We're unable to process your request right now. Please try again in a moment."
      );
    }
  });

  app.post('/api/manual-translate', aiRouteLimiter, async (req: Request, res: Response) => {
    try {
      const { text, targetLanguage, sourceLanguage } = req.body || {};
      if (typeof text !== 'string' || !text.trim() || typeof targetLanguage !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Non-empty text and targetLanguage are required.',
        });
      }
      if (text.length > 10000) {
        return res.status(400).json({
          success: false,
          message: 'Text exceeds maximum length of 10,000 characters.',
        });
      }
      const supportedCodes = new Set(translationService.getSupportedLanguages().map((l) => l.code));
      if (!supportedCodes.has(targetLanguage.trim())) {
        return res.status(400).json({
          success: false,
          message: 'Unsupported targetLanguage code.',
        });
      }
      const result = await translationService.translateManualText(
        text.trim(),
        targetLanguage.trim(),
        typeof sourceLanguage === 'string' ? sourceLanguage.trim() : undefined
      );
      res.json({
        success: true,
        data: {
          originalText: text.trim(),
          translatedText: result.translated,
          sourceLanguage,
          targetLanguage: result.language,
        },
      });
    } catch (error: any) {
      return sendSanitizedRouteError(
        res,
        error,
        'API /api/manual-translate',
        "We're unable to process your request right now. Please try again in a moment."
      );
    }
  });

  app.post('/api/chat', aiRouteLimiter, async (req: Request, res: Response) => {
    try {
      const { messages, newMessage, language, targetLanguage } = req.body || {};
      if (typeof newMessage !== 'string' || !newMessage.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Non-empty chat message is required.',
        });
      }
      if (newMessage.length > 2000) {
        return res.status(400).json({
          success: false,
          message: 'Chat message exceeds maximum length of 2,000 characters.',
        });
      }

      const rawLang = language !== undefined ? language : targetLanguage;
      let resolvedLang = normalizeSupportedChatLanguage('en')!;
      if (rawLang !== undefined && rawLang !== null && String(rawLang).trim() !== '') {
        const normalized = normalizeSupportedChatLanguage(rawLang);
        if (!normalized) {
          return res.status(400).json({
            success: false,
            code: 'UNSUPPORTED_LANGUAGE',
            message: `Unsupported language code. Supported codes: ${SUPPORTED_CHAT_LANG_CODES.join(', ')}.`,
          });
        }
        resolvedLang = normalized;
      }

      const safeMessages = Array.isArray(messages)
        ? messages
            .filter((m: any) => m && typeof m.content === 'string' && ['user', 'assistant', 'system'].includes(m.role))
            .slice(-10)
            .map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }))
        : [];
      const response = await chatService.handleChat(safeMessages, newMessage, resolvedLang);
      res.json({ success: true, data: response });
    } catch (error: any) {
      return sendSanitizedRouteError(
        res,
        error,
        'API /api/chat',
        "We're unable to process your request right now. Please try again in a moment."
      );
    }
  });

  app.post('/api/translate', aiRouteLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { content, targetLanguage, sourceLanguage, prescriptionId } = req.body || {};
      if (!content || (typeof content !== 'object' && typeof content !== 'string') || typeof targetLanguage !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Valid content and targetLanguage are required.',
        });
      }
      const supportedCodes = new Set(translationService.getSupportedLanguages().map((l) => l.code));
      if (!supportedCodes.has(targetLanguage.trim())) {
        return res.status(400).json({
          success: false,
          message: 'Unsupported targetLanguage code.',
        });
      }
      const serializedSize = typeof content === 'string' ? content.length : JSON.stringify(content).length;
      if (serializedSize > 50000) {
        return res.status(413).json({
          success: false,
          message: 'Translation payload exceeds maximum allowed size.',
        });
      }

      // If tying translation to a stored prescriptionId, enforce authentication + RBAC ownership
      if (typeof prescriptionId === 'string' && prescriptionId.trim()) {
        return requireAuth(req, res, async () => {
          try {
            const rxId = prescriptionId.trim();
            const langCode = targetLanguage.trim();
            const access = rxRepo.getByIdForActor(rxId, req.authUser!.uid, req.authUser!.role);
            if (access.forbidden) {
              auditSvc.log({
                actorUid: req.authUser!.uid,
                actorRole: req.authUser!.role,
                action: 'prescription_translate_denied',
                resourceType: 'prescription',
                resourceId: rxId,
                outcome: 'denied',
                ipAddress: req.ip || null,
              });
              return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Access denied.' });
            }
            if (!access.record) {
              return res.status(404).json({ success: false, message: 'Prescription not found.' });
            }

            const record = access.record;
            const hadStale = record.staleTranslationLanguages.includes(langCode);

            // Serve fresh cached translation if it matches current reviewedVersion, verificationStatus & isn't a corrupt untranslated English clone
            if (langCode !== 'en') {
              const cached = rxRepo.getFreshTranslation(
                rxId,
                langCode,
                record.reviewedVersion,
                record.verificationStatus
              );
              const isUntranslatedClone =
                cached &&
                !isStructuredTranslationLocalized(cached, langCode) &&
                String(cached?.generalInstructions || '') === String(record.analysis?.generalInstructions || '') &&
                JSON.stringify(cached?.medicineAnalysis || cached?.medicines || []) ===
                  JSON.stringify(record.analysis?.medicineAnalysis || record.analysis?.medicines || []);

              if (cached && !isUntranslatedClone) {
                const langObj =
                  translationService.getSupportedLanguages().find((l) => l.code === langCode) || {
                    code: langCode,
                    name: langCode,
                    nativeName: langCode,
                  };
                return res.json({
                  success: true,
                  data: cached,
                  language: langObj,
                  cached: true,
                  regenerated: false,
                  reviewStatus: record.verificationStatus,
                  sourceVersion: record.reviewedVersion,
                });
              }
            }

            // Translate strictly from authoritative DB record (reviewed if available, else AI extraction)
            const sourceContent = record.analysis;
            const result = await translationService.translate(
              sourceContent,
              langCode,
              typeof sourceLanguage === 'string' ? sourceLanguage.trim() : undefined
            );
            const stampedTranslated =
              result.translated && typeof result.translated === 'object'
                ? { ...result.translated, verificationStatus: record.verificationStatus }
                : result.translated;

            rxRepo.saveTranslation(rxId, req.authUser!.uid, req.authUser!.role, langCode, stampedTranslated, {
              sourceVersion: record.reviewedVersion,
              reviewStatus: record.verificationStatus,
            });
            auditSvc.log({
              actorUid: req.authUser!.uid,
              actorRole: req.authUser!.role,
              action: hadStale ? 'prescription_translation_regenerated' : 'prescription_translated',
              resourceType: 'prescription',
              resourceId: rxId,
              outcome: 'success',
              ipAddress: req.ip || null,
              metadata: {
                targetLanguage: langCode,
                reviewedVersion: record.reviewedVersion,
                verificationStatus: record.verificationStatus,
              },
            });
            return res.json({
              success: true,
              data: stampedTranslated,
              language: result.language,
              cached: false,
              regenerated: hadStale,
              reviewStatus: record.verificationStatus,
              sourceVersion: record.reviewedVersion,
            });
          } catch (innerErr: any) {
            if (res.headersSent) return next(innerErr);
            return sendSanitizedRouteError(
              res,
              innerErr,
              'API /api/translate (rx)',
              "We're unable to process your request right now. Please try again in a moment."
            );
          }
        });
      }

      const result = await translationService.translate(
        content,
        targetLanguage.trim(),
        typeof sourceLanguage === 'string' ? sourceLanguage.trim() : undefined
      );
      res.json({ success: true, data: result.translated, language: result.language });
    } catch (error: any) {
      if (res.headersSent) return next(error);
      return sendSanitizedRouteError(
        res,
        error,
        'API /api/translate',
        "We're unable to process your request right now. Please try again in a moment."
      );
    }
  });

  // ============================================================
  // AUTHENTICATED USER PROFILE & RBAC ROUTES
  // ============================================================

  app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
    const user = req.authUser!;
    res.json({
      success: true,
      data: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        emailVerified: user.emailVerified,
        pharmacistLicenseVerified: user.pharmacistLicenseVerified,
      },
    });
  });

  app.post('/api/auth/profile', requireAuth, (req: Request, res: Response) => {
    const { displayName, role, uid, pharmacistLicenseVerified } = req.body || {};

    // Explicitly block self-service role escalation or identity spoofing
    if (role !== undefined || uid !== undefined || pharmacistLicenseVerified !== undefined) {
      auditSvc.log({
        actorUid: req.authUser!.uid,
        actorRole: req.authUser!.role,
        action: 'privilege_escalation_attempt',
        resourceType: 'user',
        resourceId: req.authUser!.uid,
        outcome: 'denied',
        ipAddress: req.ip || null,
      });
      return res.status(403).json({
        success: false,
        code: 'ROLE_MODIFICATION_FORBIDDEN',
        message: 'Self-service role or identity modification is forbidden. Pharmacist roles require verified administrative assignment.',
      });
    }

    if (typeof displayName !== 'string' || !displayName.trim()) {
      return res.status(400).json({
        success: false,
        message: 'A valid displayName is required.',
      });
    }

    const updated = userSvc.updateDisplayName(req.authUser!.uid, displayName);
    auditSvc.log({
      actorUid: req.authUser!.uid,
      actorRole: req.authUser!.role,
      action: 'profile_updated',
      resourceType: 'user',
      resourceId: req.authUser!.uid,
      outcome: 'success',
      ipAddress: req.ip || null,
    });

    res.json({
      success: true,
      data: updated,
    });
  });

  // ============================================================
  // PROTECTED PRESCRIPTION UPLOAD & HISTORY ROUTES (RBAC + SQLITE)
  // ============================================================

  app.post(
    '/api/analyze',
    requireAuth,
    aiRouteLimiter,
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: any) => {
        if (err) {
          const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
          return res.status(status).json({
            success: false,
            message: err.code === 'LIMIT_FILE_SIZE'
              ? 'Uploaded file exceeds the 25MB size limit.'
              : (err.message || 'Invalid file upload.'),
          });
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        let fileBuffer: Buffer | null = null;
        let mimetype = '';
        let originalname = 'prescription';

        if (req.file) {
          fileBuffer = req.file.buffer;
          mimetype = req.file.mimetype;
          originalname = req.file.originalname;
        } else if (typeof req.body?.imageBase64 === 'string' && req.body.imageBase64.trim().length > 0) {
          if (req.body.imageBase64.length > 35 * 1024 * 1024) {
            return res.status(413).json({
              success: false,
              message: 'Captured image payload is too large.',
            });
          }
          const matches = req.body.imageBase64.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
          if (matches && matches.length === 3) {
            mimetype = matches[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : matches[1].toLowerCase();
            fileBuffer = Buffer.from(matches[2], 'base64');
            originalname = 'camera_capture.jpg';
          } else {
            return res.status(400).json({
              success: false,
              message: 'Invalid base64 image payload. Expected JPG, PNG, or WEBP data URL.',
            });
          }
        }

        if (!fileBuffer || fileBuffer.length === 0) {
          return res.status(400).json({
            success: false,
            message: 'No prescription file or image was provided.',
          });
        }

        if (!hasValidFileSignature(fileBuffer)) {
          return res.status(400).json({
            success: false,
            message: 'File content signature does not match a valid JPG, PNG, WEBP, or PDF file.',
          });
        }

        // Never trust client-supplied userId; always derive from verified token
        const ownerUid = req.authUser!.uid;

        const result = await prescriptionService.processPrescription({
          buffer: fileBuffer,
          mimetype,
          originalName: originalname,
          ownerUid,
          repository: rxRepo,
        });

        auditSvc.log({
          actorUid: ownerUid,
          actorRole: req.authUser!.role,
          action: 'prescription_uploaded_and_analyzed',
          resourceType: 'prescription',
          resourceId: result.record.id,
          outcome: 'success',
          ipAddress: req.ip || null,
          metadata: {
            ocrConfidence: result.analysis.ocrConfidence,
            verificationStatus: 'pending_verification',
          },
        });

        res.json({
          success: true,
          data: result.analysis,
          historyId: result.record.id,
          verificationStatus: result.record.verificationStatus,
          record: result.record,
        });
      } catch (error: any) {
        auditSvc.log({
          actorUid: req.authUser?.uid || null,
          actorRole: req.authUser?.role || null,
          action: 'prescription_analyze_failed',
          resourceType: 'prescription',
          outcome: 'error',
          ipAddress: req.ip || null,
        });
        return sendSanitizedRouteError(
          res,
          error,
          'API /api/analyze',
          "We're unable to process your request right now. Please try again in a moment."
        );
      }
    }
  );

  app.get('/api/history', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    // Ignore any client query ?userId= parameter; always scope by verified token & role
    const records =
      actor.role === 'pharmacist'
        ? rxRepo.listAssignedForPharmacist(actor.uid)
        : rxRepo.listForPatient(actor.uid);

    auditSvc.log({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'history_listed',
      resourceType: 'prescription',
      outcome: 'success',
      ipAddress: req.ip || null,
      metadata: { count: records.length },
    });

    res.json({
      success: true,
      data: records,
    });
  });

  app.get('/api/history/:id', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    const result = rxRepo.getByIdForActor(req.params.id, actor.uid, actor.role);

    if (result.forbidden) {
      auditSvc.log({
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'history_read_denied',
        resourceType: 'prescription',
        resourceId: req.params.id,
        outcome: 'denied',
        ipAddress: req.ip || null,
      });
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'You are not authorized to access this prescription record.',
      });
    }

    if (!result.record) {
      return res.status(404).json({
        success: false,
        message: 'Prescription record not found.',
      });
    }

    auditSvc.log({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'history_read',
      resourceType: 'prescription',
      resourceId: result.record.id,
      outcome: 'success',
      ipAddress: req.ip || null,
    });

    res.json({
      success: true,
      data: result.record,
    });
  });

  app.delete('/api/history/:id', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    const outcome = rxRepo.deleteByOwner(req.params.id, actor.uid, actor.role);

    if (outcome.notFound) {
      return res.status(404).json({
        success: false,
        message: 'Prescription record not found.',
      });
    }

    if (outcome.forbidden || !outcome.deleted) {
      auditSvc.log({
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'history_delete_denied',
        resourceType: 'prescription',
        resourceId: req.params.id,
        outcome: 'denied',
        ipAddress: req.ip || null,
      });
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Only the owning patient can delete their prescription record.',
      });
    }

    auditSvc.log({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'history_deleted',
      resourceType: 'prescription',
      resourceId: req.params.id,
      outcome: 'success',
      ipAddress: req.ip || null,
    });

    res.json({
      success: true,
      message: 'Prescription record deleted successfully.',
    });
  });

  // ============================================================
  // PHARMACIST ASSIGNMENT, VERIFICATION & CORRECTION ROUTES (PHASE 4)
  // ============================================================

  // Authenticated list of license-verified pharmacists (uid + displayName only)
  app.get('/api/pharmacists', requireAuth, (_req: Request, res: Response) => {
    const pharmacists = rxRepo.listVerifiedPharmacists();
    res.json({
      success: true,
      data: pharmacists,
    });
  });

  // Authorized server-side prescription assignment (owning patient or assigned pharmacist)
  app.post('/api/prescriptions/:id/assign', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    const prescriptionId = req.params.id;
    const { pharmacistUid } = req.body || {};

    try {
      const updated = rxRepo.assignPrescriptionByActor({
        prescriptionId,
        actorUid: actor.uid,
        actorRole: actor.role,
        targetPharmacistUid: typeof pharmacistUid === 'string' ? pharmacistUid : undefined,
      });

      auditSvc.log({
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'prescription_assigned',
        resourceType: 'prescription',
        resourceId: prescriptionId,
        outcome: 'success',
        ipAddress: req.ip || null,
        metadata: {
          assignedPharmacistUid: updated.assignedPharmacistUid || '',
        },
      });

      return res.json({
        success: true,
        data: updated,
      });
    } catch (err: any) {
      if (err instanceof RepositoryHttpError) {
        if (err.status === 403) {
          auditSvc.log({
            actorUid: actor.uid,
            actorRole: actor.role,
            action: 'prescription_assign_denied',
            resourceType: 'prescription',
            resourceId: prescriptionId,
            outcome: 'denied',
            ipAddress: req.ip || null,
          });
        }
        return res.status(err.status).json({
          success: false,
          code: err.code,
          message: err.message,
        });
      }
      console.error('[API /api/prescriptions/:id/assign] Error:', err);
      return res.status(500).json({
        success: false,
        message: 'Could not assign prescription for pharmacist review.',
      });
    }
  });

  // Protected encrypted original document endpoint (owning patient or assigned pharmacist)
  app.get('/api/prescriptions/:id/document', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    const prescriptionId = req.params.id;
    const docResult = rxRepo.getDocumentForActor(prescriptionId, actor.uid, actor.role);

    if (docResult.forbidden) {
      auditSvc.log({
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'prescription_document_denied',
        resourceType: 'prescription',
        resourceId: prescriptionId,
        outcome: 'denied',
        ipAddress: req.ip || null,
      });
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'You are not authorized to view this prescription document.',
      });
    }

    if (docResult.notFound || !docResult.document) {
      return res.status(404).json({
        success: false,
        message: 'Original uploaded document is not stored for this record.',
      });
    }

    auditSvc.log({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'prescription_document_viewed',
      resourceType: 'prescription',
      resourceId: prescriptionId,
      outcome: 'success',
      ipAddress: req.ip || null,
    });

    res.setHeader('Content-Type', docResult.document.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline');
    return res.send(docResult.document.buffer);
  });

  // Owning patient re-upload of source document for legacy records before pharmacist approval
  app.post(
    '/api/prescriptions/:id/document',
    requireAuth,
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: any) => {
        if (err) {
          const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
          return res.status(status).json({
            success: false,
            message: err.code === 'LIMIT_FILE_SIZE'
              ? 'Uploaded file exceeds the 25MB size limit.'
              : (err.message || 'Invalid file upload.'),
          });
        }
        next();
      });
    },
    (req: Request, res: Response) => {
      const actor = req.authUser!;
      const prescriptionId = req.params.id;
      let fileBuffer: Buffer | null = null;
      let mimetype = '';
      let originalname = 'prescription';

      if (req.file) {
        fileBuffer = req.file.buffer;
        mimetype = req.file.mimetype;
        originalname = req.file.originalname;
      } else if (typeof req.body?.imageBase64 === 'string' && req.body.imageBase64.trim()) {
        const matches = req.body.imageBase64.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
        if (matches && matches.length === 3) {
          mimetype = matches[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : matches[1].toLowerCase();
          fileBuffer = Buffer.from(matches[2], 'base64');
          originalname = 'reupload_prescription.jpg';
        }
      }

      if (!fileBuffer || fileBuffer.length === 0 || !hasValidFileSignature(fileBuffer)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_DOCUMENT',
          message: 'Please provide a valid JPG, PNG, WEBP, or PDF prescription document.',
        });
      }

      try {
        const updated = rxRepo.uploadSourceDocumentByOwner({
          prescriptionId,
          actorUid: actor.uid,
          actorRole: actor.role,
          buffer: fileBuffer,
          mimeType: mimetype,
          fileName: originalname,
        });

        auditSvc.log({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'prescription_document_reuploaded',
          resourceType: 'prescription',
          resourceId: prescriptionId,
          outcome: 'success',
          ipAddress: req.ip || null,
        });

        return res.json({
          success: true,
          data: updated,
        });
      } catch (err: any) {
        if (err instanceof RepositoryHttpError) {
          return res.status(err.status).json({
            success: false,
            code: err.code,
            message: err.message,
          });
        }
        console.error('[API POST /api/prescriptions/:id/document] Error:', err);
        return res.status(500).json({
          success: false,
          message: 'Could not store re-uploaded prescription document.',
        });
      }
    }
  );

  // Prescription audit & correction timeline (owning patient or assigned pharmacist)
  app.get('/api/prescriptions/:id/audit', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    const access = rxRepo.getByIdForActor(req.params.id, actor.uid, actor.role);
    if (access.forbidden) {
      auditSvc.log({
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'prescription_audit_denied',
        resourceType: 'prescription',
        resourceId: req.params.id,
        outcome: 'denied',
        ipAddress: req.ip || null,
      });
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'You are not authorized to access this prescription audit trail.',
      });
    }
    if (!access.record) {
      return res.status(404).json({
        success: false,
        message: 'Prescription record not found.',
      });
    }

    return res.json({
      success: true,
      data: {
        verificationStatus: access.record.verificationStatus,
        reviewedVersion: access.record.reviewedVersion,
        corrections: access.record.corrections,
        verificationHistory: access.record.verificationHistory,
        cachedTranslations: access.record.cachedTranslations,
      },
    });
  });

  // Regenerate invalidated/outdated translations after pharmacist corrections
  app.post('/api/prescriptions/:id/translations/regenerate', requireAuth, aiRouteLimiter, async (req: Request, res: Response) => {
    const actor = req.authUser!;
    const rxId = req.params.id;
    const access = rxRepo.getByIdForActor(rxId, actor.uid, actor.role);

    if (access.forbidden) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Access denied.',
      });
    }
    if (!access.record) {
      return res.status(404).json({
        success: false,
        message: 'Prescription record not found.',
      });
    }

    const record = access.record;
    const supportedCodes = new Set(translationService.getSupportedLanguages().map((l) => l.code));
    const requestedLangs = Array.isArray(req.body?.languages)
      ? req.body.languages.filter((c: unknown): c is string => typeof c === 'string' && supportedCodes.has(c) && c !== 'en')
      : record.staleTranslationLanguages.filter((c) => c !== 'en' && supportedCodes.has(c));

    const regeneratedLanguages: string[] = [];
    const failedLanguages: string[] = [];

    for (const langCode of requestedLangs) {
      try {
        const result = await translationService.translate(record.analysis, langCode, 'en');
        const stamped =
          result.translated && typeof result.translated === 'object'
            ? { ...result.translated, verificationStatus: record.verificationStatus }
            : result.translated;
        rxRepo.saveTranslation(rxId, actor.uid, actor.role, langCode, stamped, {
          sourceVersion: record.reviewedVersion,
          reviewStatus: record.verificationStatus,
        });
        regeneratedLanguages.push(langCode);
      } catch {
        failedLanguages.push(langCode);
      }
    }

    auditSvc.log({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'prescription_translations_regenerated',
      resourceType: 'prescription',
      resourceId: rxId,
      outcome: regeneratedLanguages.length > 0 || requestedLangs.length === 0 ? 'success' : 'error',
      ipAddress: req.ip || null,
      metadata: {
        regeneratedCount: regeneratedLanguages.length,
        failedCount: failedLanguages.length,
      },
    });

    const refreshed = rxRepo.getByIdForActor(rxId, actor.uid, actor.role);
    return res.json({
      success: true,
      data: {
        record: refreshed.record,
        regeneratedLanguages,
        failedLanguages,
      },
    });
  });

  // Read already-cached fresh verified translations (no AI calls; used for secure offline vault snapshot)
  app.get('/api/prescriptions/:id/translations/cached', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    const rxId = req.params.id;
    const result = rxRepo.getFreshVerifiedTranslationsMap(rxId, actor.uid, actor.role);
    if (result.forbidden) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Access denied.',
      });
    }
    if (!result.translations) {
      return res.status(409).json({
        success: false,
        code: 'PRESCRIPTION_NOT_VERIFIED',
        message: 'Only pharmacist-verified prescriptions can be exported for offline access.',
      });
    }

    auditSvc.log({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'prescription_cached_translations_read',
      resourceType: 'prescription',
      resourceId: rxId,
      outcome: 'success',
      ipAddress: req.ip || null,
      metadata: { languageCount: Object.keys(result.translations).length },
    });

    return res.json({
      success: true,
      data: result.translations,
    });
  });

  app.get('/api/pharmacist/assigned', requireAuth, requireRole('pharmacist'), (req: Request, res: Response) => {
    const actor = req.authUser!;
    const assigned = rxRepo.listAssignedForPharmacist(actor.uid);
    const pendingCount = assigned.filter((r) => r.verificationStatus === 'pending_verification').length;
    const clarificationCount = assigned.filter((r) => r.verificationStatus === 'needs_clarification').length;
    const verifiedCount = assigned.filter((r) => r.verificationStatus === 'verified').length;
    const rejectedCount = assigned.filter((r) => r.verificationStatus === 'rejected').length;

    auditSvc.log({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'pharmacist_queue_viewed',
      resourceType: 'prescription',
      outcome: 'success',
      ipAddress: req.ip || null,
      metadata: { assignedCount: assigned.length },
    });

    res.json({
      success: true,
      data: {
        assignedPrescriptions: assigned,
        summary: {
          totalAssigned: assigned.length,
          pendingCount,
          clarificationCount,
          verifiedCount,
          rejectedCount,
        },
      },
    });
  });

  // Pharmacist Verification, Transcription Correction, Clarification & Rejection
  app.post(
    '/api/pharmacist/prescriptions/:id/review',
    requireAuth,
    requireRole('pharmacist'),
    async (req: Request, res: Response) => {
      const actor = req.authUser!;
      const prescriptionId = req.params.id;
      const body = req.body || {};

      // Enforce scope boundary: forbid independent prescribing, substitutions or diagnosis edits
      if (
        body.diagnosis !== undefined ||
        body.prescribeNewMedication !== undefined ||
        body.substituteMedication !== undefined ||
        body.role !== undefined
      ) {
        auditSvc.log({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'pharmacist_out_of_scope_rejected',
          resourceType: 'prescription',
          resourceId: prescriptionId,
          outcome: 'denied',
          ipAddress: req.ip || null,
        });
        return res.status(400).json({
          success: false,
          code: 'SCOPE_VIOLATION',
          message:
            'Independent prescribing, medication substitutions, and disease diagnosis are out of scope. Only transcription corrections aligned with the original prescription are permitted.',
        });
      }

      const allowedDecisions = new Set<PharmacistReviewDecision>([
        'save_corrections',
        'approve',
        'reject',
        'needs_clarification',
      ]);
      if (!allowedDecisions.has(body.decision)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_DECISION',
          message: 'Invalid review decision. Allowed values: save_corrections, approve, reject, needs_clarification.',
        });
      }

      if (body.corrections?.medicines && (!Array.isArray(body.corrections.medicines) || body.corrections.medicines.length > 50)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_CORRECTIONS',
          message: 'Medicines corrections must be an array of at most 50 entries.',
        });
      }

      try {
        const result = rxRepo.submitPharmacistReview({
          prescriptionId,
          pharmacistUid: actor.uid,
          pharmacistName: actor.displayName || 'Pharmacist',
          decision: body.decision,
          notes: typeof body.notes === 'string' ? body.notes : undefined,
          corrections: body.corrections,
          expectedVersion:
            typeof body.expectedVersion === 'number' ? body.expectedVersion : undefined,
        });

        auditSvc.log({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: `pharmacist_review_${body.decision}`,
          resourceType: 'prescription',
          resourceId: prescriptionId,
          outcome: 'success',
          ipAddress: req.ip || null,
          metadata: {
            newStatus: result.record.verificationStatus,
            correctionsRecorded: result.correctionsRecorded,
            invalidatedTranslations: result.invalidatedLanguages.length,
            reviewedVersion: result.record.reviewedVersion,
          },
        });

        const enrichedReviewed = await medEduSvc.enrichPrescriptionAnalysis(
          {
            ...result.record.analysis,
            ocrConfidence: result.record.verificationStatus === 'verified' ? 100 : result.record.analysis.ocrConfidence,
          },
          { languageCode: 'en' }
        );
        const finalRecord =
          rxRepo.refreshReviewedEducation(prescriptionId, enrichedReviewed) || result.record;

        return res.json({
          success: true,
          data: finalRecord,
          correctionsRecorded: result.correctionsRecorded,
          invalidatedLanguages: result.invalidatedLanguages,
        });
      } catch (err: any) {
        if (err instanceof RepositoryHttpError) {
          auditSvc.log({
            actorUid: actor.uid,
            actorRole: actor.role,
            action: `pharmacist_review_${err.code.toLowerCase()}`,
            resourceType: 'prescription',
            resourceId: prescriptionId,
            outcome: err.status >= 400 && err.status < 500 ? 'denied' : 'error',
            ipAddress: req.ip || null,
          });
          return res.status(err.status).json({
            success: false,
            code: err.code,
            message: err.message,
          });
        }
        console.error('[API /api/pharmacist/prescriptions/:id/review] Error:', err);
        return res.status(500).json({
          success: false,
          message: 'Failed to record pharmacist verification review.',
        });
      }
    }
  );

  // ============================================================
  // PATIENT UNDERSTANDING CHECK ROUTES (PHASE 5)
  // ============================================================

  app.post(
    '/api/prescriptions/:id/understanding-check/generate',
    requireAuth,
    aiRouteLimiter,
    async (req: Request, res: Response) => {
      const actor = req.authUser!;
      const prescriptionId = req.params.id;
      const body = req.body || {};

      const supportedCodes = new Set(translationService.getSupportedLanguages().map((l) => l.code));
      const langCode =
        typeof body.languageCode === 'string' && supportedCodes.has(body.languageCode.trim())
          ? body.languageCode.trim()
          : 'en';

      try {
        const quiz = await ucSvc.getOrCreateQuiz({
          prescriptionId,
          actorUid: actor.uid,
          actorRole: actor.role,
          languageCode: langCode,
          forceRegenerate: Boolean(body.forceRegenerate),
        });

        auditSvc.log({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'understanding_check_generated',
          resourceType: 'prescription',
          resourceId: prescriptionId,
          outcome: 'success',
          ipAddress: req.ip || null,
          metadata: {
            languageCode: langCode,
            sourceVersion: quiz.sourceVersion,
            generationMode: quiz.generationMode,
            questionCount: quiz.questions.length,
          },
        });

        return res.json({
          success: true,
          data: quiz,
        });
      } catch (err: any) {
        if (err instanceof RepositoryHttpError) {
          auditSvc.log({
            actorUid: actor.uid,
            actorRole: actor.role,
            action: `understanding_check_${err.code.toLowerCase()}`,
            resourceType: 'prescription',
            resourceId: prescriptionId,
            outcome: err.status >= 400 && err.status < 500 ? 'denied' : 'error',
            ipAddress: req.ip || null,
          });
          return res.status(err.status).json({
            success: false,
            code: err.code,
            message: err.message,
          });
        }
        console.error('[API /understanding-check/generate] Error:', err?.message || err);
        return res.status(500).json({
          success: false,
          message: 'Could not generate understanding check.',
        });
      }
    }
  );

  app.post('/api/prescriptions/:id/understanding-check/submit', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    const prescriptionId = req.params.id;
    const body = req.body || {};

    if (typeof body.quizId !== 'string' || !body.quizId.trim()) {
      return res.status(400).json({
        success: false,
        code: 'QUIZ_ID_REQUIRED',
        message: 'A valid quizId is required.',
      });
    }

    try {
      const summary = ucSvc.submitAttempt({
        prescriptionId,
        actorUid: actor.uid,
        actorRole: actor.role,
        quizId: body.quizId.trim(),
        answers: body.answers,
      });

      auditSvc.log({
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'understanding_check_submitted',
        resourceType: 'prescription',
        resourceId: prescriptionId,
        outcome: 'success',
        ipAddress: req.ip || null,
        metadata: {
          sourceVersion: summary.sourceVersion,
          correctCount: summary.correctCount,
          totalQuestions: summary.totalQuestions,
          dontKnowCount: summary.dontKnowCount,
        },
      });

      return res.json({
        success: true,
        data: summary,
      });
    } catch (err: any) {
      if (err instanceof RepositoryHttpError) {
        auditSvc.log({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: `understanding_check_submit_${err.code.toLowerCase()}`,
          resourceType: 'prescription',
          resourceId: prescriptionId,
          outcome: err.status >= 400 && err.status < 500 ? 'denied' : 'error',
          ipAddress: req.ip || null,
        });
        return res.status(err.status).json({
          success: false,
          code: err.code,
          message: err.message,
        });
      }
      console.error('[API /understanding-check/submit] Error:', err?.message || err);
      return res.status(500).json({
        success: false,
        message: 'Failed to submit understanding check.',
      });
    }
  });

  app.get('/api/prescriptions/:id/understanding-check/history', requireAuth, (req: Request, res: Response) => {
    const actor = req.authUser!;
    const prescriptionId = req.params.id;
    try {
      const attempts = ucSvc.listAttemptsForPatient(prescriptionId, actor.uid, actor.role);
      auditSvc.log({
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'understanding_check_history_viewed',
        resourceType: 'prescription',
        resourceId: prescriptionId,
        outcome: 'success',
        ipAddress: req.ip || null,
        metadata: { attemptsCount: attempts.length },
      });
      return res.json({
        success: true,
        data: attempts,
      });
    } catch (err: any) {
      if (err instanceof RepositoryHttpError) {
        return res.status(err.status).json({
          success: false,
          code: err.code,
          message: err.message,
        });
      }
      console.error('[API /understanding-check/history] Error:', err?.message || err);
      return res.status(500).json({
        success: false,
        message: 'Could not load understanding check history.',
      });
    }
  });

  // ============================================================
  // PRODUCTION CLIENT SERVING
  // ============================================================
  if (options?.serveClientDist !== false) {
    const clientDistPath = fs.existsSync(path.resolve(process.cwd(), 'dist/client'))
      ? path.resolve(process.cwd(), 'dist/client')
      : path.resolve(__dirname, '../client');

    if (fs.existsSync(clientDistPath)) {
      console.log(`[Server] Serving production frontend build from: ${clientDistPath}`);
      app.use(
        express.static(clientDistPath, {
          setHeaders: (res, filePath) => {
            const base = path.basename(filePath);
            if (base === 'sw.js' || base === 'index.html' || base === 'manifest.webmanifest') {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        })
      );
      app.get('*', (req: Request, res: Response, next: NextFunction) => {
        if (req.path.startsWith('/api')) return next();
        // Never fall back to index.html for missing static assets (prevents CSS/JS MIME poisoning)
        if (
          req.path.startsWith('/assets/') ||
          req.path.startsWith('/icons/') ||
          /\.(?:css|js|mjs|map|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|json|webmanifest)$/i.test(req.path)
        ) {
          return res.status(404).type('text/plain').send('Static asset not found');
        }
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(path.join(clientDistPath, 'index.html'));
      });
    }
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const rawMsg = err?.message || 'Internal server error';
    console.error('[Server Unhandled Error]:', rawMsg.replace(/(AIzaSy|sk-or-v1-|xai-|Bearer\s+)[A-Za-z0-9._-]+/gi, '[REDACTED]'));
    if (typeof rawMsg === 'string' && rawMsg.includes('CORS policy')) {
      return res.status(403).json({
        success: false,
        code: 'ORIGIN_BLOCKED',
        message: 'Request blocked by security origin policy.',
      });
    }
    res.status(503).json({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
      message: "We're unable to process your request right now. Please try again in a moment.",
    });
  });

  return app;
}
