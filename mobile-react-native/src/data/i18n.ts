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
    profile: string;
  };
  stepHeader: {
    step1: string;
    step2: string;
    step3: string;
    step4: string;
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
    prepareBtn: string;
    clearBtn: string;
    noSchemeSelected: string;
    noActiveSession: string;
    noActiveSessionSub: string;
    backendUrlBtn: string;
    backendUrlSave: string;
    backendUrlReset: string;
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
    stateLabel: string;
    allStates: string;
    sectorLabel: string;
    resetFilters: string;
    verifiedLabel: string;
    searchAiBtn: string;
  };
  intake: {
    heading: string;
    questionOfTpl: string;
    whyWeAsk: string;
    previous: string;
    skip: string;
    next: string;
    generateReport: string;
    snapshotTitle: string;
    inProgress: string;
    current: string;
    answered: string;
    nextBadge: string;
    pending: string;
    haveDoc: string;
    uploadDocBtn: string;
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
    trySample: string;
    discardDoc: string;
    listenExcerpt: string;
    stopExcerpt: string;
    categoryLabel: string;
    vaultTitle: string;
    vaultEmpty: string;
    loadVault: string;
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
    statusNotChecked: string;
  };
  report: {
    heading: string;
    listen: string;
    stop: string;
    share: string;
    ready: string;
    needsConfirm: string;
    missing: string;
    notChecked: string;
    verifyTitle: string;
    verifySub: string;
    verifyBtn: string;
    openPortalPrefix: string;
    nextStepsTitle: string;
    editAnswers: string;
    reviewPaper: string;
    copyReport: string;
    copied: string;
    startNewCheck: string;
    verifiedBadge: string;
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
    saveContactBtn: string;
    contactSaved: string;
  };
}

const EN: MobileStrings = {
  brandSub: 'Central & State Schemes',
  noticeText:
    'Independent AI assistant — not a government app. Never asks for Aadhaar, bank numbers, or OTPs.',
  plansButton: 'Plans',
  tabs: { home: 'Home', schemes: 'Schemes', voice: 'Voice', report: 'Report', profile: 'Profile' },
  stepHeader: {
    step1: 'Understand',
    step2: 'Share details',
    step3: 'Review',
    step4: 'Get checklist',
  },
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
    liveCatalogBadge: 'Live synced',
    offlineBadge: 'Offline bundle',
    retrySync: 'Retry sync',
    prepareBtn: 'Prepare',
    clearBtn: 'Clear',
    noSchemeSelected: 'No scheme selected',
    noActiveSession: 'No active scheme session',
    noActiveSessionSub:
      'Ask by voice across all schemes, or tap Prepare on any scheme below to begin a guided checklist.',
    backendUrlBtn: 'Server URL',
    backendUrlSave: 'Save & Sync',
    backendUrlReset: 'Reset',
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
    emptyState: 'No matching schemes found. Try another keyword, state, or sector.',
    stateLabel: 'State / UT',
    allStates: 'All 28 States & 8 UTs',
    sectorLabel: 'Sector',
    resetFilters: 'Reset filters',
    verifiedLabel: 'Verified',
    searchAiBtn: 'Search live with AI & add',
  },
  intake: {
    heading: 'Guided Preparation',
    questionOfTpl: 'Question {current} of {total}',
    whyWeAsk: 'Why we ask',
    previous: 'Previous',
    skip: 'Skip for now',
    next: 'Next question',
    generateReport: 'Generate checklist',
    snapshotTitle: 'Live Preparation Snapshot',
    inProgress: 'In progress',
    current: 'Current',
    answered: 'Answered',
    nextBadge: 'Next',
    pending: 'Not answered yet',
    haveDoc: 'Have a photo or PDF of your paper?',
    uploadDocBtn: 'Upload PDF / photo instead',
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
    trySample: 'Try sample paper',
    discardDoc: 'Discard / Replace',
    listenExcerpt: 'Listen summary',
    stopExcerpt: 'Stop audio',
    categoryLabel: 'Document Category',
    vaultTitle: 'Document Vault (Save for Future Schemes)',
    vaultEmpty: 'No saved papers yet. Scan or load a sample to save non-sensitive fields.',
    loadVault: 'Use',
  },
  voice: {
    tapMicPrefix: 'Tap mic & ask in',
    micSub: 'Zero-token Vector DB + Live Backend AI. Never share Aadhaar, bank numbers, or OTPs.',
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
    statusNotChecked: 'Unchecked',
  },
  report: {
    heading: 'Readiness Report',
    listen: 'Listen',
    stop: 'Stop',
    share: 'Share',
    ready: 'Ready',
    needsConfirm: 'Needs confirmation',
    missing: 'Missing',
    notChecked: 'Not checked yet',
    verifyTitle: 'Verify latest official rules',
    verifySub: 'Runs a live grounded search via backend to confirm recent .gov.in notices.',
    verifyBtn: 'Check official portal updates',
    openPortalPrefix: 'Open official portal',
    nextStepsTitle: 'Prioritized Next Steps',
    editAnswers: 'Edit answers',
    reviewPaper: 'Review paper',
    copyReport: 'Copy',
    copied: 'Copied',
    startNewCheck: 'Start new check',
    verifiedBadge: 'Verified',
  },
  plans: {
    heading: 'KaamSetu Plans',
    sub: 'Keep basic browsing free forever, or unlock unlimited AI scans and official portal checks.',
    monthly: 'Monthly',
    yearly: 'Yearly (Save)',
    currentPlan: 'Active Plan',
    activatePlan: 'Upgrade Plan',
    switchFree: 'Switch to Free',
    freeTitle: 'Free Citizen',
    plusTitle: 'KaamSetu Plus',
    cscTitle: 'CSC / Jan Seva Partner',
    usageTitle: 'Your monthly usage',
    docScans: 'Document scans',
    voiceQuestions: 'Voice questions',
    backHome: 'Back to Home',
    saveContactBtn: 'Save contact preferences',
    contactSaved: 'Contact preferences saved on this device.',
  },
};

