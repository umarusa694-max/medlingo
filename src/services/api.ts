import { 
  PrescriptionAnalysisResult, 
  MedicineDetail, 
  HistoryItem, 
  SupportedLanguage, 
  ChatMessage,
  UserRole,
  PharmacistSummary,
  PharmacistReviewDecision,
  PharmacistCorrectionPayload,
  VerificationStatus,
  SanitizedQuizPayload,
  UnderstandingCheckAttemptSummary
} from '../types';
import { ApiRequestError, isSensitiveOrTechnicalMessage } from '../utils/errorHandler';

const API_BASE = '/api';

async function requestJson<T = any>(
  url: string,
  init: RequestInit | undefined,
  defaultErrorMessage: string
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiRequestError('No Internet Connection', {
      kind: 'network',
      code: 'NO_INTERNET',
    });
  }

  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiRequestError('No Internet Connection', {
      kind: 'network',
      code: 'NO_INTERNET',
    });
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    if (res.status === 503 && typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiRequestError('No Internet Connection', {
        kind: 'network',
        code: 'NO_INTERNET',
        status: 503,
      });
    }
    throw new ApiRequestError("We're unable to process your request right now. Please try again in a moment.", {
      kind: 'service',
      code: 'SERVICE_UNAVAILABLE',
      status: res.status || 503,
    });
  }

  if (!res.ok || !data?.success) {
    const rawMsg = typeof data?.message === 'string' ? data.message : '';
    const isServiceErr =
      res.status >= 500 ||
      data?.code === 'AI_SERVICE_UNAVAILABLE' ||
      data?.code === 'SERVICE_UNAVAILABLE' ||
      isSensitiveOrTechnicalMessage(rawMsg);

    const safeMessage = isServiceErr
      ? "We're unable to process your request right now. Please try again in a moment."
      : rawMsg || defaultErrorMessage;

    throw new ApiRequestError(safeMessage, {
      kind: isServiceErr ? 'service' : res.status === 401 || res.status === 403 ? 'auth' : 'validation',
      code: data?.code,
      status: res.status,
    });
  }

  return data as T;
}

type TokenGetter = () => Promise<string | null>;
let getIdTokenFn: TokenGetter = async () => null;

export function setApiTokenGetter(fn: TokenGetter) {
  getIdTokenFn = fn;
}

async function getAuthHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra || {}) };
  try {
    const token = await getIdTokenFn();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch {
    // No token attached if unavailable
  }
  return headers;
}

