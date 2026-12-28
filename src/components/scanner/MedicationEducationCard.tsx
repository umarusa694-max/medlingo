import React, { useState } from 'react';
import {
  Pill,
  HelpCircle,
  Clock,
  Calendar,
  Activity,
  Utensils,
  AlertTriangle,
  ShieldAlert,
  Info,
  Sparkles,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  FileText,
  Scale,
} from 'lucide-react';
import { MedicineItem } from '../../types';
import { VoiceSpeakerButton } from '../common/VoiceButton';

interface MedicationEducationCardProps {
  med: MedicineItem;
  index: number;
  selectedLanguage: string;
  isPharmacistReviewed?: boolean;
  t: (key: any) => string;
  isRtl?: boolean;
  defaultExpanded?: boolean;
}

function isBlankOrUnspecified(val?: string | null): boolean {
  if (!val) return true;
  const trimmed = String(val).trim().toLowerCase();
  return (
    trimmed === '' ||
    trimmed === 'not specified' ||
    trimmed === 'not specified in prescription' ||
    trimmed === 'n/a' ||
    trimmed === 'unknown' ||
    trimmed === 'null' ||
    trimmed === 'undefined'
  );
}

export const MedicationEducationCard: React.FC<MedicationEducationCardProps> = ({
  med,
  index,
  selectedLanguage,
  isPharmacistReviewed = false,
  t,
  isRtl = false,
  defaultExpanded = false,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);

  const medName = !isBlankOrUnspecified(med.medicineName || med.name)
    ? (med.medicineName || med.name)
    : t('medNotSpecifiedInRx');

  const genericText = !isBlankOrUnspecified(med.genericName)
    ? med.genericName!
    : t('medNotSpecifiedInRx');

  const strengthParts = [med.strength, med.formulation].filter(
    (part) => !isBlankOrUnspecified(part)
  );
  const strengthFormulationText =
    strengthParts.length > 0 ? strengthParts.join(' • ') : t('medNotSpecifiedInRx');

  const rawDose = med.dailyDose || med.dosage;
  const prescribedDoseText = !isBlankOrUnspecified(rawDose) ? rawDose! : t('medNotSpecifiedInRx');
  const frequencyText = !isBlankOrUnspecified(med.frequency) ? med.frequency! : t('medNotSpecifiedInRx');
  const timingText = !isBlankOrUnspecified(med.timing) ? med.timing! : t('medNotSpecifiedInRx');
  const durationText = !isBlankOrUnspecified(med.duration) ? med.duration! : t('medNotSpecifiedInRx');
  const calculatedDailyDoseText = !isBlankOrUnspecified(med.calculatedDailyDose)
    ? med.calculatedDailyDose!
    : t('medNotSpecifiedInRx');
  const doctorInstructionsText = !isBlankOrUnspecified(med.doctorInstructions)
    ? med.doctorInstructions!
    : '';

  const edu = med.education;
  const isUncertain = edu?.status === 'uncertain_skipped' || Boolean(med.uncertaintyFlag);
  const hasRichEducation = !isUncertain && edu?.status === 'available';

  // Build legacy fallback arrays cleanly in case older records lack `education`
  const legacyDesc = med.shortDescription || med.description;
  const legacySideEffects = Array.isArray(med.sideEffects) ? med.sideEffects : [];
  const legacyWarnings = Array.isArray(med.warnings)
    ? med.warnings
    : med.warnings
    ? [String(med.warnings)]
    : [];

  const formatRetrievedDate = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString();
    } catch {
      return iso;
    }
  };

  const buildReadAloudText = (): string => {
    const parts: string[] = [];
    parts.push(`${medName}.`);
    if (!isBlankOrUnspecified(med.genericName)) {
      parts.push(`${t('resultGenericActiveIngredient')}: ${med.genericName}.`);
    }
    if (strengthParts.length > 0) {
      parts.push(`${t('medStrengthFormulationLabel')}: ${strengthFormulationText}.`);
    }
    parts.push(`${t('medPrescribedDoseLabel')}: ${prescribedDoseText}.`);
    parts.push(`${t('resultFrequency')}: ${frequencyText}.`);
    if (!isBlankOrUnspecified(med.calculatedDailyDose)) {
      parts.push(`${t('medTotalDailyDoseLabel')}: ${med.calculatedDailyDose}.`);
    }
    parts.push(`${t('resultTiming')}: ${timingText}.`);
    parts.push(`${t('resultDuration')}: ${durationText}.`);

    if (doctorInstructionsText) {
      parts.push(`${t('resultDoctorInstructions')}: ${doctorInstructionsText}.`);
    }

    if (isUncertain) {
      parts.push(`${t('medUncertainSkippedTitle')}. ${t('medUncertainSkippedDesc')}`);
      return parts.join(' ');
    }

    if (hasRichEducation && edu) {
      if (edu.quickSummary) {
        parts.push(`${t('medQuickSummaryLabel')}: ${edu.quickSummary}`);
      }
      if (edu.medicineUsage) {
        parts.push(`${t('medGeneralUsageLabel')}: ${edu.medicineUsage}`);
      }
      if (edu.foodRelationGuidance) {
        parts.push(`${t('medFoodGuidanceLabel')}: ${edu.foodRelationGuidance}`);
      }
      if (edu.recommendedFoods.length > 0) {
        parts.push(`${t('medRecommendedFoodsLabel')}: ${edu.recommendedFoods.join('. ')}`);
      }
      if (edu.commonSideEffects.length > 0) {
        parts.push(`${t('resultCommonSideEffects')}: ${edu.commonSideEffects.join(', ')}.`);
      }
      if (edu.avoidFoodsDrinksSupplements.length > 0) {
        parts.push(`${t('medAvoidFoodsDrinksLabel')}: ${edu.avoidFoodsDrinksSupplements.join('. ')}`);
      }
      if (edu.seriousWarningsAndEmergencySigns.length > 0) {
        parts.push(`${t('medSeriousWarningsLabel')}: ${edu.seriousWarningsAndEmergencySigns.join('. ')}`);
      }
    } else if (legacyDesc) {
      parts.push(`${t('medGeneralUsageLabel')}: ${legacyDesc}`);
      if (legacySideEffects.length > 0) {
        parts.push(`${t('resultCommonSideEffects')}: ${legacySideEffects.join(', ')}.`);
      }
      if (legacyWarnings.length > 0) {
        parts.push(`${t('medSeriousWarningsLabel')}: ${legacyWarnings.join('. ')}`);
      }
    }

    return parts.join(' ');
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid={`medication-card-${index}`}
      className="animate-card-enter card-glow rounded-3xl border border-slate-200/90 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500/60 p-5 sm:p-6 bg-white dark:bg-[#0f172a] shadow-sm transition-all duration-300 hover:shadow-xl print:break-inside-avoid print:shadow-none print:border-slate-300"
      style={{ animationDelay: `${index * 90}ms` }}
    >
      {/* Top Header: Medicine Identity + Voice Controls */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 flex items-center justify-center font-extrabold text-sm shrink-0 mt-0.5">
            {index + 1}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-extrabold text-slate-900 dark:text-white text-base sm:text-lg tracking-tight flex items-center gap-1.5">
                <Pill className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{medName}</span>
              </h4>
              {!isBlankOrUnspecified(med.strength) && (
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
                  {med.strength}
                </span>
              )}
              {!isBlankOrUnspecified(med.formulation) && (
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {med.formulation}
                </span>
              )}
              {med.uncertaintyFlag && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                  <HelpCircle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  {t('resultVerifyWithPharmacist')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t('resultGenericActiveIngredient')}:{' '}
              <strong className="text-slate-800 dark:text-slate-200 font-semibold">
                {genericText}
              </strong>
            </p>
          </div>
        </div>

        <div className="self-end sm:self-start shrink-0 print:hidden">
          <VoiceSpeakerButton
            textToSpeak={buildReadAloudText()}
            languageCode={selectedLanguage}
            tOverride={t}
            className="bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60"
          />
        </div>
      </div>

      {/* Category 1 / Category 2: Authoritative Prescription Instructions */}
      <div className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              isPharmacistReviewed
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
            }`}
          >
            {isPharmacistReviewed ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            )}
            {isPharmacistReviewed
              ? t('medSectionReviewedTitle')
              : t('medSectionPrescriptionTitle')}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {/* Strength & Formulation */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/75 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
              <Scale className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
              {t('medStrengthFormulationLabel')}
            </span>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
              {strengthFormulationText}
            </span>
          </div>

          {/* Prescribed Dose */}
          <div className="p-3 rounded-2xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50">
            <span className="text-[10px] uppercase tracking-wider font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1 mb-1">
              <Pill className="w-3 h-3 text-blue-600 dark:text-blue-400" />
              {t('medPrescribedDoseLabel')}
            </span>
            <span className="text-xs font-extrabold text-blue-900 dark:text-blue-100 block">
              {prescribedDoseText}
            </span>
          </div>

          {/* Frequency */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/75 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
              <Activity className="w-3 h-3 text-blue-500 dark:text-blue-400" />
              {t('resultFrequency')}
            </span>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
              {frequencyText}
            </span>
          </div>

          {/* Calculated Total Daily Dose */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/75 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
              <Activity className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
              {t('medTotalDailyDoseLabel')}
            </span>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
              {calculatedDailyDoseText}
            </span>
          </div>

          {/* Timing */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/75 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
              <Clock className="w-3 h-3 text-blue-500 dark:text-blue-400" />
              {t('resultTiming')}
            </span>
            <span className="text-xs font-bold text-blue-700 dark:text-blue-300 block">
              {timingText}
            </span>
          </div>

          {/* Duration */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/75 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
              <Calendar className="w-3 h-3 text-slate-500 dark:text-slate-400" />
              {t('resultDuration')}
            </span>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
              {durationText}
            </span>
          </div>
        </div>

        {doctorInstructionsText && (
          <div className="mt-2.5 px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {t('resultDoctorInstructions')}:{' '}
            </span>
            {doctorInstructionsText}
          </div>
        )}
      </div>

      {/* Category 3: Reference-Based Medication Education (Always distinct from verified Rx) */}
      <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">
            <Info className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {t('medSectionEducationTitle')}
          </span>
        </div>

        {isUncertain ? (
          <div
            data-testid={`med-uncertain-gate-${index}`}
            className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200"
          >
            <HelpCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-950 dark:text-amber-100 mb-0.5">
                {t('medUncertainSkippedTitle')}
              </p>
              <p className="leading-relaxed text-amber-800 dark:text-amber-300/90">
                {t('medUncertainSkippedDesc')}
              </p>
            </div>
          </div>
        ) : hasRichEducation && edu ? (
          <>
            {/* Prominent Two-Sentence Quick Summary */}
            <div
              data-testid={`med-quick-summary-${index}`}
              className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/50 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed"
            >
              <div className="flex items-center gap-1.5 font-extrabold text-blue-900 dark:text-blue-300 text-xs uppercase tracking-wider mb-1">
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                {t('medQuickSummaryLabel')}
              </div>
              <p>{edu.quickSummary}</p>
            </div>

            {/* Collapsible Details Trigger */}
            <div className="print:hidden">
              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                aria-expanded={isExpanded}
                data-testid={`med-toggle-details-${index}`}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/90 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    {t('medHideDetailsBtn')}
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    {t('medShowDetailsBtn')}
                  </>
                )}
              </button>
            </div>

            {/* Collapsible Education Body (Always visible when printing) */}
            <div
              data-testid={`med-details-panel-${index}`}
              className={`${isExpanded ? 'block' : 'hidden'} print:block space-y-3 pt-1`}
            >
              {/* Blue Card: General Purpose & Uses */}
              <div className="p-3.5 rounded-2xl bg-blue-50/50 dark:bg-blue-950/25 border border-blue-200/70 dark:border-blue-900/50 text-xs leading-relaxed">
                <h5 className="font-bold text-blue-900 dark:text-blue-300 flex items-center gap-1.5 mb-1">
                  <Info className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  {t('medGeneralUsageLabel')}
                </h5>
                <p className="text-slate-700 dark:text-slate-200">{edu.medicineUsage}</p>
                <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80 mt-1.5 italic">
                  {t('medNoDiseaseAssumptionNote')}
                </p>
              </div>

              {/* Green Card: Food & Administration + Supportive Food Guidance */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/50 text-xs leading-relaxed">
                <h5 className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5 mb-1">
                  <Utensils className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t('medFoodGuidanceLabel')}
                </h5>
                <p className="text-slate-700 dark:text-slate-200">{edu.foodRelationGuidance}</p>
                {edu.recommendedFoods.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-emerald-200/60 dark:border-emerald-800/40">
                    <span className="font-bold text-emerald-900 dark:text-emerald-300 block mb-1">
                      {t('medRecommendedFoodsLabel')}:
                    </span>
                    <ul className="space-y-1 text-slate-700 dark:text-slate-200 list-disc list-inside">
                      {edu.recommendedFoods.map((food, i) => (
                        <li key={i}>{food}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Amber Card: Common Side Effects + Medicine-Specific Precautions */}
              {(edu.commonSideEffects.length > 0 ||
                edu.precautions.length > 0 ||
                edu.requiresClinicalAdviceFor.length > 0) && (
                <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-900/50 text-xs leading-relaxed space-y-2.5">
                  {edu.commonSideEffects.length > 0 && (
                    <div>
                      <h5 className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5 mb-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        {t('resultCommonSideEffects')}
                      </h5>
                      <div className="flex flex-wrap gap-1.5">
                        {edu.commonSideEffects.map((se, i) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 rounded-lg bg-amber-100/80 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 border border-amber-200/70 dark:border-amber-800/50 font-medium"
                          >
                            {se}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {edu.precautions.length > 0 && (
                    <div>
                      <span className="font-bold text-amber-900 dark:text-amber-300 block mb-1">
                        {t('medPrecautionsLabel')}:
                      </span>
                      <ul className="space-y-1 text-slate-700 dark:text-slate-200 list-disc list-inside">
                        {edu.precautions.map((prec, i) => (
                          <li key={i}>{prec}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {edu.requiresClinicalAdviceFor.length > 0 && (
                    <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-900/30 px-3 py-2 rounded-xl border border-amber-200/70 dark:border-amber-800/40">
                      {t('medRequiresAdviceLabel')}: {edu.requiresClinicalAdviceFor.join(', ')}
                    </p>
                  )}
                </div>
              )}

              {/* Red Card: Serious Side Effects & Avoid Foods/Drinks/Interactions */}
              {(edu.seriousWarningsAndEmergencySigns.length > 0 ||
                edu.avoidFoodsDrinksSupplements.length > 0) && (
                <div className="p-3.5 rounded-2xl bg-rose-50/75 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/60 text-xs leading-relaxed space-y-2.5">
                  {edu.seriousWarningsAndEmergencySigns.length > 0 && (
                    <div>
                      <h5 className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5 mb-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        {t('medSeriousWarningsLabel')}
                      </h5>
                      <ul className="space-y-1 text-rose-900 dark:text-rose-100 list-disc list-inside font-medium">
                        {edu.seriousWarningsAndEmergencySigns.map((warn, i) => (
                          <li key={i}>{warn}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {edu.avoidFoodsDrinksSupplements.length > 0 && (
                    <div className="pt-2 border-t border-rose-200/70 dark:border-rose-800/50">
                      <span className="font-bold text-rose-800 dark:text-rose-300 block mb-1">
                        {t('medAvoidFoodsDrinksLabel')}:
                      </span>
                      <ul className="space-y-1 text-rose-900 dark:text-rose-100 list-disc list-inside">
                        {edu.avoidFoodsDrinksSupplements.map((avoid, i) => (
                          <li key={i}>{avoid}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Authoritative References & Safety Attribution */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {t('medSourcesLabel')}:
                  </span>
                  {edu.retrievedAt && (
                    <span className="text-slate-500 dark:text-slate-400">
                      {t('medRetrievedLabel')}: {formatRetrievedDate(edu.retrievedAt)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {edu.sources.map((src, sIdx) => (
                    <a
                      key={sIdx}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-300 hover:border-blue-400 font-semibold transition-colors"
                    >
                      <span>
                        {src.sourceName}: {src.title}
                      </span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                  {t('medEduNotVerifiedNote')}
                </p>
              </div>
            </div>
          </>
        ) : (
          /* Unavailable or legacy record without authoritative references */
          <div className="space-y-2.5">
            {legacyDesc && (
              <div className="text-xs text-slate-700 dark:text-slate-300 bg-blue-50/50 dark:bg-blue-950/30 p-3.5 rounded-2xl border border-blue-100/60 dark:border-blue-900/40 leading-relaxed">
                <strong className="text-blue-900 dark:text-blue-300 block mb-0.5 font-bold">
                  {t('resultWhatMedDoes')}:
                </strong>
                {legacyDesc}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              {legacySideEffects.length > 0 && (
                <div className="flex-1 min-w-[200px] p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 text-xs">
                  <span className="font-bold text-amber-800 dark:text-amber-300 block mb-1">
                    {t('resultCommonSideEffects')}:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {legacySideEffects.map((se, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-lg bg-amber-100/80 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200"
                      >
                        {se}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {legacyWarnings.length > 0 && (
                <div className="flex-1 min-w-[200px] p-3 rounded-2xl bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/50 text-xs">
                  <span className="font-bold text-rose-700 dark:text-rose-300 block mb-1">
                    {t('resultPrecautionsWarnings')}:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {legacyWarnings.map((w, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-lg bg-rose-100/80 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200"
                      >
                        {w}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div
              data-testid={`med-unavailable-notice-${index}`}
              className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  {t('medReliableInfoUnavailable')}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('medReliableInfoUnavailableDesc')}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
