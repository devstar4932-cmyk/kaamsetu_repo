import type { LanguageOption } from '../types';
import { TRANSLATIONS, type UIStrings } from './translations';
import {
  PAGE_TRANSLATIONS,
  getPageStrings,
  formatStr,
  isRtlLanguage,
  type PageStrings,
} from './pageTranslations';

export type { UIStrings, PageStrings };
export { TRANSLATIONS, PAGE_TRANSLATIONS, getPageStrings, formatStr, isRtlLanguage };

export const INDIAN_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', bcp47: 'en-IN' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी (Hindi)', bcp47: 'hi-IN' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी (Marathi)', bcp47: 'mr-IN' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা (Bengali)', bcp47: 'bn-IN' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు (Telugu)', bcp47: 'te-IN' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ் (Tamil)', bcp47: 'ta-IN' },
  { code: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી (Gujarati)', bcp47: 'gu-IN' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ (Kannada)', bcp47: 'kn-IN' },
  { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം (Malayalam)', bcp47: 'ml-IN' },
  { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ (Punjabi)', bcp47: 'pa-IN' },
  { code: 'or', label: 'Odia', nativeLabel: 'ଓଡ଼ିଆ (Odia)', bcp47: 'or-IN' },
  { code: 'as', label: 'Assamese', nativeLabel: 'অসমীয়া (Assamese)', bcp47: 'as-IN' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو (Urdu)', bcp47: 'ur-IN' },
  { code: 'ne', label: 'Nepali', nativeLabel: 'नेपाली (Nepali)', bcp47: 'ne-NP' },
  { code: 'sa', label: 'Sanskrit', nativeLabel: 'संस्कृतम् (Sanskrit)', bcp47: 'sa-IN' },
  { code: 'mai', label: 'Maithili', nativeLabel: 'मैथिली (Maithili)', bcp47: 'hi-IN' },
  { code: 'kok', label: 'Konkani', nativeLabel: 'कोंकणी (Konkani)', bcp47: 'kok-IN' },
  { code: 'doi', label: 'Dogri', nativeLabel: 'डोगरी (Dogri)', bcp47: 'hi-IN' },
  { code: 'mni', label: 'Manipuri', nativeLabel: 'মৈতৈলোন্ (Manipuri)', bcp47: 'bn-IN' },
  { code: 'brx', label: 'Bodo', nativeLabel: 'बड़ो (Bodo)', bcp47: 'hi-IN' },
  { code: 'sat', label: 'Santali', nativeLabel: 'ᱥᱟᱱᱛᱟᱲᱤ (Santali)', bcp47: 'hi-IN' },
  { code: 'ks', label: 'Kashmiri', nativeLabel: 'कॉशुर / کٲشُر (Kashmiri)', bcp47: 'ur-IN' },
  { code: 'sd', label: 'Sindhi', nativeLabel: 'سنڌي / सिंधी (Sindhi)', bcp47: 'sd-IN' },
];

// All 28 States and 8 Union Territories of India
export const INDIAN_STATES = [
  { code: 'all', name: 'All 28 States & 8 Union Territories' },
  // 28 States
  { code: 'ap', name: 'Andhra Pradesh' },
  { code: 'ar', name: 'Arunachal Pradesh' },
  { code: 'as', name: 'Assam' },
  { code: 'br', name: 'Bihar' },
  { code: 'cg', name: 'Chhattisgarh' },
  { code: 'ga', name: 'Goa' },
  { code: 'gj', name: 'Gujarat' },
  { code: 'hr', name: 'Haryana' },
  { code: 'hp', name: 'Himachal Pradesh' },
  { code: 'jh', name: 'Jharkhand' },
  { code: 'ka', name: 'Karnataka' },
  { code: 'kl', name: 'Kerala' },
  { code: 'mp', name: 'Madhya Pradesh' },
  { code: 'mh', name: 'Maharashtra' },
  { code: 'mn', name: 'Manipur' },
  { code: 'ml', name: 'Meghalaya' },
  { code: 'mz', name: 'Mizoram' },
  { code: 'nl', name: 'Nagaland' },
  { code: 'od', name: 'Odisha' },
  { code: 'pb', name: 'Punjab' },
  { code: 'rj', name: 'Rajasthan' },
  { code: 'sk', name: 'Sikkim' },
  { code: 'tn', name: 'Tamil Nadu' },
  { code: 'ts', name: 'Telangana' },
  { code: 'tr', name: 'Tripura' },
  { code: 'up', name: 'Uttar Pradesh' },
  { code: 'uk', name: 'Uttarakhand' },
  { code: 'wb', name: 'West Bengal' },
  // 8 Union Territories
  { code: 'an', name: 'Andaman & Nicobar Islands (UT)' },
  { code: 'ch', name: 'Chandigarh (UT)' },
  { code: 'dn', name: 'Dadra & Nagar Haveli and Daman & Diu (UT)' },
  { code: 'dl', name: 'Delhi (NCT)' },
  { code: 'jk', name: 'Jammu & Kashmir (UT)' },
  { code: 'la', name: 'Ladakh (UT)' },
  { code: 'ld', name: 'Lakshadweep (UT)' },
  { code: 'py', name: 'Puducherry (UT)' },
];

export function getStrings(langCode: string): UIStrings {
  return TRANSLATIONS[langCode] ?? TRANSLATIONS.en;
}

export function getLanguageOption(langCode: string): LanguageOption {
  return INDIAN_LANGUAGES.find((l) => l.code === langCode) ?? INDIAN_LANGUAGES[0];
}
