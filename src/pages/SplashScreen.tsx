import React, { useEffect, useState } from 'react';
import { Sparkles, Activity, Shield, Brain, Zap, Globe } from 'lucide-react';

interface SplashScreenProps {
  onComplete: () => void;
}

const LOADING_MESSAGES = [
  'Initializing clinical AI models...',
  'Loading multilingual engine...',
  'Verifying prescription database...',
  'Ready to translate prescriptions...',
];

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState(0);
  const [messageIdx, setMessageIdx] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Small delay so animation plays on mount
    const showTimer = setTimeout(() => setVisible(true), 50);

    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setTimeout(onComplete, 500);
          return 100;
        }
        return prev + 2.5;
      });
    }, 60);

    // Cycle loading messages
    const msgInterval = setInterval(() => {
      setMessageIdx(i => (i + 1) % LOADING_MESSAGES.length);
    }, 900);

    return () => {
      clearInterval(interval);
      clearInterval(msgInterval);
      clearTimeout(showTimer);
    };
  }, [onComplete]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center text-white select-none overflow-hidden"
      style={{
        background: 'radial-gradient(ellipse at 20% 30%, #0c1a4e 0%, #020617 50%, #030c1e 100%)',
      }}
    >
      {/* ── Animated background particles ──────────────────── */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {/* Large blobs */}
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-blue-600/10 blur-3xl animate-blob" />
        <div className="absolute top-1/2 -right-24 w-80 h-80 rounded-full bg-indigo-600/10 blur-3xl animate-blob delay-300" />
        <div className="absolute -bottom-20 left-1/3 w-64 h-64 rounded-full bg-cyan-600/10 blur-3xl animate-blob delay-700" />

        {/* Floating particle dots */}
        {[...Array(18)].map((_, i) => (
          <div
            key={i}
            className="absolute rounded-full bg-white/20 animate-float"
            style={{
              width: `${Math.random() * 4 + 2}px`,
              height: `${Math.random() * 4 + 2}px`,
              top: `${Math.random() * 100}%`,
              left: `${Math.random() * 100}%`,
              animationDuration: `${Math.random() * 6 + 4}s`,
              animationDelay: `${Math.random() * 4}s`,
            }}
          />
        ))}

        {/* Grid lines */}
        <div
          className="absolute inset-0 opacity-5"
          style={{
            backgroundImage: 'linear-gradient(rgba(29,97,242,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(29,97,242,0.5) 1px, transparent 1px)',
            backgroundSize: '60px 60px',
          }}
        />
      </div>

      {/* ── Main content ──────────────────────────────────── */}
      <div
        className="relative flex flex-col items-center max-w-sm text-center px-6"
        style={{
          opacity: visible ? 1 : 0,
          transform: visible ? 'translateY(0)' : 'translateY(24px)',
          transition: 'all 0.7s cubic-bezier(0.34, 1.56, 0.64, 1)',
        }}
      >
        {/* ── Logo with pulse ring ──────────────────────── */}
        <div className="relative mb-8">
          {/* Outer ping rings */}
          <div className="absolute inset-0 rounded-3xl border-2 border-blue-500/30 scale-110 animate-ping-slow" />
          <div className="absolute inset-0 rounded-3xl border border-blue-400/20 scale-125 animate-ping-slow delay-300" />

          {/* Main logo box */}
          <div
            className="w-28 h-28 rounded-3xl flex items-center justify-center shadow-2xl relative overflow-hidden bg-[#020617]/60"
            style={{
              boxShadow: '0 0 60px rgba(29,97,242,0.5), 0 20px 40px rgba(0,0,0,0.4)',
            }}
          >
            {/* Shimmer sweep */}
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-shimmer bg-[length:200%_100%] pointer-events-none z-20" />
            <img
              src="/icons/icon-1024.png"
              alt="MedLingo AI"
              width={112}
              height={112}
              className="w-28 h-28 rounded-3xl object-contain relative z-10 select-none"
            />
          </div>

          {/* Sparkle badge */}
          <div className="absolute -bottom-2 -right-2 p-2 rounded-xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/50 animate-bounce">
            <Sparkles className="w-4 h-4" />
          </div>
        </div>

        {/* ── Brand name ───────────────────────────────── */}
        <h1
          className="text-4xl sm:text-5xl font-black tracking-tight text-white mb-2"
          style={{ textShadow: '0 0 40px rgba(29,97,242,0.4)' }}
        >
          MedLingo{' '}
          <span
            style={{
              background: 'linear-gradient(135deg, #60a5fa, #a78bfa)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}
          >
            AI
          </span>
        </h1>
        <p className="text-sm font-medium text-blue-200/70 mb-8 leading-relaxed">
          AI-Powered Medical Prescription Translator
        </p>

        {/* ── Feature badges ───────────────────────────── */}
        <div className="flex items-center gap-2 mb-8 flex-wrap justify-center">
          {[
            { icon: <Brain className="w-3.5 h-3.5 text-blue-400" />, label: 'AI OCR' },
            { icon: <Globe className="w-3.5 h-3.5 text-cyan-400" />, label: '10 Languages' },
            { icon: <Shield className="w-3.5 h-3.5 text-emerald-400" />, label: 'AI-Assisted' },
            { icon: <Zap className="w-3.5 h-3.5 text-amber-400" />, label: 'Real-time' },
          ].map((badge, i) => (
            <div
              key={i}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold text-slate-300 animate-fade-in-up"
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.12)',
                animationDelay: `${i * 100 + 200}ms`,
              }}
            >
              {badge.icon}
              <span>{badge.label}</span>
            </div>
          ))}
        </div>

        {/* ── Progress bar ─────────────────────────────── */}
        <div className="w-72 mb-3">
          <div
            className="h-2 rounded-full overflow-hidden"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.1)' }}
          >
            <div
              className="h-full rounded-full relative overflow-hidden transition-all duration-150 ease-out"
              style={{
                width: `${progress}%`,
                background: 'linear-gradient(90deg, #1d61f2, #6366f1, #0ea5e9)',
                boxShadow: '0 0 12px rgba(29,97,242,0.8)',
              }}
            >
              {/* shimmer on bar */}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-shimmer bg-[length:200%_100%]" />
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px]">
            <span
              key={messageIdx}
              className="text-slate-400 animate-fade-in truncate max-w-[200px]"
            >
              {LOADING_MESSAGES[messageIdx]}
            </span>
            <span className="font-mono text-blue-400 font-bold tabular-nums">{Math.round(progress)}%</span>
          </div>
        </div>

        {/* ── Activity dots ─────────────────────────────── */}
        <div className="flex items-center gap-1.5 mb-6">
          {[0, 1, 2, 3].map(i => (
            <div
              key={i}
              className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce"
              style={{ animationDelay: `${i * 150}ms` }}
            />
          ))}
        </div>

        {/* ── Skip button ──────────────────────────────── */}
        <button
          onClick={onComplete}
          className="text-xs text-slate-500 hover:text-slate-300 transition-colors underline underline-offset-4"
        >
          Skip into application
        </button>
      </div>
    </div>
  );
};
