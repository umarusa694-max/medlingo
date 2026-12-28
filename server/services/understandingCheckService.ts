import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { db as defaultDb } from '../db/database.js';
import { CryptoService, cryptoService as defaultCrypto } from './cryptoService.js';
import {
  PrescriptionRepository,
  RepositoryHttpError,
  StoredPrescriptionRecord,
} from './prescriptionRepository.js';
import { aiProvider } from '../providers/aiProvider.js';
import { translationService } from './translationService.js';
import { UserRole } from './userService.js';
import { MedicineItem } from '../providers/types.js';

export type QuizFieldCategory =
  | 'medicine_name'
  | 'dosage'
  | 'frequency'
  | 'timing'
  | 'duration'
  | 'instructions';

export interface StoredQuizQuestion {
  id: string;
  sourceField: QuizFieldCategory;
  medicineIndex: number | null;
  expectedValue: string;
  prompt: string;
  options: string[]; // Last option is always localized "I don't know"
  correctIndex: number;
  dontKnowIndex: number;
  explanation: string;
}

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

interface VerifiedFact {
  sourceField: QuizFieldCategory;
  medicineIndex: number | null;
  medicineName: string;
  expectedValue: string;
}

const DONT_KNOW_LABELS: Record<string, string> = {
  en: "I don't know",
  te: 'నాకు తెలియదు',
  hi: 'मुझे नहीं पता',
  ta: 'எனக்குத் தெரியாது',
  kn: 'ನನಗೆ ಗೊತ್ತಿಲ್ಲ',
  ml: 'എനിക്കറിയില്ല',
  mr: 'मला माहित नाही',
  bn: 'আমি জানি না',
  gu: 'મને ખબર નથી',
  ur: 'مجھے معلوم نہیں',
};

const FORBIDDEN_SAFETY_PATTERNS = [
  /\bsubstitute\b/i,
  /\breplace\s+(?:with|this)\b/i,
  /\bswitch\s+to\b/i,
  /\bdiagnos(?:e|is|ed)\b/i,
  /\bincrease\s+(?:the\s+)?dos(?:e|age)\b/i,
  /\bdecrease\s+(?:the\s+)?dos(?:e|age)\b/i,
  /\bskip\s+(?:your\s+)?med/i,
  /\bstop\s+taking\b/i,
];

function isSpecified(val?: string | null): val is string {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return (
    lower !== 'not specified' &&
    lower !== 'n/a' &&
    lower !== 'none' &&
    lower !== 'unknown' &&
    !lower.startsWith('uncertain') &&
    !lower.includes('verify with pharmacist')
  );
}

export class UnderstandingCheckService {
  private db: Database.Database;
  private crypto: CryptoService;

  constructor(database?: Database.Database, crypto?: CryptoService) {
    this.db = database || defaultDb;
    this.crypto = crypto || defaultCrypto;
  }

  public getDontKnowLabel(languageCode: string): string {
    return DONT_KNOW_LABELS[languageCode] || DONT_KNOW_LABELS.en;
  }

  /**
   * Enforce strict ownership & verification eligibility before generating/reading quizzes
   */
  public assertEligiblePatientRecord(
    prescriptionId: string,
    actorUid: string,
    actorRole: UserRole
  ): StoredPrescriptionRecord {
    const row = this.db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(prescriptionId) as any;
    if (!row) {
      throw new RepositoryHttpError(404, 'NOT_FOUND', 'Prescription record not found.');
    }
    if (actorRole !== 'patient' || row.owner_uid !== actorUid) {
      throw new RepositoryHttpError(
        403,
        'FORBIDDEN',
        'Only the owning patient can access understanding checks for their prescription.'
      );
    }
    if (row.verification_status !== 'verified') {
      throw new RepositoryHttpError(
        409,
        'PRESCRIPTION_NOT_VERIFIED',
        'Understanding checks are only available after a licensed pharmacist verifies this prescription.'
      );
    }

    const analysis = JSON.parse(this.crypto.decrypt(row.reviewed_json_enc || row.extracted_json_enc));
    const meds: MedicineItem[] =
      (analysis.medicineAnalysis && analysis.medicineAnalysis.length > 0
        ? analysis.medicineAnalysis
        : analysis.medicines) || [];

    if (Boolean(row.is_uncertain) || Boolean(analysis.isUncertain) || meds.some((m) => Boolean(m.uncertaintyFlag))) {
      throw new RepositoryHttpError(
        409,
        'UNCERTAIN_PRESCRIPTION',
        'Understanding checks cannot be generated while uncertainty flags remain on the prescription. Please consult your pharmacist.'
      );
    }

    const tempRepo = new PrescriptionRepository(this.db, this.crypto);
    const access = tempRepo.getByIdForActor(prescriptionId, actorUid, actorRole);
    if (!access.record) {
      throw new RepositoryHttpError(404, 'NOT_FOUND', 'Prescription record not found.');
    }
    return access.record;
  }