export const api = {
  /**
   * Health check, AI status & Firebase Admin status (booleans only)
   */
  async getHealth(): Promise<{
    success: boolean;
    status: string;
    timestamp: string;
    aiProviders: {
      gemini: boolean;
      openrouter: boolean;
      groq?: boolean;
      grok: boolean;
      primaryGemini: boolean;
      fallbackGrok: boolean;
    };
    auth?: {
      firebaseAdminConfigured: boolean;
    };
  }> {
    const res = await fetch(`${API_BASE}/health`);
    return await res.json();
  },

  /**
   * Authenticated user profile & RBAC role resolved by backend
   */
  async getMe(): Promise<{
    success: boolean;
    code?: string;
    message?: string;
    status: number;
    data?: {
      uid: string;
      email: string | null;
      displayName: string;
      role: UserRole;
      emailVerified: boolean;
      pharmacistLicenseVerified: boolean;
    };
  }> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/auth/me`, { headers });
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async updateProfile(displayName: string) {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${API_BASE}/auth/profile`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ displayName }),
    });
    const data = await res.json();
    return { ...data, status: res.status };
  },

  /**
   * Get list of supported languages
   */
  async getLanguages(): Promise<{ success: boolean; data: SupportedLanguage[] }> {
    const res = await fetch(`${API_BASE}/languages`);
    return await res.json();
  },

  /**
   * Analyze prescription file (multipart) or camera capture (base64) — Authenticated
   */
  async analyzePrescription(
    payload: { file?: File; imageBase64?: string },
    onProgress?: (step: string) => void
  ): Promise<{
    success: boolean;
    data: PrescriptionAnalysisResult;
    historyId: string;
    verificationStatus?: VerificationStatus;
    record?: HistoryItem;
    message?: string;
  }> {
    onProgress?.('Uploading document to analysis pipeline...');

    let body: FormData | string;
    const baseHeaders: Record<string, string> = {};

    if (payload.file) {
      const formData = new FormData();
      formData.append('file', payload.file);
      body = formData;
    } else if (payload.imageBase64) {
      baseHeaders['Content-Type'] = 'application/json';
      body = JSON.stringify({
        imageBase64: payload.imageBase64,
      });
    } else {
      throw new Error('No prescription file or image provided.');
    }

    const headers = await getAuthHeaders(baseHeaders);
    onProgress?.('Running OCR & AI Clinical Information Extraction...');
    return await requestJson(
      `${API_BASE}/analyze`,
      {
        method: 'POST',
        headers,
        body,
      },
      'Failed to analyze prescription.'
    );
  },

  /**
   * Translate structured prescription or medicine detail
   */
  async translatePrescription(
    content: PrescriptionAnalysisResult,
    targetLanguage: string,
    sourceLanguage?: string,
    prescriptionId?: string
  ) {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    return await requestJson(
      `${API_BASE}/translate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ content, targetLanguage, sourceLanguage, prescriptionId }),
      },
      "We're unable to process your request right now. Please try again in a moment."
    );
  },

  /**
   * Manual Medical Translation
   */
  async manualTranslate(text: string, targetLanguage: string, sourceLanguage?: string) {
    return await requestJson(
      `${API_BASE}/manual-translate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, targetLanguage, sourceLanguage }),
      },
      "We're unable to process your request right now. Please try again in a moment."
    );
  },

  /**
   * Translate Health Assistant message & follow-up suggestions via secure backend /api/translate
   */
  async translateChatMessage(
    payload: { reply: string; suggestedFollowUps?: string[] },
    targetLanguage: string,
    sourceLanguage?: string
  ) {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    return await requestJson(
      `${API_BASE}/translate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          content: payload,
          targetLanguage,
          sourceLanguage,
        }),
      },
      "We're unable to process your request right now. Please try again in a moment."
    );
  },

  /**
   * Medicine Educational Search
   */
  async searchMedicine(name: string): Promise<{ success: boolean; data: MedicineDetail; message?: string }> {
    return await requestJson(
      `${API_BASE}/medicine-search`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      },
      "We're unable to process your request right now. Please try again in a moment."
    );
  },

  /**
   * Get common medicines list
   */
  async getCommonMedicines() {
    const res = await fetch(`${API_BASE}/medicines/common`);
    return await res.json();
  },

  /**
   * Chat with Health Assistant
   */
  async sendChat(messages: ChatMessage[], newMessage: string, language: string = 'en') {
    return await requestJson(
      `${API_BASE}/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, newMessage, language }),
      },
      "We're unable to process your request right now. Please try again in a moment."
    );
  },

  /**
   * Authenticated Prescription History (backend derives owner/role from verified token)
   */
  async getHistory(): Promise<{ success: boolean; data?: HistoryItem[]; code?: string; message?: string; status?: number }> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/history`, { headers });
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async deleteHistory(id: string): Promise<{ success: boolean; code?: string; message?: string; status?: number }> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/history/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json();
    return { ...data, status: res.status };
  },

  /**
   * Pharmacist RBAC Queue & Phase 4 Verification Workflow APIs
   */
  async getVerifiedPharmacists(): Promise<{
    success: boolean;
    data?: PharmacistSummary[];
    message?: string;
  }> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/pharmacists`, { headers });
    return await res.json();
  },

  async assignPrescription(
    prescriptionId: string,
    pharmacistUid?: string
  ): Promise<{
    success: boolean;
    status: number;
    code?: string;
    message?: string;
    data?: HistoryItem;
  }> {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${API_BASE}/prescriptions/${encodeURIComponent(prescriptionId)}/assign`, {
      method: 'POST',
      headers,
      body: JSON.stringify(pharmacistUid ? { pharmacistUid } : {}),
    });
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async getPrescriptionById(prescriptionId: string): Promise<{
    success: boolean;
    status: number;
    data?: HistoryItem;
    message?: string;
  }> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/history/${encodeURIComponent(prescriptionId)}`, { headers });
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async fetchPrescriptionDocumentBlobUrl(
    prescriptionId: string
  ): Promise<{ objectUrl: string; mimeType: string } | null> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/prescriptions/${encodeURIComponent(prescriptionId)}/document`, {
      headers,
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    return { objectUrl, mimeType: blob.type || 'application/octet-stream' };
  },

  async uploadPrescriptionDocument(
    prescriptionId: string,
    file: File
  ): Promise<{
    success: boolean;
    status: number;
    code?: string;
    message?: string;
    data?: HistoryItem;
  }> {
    const formData = new FormData();
    formData.append('file', file);
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/prescriptions/${encodeURIComponent(prescriptionId)}/document`, {
      method: 'POST',
      headers,
      body: formData,
    });
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async getPharmacistAssigned(): Promise<{
    success: boolean;
    status: number;
    code?: string;
    message?: string;
    data?: {
      assignedPrescriptions: HistoryItem[];
      summary: {
        totalAssigned: number;
        pendingCount: number;
        clarificationCount: number;
        verifiedCount: number;
        rejectedCount: number;
      };
    };
  }> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/pharmacist/assigned`, { headers });
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async submitPharmacistReview(
    prescriptionId: string,
    payload: {
      decision: PharmacistReviewDecision;
      notes?: string;
      corrections?: PharmacistCorrectionPayload;
      expectedVersion?: number;
    }
  ): Promise<{
    success: boolean;
    status: number;
    code?: string;
    message?: string;
    data?: HistoryItem;
    correctionsRecorded?: number;
    invalidatedLanguages?: string[];
  }> {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(
      `${API_BASE}/pharmacist/prescriptions/${encodeURIComponent(prescriptionId)}/review`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async regeneratePrescriptionTranslations(
    prescriptionId: string,
    languages?: string[]
  ): Promise<{
    success: boolean;
    status: number;
    message?: string;
    data?: {
      record: HistoryItem;
      regeneratedLanguages: string[];
      failedLanguages: string[];
    };
  }> {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(
      `${API_BASE}/prescriptions/${encodeURIComponent(prescriptionId)}/translations/regenerate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(languages ? { languages } : {}),
      }
    );
    const data = await res.json();
    return { ...data, status: res.status };
  },

  /**
   * Phase 5 Patient Understanding Check APIs
   */
  async generateUnderstandingCheck(
    prescriptionId: string,
    languageCode: string,
    forceRegenerate = false
  ): Promise<{
    success: boolean;
    status: number;
    code?: string;
    message?: string;
    data?: SanitizedQuizPayload;
  }> {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(
      `${API_BASE}/prescriptions/${encodeURIComponent(prescriptionId)}/understanding-check/generate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ languageCode, forceRegenerate }),
      }
    );
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async submitUnderstandingCheck(
    prescriptionId: string,
    quizId: string,
    answers: Array<{ questionId: string; selectedIndex: number }>
  ): Promise<{
    success: boolean;
    status: number;
    code?: string;
    message?: string;
    data?: UnderstandingCheckAttemptSummary;
  }> {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(
      `${API_BASE}/prescriptions/${encodeURIComponent(prescriptionId)}/understanding-check/submit`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ quizId, answers }),
      }
    );
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async getUnderstandingCheckHistory(prescriptionId: string): Promise<{
    success: boolean;
    status: number;
    code?: string;
    message?: string;
    data?: UnderstandingCheckAttemptSummary[];
  }> {
    const headers = await getAuthHeaders();
    const res = await fetch(
      `${API_BASE}/prescriptions/${encodeURIComponent(prescriptionId)}/understanding-check/history`,
      { headers }
    );
    const data = await res.json();
    return { ...data, status: res.status };
  },

  async getCachedVerifiedTranslations(prescriptionId: string): Promise<{
    success: boolean;
    status: number;
    data?: Record<string, PrescriptionAnalysisResult>;
    message?: string;
  }> {
    const headers = await getAuthHeaders();
    const res = await fetch(
      `${API_BASE}/prescriptions/${encodeURIComponent(prescriptionId)}/translations/cached`,
      { headers }
    );
    const data = await res.json();
    return { ...data, status: res.status };
  },
};
