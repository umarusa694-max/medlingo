import { ocrService } from './ocrService.js';
import { pdfService } from './pdfService.js';
import { aiProvider } from '../providers/aiProvider.js';
import { medicationEducationService } from './medicationEducationService.js';
import { extractFormulation, extractStrengthIfAbsent } from '../utils/dosageCalculator.js';
import {
  prescriptionRepository as defaultRepo,
  PrescriptionRepository,
  StoredPrescriptionRecord,
} from './prescriptionRepository.js';
import { PrescriptionAnalysisResult } from '../providers/types.js';

export interface AnalyzeOptions {
  buffer: Buffer;
  mimetype: string;
  originalName: string;
  ownerUid: string;
  repository?: PrescriptionRepository;
}

export class PrescriptionService {
  /**
   * Complete prescription processing pipeline:
   * 1. Inspect file type (Image vs PDF)
   * 2. Extract text (OCR / PDF extraction)
   * 3. Send to AI (Gemini -> OpenRouter -> Grok) or offline fallback
   * 4. Persist encrypted record to SQLite under verified ownerUid (pending_verification)
   * 5. Return structured analysis & stored record
   */
  public async processPrescription(
    options: AnalyzeOptions
  ): Promise<{ analysis: PrescriptionAnalysisResult; record: StoredPrescriptionRecord }> {
    const { buffer, mimetype, originalName, ownerUid, repository } = options;

    if (!ownerUid || !ownerUid.trim()) {
      throw new Error('Verified user identity is required to process and store prescriptions.');
    }

    if (!buffer || buffer.length === 0) {
      throw new Error('Uploaded file is empty. Please provide a valid prescription image or PDF.');
    }

    let extractedText = '';
    let confidence = 0;
    let visionBuffer: Buffer | undefined = undefined;
    let visionMimetype: string | undefined = undefined;

    // A. Process PDF (digital text or scanned PDF embedded images)
    if (mimetype === 'application/pdf' || originalName.toLowerCase().endsWith('.pdf')) {
      console.log(`[PrescriptionService] Processing PDF: ${originalName} (${(buffer.length / 1024).toFixed(1)} KB)`);
      const pdfResult = await pdfService.extractTextFromPDF(buffer);
      extractedText = pdfResult.text;
      confidence = pdfResult.confidence;
      if (pdfResult.embeddedImages && pdfResult.embeddedImages.length > 0) {
        const prepared = await ocrService.prepareVisionImage(pdfResult.embeddedImages[0], 'image/jpeg');
        visionBuffer = prepared.buffer;
        visionMimetype = prepared.mimetype;
      }
    } 
    // B. Process Image (JPG, JPEG, PNG, WEBP)
    else if (
      mimetype.startsWith('image/') || 
      /\.(jpe?g|png|webp|bmp|tiff)$/i.test(originalName)
    ) {
      const isVercel = Boolean(process.env.VERCEL);
      const aiStatus = aiProvider.getStatus();
      const hasVisionAi = aiStatus.geminiConfigured || aiStatus.openrouterConfigured;

      if (isVercel && hasVisionAi) {
        // On Vercel serverless CPUs, Tesseract WASM multi-pass OCR can exceed lambda timeouts.
        // Route directly to Multimodal AI Vision for faster, more accurate handwriting & printed analysis.
        console.log(`[PrescriptionService] Vercel fast-path: routing image directly to AI Vision (${(buffer.length / 1024).toFixed(1)} KB)`);
        extractedText = '';
        confidence = 0;
      } else {
        console.log(`[PrescriptionService] Running OCR on image: ${originalName} (${(buffer.length / 1024).toFixed(1)} KB)`);
        try {
          const ocrResult = await ocrService.recognizeImage(buffer);
          extractedText = ocrResult.text;
          confidence = ocrResult.confidence;
        } catch (ocrErr) {
          console.warn('[PrescriptionService] Tesseract OCR pre-scan failed, will rely on AI Multimodal Vision directly:', ocrErr);
          extractedText = '';
          confidence = 0;
        }
      }
      const prepared = await ocrService.prepareVisionImage(buffer, mimetype);
      visionBuffer = prepared.buffer;
      visionMimetype = prepared.mimetype;
    } else {
      throw new Error(`Unsupported file type: ${mimetype}. Please upload a JPG, PNG, WEBP image or PDF document.`);
    }

    if (!extractedText && !visionBuffer) {
      throw new Error('No legible text or page image could be extracted from this PDF. Please upload a clearer PDF or a clear JPG/PNG photo.');
    }

    console.log(`[PrescriptionService] Extracted ${extractedText.length} characters (Confidence: ${Math.round(confidence)}%). Analyzing with AI Vision...`);

    // C. AI Analysis (Gemini Vision -> OpenRouter Vision -> Grok Fallback)
    let analysis: PrescriptionAnalysisResult;
    try {
      analysis = await aiProvider.analyzePrescription(
        extractedText, 
        confidence, 
        visionBuffer, 
        visionMimetype
      );
    } catch (aiErr: any) {
      console.warn('[PrescriptionService] AI analysis failed, generating safe fallback extraction:', aiErr);
      analysis = this.generateFallbackAnalysis(extractedText, confidence);
    }

    // Enforce pending verification on every new extraction
    analysis.verificationStatus = 'pending_verification';

    // D. Enrich non-uncertain medicines with verified-reference general education (never auto-verified)
    // On Vercel serverless, use instant curated verified references during initial scan to avoid hitting timeout limits.
    analysis = await medicationEducationService.enrichPrescriptionAnalysis(analysis, {
      languageCode: 'en',
      allowExternalNetwork: !Boolean(process.env.VERCEL),
    });

    // E. Persist encrypted record & encrypted original document to SQLite
    const repo = repository || defaultRepo;
    const record = repo.savePrescription(ownerUid, analysis, {
      fileName: originalName,
      mimeType: mimetype,
      buffer,
    });

    return {
      analysis,
      record,
    };
  }

