export type ReadinessStatus = 'ready' | 'needs_confirmation' | 'missing';

export interface MobileChecklistItem {
  id: string;
  title: string;
  detail: string;
  status: ReadinessStatus;
}

export interface MobileSampleField {
  id: string;
  label: string;
  value: string;
  confidence: number;
  pageRef: string;
  needsCheck: boolean;
  helperNote?: string;
}

export interface MobileSampleDoc {
  excerptTitle: string;
  excerptLines: string[];
  fields: MobileSampleField[];
}

export interface MobileScheme {
  id: string;
  name: string;
  shortName: string;
  level: 'central' | 'state';
  stateCode: string;
  stateLabel: string;
  sector: string;
  summary: string;
  benefitLine?: string;
  documentHint?: string;
  portalUrl: string;
  portalLabel: string;
  checklist: MobileChecklistItem[];
  sampleDoc?: MobileSampleDoc;
}

export interface MobileLanguage {
  code: string;
  label: string;
  native: string;
  bcp47: string;
}

export const MOBILE_LANGUAGES: MobileLanguage[] = [
  { code: 'en', label: 'English', native: 'English', bcp47: 'en-IN' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'mr', label: 'Marathi', native: 'मराठी', bcp47: 'mr-IN' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', bcp47: 'bn-IN' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', bcp47: 'ta-IN' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી', bcp47: 'gu-IN' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം', bcp47: 'ml-IN' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', bcp47: 'pa-IN' },
  { code: 'or', label: 'Odia', native: 'ଓଡ଼ିଆ', bcp47: 'or-IN' },
  { code: 'as', label: 'Assamese', native: 'অসমীয়া', bcp47: 'as-IN' },
  { code: 'ur', label: 'Urdu', native: 'اردو', bcp47: 'ur-IN' },
  { code: 'ne', label: 'Nepali', native: 'नेपाली', bcp47: 'ne-NP' },
  { code: 'sa', label: 'Sanskrit', native: 'संस्कृतम्', bcp47: 'sa-IN' },
  { code: 'mai', label: 'Maithili', native: 'मैथिली', bcp47: 'hi-IN' },
  { code: 'kok', label: 'Konkani', native: 'कोंकणी', bcp47: 'kok-IN' },
  { code: 'doi', label: 'Dogri', native: 'डोगरी', bcp47: 'hi-IN' },
  { code: 'mni', label: 'Manipuri', native: 'মৈতৈলোন্', bcp47: 'bn-IN' },
  { code: 'brx', label: 'Bodo', native: 'बड़ो', bcp47: 'hi-IN' },
  { code: 'sat', label: 'Santali', native: 'ᱥᱟᱱᱛᱟᱲᱤ', bcp47: 'hi-IN' },
  { code: 'ks', label: 'Kashmiri', native: 'कश्मीरी', bcp47: 'ur-IN' },
  { code: 'sd', label: 'Sindhi', native: 'सिंधी', bcp47: 'sd-IN' },
];

export function detectMobileSensitiveNumbers(text: string): string | null {
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text)) {
    return 'Aadhaar-like 12-digit numbers should not be typed or spoken. Please mask or remove it before continuing.';
  }
  if (/\b[A-Z]{5}\d{4}[A-Z]\b/i.test(text)) {
    return 'PAN-like IDs do not need to be shared here. Remove the ID and continue.';
  }
  if (/\b\d{11,18}\b/.test(text)) {
    return 'Bank account-like numbers should not be shared with the assistant.';
  }
  return null;
}

export function redactMobilePii(text: string): string {
  return text
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED-ID]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '[REDACTED-PAN]')
    .replace(/\b\d{11,18}\b/g, '[REDACTED-ACCT]');
}

export function isSafeHttpUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\/[^\s]+$/i.test(trimmed);
}

function normalizeStatus(raw: unknown): ReadinessStatus {
  const s = String(raw || '').toLowerCase();
  if (s === 'ready') return 'ready';
  if (s === 'missing') return 'missing';
  return 'needs_confirmation';
}

/**
 * Normalizes a scheme document returned by Spring Boot (`GET /api/schemes` or
 * `GET /api/vectors/search`, backed by Cloud Firestore) into a strongly-typed MobileScheme.
 */
