import { formatStr } from './pageTranslationTypes';

export interface PricingStrings {
  navPlans: string;
  navPlusActive: string;
  navCscActive: string;
  footerPlans: string;
  backToHome: string;
  pageTitle: string;
  pageSubtitle: string;
  monthly: string;
  yearlySave: string;
  perMonth: string;
  perYear: string;
  perForever: string;
  currentPlanLabel: string;
  docScansLabel: string;
  voiceQueriesLabel: string;
  usedUnlimitedTpl: string;
  usedOfFreeTpl: string;
  switchToFreeBtn: string;
  updatingBtn: string;
  switchedToFreeMsg: string;
  // Tier 1
  freeTag: string;
  freeTitle: string;
  freeDesc: string;
  freeFeat1: string;
  freeFeat2: string;
  freeFeat3GatedTpl: string;
  freeFeat3Included: string;
  freeFeat4Tpl: string;
  currentPlanBtn: string;
  useFreePlanBtn: string;
  // Tier 2
  plusTag: string;
  plusTitle: string;
  plusDesc: string;
  plusFeat1: string;
  plusFeat2: string;
  plusFeat3: string;
  plusFeat4: string;
  plusFeat5: string;
  activePlanBtn: string;
  upgradePlusBtnTpl: string;
  // Tier 3
  cscTag: string;
  cscTitle: string;
  cscDesc: string;
  cscFeat1: string;
  cscFeat2: string;
  cscFeat3: string;
  cscFeat4: string;
  activePartnerBtn: string;
  activateCscBtnTpl: string;
  // Checkout Modal
  activateModalTitleTpl: string;
  billedCycleTpl: string;
  signInPrompt: string;
  signInContinueBtn: string;
  upiOption: string;
  cardOption: string;
  upiLabel: string;
  sandboxNotice: string;
  activatingBtn: string;
  confirmUnlockBtnTpl: string;
  invalidUpiMsg: string;
  activatedReceiptTpl: string;
}

const EN_PRICING: PricingStrings = {
  navPlans: 'Plans',
  navPlusActive: 'Plus',
  navCscActive: 'CSC Partner',
  footerPlans: 'Plans & Pricing',
  backToHome: 'Back to home',
  pageTitle: 'Simple plans for citizens and Jan Seva centers',
  pageSubtitle:
    'Browsing Central and State schemes is always free. Upgrade for unlimited AI document checks, hands-free 23-language voice help, live .gov.in rule verification, and printable CSC packets.',
  monthly: 'Monthly',
  yearlySave: 'Yearly (Save 30%)',
  perMonth: '/ month',
  perYear: '/ year',
  perForever: '/ forever',
  currentPlanLabel: 'Current plan',
  docScansLabel: 'Document scans',
  voiceQueriesLabel: 'Voice & AI queries',
  usedUnlimitedTpl: '{used} used · Unlimited',
  usedOfFreeTpl: '{used} / {limit} free',
  switchToFreeBtn: 'Switch to Free plan',
  updatingBtn: 'Updating...',
  switchedToFreeMsg: 'Switched back to the Free Citizen plan.',
  freeTag: 'For every citizen',
  freeTitle: 'Free Citizen',
  freeDesc: 'Explore all Central & State schemes and prepare your basic checklist at home.',
  freeFeat1: 'Browse all Central & State schemes with official .gov.in links',
  freeFeat2: 'Step-by-step eligibility intake in 23 Indian languages',
  freeFeat3GatedTpl: '{limit} free AI document scan per month',
  freeFeat3Included: 'AI document photo/PDF scans included',
  freeFeat4Tpl: '{limit} voice & chat questions per month',
  currentPlanBtn: 'Current Plan',
  useFreePlanBtn: 'Use Free Plan',
  plusTag: 'Most popular · For families & applicants',
  plusTitle: 'KaamSetu Plus',
  plusDesc: 'Complete paperwork preparation without limits or repeat trips to government offices.',
  plusFeat1: 'Unlimited AI photo & PDF document verification (Zero-PII)',
  plusFeat2: 'Unlimited Real-Time Live Voice Assistant in 23 Indian languages',
  plusFeat3: 'Live .gov.in official rules check before submission',
  plusFeat4: 'Printable & shareable CSC-ready readiness checklist packet',
  plusFeat5: 'Private Document Vault — save & reuse verified papers for future schemes',
  activePlanBtn: 'Active Plan',
  upgradePlusBtnTpl: 'Upgrade to Plus · ₹{price}',
  cscTag: 'For CSC, VLE & Jan Seva Kendras',
  cscTitle: 'CSC / Jan Seva Partner',
  cscDesc: 'Built for village-level operators preparing scheme documents for dozens of citizens daily.',
  cscFeat1: 'Everything included in KaamSetu Plus',
  cscFeat2: 'Commercial desk license for multi-citizen document screening',
  cscFeat3: 'Unlimited print/export checklists for walk-in applicants',
  cscFeat4: 'Priority official rule updates across all 28 States & 8 UTs',
  activePartnerBtn: 'Active Partner Plan',
  activateCscBtnTpl: 'Activate CSC Partner · ₹{price}',
  activateModalTitleTpl: 'Activate {plan}',
  billedCycleTpl: '₹{price} billed {cycle}',
  signInPrompt:
    'Sign in with Google first so your subscription and unlocked features stay linked to your account across devices.',
  signInContinueBtn: 'Sign in with Google to continue',
  upiOption: 'UPI (GPay / PhonePe)',
  cardOption: 'Card / NetBanking',
  upiLabel: 'UPI ID (optional in sandbox mode)',
  sandboxNotice:
    'Sandbox test mode is active — no real money is charged. Connect Razorpay or Stripe API keys on the backend to enable live payments.',
  activatingBtn: 'Activating subscription...',
  confirmUnlockBtnTpl: 'Confirm & Unlock · ₹{price}',
  invalidUpiMsg: 'Enter a valid UPI ID (for example, name@upi) or leave blank for test checkout.',
  activatedReceiptTpl: '{plan} is now active (Ref: {txId}). All premium features are unlocked.',
};

