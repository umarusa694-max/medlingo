/**
 * Web Speech API Utility for Voice Input (STT) and Voice Output (TTS)
 */

export const isSpeechSynthesisSupported = () => {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
};

export const isSpeechRecognitionSupported = () => {
  return (
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
  );
};

export const LANG_TO_BCP47: Record<string, string> = {
  en: 'en-US',
  te: 'te-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  ur: 'ur-PK',
};

export const hasVoiceForLanguage = (langCode: string = 'en'): boolean => {
  if (!isSpeechSynthesisSupported()) return false;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) {
    // Voices list may still be populating asynchronously; avoid false negative when OS hasn't loaded list yet
    return true;
  }
  const target = (LANG_TO_BCP47[langCode] || langCode).toLowerCase();
  const shortCode = langCode.toLowerCase();
  return voices.some(
    (v) =>
      v.lang.toLowerCase().startsWith(target) ||
      v.lang.toLowerCase().startsWith(shortCode)
  );
};

/**
 * Text-to-Speech (Read Aloud)
 */
export const speakText = (
  text: string, 
  langCode: string = 'en',
  rate: number = 0.95,
  onEnd?: () => void,
  onError?: (err: any) => void,
  onVoiceUnavailable?: (langCode: string) => void
): boolean => {
  if (!isSpeechSynthesisSupported()) {
    console.warn('Speech synthesis not supported in this browser.');
    onVoiceUnavailable?.(langCode);
    onError?.('Speech synthesis not supported');
    return false;
  }

  // Cancel any ongoing utterance
  window.speechSynthesis.cancel();

  if (!text || !text.trim()) return false;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = rate;
  utterance.pitch = 1.0;

  utterance.lang = LANG_TO_BCP47[langCode] || langCode;

  // Try to pick a voice matching the language
  const voices = window.speechSynthesis.getVoices();
  const matchedVoice = voices.find(
    (v) =>
      v.lang.toLowerCase().startsWith(utterance.lang.toLowerCase()) ||
      v.lang.toLowerCase().startsWith(langCode.toLowerCase())
  );
  if (matchedVoice) {
    utterance.voice = matchedVoice;
  } else if (voices.length > 0 && langCode !== 'en') {
    onVoiceUnavailable?.(langCode);
  }

  utterance.onend = () => {
    onEnd?.();
  };

  utterance.onerror = (e) => {
    console.warn('[SpeechSynthesis] Error:', e);
    onError?.(e);
  };

  window.speechSynthesis.speak(utterance);
  return true;
};

export const stopSpeaking = () => {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
};

/**
 * Speech-to-Text (Speech Recognition)
 */
export interface SpeechRecognizerInstance {
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export const createSpeechRecognizer = (
  langCode: string = 'en',
  onResult: (transcript: string) => void,
  onError: (error: string) => void,
  onEnd: () => void
): SpeechRecognizerInstance | null => {
  if (!isSpeechRecognitionSupported()) {
    onError('Speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari.');
    return null;
  }

  const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const recognition = new SpeechRecognitionClass();

  const langMap: Record<string, string> = {
    en: 'en-US',
    te: 'te-IN',
    hi: 'hi-IN',
    ta: 'ta-IN',
    kn: 'kn-IN',
    ml: 'ml-IN',
    bn: 'bn-IN',
    mr: 'mr-IN',
    gu: 'gu-IN',
    ur: 'ur-PK',
  };

  recognition.lang = langMap[langCode] || 'en-US';
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onresult = (event: any) => {
    let finalTranscript = '';
    for (let i = event.resultIndex; i < event.results.length; ++i) {
      if (event.results[i].isFinal) {
        finalTranscript += event.results[i][0].transcript;
      }
    }
    if (finalTranscript) {
      onResult(finalTranscript);
    }
  };

  recognition.onerror = (event: any) => {
    console.warn('[SpeechRecognition] Error event:', event.error);
    if (event.error === 'not-allowed') {
      onError('Microphone permission was denied. Please allow microphone access in your browser.');
    } else if (event.error === 'no-speech') {
      onError('No speech was detected. Please try speaking again.');
    } else {
      onError(`Speech recognition error: ${event.error}`);
    }
  };

  recognition.onend = () => {
    onEnd();
  };

  return {
    start: () => {
      try {
        recognition.start();
      } catch (err) {
        console.warn('Speech recognition start failed:', err);
      }
    },
    stop: () => {
      try {
        recognition.stop();
      } catch {}
    },
    abort: () => {
      try {
        recognition.abort();
      } catch {}
    },
  };
};

