import React from 'react';
import { Bot } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

interface FloatingAssistantButtonProps {
  onClick: () => void;
}

export const FloatingAssistantButton: React.FC<FloatingAssistantButtonProps> = ({ onClick }) => {
  const { t } = useLanguage();

  return (
    <div className="fixed bottom-6 right-6 z-40 flex items-center gap-3">
      {/* Floating subtle ambient wave */}
      <div className="absolute inset-0 rounded-full bg-blue-500/20 blur-xl animate-pulse-subtle pointer-events-none" />
      
      <button
        onClick={onClick}
        aria-label={t('dashChatTitle') || 'Ask MedLingo AI'}
        className="group relative flex items-center justify-center w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 via-blue-500 to-indigo-600 text-white shadow-xl shadow-blue-600/30 hover:shadow-2xl hover:shadow-blue-600/50 hover:scale-110 active:scale-95 transition-all duration-300 cursor-pointer border border-white/20 animate-bounce-soft"
      >
        <Bot className="w-7 h-7 group-hover:rotate-12 transition-transform duration-300" />
        
        {/* Radar ping ring */}
        <span className="absolute -inset-1 rounded-full border border-blue-400/50 animate-ping opacity-60 pointer-events-none" />
        
        {/* Sparkle ping dot */}
        <span className="absolute top-0 right-0 flex h-3.5 w-3.5 -mt-0.5 -mr-0.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-400 border-2 border-white dark:border-slate-900" />
        </span>

        {/* Hover Tooltip */}
        <span className="absolute right-16 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-xl bg-slate-900/90 dark:bg-slate-800/95 backdrop-blur-md text-white text-xs font-semibold whitespace-nowrap shadow-xl opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 border border-slate-700/50 flex items-center gap-1.5 translate-x-2 group-hover:translate-x-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>{t('dashChatTitle') || 'Ask MedLingo AI'}</span>
        </span>
      </button>
    </div>
  );
};

