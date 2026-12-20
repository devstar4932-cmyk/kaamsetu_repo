import type { MobileLanguage } from './schemes';

export interface MobileStrings {
  brandSub: string;
  noticeText: string;
  plansButton: string;
  tabs: {
    home: string;
    schemes: string;
    voice: string;
    report: string;
  };
  home: {
    heroTitle: string;
    heroSub: string;
    askVoiceTitle: string;
    askVoiceSub: string;
    scanDocTitle: string;
    scanDocSub: string;
    browseTitle: string;
    browseSub: string;
    currentSession: string;
    readyLabel: string;
    resumeReport: string;
    scanPaper: string;
    popularSchemes: string;
    viewAll: string;
    liveCatalogBadge: string;
    offlineBadge: string;
    retrySync: string;
  };
  directory: {
    heading: string;
    searchPlaceholder: string;
    all: string;
    central: string;
    state: string;
    vectorBadge: string;
    prepareNow: string;
    refresh: string;
    emptyState: string;
  };
  document: {
    heading: string;
    subPrefix: string;
    cameraScan: string;
    photoGallery: string;
    reading: string;
    excerptEyebrow: string;
    reviewTitle: string;
    confirmCheckbox: string;
    confirmButton: string;
  };
  voice: {
    tapMicPrefix: string;
    micSub: string;
    askPlaceholderPrefix: string;
    youAsked: string;
    answerHeading: string;
    listen: string;
    stop: string;
    quickQuestions: string;
    vectorZeroToken: string;
    statusReady: string;
    statusConfirm: string;
    statusMissing: string;
  };
  report: {
    heading: string;
    listen: string;
    stop: string;
    share: string;
    ready: string;
    needsConfirm: string;
    missing: string;
    verifyTitle: string;
    verifySub: string;
    verifyBtn: string;
    openPortalPrefix: string;
  };
  plans: {
    heading: string;
    sub: string;
    monthly: string;
    yearly: string;
    currentPlan: string;
    activatePlan: string;
    switchFree: string;
    freeTitle: string;
    plusTitle: string;
    cscTitle: string;
    usageTitle: string;
    docScans: string;
    voiceQuestions: string;
    backHome: string;
  };
}

