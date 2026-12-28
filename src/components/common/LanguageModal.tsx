import React, { useState, useMemo } from 'react';
import { Globe, X, Search } from 'lucide-react';
import { UILanguage } from '../../translations';

export interface LanguageOption {
  code: UILanguage;
  name: string;
  native: string;
}

export const EXACT_10_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം' },
  { code: 'mr', name: 'Marathi', native: 'मराठी' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'ur', name: 'Urdu', native: 'اردو' },
];

interface LanguageModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedLanguage: string;
  onSelectLanguage: (code: UILanguage) => void;
  t?: (key: any) => string;
}

export const LanguageModal: React.FC<LanguageModalProps> = ({
  isOpen,
  onClose,
  selectedLanguage,
  onSelectLanguage,
  t,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredLanguages = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return EXACT_10_LANGUAGES;
    return EXACT_10_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.native.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  if (!isOpen) return null;

  const titleText = t ? t('selectAppLanguage') : 'Select Application Language';
  const placeholderText = t ? t('searchLanguagesPlaceholder') : 'Search languages...';
  const noFoundText = t ? t('noLanguagesFound') : 'No languages found';
  const cancelText = t ? t('cancel') : 'Cancel';
  const clearText = t ? t('clear') : 'Clear';

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030a19]/50 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      {/* Centered Glassmorphism Modal Card */}
      <div
        className="relative w-full max-w-[540px] bg-[#0c1527]/80 backdrop-blur-2xl border border-white/10 rounded-[28px] shadow-2xl shadow-black/80 overflow-hidden flex flex-col max-h-[85vh] animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'rgba(12, 21, 39, 0.85)',
        }}
      >
        {/* Top Header */}
        <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[#3b82f6] shrink-0" />
            <h3 className="text-white font-bold text-base tracking-tight">
              {titleText}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Input Bar */}
        <div className="px-6 pt-4 pb-2.5">
          <div className="relative flex items-center bg-[#080e1b]/70 border border-white/10 rounded-2xl px-3.5 py-2.5 text-xs text-white focus-within:border-blue-500/60 focus-within:ring-1 focus-within:ring-blue-500/30 transition-all">
            <Search className="w-4 h-4 text-slate-400 mr-2.5 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={placeholderText}
              autoFocus
              className="w-full bg-transparent outline-none text-white placeholder:text-slate-400 text-xs sm:text-sm font-medium"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-slate-400 hover:text-white text-xs px-1 py-0.5"
              >
                {clearText}
              </button>
            )}
          </div>
        </div>

        {/* Two-Column Language Grid */}
        <div className="px-6 py-2 overflow-y-auto max-h-[350px] space-y-2 sm:space-y-0 sm:grid sm:grid-cols-2 sm:gap-2.5 custom-scrollbar">
          {filteredLanguages.length > 0 ? (
            filteredLanguages.map((lang) => {
              const isSelected = selectedLanguage === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    onSelectLanguage(lang.code);
                    onClose();
                  }}
                  className={`w-full px-4 py-2.5 rounded-xl flex items-center justify-between text-xs sm:text-sm transition-all duration-150 cursor-pointer ${
                    isSelected
                      ? 'bg-[#1d61f2] border border-blue-400/50 shadow-lg shadow-blue-500/25 text-white font-bold ring-2 ring-blue-400/30'
                      : 'bg-[#0e172a]/50 hover:bg-[#142038]/70 border border-white/5 hover:border-white/15 text-slate-200'
                  }`}
                >
                  <span className={isSelected ? 'text-white font-bold' : 'text-slate-200 font-medium'}>
                    {lang.name}
                  </span>
                  <span
                    className={`text-xs ${
                      isSelected ? 'text-white/90 font-medium' : 'text-slate-400'
                    }`}
                  >
                    {lang.native}
                  </span>
                </button>
              );
            })
          ) : (
            <div className="col-span-2 py-8 text-center text-xs text-slate-400">
              {noFoundText} "{searchQuery}"
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="border-t border-white/5 px-6 py-3.5 flex items-center justify-end bg-[#090f1d]/40">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#141f36] hover:bg-[#1c2c4d] border border-white/10 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            {cancelText}
          </button>
        </div>
      </div>
    </div>
  );
};
