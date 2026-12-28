import React from 'react';
import { Heart, Phone, AlertCircle, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const Footer: React.FC = () => {
  const { t } = useLanguage();

  return (
    <footer className="bg-white dark:bg-[#0b1224] border-t border-slate-200/80 dark:border-slate-800/80 text-slate-500 dark:text-slate-400 text-xs py-10 mt-auto transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Brand & Mission */}
          <div>
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-base mb-2">
              <span className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center font-black text-xs shadow-sm">M+</span>
              <span>{t('appName')}</span>
            </div>
            <p className="text-slate-500 dark:text-slate-400 leading-relaxed pr-4 text-xs">
              {t('footerBrandDesc')}
            </p>
            <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50 text-[11px] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>MedLingo AI Workspace Framework v1.0 • Client-side sandbox verified</span>
            </div>
          </div>

          {/* Emergency Helplines */}
          <div className="bg-slate-50 dark:bg-[#0f172a] p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-bold mb-2">
              <Phone className="w-4 h-4" />
              <span>{t('emergencyHelplineTitle')}</span>
            </div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-400 text-xs">
              <li><strong className="text-slate-900 dark:text-white">India:</strong> 112 (National Emergency), 108 (Ambulance)</li>
              <li><strong className="text-slate-900 dark:text-white">USA / Canada:</strong> 911 (Emergency)</li>
              <li><strong className="text-slate-900 dark:text-white">UK:</strong> 999 (Emergency), 111 (NHS Medical Advice)</li>
              <li className="text-[11px] text-rose-600 dark:text-rose-400 pt-1">{t('emergencyHelplineDesc')}</li>
            </ul>
          </div>

          {/* Clinical Disclaimer */}
          <div className="bg-slate-50 dark:bg-[#0f172a] p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold mb-2">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>{t('medicalSafetyNoticeTitle')}</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed text-[11px]">
              {t('medicalSafetyNoticeDesc')}
            </p>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-slate-400 dark:text-slate-500">
            © {new Date().getFullYear()} {t('copyrightNotice')}
          </p>
          <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
            <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
            <span>{t('madeWithLove')}</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