const HI: MobileStrings = {
  brandSub: 'केंद्र और राज्य योजनाएँ',
  noticeText:
    'स्वतंत्र AI सहायक — सरकारी ऐप नहीं है। आधार, बैंक खाता संख्या या OTP कभी नहीं मांगता।',
  plansButton: 'प्लान्स',
  tabs: { home: 'होम', schemes: 'योजनाएँ', voice: 'आवाज़', report: 'रिपोर्ट', profile: 'प्रोफ़ाइल' },
  stepHeader: {
    step1: 'समझें',
    step2: 'जानकारी दें',
    step3: 'जांचें',
    step4: 'रिपोर्ट पाएं',
  },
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
    liveCatalogBadge: 'लाइव सिंक',
    offlineBadge: 'ऑफ़लाइन बंडल',
    retrySync: 'फिर सिंक करें',
    prepareBtn: 'तैयारी करें',
    clearBtn: 'साफ़ करें',
    noSchemeSelected: 'कोई योजना चुनी नहीं गई',
    noActiveSession: 'कोई सक्रिय योजना सत्र नहीं',
    noActiveSessionSub:
      'बोलकर किसी भी योजना के बारे में पूछें, या नीचे किसी योजना पर "तैयारी करें" दबाएँ।',
    backendUrlBtn: 'सर्वर URL',
    backendUrlSave: 'सेव व सिंक',
    backendUrlReset: 'रीसेट',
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
    emptyState: 'कोई मिलती योजना नहीं मिली। दूसरा शब्द, राज्य या क्षेत्र चुनें।',
    stateLabel: 'राज्य / केंद्रशासित प्रदेश',
    allStates: 'सभी 28 राज्य और 8 UT',
    sectorLabel: 'क्षेत्र',
    resetFilters: 'फ़िल्टर रीसेट',
    verifiedLabel: 'सत्यापित',
    searchAiBtn: 'AI से लाइव खोजें व जोड़ें',
  },
  intake: {
    heading: 'चरणबद्ध तैयारी',
    questionOfTpl: 'सवाल {current} / {total}',
    whyWeAsk: 'यह क्यों पूछ रहे हैं',
    previous: 'पिछला',
    skip: 'छोड़ें',
    next: 'अगला सवाल',
    generateReport: 'रिपोर्ट बनाएँ',
    snapshotTitle: 'लाइव तैयारी स्थिति',
    inProgress: 'जारी है',
    current: 'वर्तमान',
    answered: 'उत्तर दिया',
    nextBadge: 'अगला',
    pending: 'उत्तर बाकी',
    haveDoc: 'कागज़ की फोटो या PDF है?',
    uploadDocBtn: 'फोटो / PDF अपलोड करें',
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
    trySample: 'नमूना कागज़ आज़माएँ',
    discardDoc: 'हटाएँ / बदलें',
    listenExcerpt: 'सुनें',
    stopExcerpt: 'रोकें',
    categoryLabel: 'दस्तावेज़ श्रेणी',
    vaultTitle: 'डॉक्यूमेंट वॉल्ट (भविष्य के लिए सहेजें)',
    vaultEmpty: 'अभी कोई दस्तावेज़ सहेजा नहीं गया है।',
    loadVault: 'उपयोग करें',
  },
  voice: {
    tapMicPrefix: 'माइक दबाएँ और पूछें:',
    micSub: 'वेक्टर DB + लाइव AI। आधार, बैंक नंबर या OTP कभी साझा न करें।',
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
    statusNotChecked: 'अजांचा',
  },
  report: {
    heading: 'तैयारी रिपोर्ट',
    listen: 'सुनें',
    stop: 'रोकें',
    share: 'शेयर',
    ready: 'तैयार',
    needsConfirm: 'पुष्टि आवश्यक',
    missing: 'अनुपलब्ध',
    notChecked: 'जांच बाकी',
    verifyTitle: 'ताज़ा आधिकारिक नियम जांचें',
    verifySub: 'बैकएंड के ज़रिए .gov.in पोर्टल के नवीनतम नोटिस की पुष्टि करता है।',
    verifyBtn: 'आधिकारिक अपडेट जांचें',
    openPortalPrefix: 'आधिकारिक पोर्टल खोलें',
    nextStepsTitle: 'अगले ज़रूरी कदम',
    editAnswers: 'उत्तर बदलें',
    reviewPaper: 'कागज़ देखें',
    copyReport: 'कॉपी',
    copied: 'कॉपी हो गया',
    startNewCheck: 'नई जांच शुरू करें',
    verifiedBadge: 'सत्यापित',
  },
  plans: {
    heading: 'KaamSetu प्लान्स',
    sub: 'बुनियादी खोज हमेशा मुफ्त है, या असीमित दस्तावेज़ स्कैन व आधिकारिक जांच अनलॉक करें।',
    monthly: 'मासिक',
    yearly: 'वार्षिक (बचत)',
    currentPlan: 'सक्रिय प्लान',
    activatePlan: 'प्लान अपग्रेड करें',
    switchFree: 'मुफ्त प्लान पर जाएं',
    freeTitle: 'फ्री सिटिजन',
    plusTitle: 'KaamSetu प्लस',
    cscTitle: 'CSC / जन सेवा पार्टनर',
    usageTitle: 'आपका मासिक उपयोग',
    docScans: 'दस्तावेज़ स्कैन',
    voiceQuestions: 'आवाज़ सवाल',
    backHome: 'होम पर वापस',
    saveContactBtn: 'संपर्क प्राथमिकता सहेजें',
    contactSaved: 'संपर्क जानकारी इस डिवाइस पर सहेजी गई।',
  },
};