const EN: MobileStrings = {
  brandSub: 'Central & State Schemes',
  noticeText:
    'Independent AI assistant — not a government app. Never asks for Aadhaar, bank numbers, or OTPs.',
  plansButton: 'Plans',
  tabs: { home: 'Home', schemes: 'Schemes', voice: 'Voice', report: 'Report' },
  home: {
    heroTitle: 'Prepare with confidence',
    heroSub:
      'Speak in your language, upload a paper photo, or browse Central & State schemes before visiting a CSC or portal.',
    askVoiceTitle: 'Ask by voice (Speak)',
    askVoiceSub: 'Indian languages · Instant answers + Listen',
    scanDocTitle: 'Scan or upload paper photo',
    scanDocSub: 'Check if 7/12, income, or ration card is ready',
    browseTitle: 'Browse Central & State schemes',
    browseSub: 'Live DB catalog · Official portals & checklists',
    currentSession: 'CURRENT SESSION',
    readyLabel: 'Ready',
    resumeReport: 'Resume report',
    scanPaper: 'Scan paper',
    popularSchemes: 'Featured schemes',
    viewAll: 'View all',
    liveCatalogBadge: 'Live DB synced',
    offlineBadge: 'Offline sample',
    retrySync: 'Retry sync',
  },
  directory: {
    heading: 'Central & State Schemes',
    searchPlaceholder: 'Semantic search (e.g. farmer, women, housing, state)...',
    all: 'All Schemes',
    central: 'Central Govt',
    state: 'State Govt',
    vectorBadge: 'Vector DB · 0 AI tokens',
    prepareNow: 'Prepare now',
    refresh: 'Refresh',
    emptyState: 'No matching schemes found. Try another keyword or state.',
  },
  document: {
    heading: 'Document Confirmation',
    subPrefix: 'Zero-storage scan for',
    cameraScan: 'Camera scan',
    photoGallery: 'Photo gallery',
    reading: 'Reading non-sensitive details...',
    excerptEyebrow: 'PAPER EXCERPT (TRANSIENT)',
    reviewTitle: 'Review & edit extracted details',
    confirmCheckbox: 'I checked these details against my original paper.',
    confirmButton: 'Confirm & open readiness report',
  },
  voice: {
    tapMicPrefix: 'Tap mic & ask in',
    micSub: 'Zero-token Vector DB + Spring Boot Gemini. Never share Aadhaar, bank numbers, or OTPs.',
    askPlaceholderPrefix: 'Ask in',
    youAsked: 'YOU ASKED',
    answerHeading: 'Answer',
    listen: 'Listen',
    stop: 'Stop',
    quickQuestions: 'Quick questions',
    vectorZeroToken: 'Instant Vector DB answer · 0 tokens',
    statusReady: 'Ready',
    statusConfirm: 'Confirm',
    statusMissing: 'Missing',
  },
  report: {
    heading: 'Readiness Report',
    listen: 'Listen',
    stop: 'Stop',
    share: 'Share checklist',
    ready: 'Ready',
    needsConfirm: 'Needs confirmation',
    missing: 'Missing',
    verifyTitle: 'Verify latest official rules',
    verifySub: 'Runs a live grounded search via Spring Boot to confirm recent .gov.in notices.',
    verifyBtn: 'Check official portal updates',
    openPortalPrefix: 'Open official portal',
  },
  plans: {
    heading: 'KaamSetu Plans',
    sub: 'Keep basic browsing free forever, or unlock unlimited AI scans and official portal checks.',
    monthly: 'Monthly',
    yearly: 'Yearly (Save)',
    currentPlan: 'Active Plan',
    activatePlan: 'Upgrade Plan (Test)',
    switchFree: 'Switch to Free',
    freeTitle: 'Free Citizen',
    plusTitle: 'KaamSetu Plus',
    cscTitle: 'CSC / Jan Seva Partner',
    usageTitle: 'Your monthly usage',
    docScans: 'Document scans',
    voiceQuestions: 'Voice questions',
    backHome: 'Back to Home',
  },
};

