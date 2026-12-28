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
  timing: string; // e.g. "After food", "Before breakfast", "At bedtime"
  duration: string;
  description: string;
  shortDescription?: string;
  sideEffects: string[];
  warnings: string[];
  doctorInstructions: string;
  uncertaintyFlag: boolean;
  education?: MedicineEducationInfo;
}

export type PrescriptionVerificationStatus =
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'needs_clarification';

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
  verificationStatus: PrescriptionVerificationStatus;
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

export interface TranslationResult {
  targetLanguage: string;
  languageCode: string;
  translatedContent: any;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatResponse {
  reply: string;
  isEmergency: boolean;
  suggestedFollowUps?: string[];
  languageCode?: string;
}

