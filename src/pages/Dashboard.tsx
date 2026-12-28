import React, { useEffect, useState, useRef } from 'react';
import { 
  FileScan, 
  Search, 
  History, 
  Settings as SettingsIcon,
  ArrowRight, 
  Clock, 
  FileText,
  Sparkles,
  Brain,
  Zap,
  Globe2,
  Activity,
  Star,
  WifiOff,
  Lock,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { api } from '../services/api';
import { HistoryItem } from '../types';
import { VerificationStatusBadge } from '../components/common/VerificationStatusBadge';

interface DashboardProps {
  onNavigate: (tab: string, extraData?: any) => void;
}

// ── Animated counter hook ──────────────────────────────────────
function useCounter(target: number, duration = 1500, start = false) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!start) return;
    let startTime: number | null = null;
    const step = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      setCount(Math.floor(progress * target));
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [target, duration, start]);
  return count;
}

// ── Floating orb background ────────────────────────────────────
const FloatingOrbs: React.FC = () => (
  <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
    <div className="absolute -top-40 -left-40 w-96 h-96 rounded-full bg-blue-500/5 dark:bg-blue-500/8 blur-3xl animate-blob" />
    <div className="absolute top-1/3 -right-32 w-80 h-80 rounded-full bg-purple-500/5 dark:bg-purple-500/8 blur-3xl animate-blob delay-300" />
    <div className="absolute bottom-20 left-1/4 w-72 h-72 rounded-full bg-emerald-500/5 dark:bg-emerald-500/6 blur-3xl animate-blob delay-700" />
  </div>
);