  /**
   * Extract strict verified facts only from documented fields (never invent missing fields)
   */
  public extractVerifiedFacts(record: StoredPrescriptionRecord): VerifiedFact[] {
    const analysis = record.reviewedAnalysis || record.analysis;
    const meds: MedicineItem[] =
      (analysis.medicineAnalysis && analysis.medicineAnalysis.length > 0
        ? analysis.medicineAnalysis
        : analysis.medicines) || [];

    const facts: VerifiedFact[] = [];

    meds.forEach((med, idx) => {
      const medName = (med.medicineName || med.name || '').trim();
      if (!isSpecified(medName)) return;

      facts.push({
        sourceField: 'medicine_name',
        medicineIndex: idx,
        medicineName: medName,
        expectedValue: medName,
      });

      const dosagePart = isSpecified(med.dailyDose)
        ? med.dailyDose.trim()
        : isSpecified(med.dosage)
          ? med.dosage.trim()
          : '';
      const strengthPart = isSpecified(med.strength) ? med.strength.trim() : '';
      const combinedDosage =
        strengthPart && dosagePart && !dosagePart.toLowerCase().includes(strengthPart.toLowerCase())
          ? `${dosagePart} (${strengthPart})`
          : dosagePart || strengthPart;

      if (isSpecified(combinedDosage)) {
        facts.push({
          sourceField: 'dosage',
          medicineIndex: idx,
          medicineName: medName,
          expectedValue: combinedDosage,
        });
      }

      if (isSpecified(med.frequency)) {
        facts.push({
          sourceField: 'frequency',
          medicineIndex: idx,
          medicineName: medName,
          expectedValue: med.frequency.trim(),
        });
      }

      if (isSpecified(med.timing)) {
        facts.push({
          sourceField: 'timing',
          medicineIndex: idx,
          medicineName: medName,
          expectedValue: med.timing.trim(),
        });
      }

      if (isSpecified(med.duration)) {
        facts.push({
          sourceField: 'duration',
          medicineIndex: idx,
          medicineName: medName,
          expectedValue: med.duration.trim(),
        });
      }

      if (isSpecified(med.doctorInstructions)) {
        facts.push({
          sourceField: 'instructions',
          medicineIndex: idx,
          medicineName: medName,
          expectedValue: med.doctorInstructions.trim(),
        });
      }
    });

    const generalInst =
      analysis.prescriptionDetails?.instructions || analysis.generalInstructions || '';
    if (isSpecified(generalInst)) {
      facts.push({
        sourceField: 'instructions',
        medicineIndex: null,
        medicineName: meds[0]?.medicineName || meds[0]?.name || 'this prescription',
        expectedValue: generalInst.trim(),
      });
    }

    return facts;
  }