const HI_PRICING: PricingStrings = {
  navPlans: 'प्लान्स',
  navPlusActive: 'प्लस',
  navCscActive: 'CSC पार्टनर',
  footerPlans: 'प्लान्स और कीमतें',
  backToHome: 'होम पर वापस जाएं',
  pageTitle: 'नागरिकों और जन सेवा केंद्रों के लिए सरल प्लान',
  pageSubtitle:
    'केंद्र और राज्य की योजनाएं देखना हमेशा मुफ़्त है। असीमित दस्तावेज़ जाँच, 23 भारतीय भाषाओं में वॉइस मदद, आधिकारिक .gov.in नियम सत्यापन और प्रिंट करने योग्य CSC पैकेट के लिए अपग्रेड करें।',
  monthly: 'मासिक',
  yearlySave: 'वार्षिक (30% बचत)',
  perMonth: '/ माह',
  perYear: '/ वर्ष',
  perForever: '/ हमेशा मुफ़्त',
  currentPlanLabel: 'मौजूदा प्लान',
  docScansLabel: 'दस्तावेज़ स्कैन',
  voiceQueriesLabel: 'वॉइस और AI सवाल',
  usedUnlimitedTpl: '{used} उपयोग · असीमित',
  usedOfFreeTpl: '{used} / {limit} मुफ़्त',
  switchToFreeBtn: 'मुफ़्त प्लान पर वापस जाएं',
  updatingBtn: 'अपडेट हो रहा है...',
  switchedToFreeMsg: 'आपका प्लान मुफ़्त नागरिक प्लान पर बदल दिया गया है।',
  freeTag: 'हर नागरिक के लिए',
  freeTitle: 'मुफ़्त नागरिक',
  freeDesc: 'सभी केंद्र और राज्य योजनाएं देखें और घर बैठे अपनी बेसिक चेकलिस्ट तैयार करें।',
  freeFeat1: 'आधिकारिक .gov.in लिंक के साथ सभी केंद्र व राज्य योजनाएं देखें',
  freeFeat2: '23 भारतीय भाषाओं में चरण-दर-चरण पात्रता जाँच',
  freeFeat3GatedTpl: 'हर माह {limit} मुफ़्त AI दस्तावेज़ स्कैन',
  freeFeat3Included: 'AI दस्तावेज़ फ़ोटो/PDF स्कैन शामिल',
  freeFeat4Tpl: 'हर माह {limit} वॉइस और चैट सवाल',
  currentPlanBtn: 'चालू प्लान',
  useFreePlanBtn: 'मुफ़्त प्लान चुनें',
  plusTag: 'सबसे लोकप्रिय · परिवारों और आवेदकों के लिए',
  plusTitle: 'कामसेतु प्लस',
  plusDesc: 'बिना किसी सीमा के पूरे कागज़ात तैयार करें और सरकारी दफ़्तरों के बार-बार चक्कर बचाएँ।',
  plusFeat1: 'असीमित AI फ़ोटो और PDF दस्तावेज़ सत्यापन (Zero-PII)',
  plusFeat2: '23 भारतीय भाषाओं में असीमित रियल-टाइम लाइव वॉइस सहायक',
  plusFeat3: 'आवेदन से पहले लाइव .gov.in आधिकारिक नियम जाँच',
  plusFeat4: 'प्रिंट और शेयर करने योग्य CSC तैयारी चेकलिस्ट पैकेट',
  plusFeat5: 'निजी डॉक्यूमेंट वॉल्ट — भविष्य की योजनाओं के लिए सत्यापित कागज़ सुरक्षित रखें और दोबारा उपयोग करें',
  activePlanBtn: 'सक्रिय प्लान',
  upgradePlusBtnTpl: 'प्लस में अपग्रेड करें · ₹{price}',
  cscTag: 'CSC, VLE और जन सेवा केंद्रों के लिए',
  cscTitle: 'CSC / जन सेवा पार्टनर',
  cscDesc: 'ग्राम स्तर के ऑपरेटरों के लिए जो रोज़ाना दर्जनों नागरिकों के कागज़ात तैयार करते हैं।',
  cscFeat1: 'कामसेतु प्लस की सभी सुविधाएँ शामिल',
  cscFeat2: 'कई नागरिकों के दस्तावेज़ जाँचने के लिए डेस्क लाइसेंस',
  cscFeat3: 'आने वाले आवेदकों के लिए असीमित प्रिंट/एक्सपोर्ट चेकलिस्ट',
  cscFeat4: 'सभी 28 राज्यों और 8 केंद्र शासित प्रदेशों के प्राथमिकता नियम अपडेट',
  activePartnerBtn: 'सक्रिय पार्टनर प्लान',
  activateCscBtnTpl: 'CSC पार्टनर सक्रिय करें · ₹{price}',
  activateModalTitleTpl: '{plan} सक्रिय करें',
  billedCycleTpl: '₹{price} ({cycle})',
  signInPrompt:
    'पहले Google से साइन इन करें ताकि आपकी सदस्यता और सुविधाएँ आपके खाते से सभी डिवाइस पर जुड़ी रहें।',
  signInContinueBtn: 'आगे बढ़ने के लिए Google से साइन इन करें',
  upiOption: 'UPI (GPay / PhonePe)',
  cardOption: 'कार्ड / नेटबैंकिंग',
  upiLabel: 'UPI ID (सैंडबॉक्स मोड में वैकल्पिक)',
  sandboxNotice:
    'सैंडबॉक्स टेस्ट मोड सक्रिय है — कोई वास्तविक पैसे नहीं कटेंगे। लाइव भुगतान के लिए बैकएंड में Razorpay या Stripe जोड़ें।',
  activatingBtn: 'सदस्यता सक्रिय की जा रही है...',
  confirmUnlockBtnTpl: 'पुष्टि करें और अनलॉक करें · ₹{price}',
  invalidUpiMsg: 'सही UPI ID लिखें (जैसे name@upi) या टेस्ट चेकआउट के लिए खाली छोड़ दें।',
  activatedReceiptTpl: '{plan} अब सक्रिय है (Ref: {txId})। सभी प्रीमियम सुविधाएँ अनलॉक हो गई हैं।',
};