const MR: MobileStrings = {
  ...HI,
  brandSub: 'केंद्र व राज्य योजना',
  noticeText:
    'स्वतंत्र AI सहाय्यक — सरकारी अॅप नाही. आधार, बँक खाते क्रमांक किंवा OTP कधीही विचारत नाही.',
  plansButton: 'प्लॅन्स',
  tabs: { home: 'मुख्य', schemes: 'योजना', voice: 'आवाज', report: 'अहवाल', profile: 'प्रोफाइल' },
  home: {
    ...HI.home,
    heroTitle: 'आत्मविश्वासाने कागदपत्रे तयार करा',
    heroSub: 'आपल्या भाषेत बोला, कागदाचा फोटो स्कॅन करा किंवा CSC ला जाण्यापूर्वी योजना पहा.',
    askVoiceTitle: 'बोलून विचारा',
    scanDocTitle: 'कागदाचा फोटो स्कॅन करा',
    browseTitle: 'केंद्र व राज्य योजना पहा',
    popularSchemes: 'प्रमुख योजना',
    viewAll: 'सर्व पहा',
    prepareBtn: 'तयारी करा',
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
    share: 'शेअर करा',
  },
};

const BN: MobileStrings = {
  ...EN,
  brandSub: 'কেন্দ্র ও রাজ্য প্রকল্প',
  noticeText: 'স্বাধীন AI সহায়ক — সরকারি অ্যাপ নয়। আধার, ব্যাঙ্ক নম্বর বা OTP কখনো চায় না।',
  plansButton: 'প্ল্যান',
  tabs: { home: 'হোম', schemes: 'প্রকল্প', voice: 'ভয়েস', report: 'রিপোর্ট', profile: 'প্রোফাইল' },
  home: {
    ...EN.home,
    heroTitle: 'আত্মবিশ্বাসের সাথে কাগজপত্র তৈরি করুন',
    askVoiceTitle: 'কথা বলে জিজ্ঞাসা করুন',
    scanDocTitle: 'কাগজের ছবি স্ক্যান করুন',
    browseTitle: 'কেন্দ্র ও রাজ্য প্রকল্প দেখুন',
    popularSchemes: 'জনপ্রিয় প্রকল্প',
    viewAll: 'সব দেখুন',
    prepareBtn: 'প্রস্তুতি নিন',
  },
  directory: { ...EN.directory, heading: 'কেন্দ্র ও রাজ্য প্রকল্প', prepareNow: 'প্রস্তুতি নিন' },
  report: { ...EN.report, heading: 'প্রস্তুতি রিপোর্ট', listen: 'শুনুন', stop: 'থামুন' },
};