  /**
   * Generate or load a validated encrypted quiz for the latest verified version & language
   */
  public async getOrCreateQuiz(params: {
    prescriptionId: string;
    actorUid: string;
    actorRole: UserRole;
    languageCode: string;
    forceRegenerate?: boolean;
    aiGeneratorOverride?: (facts: VerifiedFact[], langCode: string) => Promise<any>;
  }): Promise<SanitizedQuizPayload> {
    const { prescriptionId, actorUid, actorRole, languageCode, forceRegenerate, aiGeneratorOverride } = params;
    const record = this.assertEligiblePatientRecord(prescriptionId, actorUid, actorRole);
    const currentVersion = record.reviewedVersion ?? 0;

    if (!forceRegenerate) {
      const existing = this.db
        .prepare(`
          SELECT * FROM understanding_check_quizzes
          WHERE prescription_id = ? AND owner_uid = ? AND source_version = ? AND language_code = ? AND is_stale = 0
        `)
        .get(prescriptionId, actorUid, currentVersion, languageCode) as any;

      if (existing) {
        const storedQuestions: StoredQuizQuestion[] = JSON.parse(
          this.crypto.decrypt(existing.quiz_json_enc)
        );
        return this.sanitizeQuizPayload({
          quizId: existing.id,
          prescriptionId,
          sourceVersion: existing.source_version,
          languageCode: existing.language_code,
          generationMode: existing.generation_mode,
          createdAt: existing.created_at,
          questions: storedQuestions,
        });
      }
    }

    const facts = this.extractVerifiedFacts(record);
    if (facts.length === 0) {
      throw new RepositoryHttpError(
        409,
        'INSUFFICIENT_VERIFIED_FIELDS',
        'Not enough documented fields on this verified prescription to generate an understanding check.'
      );
    }

    let questions: StoredQuizQuestion[] | null = null;
    let generationMode: 'ai_validated' | 'deterministic_fallback' = 'deterministic_fallback';

    try {
      const aiCandidate = aiGeneratorOverride
        ? await aiGeneratorOverride(facts, languageCode)
        : await this.generateQuestionsWithAI(facts, record, languageCode);
      const validated = this.validateAIQuestions(aiCandidate, facts, languageCode);
      if (validated && validated.length >= 3) {
        questions = validated;
        generationMode = 'ai_validated';
      }
    } catch {
      questions = null;
    }

    if (!questions) {
      questions = await this.buildDeterministicQuestions(facts, languageCode);
      generationMode = 'deterministic_fallback';
    }

    const quizId = uuidv4();
    const now = new Date().toISOString();
    const encPayload = this.crypto.encrypt(JSON.stringify(questions));

    if (!forceRegenerate) {
      // Preserve existing non-stale row ID if a concurrent request inserted first (e.g. StrictMode)
      const raceRow = this.db
        .prepare(`
          SELECT * FROM understanding_check_quizzes
          WHERE prescription_id = ? AND owner_uid = ? AND source_version = ? AND language_code = ? AND is_stale = 0
        `)
        .get(prescriptionId, actorUid, currentVersion, languageCode) as any;
      if (raceRow) {
        const storedQuestions: StoredQuizQuestion[] = JSON.parse(this.crypto.decrypt(raceRow.quiz_json_enc));
        return this.sanitizeQuizPayload({
          quizId: raceRow.id,
          prescriptionId,
          sourceVersion: raceRow.source_version,
          languageCode: raceRow.language_code,
          generationMode: raceRow.generation_mode,
          createdAt: raceRow.created_at,
          questions: storedQuestions,
        });
      }
    }

    this.db
      .prepare(`
        INSERT INTO understanding_check_quizzes (
          id, prescription_id, owner_uid, source_version, language_code,
          quiz_json_enc, generation_mode, is_stale, invalidated_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
        ON CONFLICT(prescription_id, source_version, language_code) DO UPDATE SET
          id = excluded.id,
          quiz_json_enc = excluded.quiz_json_enc,
          generation_mode = excluded.generation_mode,
          is_stale = 0,
          invalidated_at = NULL,
          created_at = excluded.created_at
      `)
      .run(quizId, prescriptionId, actorUid, currentVersion, languageCode, encPayload, generationMode, now);

    return this.sanitizeQuizPayload({
      quizId,
      prescriptionId,
      sourceVersion: currentVersion,
      languageCode,
      generationMode,
      createdAt: now,
      questions,
    });
  }