  /**
   * Safe offline parser when both AI services are unavailable or quota is exceeded
   */
  private generateFallbackAnalysis(rawText: string, confidence: number): PrescriptionAnalysisResult {
    const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
    const medicines: any[] = [];

    // Strict rule-based medicine detection (requires explicit unit or dose prefix, skips header/date lines)
    const headerSkipRe = /^(?:date|tel|phone|mob|mobile|hospital|clinic|address|age|gender|sex|patient|dr\.?|mr\.?|mrs\.?|ms\.|diagnosis|rx\s*:?\s*$)/i;
    const medRegex = /(?:tab\.?|cap\.?|syrup|syr\.?|inj\.?|tablet|capsule)?\s*([A-Za-z][A-Za-z0-9\s-]{2,32}?)\s+(\d+(?:\.\d+)?\s*(?:mg|g|ml|mcg|iu|%))\b/i;

    for (const line of lines) {
      if (headerSkipRe.test(line)) continue;
      const match = line.match(medRegex);
      if (match && match[1] && match[1].trim().length > 2) {
        const medName = match[1].trim();
        const strengthOrDose = match[2] ? match[2].trim() : 'Not Specified';
        medicines.push({
          name: medName,
          medicineName: medName,
          genericName: 'Not Specified',
          strength: extractStrengthIfAbsent(medName, strengthOrDose),
          formulation: extractFormulation(medName, '', line),
          uses: 'Not Specified — verify with pharmacist',
          dosage: 'Not Specified',
          dailyDose: 'Not Specified',
          calculatedDailyDose: null,
          frequency: 'Not Specified — verify with pharmacist',
          timing: 'Not Specified',
          duration: 'Not Specified',
          description: 'Extracted via optical character recognition without AI confirmation.',
          shortDescription: 'Extracted via optical character recognition without AI confirmation.',
          sideEffects: [],
          warnings: ['Unverified OCR extraction. Verify medicine name, dosage, and frequency with a licensed pharmacist or doctor.'],
          doctorInstructions: line,
          uncertaintyFlag: true,
          education: {
            status: 'uncertain_skipped',
            medicineUsage: '',
            foodRelationGuidance: '',
            recommendedFoods: [],
            avoidFoodsDrinksSupplements: [],
            commonSideEffects: [],
            seriousWarningsAndEmergencySigns: [],
            precautions: [],
            requiresClinicalAdviceFor: [],
            quickSummary: '',
            sources: [],
            languageCode: 'en',
            retrievedAt: new Date().toISOString().slice(0, 10),
            educationVersion: 1,
            isVerifiedByPharmacist: false,
          },
        });
      }
    }

    const fallbackList = medicines.length > 0 ? medicines : [
      {
        name: 'Uncertain Medication',
        medicineName: 'Uncertain Medication',
        genericName: 'Not Specified',
        strength: 'Not Specified',
        formulation: 'Not Specified',
        uses: 'Please refer to physical prescription',
        dosage: 'Not Specified',
        dailyDose: 'Not Specified',
        calculatedDailyDose: null,
        frequency: 'Not Specified — verify with pharmacist',
        timing: 'Not Specified',
        duration: 'Not Specified',
        description: 'Could not structure automated AI medicine breakdown.',
        shortDescription: 'Could not structure automated AI medicine breakdown.',
        sideEffects: [],
        warnings: ['Always consult a pharmacist before taking unverified medicines.'],
        doctorInstructions: lines.slice(0, 3).join('; '),
        uncertaintyFlag: true,
        education: {
          status: 'uncertain_skipped',
          medicineUsage: '',
          foodRelationGuidance: '',
          recommendedFoods: [],
          avoidFoodsDrinksSupplements: [],
          commonSideEffects: [],
          seriousWarningsAndEmergencySigns: [],
          precautions: [],
          requiresClinicalAdviceFor: [],
          quickSummary: '',
          sources: [],
          languageCode: 'en',
          retrievedAt: new Date().toISOString().slice(0, 10),
          educationVersion: 1,
          isVerifiedByPharmacist: false,
        },
      }
    ];

    return {
      prescriptionDetails: {
        medicineName: fallbackList.map(m => m.name).join(', '),
        doctorName: 'Not Specified',
        hospitalName: 'Not Specified',
        patientName: 'Not Specified',
        prescriptionDate: 'Not Specified',
        instructions: 'Extracted text via offline OCR. Please verify all medications with your pharmacist.',
      },
      medicineAnalysis: fallbackList,
      medicines: fallbackList,
      doctorName: 'Not Specified',
      clinicOrHospital: 'Not Specified',
      patientName: 'Not Specified',
      date: 'Not Specified',
      generalInstructions: 'Extracted text via offline OCR. Please verify all medications with your pharmacist.',
      warningsAndAdvice: [
        'AI servers could not be reached. Results extracted directly via OCR.',
        'Always verify all prescription information with a certified medical professional.'
      ],
      dietaryRestrictions: [],
      followUp: 'Not Specified',
      ocrConfidence: Math.round(confidence),
      extractedRawText: rawText,
      isUncertain: true,
      uncertaintyNotes: ['Offline fallback used. Please verify with a doctor or pharmacist.'],
      verificationStatus: 'pending_verification',
      providerUsed: 'offline_rules',
    };
  }
}

export const prescriptionService = new PrescriptionService();