export function normalizeApiScheme(raw: Record<string, unknown>): MobileScheme | null {
  const id = String(raw.id || '').trim();
  const name = String(raw.name || '').trim();
  if (!id || !name) return null;

  const rawLevel = String(raw.level || 'central').toLowerCase();
  const level: 'central' | 'state' = rawLevel === 'state' ? 'state' : 'central';

  const rawChecklist = Array.isArray(raw.checklist) ? raw.checklist : [];
  const checklist: MobileChecklistItem[] = rawChecklist
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: String(item.id || `item_${idx}`),
      title: String(item.title || 'Required paper'),
      detail: String(item.detail || item.description || item.nextStepHint || ''),
      status: normalizeStatus(item.status ?? item.defaultStatus),
    }));

  const rawSample = raw.sampleDoc && typeof raw.sampleDoc === 'object'
    ? (raw.sampleDoc as Record<string, unknown>)
    : null;
  let sampleDoc: MobileSampleDoc | undefined;
  if (rawSample) {
    const excerptLines = Array.isArray(rawSample.excerptLines)
      ? rawSample.excerptLines.map((line) => String(line))
      : [];
    const rawFields = Array.isArray(rawSample.fields) ? rawSample.fields : [];
    const fields: MobileSampleField[] = rawFields
      .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
      .map((f, idx) => {
        const confidence = typeof f.confidence === 'number' ? f.confidence : 0.85;
        return {
          id: String(f.id || `field_${idx}`),
          label: String(f.label || 'Detail'),
          value: String(f.value || ''),
          confidence,
          pageRef: String(f.pageRef || 'Page 1'),
          needsCheck: typeof f.needsCheck === 'boolean' ? f.needsCheck : confidence < 0.78,
          helperNote: f.helperNote ? String(f.helperNote) : undefined,
        };
      });
    if (excerptLines.length > 0 || fields.length > 0) {
      sampleDoc = {
        excerptTitle: String(rawSample.excerptTitle || 'SAMPLE EXTRACT'),
        excerptLines,
        fields,
      };
    }
  }

  const rawPortal = String(raw.portalUrl || 'https://www.india.gov.in').trim();
  const portalUrl = isSafeHttpUrl(rawPortal) ? rawPortal : 'https://www.india.gov.in';

  return {
    id,
    name,
    shortName: String(raw.shortName || name).trim(),
    level,
    stateCode: String(raw.stateCode || (level === 'central' ? 'all' : 'in')).toLowerCase(),
    stateLabel: String(raw.stateLabel || (level === 'central' ? 'Central Govt' : 'State Govt')),
    sector: String(raw.sector || 'Welfare'),
    summary: String(raw.summary || ''),
    benefitLine: raw.benefitLine ? String(raw.benefitLine) : undefined,
    documentHint: raw.documentHint ? String(raw.documentHint) : undefined,
    portalUrl,
    portalLabel: String(raw.portalLabel || portalUrl.replace(/^https?:\/\//i, '')),
    checklist:
      checklist.length > 0
        ? checklist
        : [
            {
              id: 'docs',
              title: String(raw.documentHint || 'Supporting identity & eligibility papers'),
              detail: 'Keep original documents ready before submitting on the official portal.',
              status: 'needs_confirmation',
            },
          ],
    sampleDoc,
  };
}

/**
 * Minimal offline fallback used ONLY when the Spring Boot + Firestore backend
 * cannot be reached on first launch. Live schemes always replace this array.
 */
export const FALLBACK_OFFLINE_SCHEMES: MobileScheme[] = [
  {
    id: 'pm_kisan',
    name: 'PM-KISAN Samman Nidhi',
    shortName: 'PM-KISAN',
    level: 'central',
    stateCode: 'all',
    stateLabel: 'Central Govt',
    sector: 'Agriculture',
    summary: 'Cultivable land record (7/12 / Khatauni) and Aadhaar-seeded bank status.',
    benefitLine: '₹6,000 / year in three instalments for eligible farmer families',
    documentHint: '7/12 extract (Satbara), Khatauni, or RTC Pahani land record',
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
    sampleDoc: {
      excerptTitle: 'PAGE 1 EXCERPT',
      excerptLines: [
        'Village Form VII-XII (Satbara Extract)',
        'District: Pune · Taluka: Shirur · Village: Shirur',
        'Occupant Name: Ramesh Tukaram Patil · Area: 1.42 Ha',
      ],
      fields: [
        { id: 'name', label: 'Applicant / Landholder name', value: 'Ramesh Tukaram Patil', confidence: 0.94, pageRef: 'Page 1', needsCheck: false },
        { id: 'area', label: 'Cultivable area (Ha)', value: '1.42', confidence: 0.89, pageRef: 'Page 1', needsCheck: false },
        { id: 'khata', label: 'Ownership / Khata type', value: 'Joint Khata (#214)', confidence: 0.68, pageRef: 'Page 1', needsCheck: true },
      ],
    },
  },
];
