import { aiProvider, AIServiceError } from '../providers/aiProvider.js';
import { medicationEducationService } from './medicationEducationService.js';
import { medicalDomainValidator } from './medicalDomainValidator.js';
import {
  getLocalizedFallbackFollowUps,
  matchesTargetLanguageScript,
  normalizeSupportedChatLanguage,
} from './chatLanguage.js';

function isPlaceholderValue(val: unknown): boolean {
  if (typeof val !== 'string') return true;
  const low = val.trim().toLowerCase();
  return !low || low === 'not specified' || low === 'n/a' || low === 'unknown' || low === 'null';
}

function collectTranslatableClinicalStrings(payload: any): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const out: string[] = [];
  const pushIfText = (v: unknown) => {
    if (typeof v === 'string' && !isPlaceholderValue(v) && /[A-Za-z\u0600-\u0DFF]/.test(v)) {
      out.push(v.trim());
    }
  };
  pushIfText(payload.prescriptionDetails?.instructions);
  pushIfText(payload.generalInstructions);
  pushIfText(payload.followUp);
  if (Array.isArray(payload.warningsAndAdvice)) payload.warningsAndAdvice.forEach(pushIfText);
  if (Array.isArray(payload.dietaryRestrictions)) payload.dietaryRestrictions.forEach(pushIfText);

  const meds = Array.isArray(payload.medicineAnalysis) && payload.medicineAnalysis.length > 0
    ? payload.medicineAnalysis
    : Array.isArray(payload.medicines)
      ? payload.medicines
      : [];
  for (const m of meds) {
    if (!m || typeof m !== 'object') continue;
    pushIfText(m.formulation);
    pushIfText(m.uses);
    pushIfText(m.dailyDose || m.dosage);
    pushIfText(m.calculatedDailyDose);
    pushIfText(m.frequency);
    pushIfText(m.timing);
    pushIfText(m.duration);
    pushIfText(m.shortDescription || m.description);
    pushIfText(m.doctorInstructions);
    if (Array.isArray(m.sideEffects)) m.sideEffects.forEach(pushIfText);
    if (Array.isArray(m.warnings)) m.warnings.forEach(pushIfText);
    if (m.education?.status === 'available') {
      pushIfText(m.education.medicineUsage);
      pushIfText(m.education.quickSummary);
    }
  }
  return out;
}

/**
 * Verifies a translated structured prescription genuinely contains native target-language script
 * rather than silently echoing untranslated English prose.
 */
export function isStructuredTranslationLocalized(payload: any, targetLanguageCode: string): boolean {
  const normalizedTarget = normalizeSupportedChatLanguage(targetLanguageCode);
  if (!normalizedTarget || normalizedTarget === 'en') return Boolean(payload && typeof payload === 'object');
  if (!payload || typeof payload !== 'object') return false;

  const clinicalStrings = collectTranslatableClinicalStrings(payload);
  const combined = clinicalStrings.join(' ').trim();
  const alphaLen = combined.replace(/[^A-Za-z\u0600-\u0DFF]/g, '').length;
  if (alphaLen < 12) return true; // Only placeholders / pure numbers present
  return matchesTargetLanguageScript(combined, normalizedTarget);
}

export interface SupportedLanguage {
  code: string;
  name: string;
  nativeName: string;
}

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
];

