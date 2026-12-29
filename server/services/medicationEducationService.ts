import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { db as defaultDb } from '../db/database.js';
import { CryptoService, cryptoService as defaultCrypto } from './cryptoService.js';
import { aiProvider } from '../providers/aiProvider.js';
import {
  CHAT_LANGUAGE_CATALOG,
  matchesTargetLanguageScript,
  normalizeSupportedChatLanguage,
} from './chatLanguage.js';
import {
  MedicationSourceReference,
  MedicineEducationInfo,
  MedicineItem,
  PrescriptionAnalysisResult,
} from '../providers/types.js';

interface CuratedDrugEntry {
  id: string;
  canonicalName: string;
  aliases: string[];
  medicineUsage: string;
  foodRelationGuidance: string;
  recommendedFoods: string[];
  avoidFoodsDrinksSupplements: string[];
  commonSideEffects: string[];
  seriousWarningsAndEmergencySigns: string[];
  precautions: string[];
  requiresClinicalAdviceFor: string[];
  quickSummary: string;
  sources: Array<{ sourceName: string; title: string; url: string }>;
}

const EDUCATION_VERSION = 1;
const REF_FILE = path.resolve(process.cwd(), 'server/data/verifiedDrugReferences.json');

const UNSAFE_EDUCATION_PHRASES = [
  /(?<!if\s)(?<!whether\s)(?<!unless\s)(?<!know\s)\byou\s+(?:definitely\s+|probably\s+)?have\b/i,
  /\byou\s+(?:are|were|have\s+been)\s+diagnosed\b/i,
  /\byou\s+suffer\s+from\b/i,
  /\bstop\s+taking\s+(?:your|this)\b/i,
  /\bdiscontinue\s+(?:your|this)\b/i,
  /\bincrease\s+(?:your|the)\s+dose\b/i,
  /\bdouble\s+(?:your|the)\s+dose\b/i,
  /\breplace\s+(?:it\s+)?with\b/i,
  /\bswitch\s+(?:directly\s+)?to\b/i,
];

const ALLOWED_SOURCE_HOSTS = new Set([
  'medlineplus.gov',
  'dailymed.nlm.nih.gov',
  'open.fda.gov',
  'www.fda.gov',
  'rxnav.nlm.nih.gov',
]);

export function normalizeDrugLookupTerm(name?: string, generic?: string): string {
  const clean = (s?: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/\b(tab|tablet|tablets|cap|capsule|capsules|syr|syrup|inj|injection|susp|drops|gel|cream|ointment|sr|er|xr|cr|mr|plus|forte)\b/gi, ' ')
      .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b/gi, ' ')
      .replace(/[^a-z\s+]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const gen = clean(generic);
  if (gen && gen !== 'not specified' && !gen.includes('uncertain')) {
    return gen;
  }
  const nm = clean(name);
  if (!nm || nm === 'not specified' || nm.includes('uncertain') || nm.includes('verify')) {
    return '';
  }
  return nm;
}

export function isTrustedReferenceUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' && ALLOWED_SOURCE_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function validateEducationPayload(payload: any): payload is MedicineEducationInfo {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.status !== 'available') return false;
  if (typeof payload.medicineUsage !== 'string' || !payload.medicineUsage.trim()) return false;
  if (typeof payload.foodRelationGuidance !== 'string' || !payload.foodRelationGuidance.trim()) return false;
  if (typeof payload.quickSummary !== 'string' || !payload.quickSummary.trim()) return false;

  const listFields = [
    payload.recommendedFoods,
    payload.avoidFoodsDrinksSupplements,
    payload.commonSideEffects,
    payload.seriousWarningsAndEmergencySigns,
    payload.precautions,
    payload.requiresClinicalAdviceFor,
  ];
  for (const lf of listFields) {
    if (!Array.isArray(lf)) return false;
  }

  if (!Array.isArray(payload.sources) || payload.sources.length === 0) return false;
  for (const src of payload.sources) {
    if (!src || typeof src.url !== 'string' || !isTrustedReferenceUrl(src.url)) return false;
  }

  const combinedText = [
    payload.medicineUsage,
    payload.foodRelationGuidance,
    payload.quickSummary,
    ...(payload.recommendedFoods || []),
    ...(payload.avoidFoodsDrinksSupplements || []),
    ...(payload.commonSideEffects || []),
    ...(payload.seriousWarningsAndEmergencySigns || []),
    ...(payload.precautions || []),
  ].join(' ');

  for (const banned of UNSAFE_EDUCATION_PHRASES) {
    if (banned.test(combinedText)) return false;
  }

  return true;
}