  /**
   * Authoritatively grade patient answers, persist encrypted attempt, and return teach-back explanations
   */
  public submitAttempt(params: {
    prescriptionId: string;
    actorUid: string;
    actorRole: UserRole;
    quizId: string;
    answers: Array<{ questionId: string; selectedIndex: number }>;
  }): UnderstandingCheckAttemptSummary {
    const { prescriptionId, actorUid, actorRole, quizId, answers } = params;
    const record = this.assertEligiblePatientRecord(prescriptionId, actorUid, actorRole);

    const quizRow = this.db
      .prepare('SELECT * FROM understanding_check_quizzes WHERE id = ? AND prescription_id = ?')
      .get(quizId, prescriptionId) as any;

    if (!quizRow) {
      throw new RepositoryHttpError(404, 'QUIZ_NOT_FOUND', 'Understanding check quiz not found.');
    }
    if (quizRow.owner_uid !== actorUid) {
      throw new RepositoryHttpError(403, 'FORBIDDEN', 'You are not authorized to submit this quiz attempt.');
    }
    if (quizRow.is_stale || Number(quizRow.source_version) !== Number(record.reviewedVersion ?? 0)) {
      throw new RepositoryHttpError(
        409,
        'QUIZ_STALE',
        'This prescription has been updated since this check was generated. Please start a fresh understanding check.'
      );
    }

    const questions: StoredQuizQuestion[] = JSON.parse(this.crypto.decrypt(quizRow.quiz_json_enc));
    if (!Array.isArray(answers) || answers.length !== questions.length) {
      throw new RepositoryHttpError(
        400,
        'INVALID_ANSWERS',
        `Please answer all ${questions.length} questions before submitting.`
      );
    }

    const answerMap = new Map<string, number>();
    for (const a of answers) {
      if (!a || typeof a.questionId !== 'string' || !Number.isInteger(a.selectedIndex)) {
        throw new RepositoryHttpError(400, 'INVALID_ANSWERS', 'Malformed answer entry.');
      }
      answerMap.set(a.questionId, a.selectedIndex);
    }

    let correctCount = 0;
    let dontKnowCount = 0;
    const results: GradedQuestionResult[] = questions.map((q) => {
      const selectedIndex = answerMap.get(q.id);
      if (selectedIndex === undefined || selectedIndex < 0 || selectedIndex >= q.options.length) {
        throw new RepositoryHttpError(400, 'INVALID_ANSWERS', 'Missing or invalid answer selection.');
      }
      const usedDontKnow = selectedIndex === q.dontKnowIndex;
      const isCorrect = !usedDontKnow && selectedIndex === q.correctIndex;
      if (isCorrect) correctCount++;
      if (usedDontKnow) dontKnowCount++;

      return {
        questionId: q.id,
        sourceField: q.sourceField,
        prompt: q.prompt,
        options: q.options,
        selectedIndex,
        correctIndex: q.correctIndex,
        dontKnowIndex: q.dontKnowIndex,
        isCorrect,
        usedDontKnow,
        explanation: q.explanation,
      };
    });

    const attemptId = uuidv4();
    const now = new Date().toISOString();
    const encAnswers = this.crypto.encrypt(JSON.stringify(results));

    this.db
      .prepare(`
        INSERT INTO understanding_check_attempts (
          id, quiz_id, prescription_id, owner_uid, source_version, language_code,
          total_questions, correct_count, dont_know_count, answers_json_enc, is_stale, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `)
      .run(
        attemptId,
        quizId,
        prescriptionId,
        actorUid,
        quizRow.source_version,
        quizRow.language_code,
        questions.length,
        correctCount,
        dontKnowCount,
        encAnswers,
        now
      );

    return {
      attemptId,
      quizId,
      prescriptionId,
      sourceVersion: Number(quizRow.source_version),
      languageCode: quizRow.language_code,
      totalQuestions: questions.length,
      correctCount,
      dontKnowCount,
      isStale: false,
      isClinicalClearance: false,
      consultPharmacistRecommended: correctCount < questions.length || dontKnowCount > 0,
      createdAt: now,
      results,
    };
  }

