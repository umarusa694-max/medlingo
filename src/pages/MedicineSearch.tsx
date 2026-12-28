import React, { useState, useEffect } from 'react';
import { 
  Search, 
  Pill, 
  AlertTriangle, 
  Info, 
  ShieldCheck, 
  Sparkles, 
  Clock, 
  CheckCircle2, 
  Languages, 
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { api } from '../services/api';
import { MedicineDetail, SupportedLanguage } from '../types';
import { VoiceInputButton, VoiceSpeakerButton } from '../components/common/VoiceButton';
import { ServiceStatusNotice } from '../components/common/ServiceStatusNotice';
import { resolveUserFacingError, sanitizeErrorForLog, UserFacingError } from '../utils/errorHandler';

const LANGUAGES_LIST: SupportedLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
];

export const MedicineSearch: React.FC = () => {
  const { t, language } = useLanguage();
  const { isOffline, checkConnection } = useConnectivity();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [medicine, setMedicine] = useState<MedicineDetail | null>(null);
  const [initialMedicine, setInitialMedicine] = useState<MedicineDetail | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<string>(language || 'en');
  const [isTranslating, setIsTranslating] = useState(false);
  const [serviceError, setServiceError] = useState<UserFacingError | null>(null);
  const [commonMedicines, setCommonMedicines] = useState<any[]>([]);

  useEffect(() => {
    loadCommonMedicines();
  }, []);

  const loadCommonMedicines = async () => {
    try {
      const res = await api.getCommonMedicines();
      if (res.success && res.data) {
        setCommonMedicines(res.data);
      }
    } catch {
      // fallback static chips
      setCommonMedicines([
        { name: 'Paracetamol', category: 'Analgesic' },
        { name: 'Amoxicillin', category: 'Antibiotic' },
        { name: 'Metformin', category: 'Antidiabetic' },
        { name: 'Pantoprazole', category: 'Antacid / PPI' },
        { name: 'Atorvastatin', category: 'Cholesterol' },
        { name: 'Cetirizine', category: 'Antihistamine' },
        { name: 'Telmisartan', category: 'Blood Pressure' },
      ]);
    }
  };

  const handleSearch = async (searchTerm?: string) => {
    const term = (searchTerm || query).trim();
    if (!term) return;
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setServiceError({
        kind: 'offline',
        titleKey: 'errorNoInternetTitle',
        messageKey: 'errorNoInternetMessage',
      });
      return;
    }

    setLoading(true);
    setServiceError(null);
    setSelectedLanguage('en');

    try {
      const res = await api.searchMedicine(term);
      if (res.success && res.data) {
        setMedicine(res.data);
        setInitialMedicine(res.data);
      } else {
        throw new Error(res.message || "We're unable to process your request right now. Please try again in a moment.");
      }
    } catch (err: any) {
      console.error('[MedicineSearch] Search failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
      setMedicine(null);
      setInitialMedicine(null);
    } finally {
      setLoading(false);
    }
  };

  const handleTranslate = async (langCode: string) => {
    if (!initialMedicine || langCode === selectedLanguage) return;
    if (langCode !== 'en' && (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
      setServiceError({
        kind: 'offline',
        titleKey: 'errorNoInternetTitle',
        messageKey: 'errorNoInternetMessage',
      });
      return;
    }
    setIsTranslating(true);
    setServiceError(null);
    try {
      if (langCode === 'en') {
        setMedicine(initialMedicine);
        setSelectedLanguage('en');
        setIsTranslating(false);
        return;
      }

      const res = await api.translatePrescription(initialMedicine as any, langCode, 'en');
      if (res.data) {
        setMedicine(res.data);
        setSelectedLanguage(langCode);
      }
    } catch (err) {
      console.error('[MedicineSearch] Translation failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
    } finally {
      setIsTranslating(false);
    }
  };

  const getFullAudioText = () => {
    if (!medicine) return '';
    return `${medicine.name}. Generic name: ${medicine.genericName}. Category: ${medicine.category}. What it is: ${medicine.whatItIs}. How to take: ${medicine.howToTake}. General dosage: ${medicine.generalDosage}. Common side effects: ${(medicine.sideEffects || []).join(', ')}. Warnings: ${(medicine.warnings || []).join(', ')}`;
  };

  return (
    <div className="space-y-8 animate-fade-in pb-4">
      {/* Page Title */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="p-2.5 rounded-2xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-900/50">
            <Search className="w-5 h-5" />
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('searchHeading')}
          </h1>
        </div>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {t('searchSubtitle')}
        </p>
      </div>

      {/* Search Input Card */}
      {/* Search Input Card */}
      <div className="card-glow bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
        {isOffline && (
          <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t('offlineOnlineOnlyFeatureNotice')}</span>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!isOffline) handleSearch();
          }}
          className="relative flex flex-col sm:flex-row items-center gap-3"
        >
          <div className="relative flex-1 w-full group">
            <Search className="w-5 h-5 text-slate-400 group-focus-within:text-purple-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full pl-12 pr-12 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 dark:focus:ring-purple-900/30 outline-none text-sm font-medium transition-all shadow-sm"
            />
            {/* Voice Input Button */}
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
              <VoiceInputButton
                languageCode={language}
                onTranscript={(spokenText) => {
                  setQuery(spokenText);
                  handleSearch(spokenText);
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !query.trim() || isOffline}
            className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm shadow-md shadow-purple-600/25 transition-all hover:scale-105 active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{t('loading')}</span>
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                <span>{t('searchBtn')}</span>
              </>
            )}
          </button>
        </form>

        {/* Common Popular Medicine Quick Chips */}
        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block mb-2.5 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-purple-500" />
            <span>{t('popularMedicines')}</span>
          </span>
          <div className="flex flex-wrap gap-2">
            {commonMedicines.map((m, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setQuery(m.name);
                  handleSearch(m.name);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 hover:bg-purple-50 dark:hover:bg-purple-950/40 hover:border-purple-300 dark:hover:border-purple-500/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 font-medium transition-all duration-200 hover:scale-105 active:scale-95 flex items-center gap-1.5 cursor-pointer shadow-sm hover:shadow"
              >
                <Pill className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span>{m.name}</span>
                {m.category && (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">({m.category})</span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Error State */}
      <ServiceStatusNotice
        error={serviceError}
        onRetry={!isOffline && query.trim() ? () => handleSearch() : undefined}
        onDismiss={() => setServiceError(null)}
      />

      {/* Medicine Details Result View */}
      {medicine && (
        <div className="bg-white dark:bg-[#0b1329] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden animate-fade-in transition-colors duration-200">
          {/* Header Banner */}
          <div className="bg-white dark:bg-[#0b1329] border-b border-slate-100 dark:border-slate-800 p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60">
                  {medicine.category || t('therapeuticAgent')}
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-2">
                  {medicine.name}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {t('activeIngredient')}: <strong className="text-slate-800 dark:text-slate-200 font-semibold">{medicine.genericName}</strong>
                </p>
              </div>

              <div className="self-start sm:self-center">
                <VoiceSpeakerButton
                  textToSpeak={getFullAudioText()}
                  languageCode={selectedLanguage}
                  className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 cursor-pointer"
                />
              </div>
            </div>

            {/* Translation Language Selector */}
            <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-600 dark:text-slate-300 font-semibold mr-2 flex items-center gap-1">
                <Languages className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                {t('translate')}:
              </span>
              {LANGUAGES_LIST.map((lang) => (
                <button
                  key={lang.code}
                  disabled={isTranslating || (isOffline && lang.code !== 'en')}
                  onClick={() => handleTranslate(lang.code)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                    selectedLanguage === lang.code
                      ? 'bg-purple-600 text-white font-bold shadow-sm'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {lang.nativeName}
                </button>
              ))}
            </div>

            {isTranslating && (
              <div className="mt-2 text-xs text-purple-600 dark:text-purple-400 animate-pulse flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 animate-spin" />
                <span>{t('translatingProfile')}</span>
              </div>
            )}
          </div>

          <div className="p-6 sm:p-8 space-y-8">
            {/* Overview Section */}
            <div className="p-5 rounded-3xl bg-purple-50/50 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/40">
              <h3 className="font-bold text-slate-900 dark:text-white text-base mb-1.5 flex items-center gap-2">
                <Info className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                {t('whatIsIt')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {medicine.whatItIs}
              </p>
            </div>

            {/* Uses & Administration Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Approved Uses */}
              <div className="p-6 rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
                <h4 className="font-bold text-slate-900 dark:text-white text-sm mb-3 flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  {t('usesHeading')}
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {(medicine.uses || []).map((use, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                      <span>{use}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* How Taken & General Dosage */}
              <div className="p-6 rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
                <h4 className="font-bold text-slate-900 dark:text-white text-sm mb-3 flex items-center gap-2 text-blue-700 dark:text-blue-400">
                  <Clock className="w-4 h-4" />
                  {t('howTakenHeading')}
                </h4>
                <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
                  <p className="leading-relaxed">
                    <strong className="text-slate-900 dark:text-white block mb-0.5">{t('administrationAdvice')}:</strong>
                    {medicine.howToTake}
                  </p>
                  {medicine.generalDosage && (
                    <p className="leading-relaxed bg-slate-50 dark:bg-slate-900/60 p-3 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <strong className="text-slate-900 dark:text-white block mb-0.5">{t('dosageGuideline')}:</strong>
                      {medicine.generalDosage}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Side Effects & Warnings */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Side Effects */}
              <div className="p-6 rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0f172a]">
                <h4 className="font-bold text-slate-900 dark:text-white text-sm mb-3">
                  {t('sideEffectsHeading')}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {(medicine.sideEffects || []).map((se, i) => (
                    <span key={i} className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium">
                      {se}
                    </span>
                  ))}
                </div>
              </div>

              {/* Warnings & Contraindications */}
              <div className="p-6 rounded-3xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/30">
                <h4 className="font-bold text-rose-950 dark:text-rose-200 text-sm mb-3 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  {t('warningsHeading')}
                </h4>
                <ul className="space-y-1.5 text-xs text-rose-900 dark:text-rose-300">
                  {(medicine.warnings || []).map((w, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-1.5 shrink-0" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Precautions, Interactions & Storage */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Precautions */}
              <div className="p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a] text-xs">
                <strong className="text-slate-900 dark:text-white block mb-2 font-bold">{t('precautionsHeading')}</strong>
                <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                  {(medicine.precautions || []).map((p, i) => (
                    <li key={i}>• {p}</li>
                  ))}
                </ul>
              </div>

              {/* Interactions */}
              <div className="p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a] text-xs">
                <strong className="text-slate-900 dark:text-white block mb-2 font-bold">{t('interactionsHeading')}</strong>
                <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                  {(medicine.interactions || []).map((item, i) => (
                    <li key={i}>• {item}</li>
                  ))}
                </ul>
              </div>

              {/* Storage */}
              <div className="p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0f172a] text-xs">
                <strong className="text-slate-900 dark:text-white block mb-2 font-bold">{t('storageHeading')}</strong>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {medicine.storage || 'Store in a cool, dry place away from direct sunlight.'}
                </p>
              </div>
            </div>

            {/* Disclaimer */}
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                {medicine.disclaimer || t('disclaimerText')}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