const MR_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'प्लॅन्स',
  navPlusActive: 'प्लस',
  navCscActive: 'CSC पार्टनर',
  footerPlans: 'प्लॅन्स व दर',
  backToHome: 'होमवर परत जा',
  pageTitle: 'नागरिक आणि जन सेवा केंद्रांसाठी सोपे प्लॅन्स',
  pageSubtitle:
    'केंद्र व राज्य योजना पाहणे नेहमीच मोफत आहे. अमर्याद कागदपत्र तपासणी, 23 भाषांमधील व्हॉईस मदत, अधिकृत .gov.in नियम पडताळणी आणि प्रिंट करण्यायोग्य CSC पॅकेटसाठी अपग्रेड करा.',
  monthly: 'मासिक',
  yearlySave: 'वार्षिक (30% बचत)',
  perMonth: '/ महिना',
  perYear: '/ वर्ष',
  perForever: '/ कायम मोफत',
  currentPlanLabel: 'सध्याचा प्लॅन',
  docScansLabel: 'कागदपत्र स्कॅन',
  voiceQueriesLabel: 'व्हॉईस व AI प्रश्न',
  usedUnlimitedTpl: '{used} वापरले · अमर्याद',
  usedOfFreeTpl: '{used} / {limit} मोफत',
  switchToFreeBtn: 'मोफत प्लॅनवर जा',
  freeTitle: 'मोफत नागरिक',
  plusTitle: 'कामसेतू प्लस',
  cscTitle: 'CSC / जन सेवा पार्टनर',
  currentPlanBtn: 'सध्याचा प्लॅन',
  useFreePlanBtn: 'मोफत प्लॅन वापरा',
  activePlanBtn: 'सक्रिय प्लॅन',
  upgradePlusBtnTpl: 'प्लस अपग्रेड करा · ₹{price}',
  activePartnerBtn: 'सक्रिय पार्टनर प्लॅन',
  activateCscBtnTpl: 'CSC पार्टनर सुरू करा · ₹{price}',
};