// ── Typing animation text ──────────────────────────────────────
const TypingText: React.FC<{ phrases: string[] }> = ({ phrases }) => {
  const [displayed, setDisplayed] = useState('');
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charIdx, setCharIdx] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [showCursor, setShowCursor] = useState(true);

  useEffect(() => {
    const cursorTimer = setInterval(() => setShowCursor(v => !v), 500);
    return () => clearInterval(cursorTimer);
  }, []);

  useEffect(() => {
    const current = phrases[phraseIdx];
    const delay = deleting ? 50 : 80;
    const timer = setTimeout(() => {
      if (!deleting) {
        if (charIdx < current.length) {
          setDisplayed(current.slice(0, charIdx + 1));
          setCharIdx(c => c + 1);
        } else {
          setTimeout(() => setDeleting(true), 1800);
        }
      } else {
        if (charIdx > 0) {
          setDisplayed(current.slice(0, charIdx - 1));
          setCharIdx(c => c - 1);
        } else {
          setDeleting(false);
          setPhraseIdx(i => (i + 1) % phrases.length);
        }
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [charIdx, deleting, phraseIdx, phrases]);

  return (
    <span className="text-blue-600 dark:text-blue-400 font-extrabold">
      {displayed}
      <span className={`inline-block w-0.5 h-[1em] ml-1 bg-blue-500 align-middle transition-opacity ${showCursor ? 'opacity-100' : 'opacity-0'}`} />
    </span>
  );
};

// ── Stat badge component ───────────────────────────────────────
const StatBadge: React.FC<{ icon: React.ReactNode; value: number; suffix?: string; label: string; color: string; delay?: number }> = ({
  icon, value, suffix = '+', label, color, delay = 0,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const count = useCounter(value, 1200, inView);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setInView(true); },
      { threshold: 0.3 }
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className="animate-fade-in-up text-center"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className={`text-2xl font-black stat-glow ${color}`}>
        {count.toLocaleString()}{suffix}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{label}</div>
    </div>
  );
};

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { t } = useLanguage();
  const { user, isServerAuthReady } = useAuth();
  const { isOffline } = useConnectivity();
  const [recentHistory, setRecentHistory] = useState<HistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [heroVisible, setHeroVisible] = useState(false);

  const isAuthenticated = Boolean(user && !user.isGuest && user.emailVerified);
  const canLoadPrivateHistory = Boolean(isAuthenticated && isServerAuthReady && !isOffline);

  useEffect(() => {
    if (canLoadPrivateHistory) {
      fetchHistory();
    } else {
      setRecentHistory([]);
      setLoadingHistory(false);
    }
    const heroTimer = setTimeout(() => setHeroVisible(true), 100);
    return () => clearTimeout(heroTimer);
  }, [canLoadPrivateHistory]);

  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await api.getHistory();
      if (res.success && res.data) {
        setRecentHistory(res.data.slice(0, 3));
      } else {
        setRecentHistory([]);
      }
    } catch {
      setRecentHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const featureCards = [
    {
      id: 'scanner',
      Icon: FileScan,
      color: 'blue',
      bg: 'bg-blue-50 dark:bg-blue-950/40',
      iconColor: 'text-blue-600 dark:text-blue-400',
      border: 'border-blue-100 dark:border-blue-900/50',
      hoverBorder: 'hover:border-blue-400 dark:hover:border-blue-500/60',
      hoverGlow: 'hover:shadow-blue-500/20',
      ctaColor: 'text-blue-600 dark:text-blue-400',
      title: t('dashScanTitle'),
      desc: t('dashScanDesc'),
      cta: t('openScanner'),
      delay: 0,
    },
    {
      id: 'search',
      Icon: Search,
      color: 'purple',
      bg: 'bg-purple-50 dark:bg-purple-950/40',
      iconColor: 'text-purple-600 dark:text-purple-400',
      border: 'border-purple-100 dark:border-purple-900/50',
      hoverBorder: 'hover:border-purple-400 dark:hover:border-purple-500/60',
      hoverGlow: 'hover:shadow-purple-500/20',
      ctaColor: 'text-purple-600 dark:text-purple-400',
      title: t('dashSearchTitle'),
      desc: t('dashSearchDesc'),
      cta: t('openSearch'),
      delay: 100,
    },
    {
      id: 'history',
      Icon: History,
      color: 'emerald',
      bg: 'bg-emerald-50 dark:bg-emerald-950/40',
      iconColor: 'text-emerald-600 dark:text-emerald-400',
      border: 'border-emerald-100 dark:border-emerald-900/50',
      hoverBorder: 'hover:border-emerald-400 dark:hover:border-emerald-500/60',
      hoverGlow: 'hover:shadow-emerald-500/20',
      ctaColor: 'text-emerald-600 dark:text-emerald-400',
      title: t('prescriptionAuditLogs'),
      desc: t('prescriptionAuditDesc'),
      cta: t('viewHistory'),
      delay: 200,
    },
  ];

  return (
    <div className="space-y-8 pb-6 relative">
      <FloatingOrbs />

      {/* ── Hero Section ─────────────────────────────────────── */}
      <section className={`text-center pt-4 sm:pt-8 pb-2 max-w-3xl mx-auto space-y-4 transition-all duration-700 ${heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}>
        {/* Pill badge */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 text-[11px] font-bold text-blue-700 dark:text-blue-300 animate-fade-in-down delay-100">
          <Sparkles className="w-3.5 h-3.5 animate-spin-slow" />
          <span>{t('dashPillBadge')}</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping-slow" />
        </div>

        <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight animate-fade-in-up delay-200">
          {t('tagline')}
        </h1>

        {/* Typing subtitle */}
        <div className="text-base sm:text-lg font-semibold tracking-tight animate-fade-in-up delay-300 min-h-[1.75rem]">
          <TypingText phrases={[
            'AI-Assisted Prescription Translation ✨',
            'Understand Medical Instructions Clearly 🩺',
            '10 Supported Indian Languages 🌐',
            'Educational Drug & Safety Insights 🛡️',
          ]} />
        </div>

        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl mx-auto animate-fade-in-up delay-400">
          {t('dashHeroDesc')}
        </p>

        {/* CTA Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2 animate-fade-in-up delay-500">
          <button
            onClick={() => onNavigate('scanner')}
            className="group relative inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-bold shadow-lg shadow-blue-500/30 hover:shadow-blue-500/50 transition-all duration-300 hover:-translate-y-0.5 overflow-hidden"
          >
            <span className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/10 to-white/0 -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
            <FileScan className="w-4 h-4" />
            <span>{t('dashScanTitle')}</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </button>
          <button
            onClick={() => onNavigate('search')}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 text-sm font-bold border border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-600 shadow-sm hover:shadow-md transition-all duration-300 hover:-translate-y-0.5"
          >
            <Search className="w-4 h-4 text-purple-500" />
            <span>{t('dashSearchTitle')}</span>
          </button>
        </div>

        {/* Verified Capability Metrics */}
        <div className="flex items-center justify-center gap-8 pt-4 border-t border-slate-100 dark:border-slate-800/80 animate-fade-in-up delay-600">
          <StatBadge icon={<Brain />} value={10} suffix="" label={t('statLanguagesLabel')} color="text-blue-600 dark:text-blue-400" delay={600} />
          <div className="w-px h-8 bg-slate-200 dark:bg-slate-800" />
          <StatBadge icon={<Activity />} value={3} suffix="" label={t('statProvidersLabel')} color="text-emerald-600 dark:text-emerald-400" delay={700} />
          <div className="w-px h-8 bg-slate-200 dark:bg-slate-800" />
          <StatBadge icon={<Zap />} value={10} suffix="" label={t('statOfflineLabel')} color="text-purple-600 dark:text-purple-400" delay={800} />
          <div className="w-px h-8 bg-slate-200 dark:bg-slate-800 hidden sm:block" />
          <StatBadge icon={<Globe2 />} value={2} suffix="" label={t('statStatusLabel')} color="text-amber-600 dark:text-amber-400" delay={900} />
        </div>
      </section>

      {/* ── 3 Feature Cards ──────────────────────────────────── */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {featureCards.map((card) => {
          const { Icon } = card;
          return (
            <div
              key={card.id}
              onClick={() => onNavigate(card.id)}
              className={`group relative animate-card-enter card-glow glow-border bg-white dark:bg-[#0f172a] rounded-3xl p-7 border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-2xl ${card.hoverBorder} ${card.hoverGlow} transition-all duration-300 flex flex-col justify-between cursor-pointer overflow-hidden`}
              style={{ animationDelay: `${card.delay + 200}ms` }}
            >
              {/* BG shimmer accent */}
              <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none">
                <div className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-2xl ${card.bg} opacity-60`} />
              </div>

              <div className="relative">
                <div className={`w-12 h-12 rounded-2xl ${card.bg} ${card.iconColor} border ${card.border} flex items-center justify-center mb-6 group-hover:scale-110 group-hover:rotate-3 transition-all duration-300 shadow-sm`}>
                  <Icon className="w-6 h-6" />
                </div>
                <h2 className={`text-lg font-bold text-slate-900 dark:text-white mb-2 group-hover:${card.ctaColor} transition-colors`}>
                  {card.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mb-6">
                  {card.desc}
                </p>
              </div>
              <div className={`flex items-center gap-1.5 text-xs font-bold ${card.ctaColor} group-hover:translate-x-2 transition-transform duration-300`}>
                <span>{card.cta}</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </section>

      {/* ── System Preferences wide card ─────────────────────── */}
      <section className="animate-fade-in-up delay-500">
        <div
          onClick={() => onNavigate('settings')}
          className="group relative card-glow glow-border bg-white dark:bg-[#0f172a] rounded-3xl p-7 border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-xl hover:border-slate-400 dark:hover:border-slate-600 transition-all duration-300 flex flex-col sm:flex-row sm:items-center justify-between gap-6 cursor-pointer overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-slate-50/0 dark:from-slate-800/0 to-blue-50/30 dark:to-blue-950/20 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none rounded-3xl" />
          <div className="relative flex items-start sm:items-center gap-5">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 group-hover:scale-110 group-hover:rotate-6 transition-all duration-300">
              <SettingsIcon className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                {t('systemPreferences')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl">
                {t('systemPreferencesDesc')}
              </p>
            </div>
          </div>
          <div className="relative flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:translate-x-2 transition-all duration-300 shrink-0">
            <span>{t('openSettings')}</span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </div>
      </section>

      {/* ── Recent Prescriptions ─────────────────────────────── */}
      <section className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm animate-fade-in-up delay-600">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg">
              {t('dashRecentHistory')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('dashRecentHistorySubtitle')}
            </p>
          </div>
          {recentHistory.length > 0 && (
            <button
              onClick={() => onNavigate('history')}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 flex items-center gap-1 cursor-pointer animated-link"
            >
              <span>{t('viewAll')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {loadingHistory ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
            {t('loading')}
          </div>
        ) : isAuthenticated && (isOffline || !isServerAuthReady) ? (
          <div
            data-testid="dashboard-offline-history-notice"
            className="text-center py-8 px-4 bg-amber-50/70 dark:bg-amber-950/25 rounded-2xl border border-amber-200 dark:border-amber-800/60 space-y-3"
          >
            <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center mx-auto">
              <WifiOff className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {t('dashOfflineHistoryTitle')}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
              {t('dashOfflineHistoryDesc')}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('offline')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{t('openOfflineVaultBtn')}</span>
            </button>
          </div>
        ) : !canLoadPrivateHistory ? (
          <div className="text-center py-8 px-4 bg-slate-50/70 dark:bg-slate-900/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t('protectedRouteTitle')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t('protectedRouteDesc')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                onClick={() => onNavigate('login')}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer"
              >
                {t('navLogin')}
              </button>
              {user?.role === 'pharmacist' && (
                <button
                  onClick={() => onNavigate('pharmacist')}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer"
                >
                  {t('navPharmacistQueue')}
                </button>
              )}
            </div>
          </div>
        ) : recentHistory.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {recentHistory.map((item, idx) => (
              <div
                key={item.id}
                onClick={() => onNavigate('scanner', { historyItem: item })}
                className="animate-card-enter p-5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500 bg-slate-50/50 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-800/80 hover:shadow-md transition-all cursor-pointer"
                style={{ animationDelay: `${idx * 100 + 700}ms` }}
              >
                <div className="flex items-center justify-between text-xs text-slate-400 dark:text-slate-400 mb-2">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold text-[10px] border border-blue-200/60 dark:border-blue-800/60">
                    {item.medicineCount} {t('medicinesBadge')}
                  </span>
                </div>
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <VerificationStatusBadge status={item.verificationStatus} />
                  {item.hasPharmacistCorrections && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                      {t('pharmacistEditedBadge')}
                    </span>
                  )}
                </div>
                <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm truncate" title={item.doctorName}>
                  {item.doctorName && item.doctorName !== 'Not Specified' ? `Dr. ${item.doctorName}` : t('resultPrescriptionSummary')}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {item.clinicOrHospital || t('resultClinic')}
                </p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {item.medicineNames.slice(0, 3).map((name, i) => (
                    <span key={i} className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 truncate max-w-[120px]">
                      {name}
                    </span>
                  ))}
                  {item.medicineNames.length > 3 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                      +{item.medicineNames.length - 3}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-10 px-4 bg-slate-50/70 dark:bg-slate-900/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            <div className="animate-bounce-soft inline-block mb-3">
              <FileText className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
              {t('dashNoHistory')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 max-w-sm mx-auto">
              {t('dashScanDesc')}
            </p>
            <button
              onClick={() => onNavigate('scanner')}
              className="group px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-blue-500/30 cursor-pointer inline-flex items-center gap-2"
            >
              <FileScan className="w-4 h-4 group-hover:animate-bounce-soft" />
              <span>{t('dashScanTitle')}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