  /**
   * List encrypted attempt history strictly for the owning patient
   */
  public listAttemptsForPatient(
    prescriptionId: string,
    actorUid: string,
    actorRole: UserRole
  ): UnderstandingCheckAttemptSummary[] {
    const row = this.db.prepare('SELECT id, owner_uid, reviewed_version FROM prescriptions WHERE id = ?').get(prescriptionId) as any;
    if (!row) {
      throw new RepositoryHttpError(404, 'NOT_FOUND', 'Prescription record not found.');
    }
    if (actorRole !== 'patient' || row.owner_uid !== actorUid) {
      throw new RepositoryHttpError(403, 'FORBIDDEN', 'Access denied.');
    }

    const currentVersion = Number(row.reviewed_version || 0);
    const attemptRows = this.db
      .prepare(`
        SELECT * FROM understanding_check_attempts
        WHERE prescription_id = ? AND owner_uid = ?
        ORDER BY created_at DESC
        LIMIT 20
      `)
      .all(prescriptionId, actorUid) as any[];

    return attemptRows.map((a) => {
      const results: GradedQuestionResult[] = JSON.parse(this.crypto.decrypt(a.answers_json_enc));
      const isStale = Boolean(a.is_stale) || Number(a.source_version) !== currentVersion;
      return {
        attemptId: a.id,
        quizId: a.quiz_id,
        prescriptionId: a.prescription_id,
        sourceVersion: Number(a.source_version),
        languageCode: a.language_code,
        totalQuestions: Number(a.total_questions),
        correctCount: Number(a.correct_count),
        dontKnowCount: Number(a.dont_know_count),
        isStale,
        isClinicalClearance: false,
        consultPharmacistRecommended:
          Number(a.correct_count) < Number(a.total_questions) || Number(a.dont_know_count) > 0,
        createdAt: a.created_at,
        results,
      };
    });
  }

  private async generateQuestionsWithAI(
    facts: VerifiedFact[],
    record: StoredPrescriptionRecord,
    languageCode: string
  ): Promise<any> {
    const langObj = translationService
      .getSupportedLanguages()
      .find((l) => l.code === languageCode) || {
      code: languageCode,
      name: languageCode,
      nativeName: languageCode,
    };

    const selectedFacts = this.pickQuestionFacts(facts, 5);
    const systemPrompt = `You are MedLingo AI's patient teach-back comprehension check generator.
Generate between 3 and 5 simple, patient-friendly multiple-choice questions strictly from the VERIFIED PRESCRIPTION FACTS provided below.

CRITICAL MEDICAL SAFETY RULES:
1. Ask ONLY about facts explicitly present in the provided list (medicine name, prescribed dosage, frequency, timing, duration, documented instructions).
2. NEVER invent missing information, NEVER guess unstated durations/doses, NEVER recommend drug substitutions, dose adjustments, or stopping treatment, and NEVER diagnose conditions.
3. Preserve all medicine names, numbers, and dosage units verbatim (e.g. "500 mg", "1 tablet").
4. Write prompts, options, and simple encouraging explanations in ${langObj.name} (${langObj.nativeName}).
5. Provide EXACTLY 3 plausible options per question (1 correct option matching expectedValue verbatim, plus 2 clearly distinct wrong distractors). Do NOT include an "I don't know" option yourself (the server appends it).
6. Explanations must calmly restate the verified instruction and remind the patient to consult their pharmacist if unsure.

Return ONLY valid JSON:
{
  "questions": [
    {
      "factIndex": 0,
      "prompt": "Simple question text",
      "options": ["Option A", "Option B", "Option C"],
      "correctIndex": 0,
      "explanation": "Short patient-friendly explanation referencing the verified prescription."
    }
  ]
}`;

    const factsInput = selectedFacts.map((f, i) => ({
      factIndex: i,
      field: f.sourceField,
      medicineName: f.medicineName,
      expectedValue: f.expectedValue,
    }));

    const userPrompt = `Verified Prescription (${record.fileName}) Facts:\n${JSON.stringify(factsInput, null, 2)}\nGenerate 3 to ${Math.min(5, selectedFacts.length)} safe teach-back questions as JSON.`;

    const { text } = await aiProvider.generateCompletion(systemPrompt, userPrompt, undefined, undefined, { expectJson: true });
    const cleaned = this.extractCleanJson(text);
    const parsed = JSON.parse(cleaned);
    return { parsed, selectedFacts };
  }