export class TranslationService {
  /**
   * Manual Medical Translation with strict semantic healthcare-domain validation.
   * Rejects unrelated content (HTTP 422 NON_MEDICAL_CONTENT) and vague inputs needing
   * medical context (HTTP 422 HEALTHCARE_CONTEXT_REQUIRED) before any translation runs.
   */
  public async translateManualText(
    text: string,
    targetLanguageCode: string,
    sourceLanguageCode?: string
  ): Promise<{ translated: string; language: SupportedLanguage }> {
    const sourceLang = sourceLanguageCode
      ? SUPPORTED_LANGUAGES.find((l) => l.code === sourceLanguageCode)
      : undefined;
    const sourceDescriptor = sourceLang ? `${sourceLang.name} (${sourceLang.nativeName})` : sourceLanguageCode;

    // 1. Strict server-side semantic domain validation (even when source === target)
    await medicalDomainValidator.validateOrThrow(text, sourceDescriptor);

    // 2. If user typed Romanized/ASCII text with a non-English source === target (e.g. Roman Telugu -> te),
    //    do not short-circuit verbatim return so it gets converted into natural native script.
    const isAsciiOnly = /^[\x00-\x7F]+$/.test(text.trim());
    const effectiveSource =
      sourceLanguageCode && sourceLanguageCode === targetLanguageCode && targetLanguageCode !== 'en' && isAsciiOnly
        ? undefined
        : sourceLanguageCode;

    const result = await this.translate(text, targetLanguageCode, effectiveSource);
    const translatedText =
      typeof result.translated === 'string'
        ? result.translated.trim()
        : JSON.stringify(result.translated);

    return {
      translated: translatedText,
      language: result.language,
    };
  }