function capTwoSentences(text: string): string {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return sentences.slice(0, 2).join(' ');
}

export class MedicationEducationService {
  private db: Database.Database;
  private crypto: CryptoService;
  private curatedCatalog: CuratedDrugEntry[] = [];

  constructor(database?: Database.Database, crypto?: CryptoService) {
    this.db = database || defaultDb;
    this.crypto = crypto || defaultCrypto;
    this.loadCuratedCatalog();
  }

  private loadCuratedCatalog() {
    try {
      if (fs.existsSync(REF_FILE)) {
        this.curatedCatalog = JSON.parse(fs.readFileSync(REF_FILE, 'utf8'));
      }
    } catch (err) {
      console.warn('[MedicationEducationService] Failed loading reference catalog:', err);
      this.curatedCatalog = [];
    }
  }

  private findCuratedEntry(name?: string, generic?: string): CuratedDrugEntry | null {
    const candidates = [
      normalizeDrugLookupTerm(generic, ''),
      normalizeDrugLookupTerm(name, ''),
      String(generic || '').toLowerCase(),
      String(name || '').toLowerCase(),
    ].filter(Boolean);

    for (const entry of this.curatedCatalog) {
      for (const cand of candidates) {
        if (
          entry.aliases.some((alias) => cand.includes(alias)) ||
          cand.includes(entry.id)
        ) {
          return entry;
        }
      }
    }
    return null;
  }

  private isEducationInLanguage(payload: MedicineEducationInfo, languageCode: string): boolean {
    const norm = normalizeSupportedChatLanguage(languageCode);
    if (!norm || norm === 'en') return true;
    const sample = `${payload.medicineUsage || ''} ${payload.quickSummary || ''}`.trim();
    return matchesTargetLanguageScript(sample, norm);
  }

  private readCache(normalizedKey: string, languageCode: string): MedicineEducationInfo | null {
    const cacheKey = `${normalizedKey}::${languageCode}::v${EDUCATION_VERSION}`;
    try {
      const row = this.db
        .prepare('SELECT payload_enc FROM medication_education_cache WHERE cache_key = ?')
        .get(cacheKey) as { payload_enc: string } | undefined;
      if (!row) return null;
      const parsed = JSON.parse(this.crypto.decrypt(row.payload_enc));
      if (validateEducationPayload(parsed) && this.isEducationInLanguage(parsed, languageCode)) {
        return { ...parsed, isVerifiedByPharmacist: false };
      }
    } catch {
      // Ignore corrupt or untranslated cache entries cleanly
    }
    return null;
  }

  private writeCache(normalizedKey: string, languageCode: string, info: MedicineEducationInfo) {
    if (!validateEducationPayload(info) || !this.isEducationInLanguage(info, languageCode)) return;
    const cacheKey = `${normalizedKey}::${languageCode}::v${EDUCATION_VERSION}`;
    const now = new Date().toISOString();
    const sourceNames = info.sources.map((s) => s.sourceName);
    try {
      const enc = this.crypto.encrypt(JSON.stringify(info));
      this.db
        .prepare(`
          INSERT INTO medication_education_cache (
            cache_key, normalized_drug_name, language_code, education_version,
            source_names_json, retrieved_at, payload_enc, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(cache_key) DO UPDATE SET
            source_names_json = excluded.source_names_json,
            retrieved_at = excluded.retrieved_at,
            payload_enc = excluded.payload_enc,
            updated_at = excluded.updated_at
        `)
        .run(
          cacheKey,
          normalizedKey,
          languageCode,
          EDUCATION_VERSION,
          JSON.stringify(sourceNames),
          info.retrievedAt,
          enc,
          now,
          now
        );
    } catch (err) {
      console.warn('[MedicationEducationService] Failed writing encrypted cache:', err);
    }
  }

