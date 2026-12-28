import React, { useEffect, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  RefreshCw,
  ShieldAlert,
  X,
  History as HistoryIcon,
  Send,
} from 'lucide-react';
import {
  HistoryItem,
  SanitizedQuizPayload,
  UnderstandingCheckAttemptSummary,
} from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { VoiceSpeakerButton } from '../common/VoiceButton';
import { ServiceStatusNotice } from '../common/ServiceStatusNotice';
import { resolveUserFacingError, sanitizeErrorForLog, UserFacingError } from '../../utils/errorHandler';

interface UnderstandingCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: HistoryItem;
  preferredLanguage?: string;
}

export const UnderstandingCheckModal: React.FC<UnderstandingCheckModalProps> = ({
  isOpen,
  onClose,
  record,
  preferredLanguage,
}) => {
  const { language, t, isRTL } = useLanguage();
  const { isOffline, checkConnection } = useConnectivity();
  const activeLang = preferredLanguage || language || 'en';

  const [quiz, setQuiz] = useState<SanitizedQuizPayload | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serviceError, setServiceError] = useState<UserFacingError | null>(null);
  const [summary, setSummary] = useState<UnderstandingCheckAttemptSummary | null>(null);
  const [pastAttempts, setPastAttempts] = useState<UnderstandingCheckAttemptSummary[]>([]);
  const [showPastAttempts, setShowPastAttempts] = useState(false);

  const loadQuizAndHistory = async (forceRegenerate = false) => {
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setServiceError({
        kind: 'offline',
        titleKey: 'errorNoInternetTitle',
        messageKey: 'errorNoInternetMessage',
      });
      setQuiz(null);
      return;
    }

    setLoadingQuiz(true);
    setServiceError(null);
    setSummary(null);
    setAnswers({});
    setCurrentIndex(0);

    try {
      const [quizRes, histRes] = await Promise.all([
        api.generateUnderstandingCheck(record.id, activeLang, forceRegenerate),
        api.getUnderstandingCheckHistory(record.id),
      ]);

      if (!quizRes.success || !quizRes.data) {
        throw new Error(quizRes.message || t('error'));
      }
      setQuiz(quizRes.data);

      if (histRes.success && histRes.data) {
        setPastAttempts(histRes.data);
      }
    } catch (err: any) {
      console.error('[UnderstandingCheck] Failed to generate:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
      setQuiz(null);
    } finally {
      setLoadingQuiz(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !record?.id) return;
    let cancelled = false;

    const run = async () => {
      if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        setServiceError({
          kind: 'offline',
          titleKey: 'errorNoInternetTitle',
          messageKey: 'errorNoInternetMessage',
        });
        setQuiz(null);
        return;
      }

      setLoadingQuiz(true);
      setServiceError(null);
      setSummary(null);
      setAnswers({});
      setCurrentIndex(0);

      try {
        const [quizRes, histRes] = await Promise.all([
          api.generateUnderstandingCheck(record.id, activeLang, false),
          api.getUnderstandingCheckHistory(record.id),
        ]);
        if (cancelled) return;
        if (!quizRes.success || !quizRes.data) {
          throw new Error(quizRes.message || t('error'));
        }
        setQuiz(quizRes.data);
        if (histRes.success && histRes.data) {
          setPastAttempts(histRes.data);
        }
      } catch (err: any) {
        if (!cancelled) {
          console.error('[UnderstandingCheck] Init error:', sanitizeErrorForLog(err));
          const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
          setServiceError(classified);
          setQuiz(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingQuiz(false);
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [isOpen, record?.id, record?.reviewedVersion, activeLang, isOffline]);

  if (!isOpen) return null;

  const questions = quiz?.questions || [];
  const currentQuestion = questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const allAnswered = questions.length > 0 && answeredCount === questions.length;

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const handleSubmitQuiz = async () => {
    if (!quiz || !allAnswered) return;
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setServiceError({
        kind: 'offline',
        titleKey: 'errorNoInternetTitle',
        messageKey: 'errorNoInternetMessage',
      });
      return;
    }

    setSubmitting(true);
    setServiceError(null);
    try {
      const payloadAnswers = quiz.questions.map((q) => ({
        questionId: q.id,
        selectedIndex: answers[q.id],
      }));
      const res = await api.submitUnderstandingCheck(record.id, quiz.quizId, payloadAnswers);
      if (!res.success || !res.data) {
        throw new Error(res.message || t('error'));
      }
      setSummary(res.data);
      setPastAttempts((prev) => [res.data!, ...prev]);
    } catch (err: any) {
      console.error('[UnderstandingCheck] Submit error:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      setServiceError(classified);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = () => {
    setSummary(null);
    setAnswers({});
    setCurrentIndex(0);
    setServiceError(null);
  };

  return (
    <div
      dir={isRTL ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-2xl my-auto max-h-[92vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#0b1329] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 sm:p-7 space-y-5 animate-fade-in">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                  {t('understandingCheckTitle')}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  {t('statusVerified')} v{record.reviewedVersion ?? 0}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('understandingCheckSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0"
            title={t('close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Non-Clearance Medical Safety Notice */}
        <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-950 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{t('understandingSafetyDisclaimer')}</span>
        </div>

        <ServiceStatusNotice
          error={serviceError}
          onRetry={!isOffline ? () => loadQuizAndHistory(true) : undefined}
        />

        {loadingQuiz ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-600 dark:text-blue-400" />
            <p>{t('understandingGenerating')}</p>
          </div>
        ) : summary ? (
          /* FINAL UNDERSTANDING SUMMARY VIEW */
          <div className="space-y-5">
            <div className="p-5 rounded-3xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {t('understandingSummaryHeading')}
                </span>
                <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                  {summary.correctCount} / {summary.totalQuestions} {t('understandingCorrectLabel')}
                </div>
                {summary.dontKnowCount > 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                    {summary.dontKnowCount} {t('understandingDontKnowSelectedNote')}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <VoiceSpeakerButton
                  textToSpeak={`${t('understandingSummaryHeading')}. ${summary.correctCount} / ${summary.totalQuestions}. ${t('understandingSafetyDisclaimer')}`}
                  languageCode={activeLang}
                  className="bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={handleRetry}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('understandingRetryBtn')}</span>
                </button>
              </div>
            </div>

            {summary.consultPharmacistRecommended && (
              <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 text-blue-900 dark:text-blue-200 text-xs">
                {t('understandingConsultPharmacistPrompt')}
              </div>
            )}

            {/* Question-by-Question Review & Explanations */}
            <div className="space-y-3">
              {summary.results.map((item, idx) => (
                <div
                  key={item.questionId}
                  className={`p-4 rounded-2xl border text-xs space-y-2 ${
                    item.isCorrect
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/50'
                      : item.usedDontKnow
                        ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/50'
                        : 'bg-rose-50/60 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      {item.isCorrect ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : item.usedDontKnow ? (
                        <HelpCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <span className="font-bold text-slate-900 dark:text-white">
                        #{idx + 1}. {item.prompt}
                      </span>
                    </div>
                    <VoiceSpeakerButton
                      textToSpeak={`${item.prompt} ${item.explanation}`}
                      languageCode={activeLang}
                      className="shrink-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    />
                  </div>

                  <div className="ps-6 space-y-1">
                    <p className="text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">{t('understandingYourAnswer')}:</span>{' '}
                      {item.options[item.selectedIndex]}
                    </p>
                    {!item.isCorrect && (
                      <>
                        <p className="text-emerald-700 dark:text-emerald-300 font-semibold">
                          <span>{t('understandingVerifiedInfo')}:</span>{' '}
                          {item.options[item.correctIndex]}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                          {item.explanation}
                        </p>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : currentQuestion ? (
          /* ONE-QUESTION-AT-A-TIME INTERACTIVE QUIZ */
          <div className="space-y-5">
            {/* Progress Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>
                  {t('understandingQuestionLabel')} {currentIndex + 1} / {questions.length}
                </span>
                <span className="text-blue-600 dark:text-blue-400">
                  {answeredCount} / {questions.length} {t('understandingAnsweredLabel')}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all duration-300"
                  style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
                />
              </div>
            </div>

            {/* Active Question Card */}
            <div className="p-5 rounded-3xl bg-slate-50/80 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                  {currentQuestion.prompt}
                </h3>
                <VoiceSpeakerButton
                  textToSpeak={`${currentQuestion.prompt}. ${currentQuestion.options.join('. ')}`}
                  languageCode={activeLang}
                  className="shrink-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="space-y-2.5">
                {currentQuestion.options.map((optionText, optIdx) => {
                  const isSelected = answers[currentQuestion.id] === optIdx;
                  const isDontKnow = optIdx === currentQuestion.dontKnowIndex;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => handleSelectOption(currentQuestion.id, optIdx)}
                      className={`w-full text-start px-4 py-3 rounded-2xl border text-xs sm:text-sm font-semibold transition-all flex items-center gap-3 cursor-pointer ${
                        isSelected
                          ? isDontKnow
                            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 text-amber-900 dark:text-amber-200 shadow-sm'
                            : 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 text-blue-900 dark:text-blue-200 shadow-sm'
                          : isDontKnow
                            ? 'bg-white dark:bg-slate-900/60 border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-amber-400'
                            : 'bg-white dark:bg-slate-900/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-blue-400'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center text-[11px] font-bold shrink-0 ${
                          isSelected
                            ? isDontKnow
                              ? 'bg-amber-600 border-amber-600 text-white'
                              : 'bg-blue-600 border-blue-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isDontKnow ? '?' : String.fromCharCode(65 + optIdx)}
                      </span>
                      <span className="flex-1">{optionText}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Navigation Controls: Previous / Next / Submit */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t('previousBtn')}</span>
              </button>

              <div className="flex items-center gap-1.5">
                {questions.map((q, idx) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`w-2.5 h-2.5 rounded-full transition-all cursor-pointer ${
                      idx === currentIndex
                        ? 'bg-blue-600 w-5'
                        : answers[q.id] !== undefined
                          ? 'bg-emerald-500'
                          : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                    aria-label={`Question ${idx + 1}`}
                  />
                ))}
              </div>

              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{t('nextBtn')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!allAnswered || submitting}
                  onClick={handleSubmitQuiz}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {submitting ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>{t('submitUnderstandingBtn')}</span>
                </button>
              )}
            </div>
          </div>
        ) : null}

        {/* Previous Attempts Drawer */}
        {pastAttempts.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowPastAttempts((s) => !s)}
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1.5 cursor-pointer"
            >
              <HistoryIcon className="w-3.5 h-3.5" />
              <span>
                {t('understandingPastAttempts')} ({pastAttempts.length})
              </span>
            </button>

            {showPastAttempts && (
              <div className="mt-2.5 space-y-2 max-h-40 overflow-y-auto">
                {pastAttempts.map((att) => (
                  <div
                    key={att.attemptId}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-[11px] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {att.correctCount}/{att.totalQuestions}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 uppercase">
                        {att.languageCode} • v{att.sourceVersion}
                      </span>
                      {att.isStale && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-bold text-[10px]">
                          {t('understandingOutdatedAttemptBadge')}
                        </span>
                      )}
                    </div>
                    <span className="text-slate-400">
                      {new Date(att.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