const BN_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'প্ল্যান',
  navPlusActive: 'প্লাস',
  navCscActive: 'CSC পার্টনার',
  footerPlans: 'প্ল্যান ও মূল্য',
  backToHome: 'হোমে ফিরে যান',
  pageTitle: 'নাগরিক এবং জন সেবা কেন্দ্রের জন্য সহজ প্ল্যান',
  monthly: 'মাসিক',
  yearlySave: 'বার্ষিক (৩০% সাশ্রয়)',
  perMonth: '/ মাস',
  perYear: '/ বছর',
  perForever: '/ চিরকাল বিনামূল্যে',
  currentPlanLabel: 'বর্তমান প্ল্যান',
  freeTitle: 'ফ্রি নাগরিক',
  plusTitle: 'কামসেতু প্লাস',
  cscTitle: 'CSC / জন সেবা পার্টনার',
  currentPlanBtn: 'বর্তমান প্ল্যান',
  upgradePlusBtnTpl: 'প্লাস আপগ্রেড করুন · ₹{price}',
  activateCscBtnTpl: 'CSC পার্টনার চালু করুন · ₹{price}',
};

const TE_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'ప్లాన్‌లు',
  navPlusActive: 'ప్లస్',
  navCscActive: 'CSC పార్ట్‌నర్',
  footerPlans: 'ప్లాన్‌లు & ధరలు',
  backToHome: 'హోమ్‌కు తిరిగి వెళ్ళండి',
  pageTitle: 'పౌరులు మరియు జన సేవా కేంద్రాల కోసం సులభమైన ప్లాన్‌లు',
  monthly: 'నెలవారీ',
  yearlySave: 'వార్షిక (30% ఆదా)',
  perMonth: '/ నెల',
  perYear: '/ సంవత్సరం',
  currentPlanLabel: 'ప్రస్తుత ప్లాన్',
  freeTitle: 'ఉచిత పౌరుడు',
  plusTitle: 'కామ్‌సేతు ప్లస్',
  cscTitle: 'CSC / జన సేవా పార్ట్‌నర్',
  currentPlanBtn: 'ప్రస్తుత ప్లాన్',
  upgradePlusBtnTpl: 'ప్లస్‌కు అప్‌గ్రేడ్ · ₹{price}',
  activateCscBtnTpl: 'CSC పార్ట్‌నర్ యాక్టివేట్ · ₹{price}',
};