  /**
   * Strict fact-grounding & safety validator for AI-generated quiz payloads.
   * Rejects hallucinations, invented fields, clinical overreach, or missing ground-truth tokens.
   */
  public validateAIQuestions(
    aiOutput: any,
    allFacts: VerifiedFact[],
    languageCode: string
  ): StoredQuizQuestion[] | null {
    if (!aiOutput || !aiOutput.parsed || !Array.isArray(aiOutput.parsed.questions)) {
      return null;
    }

    const selectedFacts: VerifiedFact[] = Array.isArray(aiOutput.selectedFacts)
      ? aiOutput.selectedFacts
      : allFacts;

    const rawQuestions = aiOutput.parsed.questions;
    if (rawQuestions.length < 3 || rawQuestions.length > 5) {
      return null;
    }

    const dontKnowLabel = this.getDontKnowLabel(languageCode);
    const validated: StoredQuizQuestion[] = [];
    const usedFactIndices = new Set<number>();

    for (const q of rawQuestions) {
      if (!q || typeof q.prompt !== 'string' || !q.prompt.trim()) return null;
      if (!Array.isArray(q.options) || q.options.length !== 3) return null;
      if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 2) return null;
      if (typeof q.explanation !== 'string' || !q.explanation.trim()) return null;

      const factIdx = Number(q.factIndex);
      if (!Number.isInteger(factIdx) || factIdx < 0 || factIdx >= selectedFacts.length) return null;
      if (usedFactIndices.has(factIdx)) return null;
      usedFactIndices.add(factIdx);

      const fact = selectedFacts[factIdx];
      const cleanOptions = q.options.map((o: unknown) => String(o || '').trim());
      if (cleanOptions.some((o: string) => !o || o.toLowerCase() === dontKnowLabel.toLowerCase())) {
        return null;
      }

      // Ensure options are distinct
      if (new Set(cleanOptions.map((o: string) => o.toLowerCase())).size !== 3) {
        return null;
      }

      // Verify prompt, options, and explanation contain zero unsafe medical advice
      const combinedText = [q.prompt, ...cleanOptions, q.explanation].join(' ');
      if (FORBIDDEN_SAFETY_PATTERNS.some((rx) => rx.test(combinedText))) {
        return null;
      }

      // Grounding check: correct option must preserve authoritative expectedValue token
      const correctOpt = cleanOptions[q.correctIndex];
      if (!this.optionMatchesVerifiedFact(correctOpt, fact.expectedValue)) {
        return null;
      }

      // Distractors must NOT accidentally equal expectedValue
      for (let i = 0; i < cleanOptions.length; i++) {
        if (i !== q.correctIndex && cleanOptions[i].toLowerCase() === fact.expectedValue.toLowerCase()) {
          return null;
        }
      }

      const finalOptions = [...cleanOptions, dontKnowLabel];
      validated.push({
        id: uuidv4(),
        sourceField: fact.sourceField,
        medicineIndex: fact.medicineIndex,
        expectedValue: fact.expectedValue,
        prompt: q.prompt.trim(),
        options: finalOptions,
        correctIndex: q.correctIndex,
        dontKnowIndex: finalOptions.length - 1,
        explanation: q.explanation.trim(),
      });
    }

