import React, { useState, useRef, useEffect } from 'react';
import { Languages, Check, Loader2 } from 'lucide-react';
import { EXACT_10_LANGUAGES } from '../common/LanguageModal';
import { UILanguage } from '../../translations';

interface ChatMessageTranslateDropdownProps {
  messageId: string;
  currentLanguage: string;
  isTranslating?: boolean;
  isOffline?: boolean;
  isRtl?: boolean;
  hasCachedLanguage?: (langCode: UILanguage) => boolean;
  onSelectLanguage: (langCode: UILanguage) => void;
  t: (key: any) => string;
}

export const ChatMessageTranslateDropdown: React.FC<ChatMessageTranslateDropdownProps> = ({
  messageId,
  currentLanguage,
  isTranslating = false,
  isOffline = false,
  isRtl = false,
  hasCachedLanguage,
  onSelectLanguage,
  t,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [focusedIdx, setFocusedIdx] = useState<number>(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isOpen]);

  const activeMeta =
    EXACT_10_LANGUAGES.find((l) => l.code === currentLanguage) || EXACT_10_LANGUAGES[0];

  const handleToggle = () => {
    if (isTranslating) return;
    if (!isOpen) {
      const activeIdx = EXACT_10_LANGUAGES.findIndex((l) => l.code === currentLanguage);
      setFocusedIdx(activeIdx >= 0 ? activeIdx : 0);
    }
    setIsOpen((prev) => !prev);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleToggle();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (focusedIdx + 1) % EXACT_10_LANGUAGES.length;
      setFocusedIdx(next);
      itemRefs.current[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (focusedIdx - 1 + EXACT_10_LANGUAGES.length) % EXACT_10_LANGUAGES.length;
      setFocusedIdx(prev);
      itemRefs.current[prev]?.focus();
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative inline-block"
      onKeyDown={handleKeyDown}
    >
      <button
        ref={buttonRef}
        type="button"
        data-testid={`chat-translate-btn-${messageId}`}
        onClick={handleToggle}
        disabled={isTranslating}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={t('chatTranslateBtn')}
        title={t('chatTranslateBtn')}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all duration-200 cursor-pointer disabled:opacity-60 ${
          isOpen
            ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700 shadow-sm'
            : 'bg-white hover:bg-blue-50/70 dark:bg-slate-800 dark:hover:bg-slate-700/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-600'
        }`}
      >
        {isTranslating ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
        ) : (
          <Languages className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        )}
        <span className="max-w-[78px] truncate">{activeMeta.native}</span>
      </button>

      {isOpen && (
        <div
          role="menu"
          data-testid={`chat-translate-menu-${messageId}`}
          aria-label={t('chatTranslateBtn')}
          className={`absolute bottom-full mb-2 ${
            isRtl ? 'left-0' : 'right-0'
          } z-40 w-56 max-h-64 overflow-y-auto rounded-2xl bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-700/80 shadow-xl p-1.5 animate-scale-in`}
        >
          <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
            {t('chatTranslateBtn')}
          </div>
          {EXACT_10_LANGUAGES.map((lang, idx) => {
            const isSelected = lang.code === currentLanguage;
            const cached = hasCachedLanguage ? hasCachedLanguage(lang.code) : false;
            const blockedOffline = isOffline && !cached && !isSelected;

            return (
              <button
                key={lang.code}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                data-testid={`chat-translate-option-${messageId}-${lang.code}`}
                title={blockedOffline ? t('errorNoInternetMessage') : `${lang.native} (${lang.name})`}
                onClick={() => {
                  setIsOpen(false);
                  onSelectLanguage(lang.code);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-bold'
                    : blockedOffline
                      ? 'text-slate-400 dark:text-slate-500 hover:bg-amber-50/60 dark:hover:bg-amber-950/30'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 font-medium'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold truncate">{lang.native}</span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-400 truncate">
                    {lang.name}
                  </span>
                </div>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
