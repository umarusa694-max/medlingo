import { TranslationKeys } from '../translations';

export type ErrorClassificationKind =
  | 'offline'
  | 'service'
  | 'non_medical'
  | 'ambiguous_medical'
  | 'validation';

export interface UserFacingError {
  kind: ErrorClassificationKind;
  titleKey: TranslationKeys;
  messageKey: TranslationKeys;
  safeDetail?: string;
}

export class ApiRequestError extends Error {
  public readonly kind: 'network' | 'service' | 'auth' | 'validation';
  public readonly code?: string;
  public readonly status?: number;

  constructor(
    message: string,
    options?: {
      kind?: 'network' | 'service' | 'auth' | 'validation';
      code?: string;
      status?: number;
    }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.kind = options?.kind || 'service';
    this.code = options?.code;
    this.status = options?.status;
  }
}

const SENSITIVE_OR_TECHNICAL_PATTERN =
  /gemini|openrouter|groq|grok|x\.ai|xai_|gsk_|generativelanguage|api[\s_-]?key|quota|rate[\s_-]?limit|all ai providers|no ai provider|billing|credit|sqlite|firebase-admin|traceback|stack|econn|enotfound|etimedout|err_internet|failed to fetch|networkerror|http:\/\/|https:\/\/|\/api\/|\.env\b/i;

const NETWORK_ERROR_PATTERN =
  /failed to fetch|networkerror|network request failed|auth\/network-request-failed|internet disconnected|load failed|the internet connection appears to be offline|timeout|aborted|no_internet/i;

export function isSensitiveOrTechnicalMessage(message: string): boolean {
  if (!message) return false;
  return SENSITIVE_OR_TECHNICAL_PATTERN.test(message);
}

/**
 * Redacts potential credentials or URLs before writing diagnostic logs to developer console.
 */
export function sanitizeErrorForLog(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown error';
  return raw
    .replace(/(AIzaSy|sk-or-v1-|xai-|gsk_|Bearer\s+)[A-Za-z0-9._-]+/gi, '[REDACTED]')
    .slice(0, 240);
}

/**
 * Synchronous classification when connectivity state is already known.
 */
export function classifyUserFacingError(
  err: unknown,
  isOffline: boolean
): UserFacingError {
  if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      kind: 'offline',
      titleKey: 'errorNoInternetTitle',
      messageKey: 'errorNoInternetMessage',
    };
  }

  const errCode =
    err instanceof ApiRequestError
      ? err.code
      : typeof (err as any)?.code === 'string'
        ? (err as any).code
        : '';
  const errStatus =
    err instanceof ApiRequestError
      ? err.status
      : typeof (err as any)?.status === 'number'
        ? (err as any).status
        : undefined;
  const rawMsg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if (
    err instanceof ApiRequestError &&
    err.kind === 'network'
  ) {
    return {
      kind: 'offline',
      titleKey: 'errorNoInternetTitle',
      messageKey: 'errorNoInternetMessage',
    };
  }

  if (
    errCode === 'NO_INTERNET' ||
    errCode === 'auth/network-request-failed' ||
    NETWORK_ERROR_PATTERN.test(rawMsg)
  ) {
    return {
      kind: 'offline',
      titleKey: 'errorNoInternetTitle',
      messageKey: 'errorNoInternetMessage',
    };
  }

  if (
    (err instanceof ApiRequestError && err.kind === 'service') ||
    errCode === 'AI_SERVICE_UNAVAILABLE' ||
    errCode === 'SERVICE_UNAVAILABLE' ||
    (errStatus !== undefined && errStatus >= 500) ||
    isSensitiveOrTechnicalMessage(rawMsg) ||
    !rawMsg.trim()
  ) {
    return {
      kind: 'service',
      titleKey: 'errorServiceUnavailableTitle',
      messageKey: 'errorServiceUnavailableMessage',
    };
  }

  if (errCode === 'NON_MEDICAL_CONTENT') {
    return {
      kind: 'non_medical',
      titleKey: 'errorNonMedicalTitle',
      messageKey: 'errorNonMedicalMessage',
    };
  }

  if (errCode === 'HEALTHCARE_CONTEXT_REQUIRED') {
    return {
      kind: 'ambiguous_medical',
      titleKey: 'errorAmbiguousMedicalTitle',
      messageKey: 'errorAmbiguousMedicalMessage',
    };
  }

  // Safe non-technical validation / domain message (e.g. file format, invalid prescription state)
  return {
    kind: 'validation',
    titleKey: 'errorActionRequiredTitle',
    messageKey: 'errorServiceUnavailableMessage',
    safeDetail: rawMsg.trim(),
  };
}

/**
 * Async resolver that verifies real backend reachability via ConnectivityContext.checkConnection()
 * whenever a network failure occurs while browser online status is ambiguous.
 */
export async function resolveUserFacingError(
  err: unknown,
  context: {
    isOffline: boolean;
    checkConnection?: () => Promise<boolean>;
  }
): Promise<UserFacingError> {
  if (context.isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      kind: 'offline',
      titleKey: 'errorNoInternetTitle',
      messageKey: 'errorNoInternetMessage',
    };
  }

  const initial = classifyUserFacingError(err, false);

  // If fetch failed as a network error, probe /api/health to separate real offline vs backend service error
  if (initial.kind === 'offline' && context.checkConnection) {
    try {
      const reachable = await context.checkConnection();
      if (!reachable) {
        return {
          kind: 'offline',
          titleKey: 'errorNoInternetTitle',
          messageKey: 'errorNoInternetMessage',
        };
      }
      return {
        kind: 'service',
        titleKey: 'errorServiceUnavailableTitle',
        messageKey: 'errorServiceUnavailableMessage',
      };
    } catch {
      return {
        kind: 'offline',
        titleKey: 'errorNoInternetTitle',
        messageKey: 'errorNoInternetMessage',
      };
    }
  }

  return initial;
}