    return validated.length >= 3 ? validated : null;
  }

  private optionMatchesVerifiedFact(optionText: string, expectedValue: string): boolean {
    const optLower = optionText.toLowerCase();
    const expLower = expectedValue.toLowerCase();
    if (optLower.includes(expLower) || expLower.includes(optLower)) {
      return true;
    }
    // Check numeric/unit preservation if expectedValue contains digits (e.g. "650 mg", "5 days")
    const numTokens = expLower.match(/\d+/g);
    if (numTokens && numTokens.length > 0) {
      return numTokens.every((n) => optLower.includes(n));
    }
    return false;
  }

  /**
   * Deterministic fact-grounded fallback generator (zero invented fields)
   */
  public async buildDeterministicQuestions(
    facts: VerifiedFact[],
    languageCode: string
  ): Promise<StoredQuizQuestion[]> {
    const chosen = this.pickQuestionFacts(facts, 5);
    const dontKnowLabel = this.getDontKnowLabel(languageCode);

    const englishQuestions = chosen.map((fact, idx) => {
      const { prompt, distractors, explanation } = this.buildEnglishTemplateForFact(fact, facts);
      const threeOptions = [fact.expectedValue, distractors[0], distractors[1]];
      // Deterministic rotation so correct option isn't always index 0
      const rotateBy = idx % 3;
      const rotated = threeOptions.map((_, i) => threeOptions[(i + rotateBy) % 3]);
      const correctIndex = rotated.indexOf(fact.expectedValue);

      return {
        id: uuidv4(),
        sourceField: fact.sourceField,
        medicineIndex: fact.medicineIndex,
        expectedValue: fact.expectedValue,
        prompt,
        options: [...rotated, dontKnowLabel],
        correctIndex,
        dontKnowIndex: 3,
        explanation,
      };
    });

    if (languageCode === 'en') {
      return englishQuestions;
    }

    // Localize question prompts, non-medicine options, and explanations while preserving verbatim facts
    try {
      const payloadToTranslate = englishQuestions.map((q) => ({
        prompt: q.prompt,
        options: q.options.slice(0, 3),
        explanation: q.explanation,
      }));
      const res = await translationService.translate(payloadToTranslate, languageCode, 'en');
      if (Array.isArray(res.translated) && res.translated.length === englishQuestions.length) {
        return englishQuestions.map((q, i) => {
          const tr = res.translated[i];
          const trOpts = Array.isArray(tr?.options) && tr.options.length === 3 ? tr.options.map(String) : q.options.slice(0, 3);
          return {
            ...q,
            prompt: typeof tr?.prompt === 'string' && tr.prompt.trim() ? tr.prompt.trim() : q.prompt,
            options: [...trOpts, dontKnowLabel],
            explanation:
              typeof tr?.explanation === 'string' && tr.explanation.trim()
                ? tr.explanation.trim()
                : q.explanation,
          };
        });
      }
    } catch {
      // Safe offline fallback retains clear English templates with native "I don't know"
    }

    return englishQuestions;
  }

  private pickQuestionFacts(facts: VerifiedFact[], maxCount: number): VerifiedFact[] {
    const priorityOrder: QuizFieldCategory[] = [
      'dosage',
      'frequency',
      'timing',
      'duration',
      'medicine_name',
      'instructions',
    ];
    const picked: VerifiedFact[] = [];
    const seenKeys = new Set<string>();

    for (const category of priorityOrder) {
      for (const fact of facts) {
        if (fact.sourceField !== category) continue;
        const key = `${fact.sourceField}:${fact.medicineIndex ?? 'rx'}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          picked.push(fact);
          if (picked.length >= maxCount) return picked;
        }
      }
    }

    return picked;
  }

  private buildEnglishTemplateForFact(
    fact: VerifiedFact,
    allFacts: VerifiedFact[]
  ): { prompt: string; distractors: [string, string]; explanation: string } {
    const med = fact.medicineName;
    const otherMedNames = Array.from(
      new Set(allFacts.filter((f) => f.medicineName !== med).map((f) => f.medicineName))
    );

    switch (fact.sourceField) {
      case 'medicine_name': {
        const d1 = otherMedNames[0] || 'Vitamin C (Not prescribed here)';
        const d2 = otherMedNames[1] || 'Cough Suppressant (Not listed)';
        return {
          prompt: `Which medication is explicitly verified on this prescription?`,
          distractors: [
            d1 !== fact.expectedValue ? d1 : 'Unverified Aspirin Supplement',
            d2 !== fact.expectedValue ? d2 : 'Unlisted Antacid Tablet',
          ],
          explanation: `Your pharmacist-verified prescription lists "${fact.expectedValue}". If you have any questions about this medicine, consult your pharmacist.`,
        };
      }
      case 'dosage':
        return {
          prompt: `What is the verified prescribed dosage for ${med}?`,
          distractors: [
            fact.expectedValue.toLowerCase().includes('2') ? 'Half tablet once weekly' : 'Double the listed dose at once',
            'Any amount needed until pain stops',
          ],
          explanation: `The verified dosage for ${med} is "${fact.expectedValue}". Never change your dose without consulting your doctor or pharmacist.`,
        };
      case 'frequency':
        return {
          prompt: `How often should ${med} be taken according to the verified prescription?`,
          distractors: [
            fact.expectedValue.toLowerCase().includes('once') ? 'Four times every hour' : 'Once per month only',
            'Only when skipping meals',
          ],
          explanation: `Your verified prescription specifies taking ${med} "${fact.expectedValue}". Ask your pharmacist if you are unsure about timing intervals.`,
        };
      case 'timing':
        return {
          prompt: `What is the verified timing/meal instruction for ${med}?`,
          distractors: [
            fact.expectedValue.toLowerCase().includes('after') ? 'On an empty stomach immediately on waking' : 'Only right after heavy exercise',
            'Mixed directly into hot coffee',
          ],
          explanation: `Your verified prescription notes "${fact.expectedValue}" for ${med}. Please check with your pharmacist if food timing is unclear.`,
        };
      case 'duration':
        return {
          prompt: `For how long is ${med} prescribed on this verified prescription?`,
          distractors: [
            fact.expectedValue.toLowerCase().includes('1 day') ? 'Continuous for 6 months' : 'Just 1 single day only',
            'Indefinitely without follow-up',
          ],
          explanation: `The verified prescription lists duration "${fact.expectedValue}" for ${med}. Always check with your pharmacist before stopping early or continuing past the prescribed duration.`,
        };
      case 'instructions':
      default:
        return {
          prompt: `Which documented instruction applies to ${med} on your verified prescription?`,
          distractors: [
            'Share remaining doses with family members',
            'Double the intake if symptoms feel mild',
          ],
          explanation: `The verified prescription states: "${fact.expectedValue}". Contact your pharmacist whenever instructions remain unclear.`,
        };
    }
  }

  private sanitizeQuizPayload(full: {
    quizId: string;
    prescriptionId: string;
    sourceVersion: number;
    languageCode: string;
    generationMode: 'ai_validated' | 'deterministic_fallback';
    createdAt: string;
    questions: StoredQuizQuestion[];
  }): SanitizedQuizPayload {
    return {
      quizId: full.quizId,
      prescriptionId: full.prescriptionId,
      sourceVersion: full.sourceVersion,
      languageCode: full.languageCode,
      generationMode: full.generationMode,
      createdAt: full.createdAt,
      questions: full.questions.map((q) => ({
        id: q.id,
        sourceField: q.sourceField,
        medicineIndex: q.medicineIndex,
        prompt: q.prompt,
        options: q.options,
        dontKnowIndex: q.dontKnowIndex,
      })),
    };
  }

  private extractCleanJson(text: string): string {
    let clean = text.trim();
    if (clean.startsWith('```')) {
      clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    }
    const firstBrace = clean.indexOf('{');
    const lastBrace = clean.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      return clean.slice(firstBrace, lastBrace + 1);
    }
    return clean;
  }
}

export const understandingCheckService = new UnderstandingCheckService();
