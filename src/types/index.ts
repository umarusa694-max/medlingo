export interface PrescriptionDetails {
  medicineName?: string;
  doctorName?: string;
  hospitalName?: string;
  patientName?: string;
  prescriptionDate?: string;
  instructions?: string;
}

export interface MedicationSourceReference {
  sourceName: string;
  title: string;
  url: string;
  retrievedAt: string;
}

export interface MedicineEducationInfo {
  status: 'available' | 'uncertain_skipped' | 'unavailable';
  medicineUsage: string;
  foodRelationGuidance: string;
  recommendedFoods: string[];
  avoidFoodsDrinksSupplements: string[];
  commonSideEffects: string[];
  seriousWarningsAndEmergencySigns: string[];
  precautions: string[];
  requiresClinicalAdviceFor: string[];
  quickSummary: string;
  sources: MedicationSourceReference[];
  languageCode: string;
  retrievedAt: string;
  educationVersion: number;
  isVerifiedByPharmacist: false;
}

export interface MedicineItem {
  name: string;
  medicineName?: string;
  genericName: string;
  strength?: string;
  formulation?: string;
  uses: string;
  dosage: string;
  dailyDose?: string;
  calculatedDailyDose?: string | null;
  frequency: string;
  timing: string;
  duration: string;
  description: string;
  shortDescription?: string;
  sideEffects: string[];
  warnings: string[];
  doctorInstructions: string;
  uncertaintyFlag: boolean;
  education?: MedicineEducationInfo;
}

export type UserRole = 'patient' | 'pharmacist';
export type VerificationStatus = 'pending_verification' | 'verified' | 'rejected' | 'needs_clarification';

export interface PrescriptionAnalysisResult {
  prescriptionDetails?: PrescriptionDetails;
  medicineAnalysis?: MedicineItem[];
  doctorName: string;
  clinicOrHospital: string;
  patientName: string;
  date: string;
  generalInstructions: string;
  medicines: MedicineItem[];
  warningsAndAdvice: string[];
  dietaryRestrictions: string[];
  followUp: string;
  ocrConfidence: number;
  extractedRawText: string;
  isUncertain: boolean;
  uncertaintyNotes: string[];
  verificationStatus?: VerificationStatus;
  providerUsed: 'primary' | 'fallback' | 'offline_rules';
}

export interface MedicineDetail {
  name: string;
  genericName: string;
  category: string;
  whatItIs: string;
  uses: string[];
  generalDosage: string;
  howToTake: string;
  sideEffects: string[];
  warnings: string[];
  precautions: string[];
  interactions: string[];
  storage: string;
  disclaimer: string;
}

export type PharmacistReviewDecision =
  | 'save_corrections'
  | 'approve'
  | 'reject'
  | 'needs_clarification';

export interface PharmacistSummary {
  uid: string;
  displayName: string;
  pharmacistLicenseVerified: boolean;
}

export interface CorrectionHistoryEntry {
  id: string;
  prescriptionId: string;
  verificationRecordId: string | null;
  pharmacistUid: string;
  pharmacistName: string;
  medicineIndex: number | null;
  fieldName: string;
  originalValue: string;
  correctedValue: string;
  reason: string | null;
  createdAt: string;
}

export interface VerificationRecordEntry {
  id: string;
  prescriptionId: string;
  pharmacistUid: string;
  reviewerName: string;
  decision: string;
  previousStatus: string;
  newStatus: string;
  notes: string | null;
  reviewedVersion: number;
  createdAt: string;
}

export interface CachedTranslationMeta {
  languageCode: string;
  sourceVersion: number;
  reviewStatusAtTranslation: VerificationStatus;
  isStale: boolean;
  invalidatedAt: string | null;
  createdAt: string;
}

export interface PharmacistCorrectionPayload {
  doctorName?: string;
  clinicOrHospital?: string;
  patientName?: string;
  date?: string;
  generalInstructions?: string;
  medicines?: Array<{
    medicineName: string;
    genericName?: string;
    strength?: string;
    formulation?: string;
    dosage: string;
    frequency: string;
    timing: string;
    duration: string;
    doctorInstructions?: string;
    uncertaintyFlag?: boolean;
  }>;
}

export interface HistoryItem {
  id: string;
  createdAt: string;
  updatedAt?: string;
  userId?: string;
  fileName?: string;
  doctorName: string;
  clinicOrHospital: string;
  patientName: string;
  date: string;
  medicineCount: number;
  medicineNames: string[];
  summary: string;
  verificationStatus?: VerificationStatus;
  assignedPharmacistUid?: string | null;
  assignedPharmacistName?: string | null;
  verifiedByUid?: string | null;
  verifiedAt?: string | null;
  reviewedByUid?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewNotes?: string | null;
  reviewedVersion?: number;
  translationVersion?: number;
  hasPharmacistCorrections?: boolean;
  hasOriginalDocument?: boolean;
  documentMimeType?: string | null;
  analysis: PrescriptionAnalysisResult;
  originalAnalysis?: PrescriptionAnalysisResult;
  reviewedAnalysis?: PrescriptionAnalysisResult | null;
  corrections?: CorrectionHistoryEntry[];
  verificationHistory?: VerificationRecordEntry[];
  cachedTranslations?: CachedTranslationMeta[];
  staleTranslationLanguages?: string[];
}

export interface SupportedLanguage {
  code: string;
  name: string;
  nativeName: string;
}

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  isGuest: boolean;
  role: UserRole | 'guest';
  emailVerified: boolean;
  pharmacistLicenseVerified?: boolean;
}

export interface ChatMessage {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string;
  isEmergency?: boolean;
  suggestedFollowUps?: string[];
  systemKey?: 'welcome' | 'cleared';
  languageCode?: string;
  originalContent?: string;
  originalSuggestedFollowUps?: string[];
  originalLanguageCode?: string;
  isTranslating?: boolean;
  translationError?: string | null;
}

export type QuizFieldCategory =
  | 'medicine_name'
  | 'dosage'
  | 'frequency'
  | 'timing'
  | 'duration'
  | 'instructions';

export interface SanitizedQuizQuestion {
  id: string;
  sourceField: QuizFieldCategory;
  medicineIndex: number | null;
  prompt: string;
  options: string[];
  dontKnowIndex: number;
}

export interface SanitizedQuizPayload {
  quizId: string;
  prescriptionId: string;
  sourceVersion: number;
  languageCode: string;
  generationMode: 'ai_validated' | 'deterministic_fallback';
  createdAt: string;
  questions: SanitizedQuizQuestion[];
}

export interface GradedQuestionResult {
  questionId: string;
  sourceField: QuizFieldCategory;
  prompt: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  dontKnowIndex: number;
  isCorrect: boolean;
  usedDontKnow: boolean;
  explanation: string;
}

export interface UnderstandingCheckAttemptSummary {
  attemptId: string;
  quizId: string;
  prescriptionId: string;
  sourceVersion: number;
  languageCode: string;
  totalQuestions: number;
  correctCount: number;
  dontKnowCount: number;
  isStale: boolean;
  isClinicalClearance: false;
  consultPharmacistRecommended: boolean;
  createdAt: string;
  results: GradedQuestionResult[];
}

