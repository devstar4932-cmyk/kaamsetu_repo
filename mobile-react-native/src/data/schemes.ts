export type ReadinessStatus = 'ready' | 'needs_confirmation' | 'missing';

export interface MobileChecklistItem {
  id: string;
  title: string;
  detail: string;
  status: ReadinessStatus;
}

export interface MobileScheme {
  id: string;
  name: string;
  shortName: string;
  level: 'central' | 'state';
  stateLabel: string;
  sector: string;
  summary: string;
  portalUrl: string;
  portalLabel: string;
  checklist: MobileChecklistItem[];
}

export const MOBILE_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English', bcp47: 'en-IN' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'mr', label: 'Marathi', native: 'मराठी', bcp47: 'mr-IN' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', bcp47: 'bn-IN' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', bcp47: 'ta-IN' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી', bcp47: 'gu-IN' },
];

export const MOBILE_SCHEMES: MobileScheme[] = [
  {
    id: 'pm_kisan',
    name: 'PM-KISAN Samman Nidhi',
    shortName: 'PM-KISAN',
    level: 'central',
    stateLabel: 'Central Govt',
    sector: 'Agriculture',
    summary: 'Cultivable land record (7/12 / Khatauni) and Aadhaar-seeded bank status.',
    portalUrl: 'https://pmkisan.gov.in',
    portalLabel: 'pmkisan.gov.in',
    checklist: [
      {
        id: 'land',
        title: '7/12 Land Paper',
        detail: 'Name and cultivable area confirmed from sample extract.',
        status: 'ready',
      },
      {
        id: 'dbt',
        title: 'Bank Aadhaar Link',
        detail: 'Ask your bank branch if DBT seeding is active.',
        status: 'needs_confirmation',
      },
      {
        id: 'exclusion',
        title: 'Exclusion criteria check',
        detail: 'Verify household eligibility rules on official FAQ.',
        status: 'needs_confirmation',
      },
      {
        id: 'ekyc',
        title: 'Active Mobile for OTP',
        detail: 'Keep Aadhaar-linked mobile active for portal e-KYC.',
        status: 'missing',
      },
    ],
  },
  {
    id: 'ladki_bahin',
    name: 'Mukhyamantri Majhi Ladki Bahin',
    shortName: 'Ladki Bahin',
    level: 'state',
    stateLabel: 'Maharashtra',
    sector: 'Welfare',
    summary: 'Domicile or ration proof, income certificate, and personal DBT bank account.',
    portalUrl: 'https://ladakibahin.maharashtra.gov.in',
    portalLabel: 'ladakibahin.maharashtra.gov.in',
    checklist: [
      { id: 'domicile', title: 'Maharashtra Domicile / 15-yr Proof', detail: 'Domicile or 15-year ration/voter ID.', status: 'ready' },
      { id: 'income', title: 'Income Proof (≤ ₹2.5L)', detail: 'Income certificate or Yellow/Orange ration card.', status: 'needs_confirmation' },
      { id: 'dbt', title: 'Personal Bank DBT Link', detail: 'Confirm NPCI seeding with bank.', status: 'needs_confirmation' },
      { id: 'hamipatra', title: 'Signed Self-Declaration', detail: 'Download Hamipatra from official portal.', status: 'missing' },
    ],
  },
  {
    id: 'pm_jay',
    name: 'Ayushman Bharat (PM-JAY)',
    shortName: 'PM-JAY',
    level: 'central',
    stateLabel: 'Central Govt',
    sector: 'Health',
    summary: 'Up to ₹5 lakh family health coverage. Keep ration card or SECC ID ready.',
    portalUrl: 'https://beneficiary.nha.gov.in',
    portalLabel: 'beneficiary.nha.gov.in',
    checklist: [
      { id: 'ration', title: 'Family Ration Card', detail: 'Verify all household names match ID.', status: 'ready' },
      { id: 'secc', title: 'NHA Portal Listing Check', detail: 'Search family on beneficiary.nha.gov.in.', status: 'needs_confirmation' },
      { id: 'ekyc', title: 'e-KYC Readiness', detail: 'Active mobile or Ayushman Mitra biometric.', status: 'needs_confirmation' },
    ],
  },
  {
    id: 'gruha_lakshmi',
    name: 'Gruha Lakshmi Guarantee Scheme',
    shortName: 'Gruha Lakshmi',
    level: 'state',
    stateLabel: 'Karnataka',
    sector: 'Welfare',
    summary: 'BPL/APL ration card naming woman head of household and bank DBT check.',
    portalUrl: 'https://sevasindhugs.karnataka.gov.in',
    portalLabel: 'sevasindhugs.karnataka.gov.in',
    checklist: [
      { id: 'ration', title: 'Karnataka BPL/APL Ration Card', detail: 'Woman listed as head of household.', status: 'needs_confirmation' },
      { id: 'dbt', title: 'Bank DBT Seeding', detail: 'Confirm with bank branch.', status: 'needs_confirmation' },
    ],
  },
];
