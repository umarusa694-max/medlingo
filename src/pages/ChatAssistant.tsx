import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  User,
  Trash2,
  Sparkles,
  ShieldAlert,
  WifiOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { api } from '../services/api';
import { ChatMessage } from '../types';
import { translations, UILanguage } from '../translations';
import { VoiceInputButton, VoiceSpeakerButton } from '../components/common/VoiceButton';
import { EXACT_10_LANGUAGES } from '../components/common/LanguageModal';
import { SafeChatMarkdown } from '../components/chat/SafeChatMarkdown';
import { ChatMessageTranslateDropdown } from '../components/chat/ChatMessageTranslateDropdown';
import { resolveUserFacingError, sanitizeErrorForLog } from '../utils/errorHandler';
import { LANG_TO_BCP47 } from '../utils/speech';

function createMsgId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const ChatAssistant: React.FC = () => {
  const { t, language, isRTL } = useLanguage();
  const { user } = useAuth();
  const { isOffline, checkConnection } = useConnectivity();

  // Independent chatbot language state initialized from the main application language
  const [chatLanguage, setChatLanguage] = useState<UILanguage>(language);
  const prevAppLangRef = useRef<UILanguage>(language);

  // Session-only memory cache scoped to current authenticated user (never persisted to localStorage or SW cache)
  const sessionTranslationCacheRef = useRef<
    Map<string, { reply: string; suggestedFollowUps?: string[] }>
  >(new Map());
  const prevUserUidRef = useRef<string>(user?.uid || 'anon');

  const formatTime = (langCode: string) =>
    new Date().toLocaleTimeString(LANG_TO_BCP47[langCode] || 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const welcomeText = t('chatWelcomeMessage');
    return [
      {
        id: 'welcome-0',
        role: 'assistant',
        content: welcomeText,
        originalContent: welcomeText,
        originalLanguageCode: language,
        timestamp: formatTime(language),
        systemKey: 'welcome',
        languageCode: language,
      },
    ];
  });
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const suggestedQuestions = [
    t('suggestedQ1'),
    t('suggestedQ2'),
    t('suggestedQ3'),
    t('suggestedQ4'),
  ];

  // Clear session memory cache whenever user identity changes or logs out
  useEffect(() => {
    const currentUid = user?.uid || 'anon';
    if (prevUserUidRef.current !== currentUid) {
      sessionTranslationCacheRef.current.clear();
      prevUserUidRef.current = currentUid;
    }
  }, [user?.uid]);

  // Synchronize with explicit changes to the main app language without breaking chatbot-only independence
  useEffect(() => {
    if (prevAppLangRef.current !== language) {
      prevAppLangRef.current = language;
      setChatLanguage(language);
      setVoiceNotice(null);
      setMessages((prev) =>
        prev.map((m) => {
          if (m.systemKey === 'welcome') {
            return {
              ...m,
              content: t('chatWelcomeMessage'),
              originalContent: t('chatWelcomeMessage'),
              originalLanguageCode: language,
              languageCode: language,
              translationError: null,
            };
          }
          if (m.systemKey === 'cleared') {
            return {
              ...m,
              content: t('chatClearedMessage'),
              originalContent: t('chatClearedMessage'),
              originalLanguageCode: language,
              languageCode: language,
              translationError: null,
            };
          }
          return m;
        })
      );
    }
  }, [language, t]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const buildCacheKey = (msgId: string, langCode: UILanguage) =>
    `${user?.uid || 'anon'}::${msgId}::${langCode}`;

  const handleTranslateMessage = async (msgId: string, targetLang: UILanguage) => {
    const targetMsg = messages.find((m) => m.id === msgId);
    if (!targetMsg || targetMsg.role !== 'assistant') return;

    // Handle initial welcome / cleared greeting cards locally across all 10 dictionaries
    if (targetMsg.systemKey) {
      setChatLanguage(targetLang);
      const targetDict = translations[targetLang] || translations.en;
      const localizedSystemText =
        targetMsg.systemKey === 'welcome'
          ? targetDict.chatWelcomeMessage
          : targetDict.chatClearedMessage;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                content: localizedSystemText,
                languageCode: targetLang,
                isTranslating: false,
                translationError: null,
              }
            : m
        )
      );
      return;
    }

    const origLang = (targetMsg.originalLanguageCode || targetMsg.languageCode || 'en') as UILanguage;
    const origContent = targetMsg.originalContent ?? targetMsg.content;
    const origFollowUps = targetMsg.originalSuggestedFollowUps ?? targetMsg.suggestedFollowUps;

    // 1. Restore exact original content cleanly if switching back to the message's source language
    if (targetLang === origLang) {
      setChatLanguage(targetLang);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                content: origContent,
                suggestedFollowUps: origFollowUps,
                languageCode: origLang,
                isTranslating: false,
                translationError: null,
              }
            : m
        )
      );
      return;
    }

    // 2. Serve from user-scoped in-memory session cache if already translated
    const cacheKey = buildCacheKey(msgId, targetLang);
    const cached = sessionTranslationCacheRef.current.get(cacheKey);
    if (cached) {
      setChatLanguage(targetLang);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                content: cached.reply,
                suggestedFollowUps: cached.suggestedFollowUps,
                languageCode: targetLang,
                isTranslating: false,
                translationError: null,
              }
            : m
        )
      );
      return;
    }

    // 3. Offline guard: disable uncached AI translation requests with standardized offline message
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                isTranslating: false,
                translationError: t('errorNoInternetMessage'),
              }
            : m
        )
      );
      return;
    }

    // Update chatbot's independent active response language so subsequent replies use this language
    setChatLanguage(targetLang);

    // 4. Call secure backend translation pipeline
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              isTranslating: true,
              translationError: null,
            }
          : m
      )
    );

    try {
      const res = await api.translateChatMessage(
        {
          reply: origContent,
          suggestedFollowUps: origFollowUps,
        },
        targetLang,
        origLang
      );

      const translatedData = res?.data;
      const translatedReply =
        translatedData && typeof translatedData === 'object' && typeof translatedData.reply === 'string'
          ? translatedData.reply
          : typeof translatedData === 'string'
            ? translatedData
            : '';

      if (!res?.success || !translatedReply.trim()) {
        throw new Error(res?.message || t('chatTranslateFailed'));
      }

      const translatedFollowUps =
        translatedData &&
        typeof translatedData === 'object' &&
        Array.isArray(translatedData.suggestedFollowUps)
          ? translatedData.suggestedFollowUps
          : origFollowUps;

      sessionTranslationCacheRef.current.set(cacheKey, {
        reply: translatedReply,
        suggestedFollowUps: translatedFollowUps,
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                originalContent: origContent,
                originalSuggestedFollowUps: origFollowUps,
                originalLanguageCode: origLang,
                content: translatedReply,
                suggestedFollowUps: translatedFollowUps,
                languageCode: targetLang,
                isTranslating: false,
                translationError: null,
              }
            : m
        )
      );
    } catch (err: any) {
      console.error('[ChatAssistant] Message translation failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      const errMsg =
        classified.kind === 'offline'
          ? t('errorNoInternetMessage')
          : t('chatTranslateFailed');
      // Preserve original response cleanly when translation fails
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                isTranslating: false,
                translationError: errMsg,
              }
            : m
        )
      );
    }
  };

  const handleSend = async (messageText?: string) => {
    const textToSend = messageText || input;
    if (!textToSend.trim()) return;

    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      const offlineMsg = `**${t('errorNoInternetTitle')}**\n${t('errorNoInternetMessage')}`;
      setMessages((prev) => [
        ...prev,
        {
          id: createMsgId(),
          role: 'assistant',
          content: offlineMsg,
          originalContent: offlineMsg,
          originalLanguageCode: language,
          timestamp: formatTime(chatLanguage),
          languageCode: language,
        },
      ]);
      return;
    }

    setVoiceNotice(null);
    const userMessage: ChatMessage = {
      id: createMsgId(),
      role: 'user',
      content: textToSend,
      timestamp: formatTime(chatLanguage),
      languageCode: chatLanguage,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await api.sendChat(messages, textToSend, chatLanguage);
      if (response.success && response.data) {
        const replyLang = (response.data.languageCode || chatLanguage) as UILanguage;
        const assistantMessage: ChatMessage = {
          id: createMsgId(),
          role: 'assistant',
          content: response.data.reply,
          originalContent: response.data.reply,
          originalSuggestedFollowUps: response.data.suggestedFollowUps,
          originalLanguageCode: replyLang,
          timestamp: formatTime(replyLang),
          isEmergency: response.data.isEmergency,
          suggestedFollowUps: response.data.suggestedFollowUps,
          languageCode: replyLang,
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        throw new Error(
          response.message || "We're unable to process your request right now. Please try again in a moment."
        );
      }
    } catch (err: any) {
      console.error('[ChatAssistant] Request failed:', sanitizeErrorForLog(err));
      const classified = await resolveUserFacingError(err, { isOffline, checkConnection });
      const errContent = `**${t(classified.titleKey)}**\n${t(classified.messageKey)}`;
      setMessages((prev) => [
        ...prev,
        {
          id: createMsgId(),
          role: 'assistant',
          content: errContent,
          originalContent: errContent,
          originalLanguageCode: language,
          timestamp: formatTime(chatLanguage),
          languageCode: language,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clearChat = () => {
    setVoiceNotice(null);
    const clearedDict = translations[chatLanguage] || translations.en;
    const clearedText = clearedDict.chatClearedMessage || t('chatClearedMessage');
    setMessages([
      {
        id: createMsgId(),
        role: 'assistant',
        content: clearedText,
        originalContent: clearedText,
        originalLanguageCode: chatLanguage,
        timestamp: formatTime(chatLanguage),
        systemKey: 'cleared',
        languageCode: chatLanguage,
      },
    ]);
  };

  const activeChatLangMeta =
    EXACT_10_LANGUAGES.find((l) => l.code === chatLanguage) || EXACT_10_LANGUAGES[0];
  const containerIsRtl = isRTL || chatLanguage === 'ur';

  return (
    <div dir={isRTL ? 'rtl' : 'ltr'} className="space-y-6 animate-fade-in pb-4">
      {/* Title */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50">
              <Bot className="w-5 h-5" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {t('chatHeading')}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t('chatSubtitle')}
          </p>
        </div>

        <button
          onClick={clearChat}
          className="px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 text-slate-600 dark:text-slate-300 font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
          title={t('clearChat')}
        >
          <Trash2 className="w-4 h-4" />
          <span className="hidden sm:inline">{t('clearChat')}</span>
        </button>
      </div>

      {/* Main Chat Box */}
      <div className="bg-white dark:bg-[#0b1329] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col h-[650px] transition-colors duration-200">
        {/* Chat Safety Notice + Active Chatbot Language Badge */}
        <div className="bg-blue-50/50 dark:bg-blue-950/30 border-b border-blue-100/60 dark:border-blue-900/40 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-900 dark:text-blue-200">
          <div className="flex items-center gap-1.5 font-medium">
            <ShieldAlert className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>{t('chatSafetyNotice')}</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              data-testid="chat-active-lang-badge"
              className="px-2 py-0.5 rounded-full bg-blue-100/80 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-700/60 font-bold text-[10px]"
              title={t('chatActiveLanguageLabel')}
            >
              {activeChatLangMeta.native}
            </span>
            <span className="font-semibold text-blue-700 dark:text-blue-300 hidden sm:inline">
              {t('chatSafeGuardActive')}
            </span>
          </div>
        </div>

        {/* Message Log */}
        <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4">
          {messages.map((msg, idx) => {
            const msgId = msg.id || `msg-${idx}`;
            const isUser = msg.role === 'user';
            const msgLang = (msg.languageCode || chatLanguage) as UILanguage;
            const msgDir: 'ltr' | 'rtl' = msgLang === 'ur' ? 'rtl' : 'ltr';

            return (
              <div
                key={msgId}
                data-testid={`chat-message-${msgId}`}
                className={`flex gap-3 animate-fade-in-up ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-md mt-1 animate-scale-in">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-4 text-xs sm:text-sm leading-relaxed transition-all ${
                    isUser
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-tr-none shadow-md shadow-blue-500/20'
                      : msg.isEmergency
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-2 border-rose-300 dark:border-rose-800 rounded-tl-none shadow-sm'
                        : 'bg-slate-50 dark:bg-[#0f172a] text-slate-800 dark:text-slate-100 rounded-tl-none border border-slate-200/80 dark:border-slate-800 shadow-sm'
                  }`}
                >
                  {/* Formatted Safe Markdown Content */}
                  {isUser ? (
                    <div dir={msgDir} className="whitespace-pre-wrap break-words">
                      {msg.content}
                    </div>
                  ) : (
                    <SafeChatMarkdown content={msg.content} dir={msgDir} />
                  )}

                  {/* Per-Message Translating Indicator */}
                  {!isUser && msg.isTranslating && (
                    <div
                      data-testid={`chat-translating-indicator-${msgId}`}
                      className="mt-2.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 text-[11px] font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-2"
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>{t('chatTranslatingMsg')}</span>
                    </div>
                  )}

                  {/* Per-Message Translation Error + Retry */}
                  {!isUser && msg.translationError && !msg.isTranslating && (
                    <div
                      data-testid={`chat-translate-error-${msgId}`}
                      className="mt-2.5 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>{msg.translationError}</span>
                      {!isOffline && (
                        <button
                          type="button"
                          onClick={() => handleTranslateMessage(msgId, chatLanguage)}
                          className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer shrink-0"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{t('retryBtn')}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Actions & Timestamp */}
                  <div
                    className={`mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] ${
                      isUser ? 'text-blue-200' : 'text-slate-400 dark:text-slate-400'
                    }`}
                  >
                    <span>{msg.timestamp}</span>
                    {!isUser && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <VoiceSpeakerButton
                          textToSpeak={msg.content}
                          languageCode={msgLang}
                          className="p-1 px-2 text-[10px] bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                        />
                        <ChatMessageTranslateDropdown
                          messageId={msgId}
                          currentLanguage={msgLang}
                          isTranslating={Boolean(msg.isTranslating)}
                          isOffline={isOffline}
                          isRtl={containerIsRtl}
                          hasCachedLanguage={(code) =>
                            Boolean(targetHasCached(sessionTranslationCacheRef.current, user?.uid || 'anon', msg, code))
                          }
                          onSelectLanguage={(targetCode) => handleTranslateMessage(msgId, targetCode)}
                          t={t}
                        />
                      </div>
                    )}
                  </div>

                  {/* Suggested Follow-Ups */}
                  {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                    <div
                      dir={msgDir}
                      className="mt-3 pt-2 border-t border-slate-200/60 dark:border-slate-800 flex flex-wrap gap-1.5"
                    >
                      {msg.suggestedFollowUps.map((chip, i) => (
                        <button
                          key={i}
                          disabled={isOffline}
                          onClick={() => handleSend(chip)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 text-blue-800 dark:text-blue-300 text-[11px] font-semibold border border-blue-200 dark:border-blue-800/60 transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-sm"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {isUser && (
                  <div className="w-8 h-8 rounded-xl bg-slate-900 dark:bg-slate-800 text-white flex items-center justify-center shrink-0 mt-1 shadow-sm">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-3 animate-fade-in">
              <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 animate-pulse">
                <Bot className="w-4 h-4" />
              </div>
              <div className="bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 p-4 rounded-2xl rounded-tl-none flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-blue-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 rounded-full bg-blue-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 rounded-full bg-blue-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <span>{t('consultingAi')}</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Queries Chips */}
        {messages.length <= 2 && (
          <div className="px-6 py-2.5 bg-slate-50 dark:bg-[#0f172a] border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-bold text-slate-400 dark:text-slate-400 block mb-1.5 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-500" />
              <span>{t('suggestedQuestionsTitle')}</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {suggestedQuestions.map((q, i) => (
                <button
                  key={i}
                  disabled={isOffline}
                  onClick={() => handleSend(q)}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40 text-slate-700 dark:text-slate-300 hover:text-blue-800 dark:hover:text-blue-300 text-[11px] font-medium border border-slate-200 dark:border-slate-700 transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-sm"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input Form */}
        <div className="p-4 sm:p-5 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0b1329]">
          {isOffline && (
            <div className="mb-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t('offlineOnlineOnlyFeatureNotice')}</span>
            </div>
          )}
          {voiceNotice && !isOffline && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-center justify-between gap-2">
              <span>{voiceNotice}</span>
              <button
                type="button"
                onClick={() => setVoiceNotice(null)}
                className="font-bold text-[11px] hover:underline shrink-0 cursor-pointer"
              >
                {t('close')}
              </button>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isOffline) handleSend();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <input
                type="text"
                value={input}
                disabled={isOffline}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t('chatPlaceholder')}
                className={`w-full ${isRTL ? 'pl-12 pr-4' : 'pl-4 pr-12'} py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/30 outline-none text-xs sm:text-sm font-medium transition-all disabled:opacity-50`}
              />
              <div className={`absolute ${isRTL ? 'left-2' : 'right-2'} top-1/2 -translate-y-1/2`}>
                <VoiceInputButton
                  onTranscript={(spoken) => {
                    if (!isOffline) {
                      setVoiceNotice(null);
                      setInput(spoken);
                      handleSend(spoken);
                    }
                  }}
                  onErrorNotice={(msg) => setVoiceNotice(msg)}
                  languageCode={chatLanguage}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !input.trim() || isOffline}
              className="p-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md shadow-blue-500/25 transition-all disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
              title={t('chatSend')}
            >
              <Send className="w-5 h-5" />
            </button>
          </form>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-2">
            {t('chatDisclaimer')}
          </p>
        </div>
      </div>
    </div>
  );
};

function targetHasCached(
  cache: Map<string, { reply: string; suggestedFollowUps?: string[] }>,
  uid: string,
  msg: ChatMessage,
  targetCode: UILanguage
): boolean {
  if (msg.systemKey) return true;
  if (targetCode === (msg.originalLanguageCode || msg.languageCode)) return true;
  if (!msg.id) return false;
  return cache.has(`${uid}::${msg.id}::${targetCode}`);
}