const TE: MobileStrings = {
  ...EN,
  brandSub: 'కేంద్ర & రాష్ట్ర పథకాలు',
  noticeText: 'స్వతంత్ర AI సహాయకుడు — ప్రభుత్వ యాప్ కాదు. ఆధార్, బ్యాంక్ నంబర్ లేదా OTP అడగదు.',
  plansButton: 'ప్లాన్స్',
  tabs: { home: 'హోమ్', schemes: 'పథకాలు', voice: 'వాయిస్', report: 'రిపోర్ట్', profile: 'ప్రొఫైల్' },
  home: {
    ...EN.home,
    heroTitle: 'నమ్మకంతో పత్రాలను సిద్ధం చేయండి',
    askVoiceTitle: 'మాట్లాడి అడగండి',
    scanDocTitle: 'పత్రం ఫోటో స్కాన్ చేయండి',
    browseTitle: 'కేంద్ర & రాష్ట్ర పథకాలు చూడండి',
    popularSchemes: 'ప్రముఖ పథకాలు',
    viewAll: 'అన్నీ చూడండి',
    prepareBtn: 'సిద్ధం చేయండి',
  },
  directory: { ...EN.directory, heading: 'కేంద్ర & రాష్ట్ర పథకాలు', prepareNow: 'సిద్ధం చేయండి' },
  report: { ...EN.report, heading: 'సిద్ధత నివేదిక', listen: 'వినండి', stop: 'ఆపండి' },
};

