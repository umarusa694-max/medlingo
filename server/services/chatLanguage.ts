import { ChatResponse } from '../providers/types.js';

export type SupportedChatLanguageCode =
  | 'en'
  | 'te'
  | 'hi'
  | 'ta'
  | 'kn'
  | 'ml'
  | 'mr'
  | 'bn'
  | 'gu'
  | 'ur';

export interface ChatLanguageMeta {
  code: SupportedChatLanguageCode;
  name: string;
  nativeName: string;
  bcp47: string;
}

export const CHAT_LANGUAGE_CATALOG: Record<SupportedChatLanguageCode, ChatLanguageMeta> = {
  en: { code: 'en', name: 'English', nativeName: 'English', bcp47: 'en-US' },
  te: { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN' },
  hi: { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', bcp47: 'hi-IN' },
  ta: { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN' },
  kn: { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
  ml: { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', bcp47: 'ml-IN' },
  mr: { code: 'mr', name: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN' },
  bn: { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN' },
  gu: { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', bcp47: 'gu-IN' },
  ur: { code: 'ur', name: 'Urdu', nativeName: 'اردو', bcp47: 'ur-PK' },
};

export const SUPPORTED_CHAT_LANG_CODES = Object.keys(CHAT_LANGUAGE_CATALOG) as SupportedChatLanguageCode[];

export function normalizeSupportedChatLanguage(raw?: unknown): SupportedChatLanguageCode | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed in CHAT_LANGUAGE_CATALOG) {
    return trimmed as SupportedChatLanguageCode;
  }
  const base = trimmed.split(/[-_]/)[0];
  if (base in CHAT_LANGUAGE_CATALOG) {
    return base as SupportedChatLanguageCode;
  }
  return null;
}

/**
 * Honors an explicit user request inside their message to reply in another supported language
 * (e.g., "reply in Hindi", "explain in English", "తెలుగులో చెప్పండి"); otherwise enforces selectedCode.
 */
export function resolveEffectiveChatLanguage(
  selectedCode: SupportedChatLanguageCode,
  userMessage: string
): SupportedChatLanguageCode {
  const msg = String(userMessage || '').trim();
  if (!msg) return selectedCode;

  const englishNameMap: Array<[RegExp, SupportedChatLanguageCode]> = [
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+english\b/i, 'en'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+telugu\b/i, 'te'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+hindi\b/i, 'hi'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+tamil\b/i, 'ta'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+kannada\b/i, 'kn'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+malayalam\b/i, 'ml'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+marathi\b/i, 'mr'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+(?:bengali|bangla)\b/i, 'bn'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+gujarati\b/i, 'gu'],
    [/\b(?:reply|answer|respond|explain|tell me|speak|write|answer me)\s+in\s+urdu\b/i, 'ur'],
    [/(?:తెలుగులో\s*(?:చెప్పండి|వివరించండి|సమాధానం))/, 'te'],
    [/(?:हिंदी\s*में\s*(?:बताएं|बताइए|बताओ|समझाएं))/, 'hi'],
    [/(?:தமிழில்\s*(?:சொல்லுங்கள்|விளக்குங்கள்))/, 'ta'],
    [/(?:ಕನ್ನಡದಲ್ಲಿ\s*(?:ಹೇಳಿ|ತಿಳಿಸಿ))/, 'kn'],
    [/(?:മലയാളത്തിൽ\s*(?:പറയുക|വിശദീകരിക്കുക))/, 'ml'],
    [/(?:मराठीत\s*(?:सांगा|समजावून))/, 'mr'],
    [/(?:বাংলায়\s*(?:বলুন|ব্যাখ্যা))/, 'bn'],
    [/(?:ગુજરાતીમાં\s*(?:કહો|સમજાવો))/, 'gu'],
    [/(?:اردو\s*میں\s*(?:بتائیں|سمجھائیں|جواب))/, 'ur'],
  ];

  for (const [pattern, code] of englishNameMap) {
    if (pattern.test(msg)) {
      return code;
    }
  }
  return selectedCode;
}

const SCRIPT_REGEX: Partial<Record<SupportedChatLanguageCode, RegExp>> = {
  te: /[\u0C00-\u0C7F]/g,
  hi: /[\u0900-\u097F]/g,
  mr: /[\u0900-\u097F]/g,
  ta: /[\u0B80-\u0BFF]/g,
  kn: /[\u0C80-\u0CFF]/g,
  ml: /[\u0D00-\u0D7F]/g,
  bn: /[\u0980-\u09FF]/g,
  gu: /[\u0A80-\u0AFF]/g,
  ur: /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g,
};

const ALL_INDIC_URDU_RE = /[\u0600-\u06FF\u0900-\u0DFF]/g;

/**
 * Checks if AI response text matches the expected Unicode script for the target language.
 * Prevents fallback LLMs from slipping into English when a regional language is selected (or vice versa).
 */
export function matchesTargetLanguageScript(text: string, targetLang: SupportedChatLanguageCode): boolean {
  const clean = String(text || '').trim();
  if (!clean) return false;

  if (targetLang === 'en') {
    const nonLatinCount = (clean.match(ALL_INDIC_URDU_RE) || []).length;
    const latinCount = (clean.match(/[A-Za-z]/g) || []).length;
    return nonLatinCount < 12 && latinCount >= Math.min(8, clean.length);
  }

  const re = SCRIPT_REGEX[targetLang];
  if (!re) return true;
  const targetChars = (clean.match(re) || []).length;
  return targetChars >= Math.min(8, Math.max(3, Math.floor(clean.length * 0.12)));
}

export function isEmergencySymptomMessage(message: string): boolean {
  const emergencyPatterns = [
    /(severe chest pain|crushing chest pain|cannot breathe|can't breathe|difficulty breathing|heart attack|stroke|suicide|kill myself|self[- ]harm|overdose|massive bleeding|unconscious|not breathing)/i,
    /(तीव्र सीने में दर्द|सांस लेने में बहुत दिक्कत|हार्ट अटैक|आत्महत्या|अत्यधिक रक्तस्राव)/,
    /(తీవ్రమైన ఛాతీ నొప్పి|శ్వాస తీసుకోలేకపోతున్నాను|గుండెపోటు|ఆత్మహత్య|అధిక రక్తస్రావం)/,
    /(سینے میں شدید درد|سانس لینے میں شدید تکلیف|دل کا دورہ|خودکشی|زیادہ خون بہنا)/,
    /(கடுமையான நெஞ்சு வலி|மூச்சு விட முடியவில்லை|மாரடைப்பு|தற்கொலை)/,
    /(ತೀವ್ರ ಎದೆ ನೋವು|ಉಸಿರಾಡಲು ಕಷ್ಟ|ಹೃದಯಾಘಾತ|ಆತ್ಮಹತ್ಯೆ)/,
    /(കടുത്ത നെഞ്ചുവേദന|ശ്വസിക്കാൻ കഴിയുന്നില്ല|ഹൃദയാഘാതം)/,
    /(तीव्र छातीत दुखणे|श्वास घेता येत नाही|हृदयविकाराचा झटका)/,
    /(বুকে তীব্র ব্যথা|শ্বাস নিতে পারছি না|হার্ট অ্যাটাক)/,
    /(છાતીમાં તીવ્ર દુખાવો|શ્વાસ લેવામાં તકલીફ|હાર્ટ એટેક)/,
  ];
  return emergencyPatterns.some((re) => re.test(message));
}

const EMERGENCY_RESPONSES: Record<SupportedChatLanguageCode, ChatResponse> = {
  en: {
    reply: `⚠️ **EMERGENCY WARNING**: The symptoms you described may require **IMMEDIATE medical evaluation**.\n\nPlease stop using this chat and contact emergency medical services right away:\n- **India:** Call **112** or **108**\n- **USA / Canada:** Call **911**\n- **UK:** Call **999**\n- Or go immediately to the nearest Hospital Emergency Department.\n\nDo not wait for an online reply.`,
    isEmergency: true,
    suggestedFollowUps: ['What details should I tell emergency responders?', 'What should I avoid while waiting for an ambulance?'],
    languageCode: 'en',
  },
  te: {
    reply: `⚠️ **అత్యవసర హెచ్చరిక**: మీరు పేర్కొన్న లక్షణాలకు **తక్షణ వైద్య సహాయం** అవసరం కావచ్చు.\n\nదయచేసి చాట్‌ను ఆపి వెంటనే అత్యవసర సేవలను సంప్రదించండి:\n- **భారతదేశం:** **112** లేదా **108** కు కాల్ చేయండి\n- **USA / కెనడా:** **911** కు కాల్ చేయండి\n- లేదా వెంటనే సమీపంలోని ఆసుపత్రి అత్యవసర విభాగానికి వెళ్లండి.\n\nఆన్‌లైన్ సమాధానం కోసం వేచి ఉండకండి.`,
    isEmergency: true,
    suggestedFollowUps: ['అత్యవసర సిబ్బందికి ఏ వివరాలు చెప్పాలి?', 'అంబులెన్స్ వచ్చే వరకు ఏమి చేయకూడదు?'],
    languageCode: 'te',
  },
  hi: {
    reply: `⚠️ **आपातकालीन चेतावनी**: आपके द्वारा बताए गए लक्षणों के लिए **तुरंत चिकित्सीय जांच** की आवश्यकता हो सकती है।\n\nकृपया चैट बंद करें और तुरंत आपातकालीन चिकित्सा सेवा से संपर्क करें:\n- **भारत:** **112** या **108** पर कॉल करें\n- **USA / कनाडा:** **911** पर कॉल करें\n- या तुरंत नजदीकी अस्पताल के इमरजेंसी विभाग में जाएं।\n\nऑनलाइन उत्तर की प्रतीक्षा न करें।`,
    isEmergency: true,
    suggestedFollowUps: ['आपातकालीन टीम को कौन-सी जानकारी देनी चाहिए?', 'एम्बुलेंस आने तक किन बातों से बचें?'],
    languageCode: 'hi',
  },
  ta: {
    reply: `⚠️ **அவசர எச்சரிக்கை**: நீங்கள் குறிப்பிட்ட அறிகுறிகளுக்கு **உடனடி மருத்துவ உதவி** தேவைப்படலாம்.\n\nஉடனே இந்த அரட்டையை நிறுத்தி அவசர மருத்துவ சேவைகளைத் தொடர்பு கொள்ளவும்:\n- **இந்தியா:** **112** அல்லது **108** ஐ அழைக்கவும்\n- **USA / கனடா:** **911** ஐ அழைக்கவும்\n- அல்லது உடனடியாக அருகிலுள்ள மருத்துவமனை அவசர சிகிச்சைப் பிரிவுக்குச் செல்லவும்.\n\nஆன்லைன் பதிலுக்காகக் காத்திருக்க வேண்டாம்.`,
    isEmergency: true,
    suggestedFollowUps: ['அவசர குழுவினரிடம் என்ன தகவல்களைச் சொல்ல வேண்டும்?', 'ஆம்புலன்ஸ் வரும் வரை எவற்றைத் தவிர்க்க வேண்டும்?'],
    languageCode: 'ta',
  },
  kn: {
    reply: `⚠️ **ತುರ್ತು ಎಚ್ಚರಿಕೆ**: ನೀವು ವಿವರಿಸಿದ ಲಕ್ಷಣಗಳಿಗೆ **ತಕ್ಷಣದ ವೈದ್ಯಕೀಯ ಚಿಕಿತ್ಸೆ** ಅಗತ್ಯವಿರಬಹುದು.\n\nದಯವಿಟ್ಟು ಚಾಟ್ ನಿಲ್ಲಿಸಿ ತಕ್ಷಣ ತುರ್ತು ವೈದ್ಯಕೀಯ ಸೇವೆಗಳನ್ನು ಸಂಪರ್ಕಿಸಿ:\n- **ಭಾರತ:** **112** ಅಥವಾ **108** ಕ್ಕೆ ಕರೆ ಮಾಡಿ\n- **USA / ಕೆನಡಾ:** **911** ಕ್ಕೆ ಕರೆ ಮಾಡಿ\n- ಅಥವಾ ತಕ್ಷಣ ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಯ ತುರ್ತು ಚಿಕಿತ್ಸಾ ವಿಭಾಗಕ್ಕೆ ತೆರಳಿ.\n\nಆನ್‌ಲೈನ್ ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯಬೇಡಿ.`,
    isEmergency: true,
    suggestedFollowUps: ['ತುರ್ತು ವೈದ್ಯಕೀಯ ತಂಡಕ್ಕೆ ಯಾವ ವಿವರಗಳನ್ನು ನೀಡಬೇಕು?', 'ಆಂಬ್ಯುಲೆನ್ಸ್ ಬರುವವರೆಗೆ ಏನು ಮಾಡಬಾರದು?'],
    languageCode: 'kn',
  },
  ml: {
    reply: `⚠️ **അടിയന്തര മുന്നറിയിപ്പ്**: നിങ്ങൾ വിവരിച്ച ലക്ഷണങ്ങൾക്ക് **അടിയന്തര വൈദ്യസഹായം** ആവശ്യമായി വന്നേക്കാം.\n\nദയവായി ചാറ്റ് നിർത്തി ഉടൻ തന്നെ അടിയന്തര മെഡിക്കൽ സേവനങ്ങളെ ബന്ധപ്പെടുക:\n- **ഇന്ത്യ:** **112** അല്ലെങ്കിൽ **108** വിളിക്കുക\n- **USA / കാനഡ:** **911** വിളിക്കുക\n- അല്ലെങ്കിൽ ഉടൻ അടുത്തുള്ള ആശുപത്രിയിലെ എമർജൻസി വിഭാഗത്തിൽ എത്തുക.\n\nഓൺലൈൻ മറുപടിക്കായി കാത്തിരിക്കരുത്.`,
    isEmergency: true,
    suggestedFollowUps: ['അടിയന്തര മെഡിക്കൽ സംഘത്തോട് എന്തെല്ലാം വിവരങ്ങൾ പറയണം?', 'ആംബുലൻസ് എത്തുന്നത് വരെ എന്തൊക്കെ ഒഴിവാക്കണം?'],
    languageCode: 'ml',
  },
  mr: {
    reply: `⚠️ **आणीबाणीची सूचना**: तुम्ही सांगितलेल्या लक्षणांसाठी **तात्काळ वैद्यकीय तपासणी** आवश्यक असू शकते.\n\nकृपया ही चॅट थांबवा आणि लगेच आपत्कालीन वैद्यकीय सेवेशी संपर्क साधा:\n- **भारत:** **112** किंवा **108** वर कॉल करा\n- **USA / कॅनडा:** **911** वर कॉल करा\n- किंवा ताबडतोब जवळच्या रुग्णालयाच्या इमर्जन्सी विभागात जा.\n\nऑनलाइन उत्तराची वाट पाहू नका.`,
    isEmergency: true,
    suggestedFollowUps: ['आपत्कालीन पथकाला कोणती माहिती द्यावी?', 'रुग्णवाहिका येईपर्यंत काय टाळावे?'],
    languageCode: 'mr',
  },
  bn: {
    reply: `⚠️ **জরুরি সতর্কতা**: আপনার বর্ণিত লক্ষণগুলোর জন্য **তাৎক্ষণিক চিকিৎসা সহায়তা** প্রয়োজন হতে পারে।\n\nঅনুগ্রহ করে চ্যাট বন্ধ করে এখনই জরুরি চিকিৎসা সেবায় যোগাযোগ করুন:\n- **ভারত:** **112** বা **108** নম্বরে কল করুন\n- **USA / কানাডা:** **911** নম্বরে কল করুন\n- অথবা অবিলম্বে নিকটস্থ হাসপাতালের জরুরি বিভাগে যান।\n\nঅনলাইন উত্তরের জন্য অপেক্ষা করবেন না।`,
    isEmergency: true,
    suggestedFollowUps: ['জরুরি চিকিৎসকদের কী কী তথ্য জানানো উচিত?', 'অ্যাম্বুলেন্স আসা পর্যন্ত কী করা এড়িয়ে চলবেন?'],
    languageCode: 'bn',
  },
  gu: {
    reply: `⚠️ **કટોકટીની ચેતવણી**: તમે જણાવેલા લક્ષણો માટે **તાત્કાલિક તબીબી તપાસ** જરૂરી હોઈ શકે છે.\n\nકૃપા કરીને ચેટ બંધ કરો અને તરત જ કટોકટીની તબીબી સેવાઓનો સંપર્ક કરો:\n- **ભારત:** **112** અથવા **108** પર કૉલ કરો\n- **USA / કેનેડા:** **911** પર કૉલ કરો\n- અથવા તરત જ નજીકની હોસ્પિટલના ઇમરજન્સી વિભાગમાં જાઓ.\n\nઓનલાઇન જવાબની રાહ ન જુઓ.`,
    isEmergency: true,
    suggestedFollowUps: ['કટોકટી ટીમને કઈ વિગતો જણાવવી જોઈએ?', 'એમ્બ્યુલન્સ આવે ત્યાં સુધી શું ટાળવું જોઈએ?'],
    languageCode: 'gu',
  },
  ur: {
    reply: `⚠️ **ہنگامی انتباہ**: آپ کی بیان کردہ علامات کے لیے **فوری طبی معائنے** کی ضرورت ہو سکتی ہے۔\n\nبراہ کرم یہ چیٹ روکیں اور فوراً ہنگامی طبی خدمات سے رابطہ کریں:\n- **بھارت:** **112** یا **108** پر کال کریں\n- **امریکہ / کینیڈا:** **911** پر کال کریں\n- یا فوری طور پر قریبی اسپتال کے ایمرجنسی شعبے میں جائیں۔\n\nآن لائن جواب کا انتظار نہ کریں۔`,
    isEmergency: true,
    suggestedFollowUps: ['ہنگامی طبی عملے کو کون سی معلومات دینی چاہئیں؟', 'ایمبولینس آنے تک کن باتوں سے پرہیز کریں؟'],
    languageCode: 'ur',
  },
};

const FALLBACK_FOLLOWUPS: Record<SupportedChatLanguageCode, string[]> = {
  en: ['What side effects should I watch for?', 'When should I see a doctor?'],
  te: ['నేను ఏ దుష్ప్రభావాలను గమనించాలి?', 'నేను డాక్టర్‌ను ఎప్పుడు కలవాలి?'],
  hi: ['मुझे किन दुष्प्रभावों पर ध्यान देना चाहिए?', 'मुझे डॉक्टर से कब मिलना चाहिए?'],
  ta: ['நான் எந்த பக்கவிளைவுகளைக் கவனிக்க வேண்டும்?', 'நான் எப்போது மருத்துவரை அணுக வேண்டும்?'],
  kn: ['ನಾನು ಯಾವ ಅಡ್ಡಪರಿಣಾಮಗಳನ್ನು ಗಮನಿಸಬೇಕು?', 'ನಾನು ವೈದ್ಯರನ್ನು ಯಾವಾಗ ಭೇಟಿಯಾಗಬೇಕು?'],
  ml: ['ഞാൻ ശ്രദ്ധിക്കേണ്ട പാർശ്വഫലങ്ങൾ എന്തൊക്കെയാണ്?', 'എപ്പോൾ ഡോക്ടറെ കാണണം?'],
  mr: ['मी कोणते दुष्परिणाम लक्षात घ्यावेत?', 'मी डॉक्टरांना कधी भेटावे?'],
  bn: ['কোন কোন পার্শ্বপ্রতিক্রিয়া সম্পর্কে সতর্ক থাকা উচিত?', 'কখন ডাক্তারের সাথে দেখা করা উচিত?'],
  gu: ['મારે કઈ આડઅસરો પર ધ્યાન આપવું જોઈએ?', 'મારે ડૉક્ટરને ક્યારે મળવું જોઈએ?'],
  ur: ['مجھے کن مضر اثرات پر نظر رکھنی چاہیے؟', 'مجھے ڈاکٹر سے کب رجوع کرنا چاہیے؟'],
};

export function getLocalizedEmergencyResponse(lang: SupportedChatLanguageCode): ChatResponse {
  return EMERGENCY_RESPONSES[lang] || EMERGENCY_RESPONSES.en;
}

export function getLocalizedFallbackFollowUps(lang: SupportedChatLanguageCode): string[] {
  return FALLBACK_FOLLOWUPS[lang] || FALLBACK_FOLLOWUPS.en;
}
