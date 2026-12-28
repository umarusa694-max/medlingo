import React, { useState } from 'react';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { 
  createSpeechRecognizer, 
  speakText, 
  stopSpeaking, 
  SpeechRecognizerInstance,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported 
} from '../../utils/speech';
import { useLanguage } from '../../context/LanguageContext';
import { TranslationKeys } from '../../translations';

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  onErrorNotice?: (message: string) => void;
  languageCode?: string;
  className?: string;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  onTranscript,
  onErrorNotice,
  languageCode = 'en',
  className = '',
}) => {
  const { t } = useLanguage();
  const [isListening, setIsListening] = useState(false);
  const [recognizer, setRecognizer] = useState<SpeechRecognizerInstance | null>(null);

  const toggleListening = () => {
    if (!isSpeechRecognitionSupported()) {
      onErrorNotice?.(t('voiceInputUnsupported'));
      return;
    }

    if (isListening && recognizer) {
      recognizer.stop();
      setIsListening(false);
      return;
    }

    const rec = createSpeechRecognizer(
      languageCode,
      (text) => {
        onTranscript(text);
      },
      (err) => {
        console.warn('[VoiceInput] Error:', err);
        const lower = String(err || '').toLowerCase();
        if (lower.includes('permission') || lower.includes('not-allowed')) {
          onErrorNotice?.(t('micPermissionDenied'));
        } else if (lower.includes('no speech') || lower.includes('no-speech')) {
          onErrorNotice?.(t('micNoSpeech'));
        } else {
          onErrorNotice?.(t('voiceInputUnsupported'));
        }
        setIsListening(false);
      },
      () => {
        setIsListening(false);
      }
    );

    if (rec) {
      setRecognizer(rec);
      setIsListening(true);
      rec.start();
    }
  };

  return (
    <button
      type="button"
      onClick={toggleListening}
      className={`relative inline-flex items-center justify-center p-2.5 rounded-xl transition-all duration-200 ${
        isListening
          ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30 animate-pulse ring-4 ring-rose-200 dark:ring-rose-900/50'
          : 'bg-slate-100 hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 border border-slate-200/60 dark:border-slate-700/60'
      } ${className}`}
      title={isListening ? t('micStopTitle') : t('micStartTitle')}
    >
      {isListening ? (
        <MicOff className="w-5 h-5 text-white" />
      ) : (
        <Mic className="w-5 h-5" />
      )}
    </button>
  );
};

interface VoiceSpeakerButtonProps {
  textToSpeak: string;
  languageCode?: string;
  className?: string;
  tOverride?: (key: TranslationKeys) => string;
}

export const VoiceSpeakerButton: React.FC<VoiceSpeakerButtonProps> = ({
  textToSpeak,
  languageCode = 'en',
  className = '',
  tOverride,
}) => {
  const { t: contextT } = useLanguage();
  const t = tOverride || contextT;
  const [isPlaying, setIsPlaying] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  React.useEffect(() => {
    setVoiceNotice(null);
    if (isPlaying) {
      stopSpeaking();
      setIsPlaying(false);
    }
  }, [languageCode]);

  const handleToggleSpeak = () => {
    if (!isSpeechSynthesisSupported()) {
      setVoiceNotice(t('voiceUnavailableInLang'));
      return;
    }

    if (isPlaying) {
      stopSpeaking();
      setIsPlaying(false);
      return;
    }

    setVoiceNotice(null);
    setIsPlaying(true);
    speakText(
      textToSpeak,
      languageCode,
      0.95,
      () => setIsPlaying(false),
      () => setIsPlaying(false),
      () => setVoiceNotice(t('voiceUnavailableInLang'))
    );
  };

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleToggleSpeak}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
          isPlaying
            ? 'bg-emerald-600 text-white shadow-md animate-pulse'
            : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
        } ${className}`}
        title={isPlaying ? t('stopAudioBtn') : t('readAloudBtn')}
      >
        {isPlaying ? (
          <>
            <VolumeX className="w-3.5 h-3.5" />
            <span>{t('stopAudioBtn')}</span>
          </>
        ) : (
          <>
            <Volume2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>{t('readAloudBtn')}</span>
          </>
        )}
      </button>
      {voiceNotice && (
        <span className="text-[10px] text-amber-700 dark:text-amber-300 text-right max-w-[220px] leading-tight">
          {voiceNotice}
        </span>
      )}
    </div>
  );
};