const HI: MobileStrings = {
  brandSub: 'केंद्र और राज्य योजनाएँ',
  noticeText:
    'स्वतंत्र AI सहायक — सरकारी ऐप नहीं है। आधार, बैंक खाता संख्या या OTP कभी नहीं मांगता।',
  plansButton: 'प्लान्स',
  tabs: { home: 'होम', schemes: 'योजनाएँ', voice: 'आवाज़', report: 'रिपोर्ट' },
  home: {
    heroTitle: 'आत्मविश्वास से कागज़ात तैयार करें',
    heroSub:
      'अपनी भाषा में बोलकर पूछें, कागज़ की फोटो स्कैन करें, या CSC जाने से पहले केंद्र व राज्य योजनाएँ देखें।',
    askVoiceTitle: 'बोलकर पूछें (आवाज़)',
    askVoiceSub: 'भारतीय भाषाएँ · तुरंत जवाब सुनें',
    scanDocTitle: 'कागज़ की फोटो स्कैन करें',
    scanDocSub: '7/12, आय प्रमाण पत्र या राशन कार्ड जांचें',
    browseTitle: 'केंद्र और राज्य योजनाएँ देखें',
    browseSub: 'लाइव डेटाबेस · आधिकारिक पोर्टल व सूची',
    currentSession: 'वर्तमान सत्र',
    readyLabel: 'तैयार',
    resumeReport: 'रिपोर्ट खोलें',
    scanPaper: 'कागज़ स्कैन',
    popularSchemes: 'प्रमुख योजनाएँ',
    viewAll: 'सभी देखें',
    liveCatalogBadge: 'लाइव DB सिंक',
    offlineBadge: 'ऑफ़लाइन नमूना',
    retrySync: 'फिर सिंक करें',
  },
  directory: {
    heading: 'केंद्र और राज्य योजनाएँ',
    searchPlaceholder: 'योजना या राज्य खोजें (किसान, महिला, आवास)...',
    all: 'सभी योजनाएँ',
    central: 'केंद्र सरकार',
    state: 'राज्य सरकार',
    vectorBadge: 'वेक्टर DB · 0 AI टोकन',
    prepareNow: 'तैयारी शुरू करें',
    refresh: 'रिफ्रेश',
    emptyState: 'कोई मिलती योजना नहीं मिली। दूसरा शब्द या राज्य चुनें।',
  },
  document: {
    heading: 'दस्तावेज़ पुष्टि',
    subPrefix: 'सुरक्षित जीरो-स्टोरेज स्कैन:',
    cameraScan: 'कैमरा स्कैन',
    photoGallery: 'फोटो गैलरी',
    reading: 'गैर-संवेदनशील विवरण पढ़ा जा रहा है...',
    excerptEyebrow: 'कागज़ का अंश (अस्थायी)',
    reviewTitle: 'निकाले गए विवरण की जांच व सुधार करें',
    confirmCheckbox: 'मैंने अपने मूल कागज़ से इन विवरणों का मिलान कर लिया है।',
    confirmButton: 'पुष्टि करें और रिपोर्ट खोलें',
  },
  voice: {
    tapMicPrefix: 'माइक दबाएँ और पूछें:',
    micSub: 'वेक्टर DB + Spring Boot Gemini। आधार, बैंक नंबर या OTP कभी साझा न करें।',
    askPlaceholderPrefix: 'सवाल लिखें',
    youAsked: 'आपने पूछा',
    answerHeading: 'उत्तर',
    listen: 'सुनें',
    stop: 'रोकें',
    quickQuestions: 'त्वरित सवाल',
    vectorZeroToken: 'तुरंत वेक्टर DB उत्तर · 0 टोकन',
    statusReady: 'तैयार',
    statusConfirm: 'जांचें',
    statusMissing: 'बाकी',
  },
  report: {
    heading: 'तैयारी रिपोर्ट',
    listen: 'सुनें',
    stop: 'रोकें',
    share: 'सूची साझा करें',
    ready: 'तैयार',
    needsConfirm: 'पुष्टि आवश्यक',
    missing: 'अनुपलब्ध',
    verifyTitle: 'ताज़ा आधिकारिक नियम जांचें',
    verifySub: 'Spring Boot के ज़रिए .gov.in पोर्टल के नवीनतम नोटिस की पुष्टि करता है।',
    verifyBtn: 'आधिकारिक अपडेट जांचें',
    openPortalPrefix: 'आधिकारिक पोर्टल खोलें',
  },
  plans: {
    heading: 'KaamSetu प्लान्स',
    sub: 'बुनियादी खोज हमेशा मुफ्त है, या असीमित दस्तावेज़ स्कैन व आधिकारिक जांच अनलॉक करें।',
    monthly: 'मासिक',
    yearly: 'वार्षिक (बचत)',
    currentPlan: 'सक्रिय प्लान',
    activatePlan: 'प्लान अपग्रेड करें (टेस्ट)',
    switchFree: 'मुफ्त प्लान पर जाएं',
    freeTitle: 'फ्री सिटिजन',
    plusTitle: 'KaamSetu प्लस',
    cscTitle: 'CSC / जन सेवा पार्टनर',
    usageTitle: 'आपका मासिक उपयोग',
    docScans: 'दस्तावेज़ स्कैन',
    voiceQuestions: 'आवाज़ सवाल',
    backHome: 'होम पर वापस',
  },
};

const MR: MobileStrings = {
  ...HI,
  brandSub: 'केंद्र व राज्य योजना',
  noticeText:
    'स्वतंत्र AI सहाय्यक — सरकारी अॅप नाही. आधार, बँक खाते क्रमांक किंवा OTP कधीही विचारत नाही.',
  plansButton: 'प्लॅन्स',
  tabs: { home: 'मुख्य', schemes: 'योजना', voice: 'आवाज', report: 'अहवाल' },
  home: {
    ...HI.home,
    heroTitle: 'आत्मविश्वासाने कागदपत्रे तयार करा',
    heroSub: 'आपल्या भाषेत बोला, कागदाचा फोटो स्कॅन करा किंवा CSC ला जाण्यापूर्वी योजना पहा.',
    askVoiceTitle: 'बोलून विचारा',
    scanDocTitle: 'कागदाचा फोटो स्कॅन करा',
    browseTitle: 'केंद्र व राज्य योजना पहा',
    popularSchemes: 'प्रमुख योजना',
    viewAll: 'सर्व पहा',
  },
  directory: {
    ...HI.directory,
    heading: 'केंद्र व राज्य योजना',
    prepareNow: 'तयारी सुरू करा',
  },
  report: {
    ...HI.report,
    heading: 'तयारी अहवाल',
    listen: 'ऐका',
    stop: 'थांबवा',
    share: 'यादी शेअर करा',
  },
};