const TA_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'திட்டங்கள்',
  navPlusActive: 'பிளஸ்',
  navCscActive: 'CSC பார்ட்னர்',
  footerPlans: 'திட்டங்கள் & கட்டணம்',
  backToHome: 'முகப்புக்குத் திரும்பு',
  pageTitle: 'குடிமக்கள் மற்றும் இ-சேவை மையங்களுக்கான எளிய திட்டங்கள்',
  monthly: 'மாதாந்திரம்',
  yearlySave: 'வருடாந்திரம் (30% சேமிப்பு)',
  perMonth: '/ மாதம்',
  perYear: '/ ஆண்டு',
  currentPlanLabel: 'தற்போதைய திட்டம்',
  freeTitle: 'இலவச குடிமகன்',
  plusTitle: 'காம்சேது பிளஸ்',
  cscTitle: 'CSC / இ-சேவை பார்ட்னர்',
  currentPlanBtn: 'தற்போதைய திட்டம்',
  upgradePlusBtnTpl: 'பிளஸ் மேம்படுத்து · ₹{price}',
  activateCscBtnTpl: 'CSC பார்ட்னர் இயக்கு · ₹{price}',
};

const GU_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'પ્લાન્સ',
  navPlusActive: 'પ્લસ',
  navCscActive: 'CSC પાર્ટનર',
  footerPlans: 'પ્લાન્સ અને કિંમત',
  backToHome: 'હોમ પર પાછા જાઓ',
  pageTitle: 'નાગરિકો અને જન સેવા કેન્દ્રો માટે સરળ પ્લાન્સ',
  monthly: 'માસિક',
  yearlySave: 'વાર્ષિક (30% બચત)',
  perMonth: '/ મહિનો',
  perYear: '/ વર્ષ',
  currentPlanLabel: 'વર્તમાન પ્લાન',
  freeTitle: 'મફત નાગરિક',
  plusTitle: 'કામસેતુ પ્લસ',
  cscTitle: 'CSC / જન સેવા પાર્ટનર',
  currentPlanBtn: 'વર્તમાન પ્લાન',
  upgradePlusBtnTpl: 'પ્લસ અપગ્રેડ કરો · ₹{price}',
  activateCscBtnTpl: 'CSC પાર્ટનર શરૂ કરો · ₹{price}',
};

const KN_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'ಪ್ಲಾನ್‌ಗಳು',
  navPlusActive: 'ಪ್ಲಸ್',
  navCscActive: 'CSC ಪಾಲುದಾರ',
  footerPlans: 'ಪ್ಲಾನ್‌ಗಳು ಮತ್ತು ದರ',
  backToHome: 'ಹೋಮ್‌ಗೆ ಹಿಂತಿರುಗಿ',
  pageTitle: 'ನಾಗರಿಕರು ಮತ್ತು ಜನ ಸೇವಾ ಕೇಂದ್ರಗಳಿಗೆ ಸರಳ ಯೋಜನೆಗಳು',
  monthly: 'ತಿಂಗಳ',
  yearlySave: 'ವಾರ್ಷಿಕ (30% ಉಳಿತಾಯ)',
  currentPlanLabel: 'ಪ್ರಸ್ತುತ ಪ್ಲಾನ್',
  freeTitle: 'ಉಚಿತ ನಾಗರಿಕ',
  plusTitle: 'ಕಾಮ್‌ಸೇತು ಪ್ಲಸ್',
  cscTitle: 'CSC / ಜನ ಸೇವಾ ಪಾಲುದಾರ',
  currentPlanBtn: 'ಪ್ರಸ್ತುತ ಪ್ಲಾನ್',
};