  /**
   * Translate medical text or structured prescription JSON into a target language
   */
  public async translate(
    content: any, 
    targetLanguageCode: string, 
    sourceLanguageCode?: string
  ): Promise<{ translated: any; language: SupportedLanguage }> {
    const targetLang = SUPPORTED_LANGUAGES.find(l => l.code === targetLanguageCode) || {
      code: targetLanguageCode,
      name: targetLanguageCode,
      nativeName: targetLanguageCode,
    };

    const sourceLang = sourceLanguageCode 
      ? (SUPPORTED_LANGUAGES.find(l => l.code === sourceLanguageCode) || {
          code: sourceLanguageCode,
          name: sourceLanguageCode,
          nativeName: sourceLanguageCode,
        })
      : undefined;

    // If source and target are explicitly the same language, no translation needed
    if (sourceLang && sourceLang.code === targetLang.code) {
      return { translated: content, language: targetLang };
    }

    const targetDescriptor = `${targetLang.name} (${targetLang.nativeName})`;
    const sourceDescriptor = sourceLang ? `${sourceLang.name} (${sourceLang.nativeName})` : undefined;

    // Structured Prescription translation: compact canonical payload, strict script check, and separated verified-reference education
    if (content && typeof content === 'object' && (Array.isArray(content.medicineAnalysis) || Array.isArray(content.medicines))) {
      const medsOrig =
        Array.isArray(content.medicineAnalysis) && content.medicineAnalysis.length > 0
          ? content.medicineAnalysis
          : content.medicines || [];

      const origDetails = content.prescriptionDetails || {};
      const origInstructions = origDetails.instructions || content.generalInstructions || 'Not Specified';

      // Compact payload without redundant arrays, raw OCR text, or placeholder strings
      const compactForLlm = {
        prescriptionDetails: {
          doctorName: origDetails.doctorName || content.doctorName || 'Not Specified',
          hospitalName: origDetails.hospitalName || content.clinicOrHospital || 'Not Specified',
          patientName: origDetails.patientName || content.patientName || 'Not Specified',
          prescriptionDate: origDetails.prescriptionDate || content.date || 'Not Specified',
          instructions: origInstructions,
        },
        medicines: medsOrig.map((m: any) => ({
          medicineNameReferenceOnly: m.medicineName || m.name || 'Not Specified',
          formulation: m.formulation || 'Not Specified',
          uses: m.uses || 'Not Specified',
          dailyDose: m.dailyDose || m.dosage || 'Not Specified',
          calculatedDailyDose: m.calculatedDailyDose || null,
          frequency: m.frequency || 'Not Specified',
          timing: m.timing || 'Not Specified',
          duration: m.duration || 'Not Specified',
          shortDescription: m.shortDescription || m.description || 'Not Specified',
          sideEffects: Array.isArray(m.sideEffects) ? m.sideEffects : [],
          warnings: Array.isArray(m.warnings) ? m.warnings : [],
          doctorInstructions: m.doctorInstructions || 'Not Specified',
        })),
        warningsAndAdvice: Array.isArray(content.warningsAndAdvice) ? content.warningsAndAdvice : [],
        dietaryRestrictions: Array.isArray(content.dietaryRestrictions) ? content.dietaryRestrictions : [],
        followUp: content.followUp || 'Not Specified',
      };

      let translated = await aiProvider.translateMedicalContent(
        compactForLlm,
        targetDescriptor,
        sourceDescriptor
      );

      if (!isStructuredTranslationLocalized(translated, targetLang.code)) {
        translated = await aiProvider.translateMedicalContent(
          compactForLlm,
          `${targetDescriptor} — STRICTLY USE ${targetLang.nativeName} NATIVE SCRIPT FOR EVERY INSTRUCTION, FREQUENCY, TIMING, DURATION, SIDE EFFECT, AND WARNING. DO NOT LEAVE ENGLISH PROSE.`,
          sourceDescriptor
        );
      }

      if (!isStructuredTranslationLocalized(translated, targetLang.code)) {
        throw new AIServiceError('Prescription translation did not produce target language text.');
      }

      const transMeds =
        Array.isArray(translated?.medicines)
          ? translated.medicines
          : Array.isArray(translated?.medicineAnalysis)
            ? translated.medicineAnalysis
            : [];

      const preservePlaceholderOrVal = (origVal: any, transVal: any) => {
        if (isPlaceholderValue(origVal)) return 'Not Specified';
        return !isPlaceholderValue(transVal) ? String(transVal).trim() : String(origVal).trim();
      };

      const enrichedTransMeds = await Promise.all(
        medsOrig.map(async (origMed: any, idx: number) => {
          const tm = transMeds[idx] || {};
          const edu = await medicationEducationService.getEducationForMedicine(origMed, {
            ocrConfidence: Number(content.ocrConfidence ?? 100),
            languageCode: targetLang.code,
          });
          const localizedDose = preservePlaceholderOrVal(origMed.dailyDose || origMed.dosage, tm.dailyDose || tm.dosage);
          const localizedDesc = preservePlaceholderOrVal(origMed.shortDescription || origMed.description, tm.shortDescription || tm.description);
          const localizedDailyTotal =
            origMed.calculatedDailyDose && typeof tm.calculatedDailyDose === 'string' && tm.calculatedDailyDose.trim()
              ? tm.calculatedDailyDose.trim()
              : origMed.calculatedDailyDose ?? null;

          return {
            ...origMed,
            name: origMed.name || origMed.medicineName,
            medicineName: origMed.medicineName || origMed.name,
            genericName: origMed.genericName || 'Not Specified',
            strength: origMed.strength ?? 'Not Specified',
            formulation: preservePlaceholderOrVal(origMed.formulation, tm.formulation),
            uses: preservePlaceholderOrVal(origMed.uses, tm.uses),
            dosage: localizedDose,
            dailyDose: localizedDose,
            calculatedDailyDose: localizedDailyTotal,
            frequency: preservePlaceholderOrVal(origMed.frequency, tm.frequency),
            timing: preservePlaceholderOrVal(origMed.timing, tm.timing),
            duration: preservePlaceholderOrVal(origMed.duration, tm.duration),
            description: localizedDesc,
            shortDescription: localizedDesc,
            sideEffects: Array.isArray(tm.sideEffects) && tm.sideEffects.length > 0 ? tm.sideEffects.map(String) : (origMed.sideEffects || []),
            warnings: Array.isArray(tm.warnings) && tm.warnings.length > 0 ? tm.warnings.map(String) : (origMed.warnings || []),
            doctorInstructions: preservePlaceholderOrVal(origMed.doctorInstructions, tm.doctorInstructions),
            uncertaintyFlag: Boolean(origMed.uncertaintyFlag),
            education: edu,
          };
        })
      );

      const tDetails = translated?.prescriptionDetails || {};
      const finalDetails = {
        medicineName: enrichedTransMeds.map((m: any) => m.medicineName).join(', ') || 'Not Specified',
        doctorName: preservePlaceholderOrVal(origDetails.doctorName || content.doctorName, tDetails.doctorName),
        hospitalName: preservePlaceholderOrVal(origDetails.hospitalName || content.clinicOrHospital, tDetails.hospitalName),
        patientName: preservePlaceholderOrVal(origDetails.patientName || content.patientName, tDetails.patientName),
        prescriptionDate: preservePlaceholderOrVal(origDetails.prescriptionDate || content.date, tDetails.prescriptionDate),
        instructions: preservePlaceholderOrVal(origInstructions, tDetails.instructions),
      };

      return {
        translated: {
          ...content,
          prescriptionDetails: finalDetails,
          doctorName: finalDetails.doctorName,
          clinicOrHospital: finalDetails.hospitalName,
          patientName: finalDetails.patientName,
          date: finalDetails.prescriptionDate,
          generalInstructions: finalDetails.instructions,
          medicineAnalysis: enrichedTransMeds,
          medicines: enrichedTransMeds,
          warningsAndAdvice:
            Array.isArray(translated?.warningsAndAdvice) && translated.warningsAndAdvice.length > 0
              ? translated.warningsAndAdvice.map(String)
              : (content.warningsAndAdvice || []),
          dietaryRestrictions:
            Array.isArray(translated?.dietaryRestrictions) && translated.dietaryRestrictions.length > 0
              ? translated.dietaryRestrictions.map(String)
              : (content.dietaryRestrictions || []),
          followUp: preservePlaceholderOrVal(content.followUp, translated?.followUp),
        },
        language: targetLang,
      };
    }

    const translated = await aiProvider.translateMedicalContent(
      content,
      targetDescriptor,
      sourceDescriptor
    );

    // Structured Health Assistant message translation ({ reply, suggestedFollowUps })
    if (content && typeof content === 'object' && typeof content.reply === 'string') {
      const normalizedTarget = normalizeSupportedChatLanguage(targetLang.code) || 'en';
      let replyText =
        translated && typeof translated === 'object' && typeof translated.reply === 'string' && translated.reply.trim()
          ? translated.reply.trim()
          : typeof translated === 'string' && translated.trim()
            ? translated.trim()
            : '';

      if (!replyText || !matchesTargetLanguageScript(replyText, normalizedTarget)) {
        const plainRetry = await aiProvider.translateMedicalContent(
          content.reply,
          targetDescriptor,
          sourceDescriptor
        );
        if (typeof plainRetry === 'string' && plainRetry.trim() && matchesTargetLanguageScript(plainRetry, normalizedTarget)) {
          replyText = plainRetry.trim();
        }
      }

      if (!replyText) {
        throw new Error("We're unable to process your request right now. Please try again in a moment.");
      }

      let followUps: string[] = [];
      if (translated && typeof translated === 'object' && Array.isArray(translated.suggestedFollowUps)) {
        followUps = translated.suggestedFollowUps
          .map((q: any) => String(q || '').trim())
          .filter(Boolean);
      }
      if (
        Array.isArray(content.suggestedFollowUps) &&
        content.suggestedFollowUps.length > 0 &&
        (followUps.length === 0 || followUps.some((q) => !matchesTargetLanguageScript(q, normalizedTarget)))
      ) {
        followUps = getLocalizedFallbackFollowUps(normalizedTarget);
      }

      return {
        translated: {
          reply: replyText,
          suggestedFollowUps: followUps,
        },
        language: targetLang,
      };
    }

    return {
      translated,
      language: targetLang,
    };
  }


  public getSupportedLanguages(): SupportedLanguage[] {
    return SUPPORTED_LANGUAGES;
  }
}

export const translationService = new TranslationService();