const BN: MobileStrings = {
  ...EN,
  brandSub: 'কেন্দ্র ও রাজ্য প্রকল্প',
  noticeText: 'স্বাধীন AI সহায়ক — সরকারি অ্যাপ নয়। আধার, ব্যাঙ্ক নম্বর বা OTP কখনো চায় না।',
  plansButton: 'প্ল্যান',
  tabs: { home: 'হোম', schemes: 'প্রকল্প', voice: 'ভয়েস', report: 'রিপোর্ট' },
  home: {
    ...EN.home,
    heroTitle: 'আত্মবিশ্বাসের সাথে কাগজপত্র তৈরি করুন',
    askVoiceTitle: 'কথা বলে জিজ্ঞাসা করুন',
    scanDocTitle: 'কাগজের ছবি স্ক্যান করুন',
    browseTitle: 'কেন্দ্র ও রাজ্য প্রকল্প দেখুন',
    popularSchemes: 'জনপ্রিয় প্রকল্প',
    viewAll: 'সব দেখুন',
  },
  directory: { ...EN.directory, heading: 'কেন্দ্র ও রাজ্য প্রকল্প', prepareNow: 'প্রস্তুতি নিন' },
  report: { ...EN.report, heading: 'প্রস্তুতি রিপোর্ট', listen: 'শুনুন', stop: 'থামুন' },
};

const TE: MobileStrings = {
  ...EN,
  brandSub: 'కేంద్ర & రాష్ట్ర పథకాలు',
  noticeText: 'స్వతంత్ర AI సహాయకుడు — ప్రభుత్వ యాప్ కాదు. ఆధార్, బ్యాంక్ నంబర్ లేదా OTP అడగదు.',
  plansButton: 'ప్లాన్స్',
  tabs: { home: 'హోమ్', schemes: 'పథకాలు', voice: 'వాయిస్', report: 'రిపోర్ట్' },
  home: {
    ...EN.home,
    heroTitle: 'నమ్మకంతో పత్రాలను సిద్ధం చేయండి',
    askVoiceTitle: 'మాట్లాడి అడగండి',
    scanDocTitle: 'పత్రం ఫోటో స్కాన్ చేయండి',
    browseTitle: 'కేంద్ర & రాష్ట్ర పథకాలు చూడండి',
    popularSchemes: 'ప్రముఖ పథకాలు',
    viewAll: 'అన్నీ చూడండి',
  },
  directory: { ...EN.directory, heading: 'కేంద్ర & రాష్ట్ర పథకాలు', prepareNow: 'సిద్ధం చేయండి' },
  report: { ...EN.report, heading: 'సిద్ధత నివేదిక', listen: 'వినండి', stop: 'ఆపండి' },
};

const TA: MobileStrings = {
  ...EN,
  brandSub: 'மத்திய & மாநில திட்டங்கள்',
  noticeText: 'சுயாதீன AI உதவியாளர் — அரசு செயலி அல்ல. ஆதார், வங்கி எண் அல்லது OTP கேட்காது.',
  plansButton: 'திட்டங்கள்',
  tabs: { home: 'முகப்பு', schemes: 'திட்டங்கள்', voice: 'குரல்', report: 'அறிக்கை' },
  home: {
    ...EN.home,
    heroTitle: 'நம்பிக்கையுடன் ஆவணங்களைத் தயார் செய்யுங்கள்',
    askVoiceTitle: 'குரல் மூலம் கேளுங்கள்',
    scanDocTitle: 'ஆவணப் புகைப்படம் ஸ்கேன்',
    browseTitle: 'மத்திய & மாநில திட்டங்கள்',
    popularSchemes: 'முக்கிய திட்டங்கள்',
    viewAll: 'அனைத்தும்',
  },
  directory: { ...EN.directory, heading: 'மத்திய & மாநில திட்டங்கள்', prepareNow: 'தயார் செய்' },
  report: { ...EN.report, heading: 'தயார்நிலை அறிக்கை', listen: 'கேளுங்கள்', stop: 'நிறுத்து' },
};

