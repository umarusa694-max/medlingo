import React, { useState } from 'react';
import { 
  Languages, 
  ArrowRightLeft, 
  Copy, 
  Check, 
  Trash2, 
  Sparkles, 
  RefreshCw, 
  AlertCircle,
  WifiOff
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { api } from '../services/api';
import { SupportedLanguage } from '../types';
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

export const Translator: React.FC = () => {
  const { t, language } = useLanguage();
  const { isOffline, checkConnection } = useConnectivity();
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [sourceLang, setSourceLang] = useState<string>('en');
  const [targetLang, setTargetLang] = useState<string>(language !== 'en' ? language : 'te');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [serviceError, setServiceError] = useState<UserFacingError | null>(null);

  const handleTranslate = async () => {
    if (!sourceText.trim()) return;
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

    try {
      const res = await api.manualTranslate(sourceText, targetLang, sourceLang);
      if (res.success && res.data) {
        setTranslatedText(res.data.translatedText);
      } else {
        throw new Error(res.message || "We're unable to process your request right now. Please try again in a moment.");
      }
    } catch (err: any) {
      console.error('[Translator] Translation failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      if (classified.kind === 'non_medical' || classified.kind === 'ambiguous_medical') {
        setTranslatedText('');
      }
      setServiceError(classified);
    } finally {
      setLoading(false);
    }
  };

  const handleSwapLanguages = () => {
    const temp = sourceLang;
    setSourceLang(targetLang);
    setTargetLang(temp);
    if (translatedText) {
      setSourceText(translatedText);
      setTranslatedText(sourceText);
    }
  };

  const handleCopy = () => {
    if (translatedText) {
      navigator.clipboard.writeText(translatedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleClear = () => {
    setSourceText('');
    setTranslatedText('');
    setServiceError(null);
  };

  return (
    <div className="space-y-8 animate-fade-in pb-4">
      {/* Title */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="p-2.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50">
            <Languages className="w-5 h-5" />
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('transHeading')}
          </h1>
        </div>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {t('transSubtitle')}
        </p>
      </div>

      {isOffline && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2.5">
          <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t('offlineOnlineOnlyFeatureNotice')}</span>
        </div>
      )}

      <ServiceStatusNotice
        error={serviceError}
        onRetry={
          !isOffline &&
          sourceText.trim() &&
          (serviceError?.kind === 'offline' || serviceError?.kind === 'service')
            ? handleTranslate
            : undefined
        }
        onDismiss={() => setServiceError(null)}
      />

      {/* Language Selector Toolbar */}
      <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('sourceLang')}:</label>
          <select
            value={sourceLang}
            onChange={(e) => setSourceLang(e.target.value)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border-none text-xs font-bold text-slate-800 dark:text-slate-200 outline-none cursor-pointer flex-1 sm:flex-initial"
          >
            {LANGUAGES_LIST.map((lang) => (
              <option key={lang.code} value={lang.code} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                {lang.name} ({lang.nativeName})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleSwapLanguages}
          className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-transform active:scale-95 cursor-pointer"
          title={t('swapLanguages')}
        >
          <ArrowRightLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('targetLang')}:</label>
          <select
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800/60 text-xs font-bold text-blue-900 dark:text-blue-300 outline-none cursor-pointer flex-1 sm:flex-initial"
          >
            {LANGUAGES_LIST.map((lang) => (
              <option key={lang.code} value={lang.code} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                {lang.name} ({lang.nativeName})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Translation Panels Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Source Box */}
        <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {t('inputMedicalText')}
              </span>
              <div className="flex items-center gap-1.5">
                <VoiceInputButton
                  onTranscript={(spoken) => {
                    setSourceText((prev) => (prev ? `${prev} ${spoken}` : spoken));
                  }}
                  languageCode={sourceLang}
                />
                {sourceText && (
                  <button
                    onClick={handleClear}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                    title={t('clear')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder={t('enterTextToTranslate')}
              rows={8}
              className="w-full resize-none bg-transparent border-none outline-none text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-medium leading-relaxed"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {sourceText.length}
            </span>
            <button
              onClick={handleTranslate}
              disabled={loading || !sourceText.trim() || isOffline}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-500/25 transition-all disabled:opacity-40 flex items-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('translating')}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('translateNow')}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Target Box */}
        <div className="bg-slate-50/70 dark:bg-[#0b1329] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200/80 dark:border-slate-800">
              <span className="text-xs font-bold text-blue-900 dark:text-blue-400">
                {t('translatedOutput')} ({LANGUAGES_LIST.find((l) => l.code === targetLang)?.nativeName})
              </span>
              <div className="flex items-center gap-1.5">
                {translatedText && (
                  <>
                    <VoiceSpeakerButton
                      textToSpeak={translatedText}
                      languageCode={targetLang}
                      className="bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                    />
                    <button
                      onClick={handleCopy}
                      className="p-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-white dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-colors cursor-pointer"
                      title={t('copy')}
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="min-h-[192px] text-sm text-slate-800 dark:text-slate-100 font-medium leading-relaxed whitespace-pre-wrap">
              {translatedText ? (
                translatedText
              ) : (
                <span className="text-slate-400 dark:text-slate-500 italic">
                  {t('translationEmptyPrompt')}
                </span>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
            <span>{t('preservesUnitsNotice')}</span>
            {copied && <span className="text-emerald-600 dark:text-emerald-400 font-bold">{t('copied')}</span>}
          </div>
        </div>
      </div>
    </div>
  );
};