  /**
   * Queries official NIH/NLM DailyMed, MedlinePlus Connect, and OpenFDA Label APIs
   * strictly using the normalized drug query string (never patient PII).
   */
  private async fetchOfficialNlmAndFdaLabel(drugQuery: string): Promise<{
    sources: MedicationSourceReference[];
    labelSummaryText: string;
  } | null> {
    const today = new Date().toISOString().slice(0, 10);
    const sources: MedicationSourceReference[] = [];
    const snippets: string[] = [];

    // Query MedlinePlus, OpenFDA, and DailyMed in parallel to cut latency ~3x
    const mlPromise = (async () => {
      const mlRes = await fetch(
        `https://connect.medlineplus.gov/service?mainSearchCriteria.v.cs=2.16.840.1.113883.6.88&mainSearchCriteria.v.dn=${encodeURIComponent(drugQuery)}&knowledgeResponseType=application/json`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (!mlRes.ok) return null;
      const mj: any = await mlRes.json();
      const entry = mj?.feed?.entry?.[0];
      const href = entry?.link?.[0]?.href;
      if (href && isTrustedReferenceUrl(href)) {
        return {
          sourceName: 'MedlinePlus (NIH NLM)',
          title: entry?.title?._value || `${drugQuery} — MedlinePlus`,
          url: href.split('?')[0],
          retrievedAt: today,
        } as MedicationSourceReference;
      }
      return null;
    })();

    const fdaPromise = (async () => {
      const q = `openfda.generic_name:"${drugQuery}"+OR+openfda.brand_name:"${drugQuery}"`;
      const fdaRes = await fetch(
        `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(q)}&limit=1`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (!fdaRes.ok) return null;
      const fj: any = await fdaRes.json();
      const rec = fj?.results?.[0];
      if (!rec) return null;
      const localSnippets: string[] = [];
      const pick = (arr: any, label: string) => {
        if (Array.isArray(arr) && arr[0]) {
          localSnippets.push(`${label}: ${String(arr[0]).slice(0, 900)}`);
        }
      };
      pick(rec.indications_and_usage, 'INDICATIONS_AND_USAGE');
      pick(rec.dosage_and_administration, 'FOOD_AND_ADMINISTRATION');
      pick(rec.adverse_reactions, 'ADVERSE_REACTIONS');
      pick(rec.warnings_and_cautions || rec.boxed_warning || rec.warnings, 'WARNINGS');
      pick(rec.drug_interactions, 'INTERACTIONS');
      pick(rec.use_in_specific_populations, 'SPECIFIC_POPULATIONS');
      return {
        fdaSetId: typeof rec.set_id === 'string' && rec.set_id.trim() ? rec.set_id.trim() : null,
        snippets: localSnippets,
      };
    })();

    const dmPromise = (async () => {
      const dmRes = await fetch(
        `https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?drug_name=${encodeURIComponent(drugQuery)}&pagesize=1`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (!dmRes.ok) return null;
      const dj: any = await dmRes.json();
      const row = dj?.data?.[0];
      if (!row?.setid) return null;
      return {
        setid: String(row.setid),
        title: row?.title ? String(row.title).slice(0, 90) : `${drugQuery} — Official Drug Label`,
      };
    })();

    const [mlSettled, fdaSettled, dmSettled] = await Promise.allSettled([
      mlPromise,
      fdaPromise,
      dmPromise,
    ]);

    if (mlSettled.status === 'fulfilled' && mlSettled.value) {
      sources.push(mlSettled.value);
    }

    let fdaSetId: string | null = null;
    if (fdaSettled.status === 'fulfilled' && fdaSettled.value) {
      fdaSetId = fdaSettled.value.fdaSetId;
      snippets.push(...fdaSettled.value.snippets);
    }

    if (dmSettled.status === 'fulfilled' && dmSettled.value) {
      sources.push({
        sourceName: 'DailyMed (NIH NLM)',
        title: dmSettled.value.title,
        url: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(dmSettled.value.setid)}`,
        retrievedAt: today,
      });
    } else if (fdaSetId) {
      sources.push({
        sourceName: 'DailyMed (NIH NLM)',
        title: `${drugQuery} — Official Drug Label`,
        url: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(fdaSetId)}`,
        retrievedAt: today,
      });
    }

    if (sources.length === 0 || snippets.length === 0) {
      return null;
    }

    return {
      sources,
      labelSummaryText: snippets.join('\n\n'),
    };
  }

  /**
   * Builds English or localized MedicineEducationInfo for one medicine, strictly gated on uncertainty.
   */
  public async getEducationForMedicine(
    med: MedicineItem,
    options?: {
      ocrConfidence?: number;
      languageCode?: string;
      allowExternalNetwork?: boolean;
    }
  ): Promise<MedicineEducationInfo> {
    const languageCode = options?.languageCode || 'en';
    const retrievedAt = new Date().toISOString().slice(0, 10);
    const ocrConf = options?.ocrConfidence ?? 100;

    const normalizedKey = normalizeDrugLookupTerm(med.medicineName || med.name, med.genericName);
    if (med.uncertaintyFlag || ocrConf < 60 || !normalizedKey) {
      return {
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
        languageCode,
        retrievedAt,
        educationVersion: EDUCATION_VERSION,
        isVerifiedByPharmacist: false,
      };
    }

    // 1. Check encrypted cache in requested language
    const cachedTarget = this.readCache(normalizedKey, languageCode);
    if (cachedTarget) return cachedTarget;

    // 2. Obtain authoritative English base education (cache -> curated -> live NLM/FDA + validated AI)
    let englishEdu = languageCode !== 'en' ? this.readCache(normalizedKey, 'en') : null;

    if (!englishEdu) {
      const curated = this.findCuratedEntry(med.medicineName || med.name, med.genericName);
      if (curated) {
        englishEdu = {
          status: 'available',
          medicineUsage: curated.medicineUsage,
          foodRelationGuidance: curated.foodRelationGuidance,
          recommendedFoods: curated.recommendedFoods,
          avoidFoodsDrinksSupplements: curated.avoidFoodsDrinksSupplements,
          commonSideEffects: curated.commonSideEffects,
          seriousWarningsAndEmergencySigns: curated.seriousWarningsAndEmergencySigns,
          precautions: curated.precautions,
          requiresClinicalAdviceFor: curated.requiresClinicalAdviceFor,
          quickSummary: capTwoSentences(curated.quickSummary),
          sources: curated.sources.map((s) => ({ ...s, retrievedAt })),
          languageCode: 'en',
          retrievedAt,
          educationVersion: EDUCATION_VERSION,
          isVerifiedByPharmacist: false,
        };
        this.writeCache(normalizedKey, 'en', englishEdu);
      } else if (options?.allowExternalNetwork !== false) {
        const official = await this.fetchOfficialNlmAndFdaLabel(normalizedKey);
        if (official) {
          try {
            const systemPrompt = `You are a medical reference summarizer. Summarize ONLY facts explicitly present in the provided official FDA/DailyMed drug label excerpt.
CRITICAL SAFETY RULES:
- Never diagnose or assume the patient has a specific disease (say "Generally used to...").
- Never advise changing doses, stopping prescribed medicines, or substituting another medicine.
- Never fabricate food restrictions or recommendations; set recommendedFoods to [] if no specific food guidance applies.
- Write simple, everyday patient-friendly English.
- quickSummary MUST be exactly 2 concise sentences covering general purpose and essential safety.
RETURN ONLY VALID JSON:
{
  "medicineUsage": "string",
  "foodRelationGuidance": "string",
  "recommendedFoods": ["string"],
  "avoidFoodsDrinksSupplements": ["string"],
  "commonSideEffects": ["string"],
  "seriousWarningsAndEmergencySigns": ["string"],
  "precautions": ["string"],
  "requiresClinicalAdviceFor": ["string"],
  "quickSummary": "string"
}`;
            const userPrompt = `Medicine Reference Name: ${normalizedKey}\n\nOfficial FDA Drug Label Excerpts:\n${official.labelSummaryText}`;
            const { text } = await aiProvider.generateCompletion(systemPrompt, userPrompt, undefined, undefined, { expectJson: true });
            const clean = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
            const parsed = JSON.parse(clean);
            const candidate: MedicineEducationInfo = {
              status: 'available',
              medicineUsage: String(parsed.medicineUsage || '').trim(),
              foodRelationGuidance: String(parsed.foodRelationGuidance || 'Not specified in label reference.').trim(),
              recommendedFoods: Array.isArray(parsed.recommendedFoods) ? parsed.recommendedFoods.map(String).filter(Boolean) : [],
              avoidFoodsDrinksSupplements: Array.isArray(parsed.avoidFoodsDrinksSupplements) ? parsed.avoidFoodsDrinksSupplements.map(String).filter(Boolean) : [],
              commonSideEffects: Array.isArray(parsed.commonSideEffects) ? parsed.commonSideEffects.map(String).filter(Boolean) : [],
              seriousWarningsAndEmergencySigns: Array.isArray(parsed.seriousWarningsAndEmergencySigns) ? parsed.seriousWarningsAndEmergencySigns.map(String).filter(Boolean) : [],
              precautions: Array.isArray(parsed.precautions) ? parsed.precautions.map(String).filter(Boolean) : [],
              requiresClinicalAdviceFor: Array.isArray(parsed.requiresClinicalAdviceFor) ? parsed.requiresClinicalAdviceFor.map(String).filter(Boolean) : ['Kidney or liver function', 'Pregnancy or breastfeeding', 'Allergies and other medicines'],
              quickSummary: capTwoSentences(String(parsed.quickSummary || '').trim()),
              sources: official.sources,
              languageCode: 'en',
              retrievedAt,
              educationVersion: EDUCATION_VERSION,
              isVerifiedByPharmacist: false,
            };
            if (validateEducationPayload(candidate)) {
              englishEdu = candidate;
              this.writeCache(normalizedKey, 'en', englishEdu);
            }
          } catch (err) {
            console.warn('[MedicationEducationService] Live label AI structuring unavailable:', err instanceof Error ? err.message : err);
          }
        }
      }
    }

    if (!englishEdu) {
      return {
        status: 'unavailable',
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
        languageCode,
        retrievedAt,
        educationVersion: EDUCATION_VERSION,
        isVerifiedByPharmacist: false,
      };
    }

    if (languageCode === 'en') {
      return englishEdu;
    }

    // 3. Translate ONLY descriptive text to target language (never touch URLs or numeric limits)
    const normTarget = normalizeSupportedChatLanguage(languageCode) || 'en';
    const langMeta = CHAT_LANGUAGE_CATALOG[normTarget];
    const targetDescriptor = `${langMeta.name} (${langMeta.nativeName})`;

    const buildLocalizedFromRaw = (translatedText: any): MedicineEducationInfo | null => {
      if (!translatedText || typeof translatedText !== 'object' || !translatedText.medicineUsage) return null;
      const localized: MedicineEducationInfo = {
        status: 'available',
        medicineUsage: String(translatedText.medicineUsage),
        foodRelationGuidance: String(translatedText.foodRelationGuidance || englishEdu!.foodRelationGuidance),
        recommendedFoods: Array.isArray(translatedText.recommendedFoods) ? translatedText.recommendedFoods.map(String) : englishEdu!.recommendedFoods,
        avoidFoodsDrinksSupplements: Array.isArray(translatedText.avoidFoodsDrinksSupplements) ? translatedText.avoidFoodsDrinksSupplements.map(String) : englishEdu!.avoidFoodsDrinksSupplements,
        commonSideEffects: Array.isArray(translatedText.commonSideEffects) ? translatedText.commonSideEffects.map(String) : englishEdu!.commonSideEffects,
        seriousWarningsAndEmergencySigns: Array.isArray(translatedText.seriousWarningsAndEmergencySigns) ? translatedText.seriousWarningsAndEmergencySigns.map(String) : englishEdu!.seriousWarningsAndEmergencySigns,
        precautions: Array.isArray(translatedText.precautions) ? translatedText.precautions.map(String) : englishEdu!.precautions,
        requiresClinicalAdviceFor: Array.isArray(translatedText.requiresClinicalAdviceFor) ? translatedText.requiresClinicalAdviceFor.map(String) : englishEdu!.requiresClinicalAdviceFor,
        quickSummary: capTwoSentences(String(translatedText.quickSummary || englishEdu!.quickSummary)),
        sources: englishEdu!.sources,
        languageCode,
        retrievedAt: englishEdu!.retrievedAt,
        educationVersion: EDUCATION_VERSION,
        isVerifiedByPharmacist: false,
      };
      if (validateEducationPayload(localized) && this.isEducationInLanguage(localized, languageCode)) {
        return localized;
      }
      return null;
    };

    try {
      const translatablePayload = {
        medicineUsage: englishEdu.medicineUsage,
        foodRelationGuidance: englishEdu.foodRelationGuidance,
        recommendedFoods: englishEdu.recommendedFoods,
        avoidFoodsDrinksSupplements: englishEdu.avoidFoodsDrinksSupplements,
        commonSideEffects: englishEdu.commonSideEffects,
        seriousWarningsAndEmergencySigns: englishEdu.seriousWarningsAndEmergencySigns,
        precautions: englishEdu.precautions,
        requiresClinicalAdviceFor: englishEdu.requiresClinicalAdviceFor,
        quickSummary: englishEdu.quickSummary,
      };

      const translatedText = await aiProvider.translateMedicalContent(translatablePayload, targetDescriptor, 'English (English)');
      let localized = buildLocalizedFromRaw(translatedText);
      if (!localized) {
        const retryText = await aiProvider.translateMedicalContent(
          translatablePayload,
          `${targetDescriptor} — output ALL strings strictly in ${langMeta.nativeName} script, NOT English`,
          'English (English)'
        );
        localized = buildLocalizedFromRaw(retryText);
      }
      if (localized) {
        this.writeCache(normalizedKey, languageCode, localized);
        return localized;
      }
    } catch (err) {
      console.warn('[MedicationEducationService] Target language education translation failed:', err instanceof Error ? err.message : err);
    }

    // Fail closed if target language translation failed rather than showing misleading untranslated output when translation was expected
    return {
      status: 'unavailable',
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
      languageCode,
      retrievedAt,
      educationVersion: EDUCATION_VERSION,
      isVerifiedByPharmacist: false,
    };
  }

  public async enrichPrescriptionAnalysis(
    analysis: PrescriptionAnalysisResult,
    options?: { languageCode?: string; allowExternalNetwork?: boolean }
  ): Promise<PrescriptionAnalysisResult> {
    const meds = analysis.medicineAnalysis && analysis.medicineAnalysis.length > 0
      ? analysis.medicineAnalysis
      : analysis.medicines || [];

    const enrichedMeds = await Promise.all(
      meds.map(async (med) => {
        const edu = await this.getEducationForMedicine(med, {
          ocrConfidence: analysis.ocrConfidence,
          languageCode: options?.languageCode || 'en',
          allowExternalNetwork: options?.allowExternalNetwork,
        });
        return {
          ...med,
          education: edu,
        };
      })
    );

    return {
      ...analysis,
      medicineAnalysis: enrichedMeds,
      medicines: enrichedMeds,
    };
  }
}

export const medicationEducationService = new MedicationEducationService();
