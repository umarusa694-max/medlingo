import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { translations, UILanguage, TranslationKeys } from '../translations';
import { EXACT_10_LANGUAGES } from '../components/common/LanguageModal';

interface LanguageContextType {
  language: UILanguage;
  setLanguage: (lang: UILanguage) => void;
  t: (key: TranslationKeys) => string;
  currentLanguageName: string;
  currentLanguageNative: string;
  isRTL: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const PRIMARY_LANG_STORAGE_KEY = 'medlingo_language';
const FALLBACK_LANG_STORAGE_KEY = 'medlingo_ui_lang';

const VALID_LANG_CODES: UILanguage[] = ['en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'bn', 'gu', 'ur'];

export const LanguageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<UILanguage>('en');

  // Load persisted language on mount
  useEffect(() => {
    try {
      const saved = (localStorage.getItem(PRIMARY_LANG_STORAGE_KEY) || localStorage.getItem(FALLBACK_LANG_STORAGE_KEY)) as UILanguage;
      if (saved && VALID_LANG_CODES.includes(saved)) {
        setLanguageState(saved);
        applyDirection(saved);
      } else {
        applyDirection('en');
      }
    } catch {
      applyDirection('en');
    }
  }, []);

  const applyDirection = (lang: UILanguage) => {
    const isUrdu = lang === 'ur';
    document.documentElement.dir = isUrdu ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  };

  const setLanguage = (lang: UILanguage) => {
    if (!VALID_LANG_CODES.includes(lang)) return;
    setLanguageState(lang);
    applyDirection(lang);
    try {
      localStorage.setItem(PRIMARY_LANG_STORAGE_KEY, lang);
      localStorage.setItem(FALLBACK_LANG_STORAGE_KEY, lang);
    } catch {}
  };

  const t = (key: TranslationKeys): string => {
    const activeDict = translations[language] || translations.en;
    const value = activeDict[key];
    if (value !== undefined && value !== null && value !== '') {
      return value;
    }
    return translations.en[key] || (key as string);
  };

  const currentOption = EXACT_10_LANGUAGES.find((l) => l.code === language);
  const currentLanguageName = currentOption?.name || 'English';
  const currentLanguageNative = currentOption?.native || 'English';
  const isRTL = language === 'ur';

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, currentLanguageName, currentLanguageNative, isRTL }}>
      {children}
    </LanguageContext.Provider>
  );
};


export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