const ML_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'പ്ലാനുകൾ',
  navPlusActive: 'പ്ലസ്',
  navCscActive: 'CSC പാർട്ണർ',
  footerPlans: 'പ്ലാനുകളും നിരക്കും',
  backToHome: 'ഹോമിലേക്ക് മടങ്ങുക',
  pageTitle: 'പൗരന്മാർക്കും ജനസേവന കേന്ദ്രങ്ങൾക്കും ലളിതമായ പ്ലാനുകൾ',
  monthly: 'പ്രതിമാസം',
  yearlySave: 'വാർഷികം (30% ലാഭം)',
  currentPlanLabel: 'നിലവിലെ പ്ലാൻ',
  freeTitle: 'സൗജന്യ പൗരൻ',
  plusTitle: 'കാംസേതു പ്ലസ്',
  cscTitle: 'CSC / ജനസേവന പാർട്ണർ',
};

const PA_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'ਪਲਾਨ',
  navPlusActive: 'ਪਲੱਸ',
  navCscActive: 'CSC ਪਾਰਟਨਰ',
  footerPlans: 'ਪਲਾਨ ਅਤੇ ਕੀਮਤਾਂ',
  backToHome: 'ਹੋਮ ਤੇ ਵਾਪਸ ਜਾਓ',
  pageTitle: 'ਨਾਗਰਿਕਾਂ ਅਤੇ ਜਨ ਸੇਵਾ ਕੇਂਦਰਾਂ ਲਈ ਸਧਾਰਨ ਪਲਾਨ',
  monthly: 'ਮਹੀਨਾਵਾਰ',
  yearlySave: 'ਸਾਲਾਨਾ (30% ਬਚਤ)',
  currentPlanLabel: 'ਮੌਜੂਦਾ ਪਲਾਨ',
  freeTitle: 'ਮੁਫ਼ਤ ਨਾਗਰਿਕ',
  plusTitle: 'ਕਾਮਸੇਤੂ ਪਲੱਸ',
  cscTitle: 'CSC / ਜਨ ਸੇਵਾ ਪਾਰਟਨਰ',
};

const OR_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'ପ୍ଲାନ୍',
  navPlusActive: 'ପ୍ଲସ୍',
  navCscActive: 'CSC ପାର୍ଟନର୍',
  footerPlans: 'ପ୍ଲାନ୍ ଓ ମୂଲ୍ୟ',
  backToHome: 'ହୋମ୍‌କୁ ଫେରନ୍ତୁ',
  pageTitle: 'ନାଗରିକ ଏବଂ ଜନ ସେବା କେନ୍ଦ୍ର ପାଇଁ ସରଳ ପ୍ଲାନ୍',
  monthly: 'ମାସିକ',
  yearlySave: 'ବାର୍ଷିକ (30% ସଞ୍ଚୟ)',
  currentPlanLabel: 'ବର୍ତ୍ତମାନ ପ୍ଲାନ୍',
};

const UR_PRICING: PricingStrings = {
  ...EN_PRICING,
  navPlans: 'پلانز',
  navPlusActive: 'پلس',
  navCscActive: 'CSC پارٹنر',
  footerPlans: 'پلانز اور قیمتیں',
  backToHome: 'ہوم پر واپس جائیں',
  pageTitle: 'شہریوں اور جن سیوا مراکز کے لیے آسان پلانز',
  monthly: 'ماہانہ',
  yearlySave: 'سالانہ (30% بچت)',
  currentPlanLabel: 'موجودہ پلان',
  freeTitle: 'مفت شہری',
  plusTitle: 'کام سیتو پلس',
  cscTitle: 'CSC / جن سیوا پارٹنر',
};

const PRICING_TRANSLATIONS: Record<string, PricingStrings> = {
  en: EN_PRICING,
  hi: HI_PRICING,
  mr: MR_PRICING,
  bn: BN_PRICING,
  te: TE_PRICING,
  ta: TA_PRICING,
  gu: GU_PRICING,
  kn: KN_PRICING,
  ml: ML_PRICING,
  pa: PA_PRICING,
  or: OR_PRICING,
  as: BN_PRICING,
  ur: UR_PRICING,
  ne: HI_PRICING,
  sa: HI_PRICING,
  mai: HI_PRICING,
  kok: MR_PRICING,
  doi: HI_PRICING,
  brx: HI_PRICING,
  ks: UR_PRICING,
  sd: UR_PRICING,
};

export function getPricingStrings(langCode: string): PricingStrings {
  return PRICING_TRANSLATIONS[langCode] ?? EN_PRICING;
}

export { formatStr };