const TA: MobileStrings = {
  ...EN,
  brandSub: 'மத்திய & மாநில திட்டங்கள்',
  noticeText: 'சுயாதீன AI உதவியாளர் — அரசு செயலி அல்ல. ஆதார், வங்கி எண் அல்லது OTP கேட்காது.',
  plansButton: 'திட்டங்கள்',
  tabs: { home: 'முகப்பு', schemes: 'திட்டங்கள்', voice: 'குரல்', report: 'அறிக்கை', profile: 'சுயவிவரம்' },
  home: {
    ...EN.home,
    heroTitle: 'நம்பிக்கையுடன் ஆவணங்களைத் தயார் செய்யுங்கள்',
    askVoiceTitle: 'குரல் மூலம் கேளுங்கள்',
    scanDocTitle: 'ஆவணப் புகைப்படம் ஸ்கேன்',
    browseTitle: 'மத்திய & மாநில திட்டங்கள்',
    popularSchemes: 'முக்கிய திட்டங்கள்',
    viewAll: 'அனைத்தும்',
    prepareBtn: 'தயார் செய்',
  },
  directory: { ...EN.directory, heading: 'மத்திய & மாநில திட்டங்கள்', prepareNow: 'தயார் செய்' },
  report: { ...EN.report, heading: 'தயார்நிலை அறிக்கை', listen: 'கேளுங்கள்', stop: 'நிறுத்து' },
};

const KN: MobileStrings = {
  ...EN,
  brandSub: 'ಕೇಂದ್ರ ಮತ್ತು ರಾಜ್ಯ ಯೋಜನೆಗಳು',
  noticeText: 'ಸ್ವತಂತ್ರ AI ಸಹಾಯಕ — ಸರ್ಕಾರಿ ಆ್ಯಪ್ ಅಲ್ಲ. ಆಧಾರ್, ಬ್ಯಾಂಕ್ ಸಂಖ್ಯೆ ಅಥವಾ OTP ಕೇಳುವುದಿಲ್ಲ.',
  plansButton: 'ಪ್ಲಾನ್ಸ್',
  tabs: { home: 'ಮುಖಪುಟ', schemes: 'ಯೋಜನೆಗಳು', voice: 'ಧ್ವನಿ', report: 'ವರದಿ', profile: 'ಪ್ರೊಫೈಲ್' },
  home: {
    ...EN.home,
    heroTitle: 'ಆತ್ಮವಿಶ್ವಾಸದಿಂದ ದಾಖಲೆಗಳನ್ನು ಸಿದ್ಧಪಡಿಸಿ',
    askVoiceTitle: 'ಮಾತನಾಡಿ ಕೇಳಿ',
    scanDocTitle: 'ದಾಖಲೆ ಫೋಟೋ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ',
    browseTitle: 'ಕೇಂದ್ರ ಮತ್ತು ರಾಜ್ಯ ಯೋಜನೆಗಳು',
    popularSchemes: 'ಪ್ರಮುಖ ಯೋಜನೆಗಳು',
    viewAll: 'ಎಲ್ಲಾ ನೋಡಿ',
    prepareBtn: 'ಸಿದ್ಧಪಡಿಸಿ',
  },
  directory: { ...EN.directory, heading: 'ಕೇಂದ್ರ ಮತ್ತು ರಾಜ್ಯ ಯೋಜನೆಗಳು', prepareNow: 'ಸಿದ್ಧಪಡಿಸಿ' },
  report: { ...EN.report, heading: 'ಸಿದ್ಧತಾ ವರದಿ', listen: 'ಕೇಳಿ', stop: 'ನಿಲ್ಲಿಸಿ' },
};

const GU: MobileStrings = {
  ...EN,
  brandSub: 'કેન્દ્ર અને રાજ્ય યોજનાઓ',
  noticeText: 'સ્વતંત્ર AI સહાયક — સરકારી એપ નથી. આધાર, બેંક નંબર કે OTP ક્યારેય માંગતી નથી.',
  plansButton: 'પ્લાન્સ',
  tabs: { home: 'હોમ', schemes: 'યોજનાઓ', voice: 'અવાજ', report: 'રિપોર્ટ', profile: 'પ્રોફાઇલ' },
  home: {
    ...EN.home,
    heroTitle: 'આત્મવિશ્વાસ સાથે કાગળો તૈયાર કરો',
    askVoiceTitle: 'બોલીને પૂછો',
    scanDocTitle: 'કાગળનો ફોટો સ્કેન કરો',
    browseTitle: 'કેન્દ્ર અને રાજ્ય યોજનાઓ જુઓ',
    popularSchemes: 'મુખ્ય યોજનાઓ',
    viewAll: 'બધું જુઓ',
    prepareBtn: 'તૈયારી કરો',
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