const KN: MobileStrings = {
  ...EN,
  brandSub: 'ಕೇಂದ್ರ ಮತ್ತು ರಾಜ್ಯ ಯೋಜನೆಗಳು',
  noticeText: 'ಸ್ವತಂತ್ರ AI ಸಹಾಯಕ — ಸರ್ಕಾರಿ ಆ್ಯಪ್ ಅಲ್ಲ. ಆಧಾರ್, ಬ್ಯಾಂಕ್ ಸಂಖ್ಯೆ ಅಥವಾ OTP ಕೇಳುವುದಿಲ್ಲ.',
  plansButton: 'ಪ್ಲಾನ್ಸ್',
  tabs: { home: 'ಮುಖಪುಟ', schemes: 'ಯೋಜನೆಗಳು', voice: 'ಧ್ವನಿ', report: 'ವರದಿ' },
  home: {
    ...EN.home,
    heroTitle: 'ಆತ್ಮವಿಶ್ವಾಸದಿಂದ ದಾಖಲೆಗಳನ್ನು ಸಿದ್ಧಪಡಿಸಿ',
    askVoiceTitle: 'ಮಾತನಾಡಿ ಕೇಳಿ',
    scanDocTitle: 'ದಾಖಲೆ ಫೋಟೋ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ',
    browseTitle: 'ಕೇಂದ್ರ ಮತ್ತು ರಾಜ್ಯ ಯೋಜನೆಗಳು',
    popularSchemes: 'ಪ್ರಮುಖ ಯೋಜನೆಗಳು',
    viewAll: 'ಎಲ್ಲಾ ನೋಡಿ',
  },
  directory: { ...EN.directory, heading: 'ಕೇಂದ್ರ ಮತ್ತು ರಾಜ್ಯ ಯೋಜನೆಗಳು', prepareNow: 'ಸಿದ್ಧಪಡಿಸಿ' },
  report: { ...EN.report, heading: 'ಸಿದ್ಧತಾ ವರದಿ', listen: 'ಕೇಳಿ', stop: 'ನಿಲ್ಲಿಸಿ' },
};

const GU: MobileStrings = {
  ...EN,
  brandSub: 'કેન્દ્ર અને રાજ્ય યોજનાઓ',
  noticeText: 'સ્વતંત્ર AI સહાયક — સરકારી એપ નથી. આધાર, બેંક નંબર કે OTP ક્યારેય માંગતી નથી.',
  plansButton: 'પ્લાન્સ',
  tabs: { home: 'હોમ', schemes: 'યોજનાઓ', voice: 'અવાજ', report: 'રિપોર્ટ' },
  home: {
    ...EN.home,
    heroTitle: 'આત્મવિશ્વાસ સાથે કાગળો તૈયાર કરો',
    askVoiceTitle: 'બોલીને પૂછો',
    scanDocTitle: 'કાગળનો ફોટો સ્કેન કરો',
    browseTitle: 'કેન્દ્ર અને રાજ્ય યોજનાઓ જુઓ',
    popularSchemes: 'મુખ્ય યોજનાઓ',
    viewAll: 'બધું જુઓ',
  },
  directory: { ...EN.directory, heading: 'કેન્દ્ર અને રાજ્ય યોજનાઓ', prepareNow: 'તૈયારી કરો' },
  report: { ...EN.report, heading: 'તૈયારી રિપોર્ટ', listen: 'સાંભળો', stop: 'રોકો' },
};

const MOBILE_I18N: Record<MobileLanguage['code'], MobileStrings> = {
  en: EN,
  hi: HI,
  mr: MR,
  bn: BN,
  te: TE,
  ta: TA,
  kn: KN,
  gu: GU,
};

export function getMobileStrings(code: MobileLanguage['code']): MobileStrings {
  return MOBILE_I18N[code] ?? EN;
}
