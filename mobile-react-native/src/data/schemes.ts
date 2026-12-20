export type ReadinessStatus = 'ready' | 'needs_confirmation' | 'missing' | 'not_checked';
export type MobileSchemeSector =
  | 'All'
  | 'Agriculture'
  | 'Health'
  | 'Welfare'
  | 'Housing'
  | 'Education'
  | 'Employment';

export interface MobileIntakeOption {
  label: string;
  hint: string;
  effectStatus?: ReadinessStatus;
  effectNote?: string;
}

export interface MobileIntakeQuestion {
  id: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  why: string;
  linkedChecklistId?: string;
  options: MobileIntakeOption[];
}

export interface MobileChecklistItem {
  id: string;
  title: string;
  detail: string;
  description: string;
  status: ReadinessStatus;
  defaultStatus: ReadinessStatus;
  nextStepHint: string;
}

export interface MobileChecklistEvaluatedItem {
  id: string;
  title: string;
  status: ReadinessStatus;
  detail: string;
  nextStepHint: string;
  sourceUrl: string;
  sourceLabel: string;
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
  fileName: string;
  fileSize: string;
  pages: string;
  excerptTitle: string;
  excerptLines: string[];
  fields: MobileSampleField[];
}

export interface MobileUploadedDoc {
  fileName: string;
  fileSize: string;
  mimeType: string;
  pagesLabel: string;
  isSample: boolean;
  excerptTitle: string;
  excerptLines: string[];
  fields: MobileSampleField[];
  confirmed: boolean;
  extractedAtLabel: string;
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
  verifiedDate: string;
  rulesStatus?: 'ready' | 'check_official';
  questions: MobileIntakeQuestion[];
  checklist: MobileChecklistItem[];
  sampleDoc?: MobileSampleDoc;
}

export interface MobileLanguage {
  code: string;
  label: string;
  native: string;
  bcp47: string;
}

export const MOBILE_SECTORS: MobileSchemeSector[] = [
  'All',
  'Agriculture',
  'Health',
  'Welfare',
  'Housing',
  'Education',
  'Employment',
];

// All 28 States and 8 Union Territories of India (synced with web app)
export const MOBILE_INDIAN_STATES: Array<{ code: string; name: string }> = [
  { code: 'all', name: 'All 28 States & 8 Union Territories' },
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
  { code: 'an', name: 'Andaman & Nicobar Islands (UT)' },
  { code: 'ch', name: 'Chandigarh (UT)' },
  { code: 'dn', name: 'Dadra & Nagar Haveli and Daman & Diu (UT)' },
  { code: 'dl', name: 'Delhi (NCT)' },
  { code: 'jk', name: 'Jammu & Kashmir (UT)' },
  { code: 'la', name: 'Ladakh (UT)' },
  { code: 'ld', name: 'Lakshadweep (UT)' },
  { code: 'py', name: 'Puducherry (UT)' },
];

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
  if (s === 'not_checked') return 'not_checked';
  return 'needs_confirmation';
}

/**
 * Normalizes a scheme document returned by KaamSetu backend (`/api/data-provider/bundle`,
 * `/api/schemes`, `/api/vectors/search`) into a strongly-typed MobileScheme synced 1:1 with web.
 */
export function normalizeApiScheme(raw: Record<string, unknown>): MobileScheme | null {
  const id = String(raw.id || '').trim();
  const name = String(raw.name || '').trim();
  if (!id || !name) return null;

  const rawLevel = String(raw.level || 'central').toLowerCase();
  const level: 'central' | 'state' = rawLevel === 'state' ? 'state' : 'central';
  const shortName = String(raw.shortName || name).trim() || name;

  const rawChecklist = Array.isArray(raw.checklist) ? raw.checklist : [];
  const checklist: MobileChecklistItem[] = rawChecklist
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const status = normalizeStatus(item.status ?? item.defaultStatus);
      const desc = String(item.description || item.detail || item.nextStepHint || '').trim();
      const hint = String(
        item.nextStepHint || 'Verify original document details before applying on the official portal.'
      ).trim();
      return {
        id: String(item.id || `item_${idx}`),
        title: String(item.title || 'Required paper'),
        detail: desc,
        description: desc,
        status,
        defaultStatus: status,
        nextStepHint: hint,
      };
    });

  const normalizedChecklist: MobileChecklistItem[] =
    checklist.length > 0
      ? checklist
      : [
          {
            id: 'docs',
            title: String(raw.documentHint || 'Supporting identity & eligibility papers'),
            detail: 'Keep original documents ready before submitting on the official portal.',
            description: 'Keep original documents ready before submitting on the official portal.',
            status: 'needs_confirmation',
            defaultStatus: 'needs_confirmation',
            nextStepHint: 'Confirm eligibility and original papers on the official government portal.',
          },
        ];

  const rawQuestions = Array.isArray(raw.questions) ? raw.questions : [];
  const parsedQuestions: MobileIntakeQuestion[] = rawQuestions
    .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
    .map((q, idx) => {
      const rawOptions = Array.isArray(q.options) ? q.options : [];
      const options: MobileIntakeOption[] = rawOptions
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
        .map((o) => ({
          label: String(o.label || 'Yes').trim() || 'Yes',
          hint: String(o.hint || '').trim(),
          effectStatus: o.effectStatus ? normalizeStatus(o.effectStatus) : undefined,
          effectNote: o.effectNote ? String(o.effectNote).trim() : undefined,
        }));
      return {
        id: String(q.id || `q_${idx + 1}`),
        shortLabel: String(q.shortLabel || q.title || `Check ${idx + 1}`),
        title: String(q.title || `Confirm requirement for ${shortName}`),
        subtitle: String(q.subtitle || 'Select the option that best matches your current paperwork.'),
        why: String(q.why || 'Helps KaamSetu prepare an accurate document readiness checklist.'),
        linkedChecklistId: typeof q.linkedChecklistId === 'string' ? q.linkedChecklistId : undefined,
        options:
          options.length > 0
            ? options
            : [
                {
                  label: 'Yes, ready',
                  hint: 'Verified and available with matching details',
                  effectStatus: 'ready',
                },
                {
                  label: 'Need to confirm',
                  hint: 'Will verify before visiting CSC or portal',
                  effectStatus: 'needs_confirmation',
                },
              ],
      };
    });

  const questions: MobileIntakeQuestion[] =
    parsedQuestions.length > 0
      ? parsedQuestions
      : [
          {
            id: 'primary_docs',
            shortLabel: 'Primary papers',
            title: `Do you have the required documents for ${shortName}?`,
            subtitle: String(raw.documentHint || 'Keep original eligibility and identity proof ready.'),
            why: 'Helps build your readiness report before visiting the portal or CSC.',
            linkedChecklistId: normalizedChecklist[0]?.id,
            options: [
              {
                label: 'Yes, original papers ready',
                hint: 'Name and address match across documents',
                effectStatus: 'ready',
                effectNote: 'Primary scheme paperwork confirmed as ready by applicant.',
              },
              {
                label: 'Need to verify / obtain',
                hint: 'Some details or certificates still need checking',
                effectStatus: 'needs_confirmation',
                effectNote: 'Verify primary supporting papers before final portal submission.',
              },
              {
                label: 'Not available yet',
                hint: 'Will collect or apply at CSC / Tehsil office',
                effectStatus: 'missing',
                effectNote: 'Marked as missing; prioritize obtaining this before applying.',
              },
            ],
          },
        ];

  const rawSample =
    raw.sampleDoc && typeof raw.sampleDoc === 'object'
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
        fileName: String(rawSample.fileName || `${id}_sample.pdf`),
        fileSize: String(rawSample.fileSize || '400 KB'),
        pages: String(rawSample.pages || '1 page'),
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
    shortName,
    level,
    stateCode: String(raw.stateCode || (level === 'central' ? 'all' : 'in')).toLowerCase(),
    stateLabel: String(raw.stateLabel || (level === 'central' ? 'Central Govt' : 'State Govt')),
    sector: String(raw.sector || 'Welfare'),
    summary: String(raw.summary || ''),
    benefitLine: raw.benefitLine ? String(raw.benefitLine) : undefined,
    documentHint: raw.documentHint ? String(raw.documentHint) : undefined,
    portalUrl,
    portalLabel: String(raw.portalLabel || portalUrl.replace(/^https?:\/\//i, '')),
    verifiedDate: String(raw.verifiedDate || '2026'),
    rulesStatus: raw.rulesStatus === 'check_official' ? 'check_official' : 'ready',
    questions,
    checklist: normalizedChecklist,
    sampleDoc,
  };
}

/**
 * Deterministic checklist evaluator synced 1:1 with web `evaluateChecklist()` in `src/data/schemes.ts`.
 * Combines scheme rules, guided intake answers, and confirmed document extraction fields.
 */
export function evaluateMobileChecklist(
  scheme: MobileScheme,
  answers: Record<string, number>,
  doc: MobileUploadedDoc | null
): MobileChecklistEvaluatedItem[] {
  const checklist = Array.isArray(scheme.checklist) ? scheme.checklist : [];
  const questions = Array.isArray(scheme.questions) ? scheme.questions : [];

  return checklist.map((rule, idx) => {
    let status: ReadinessStatus = rule.defaultStatus ?? rule.status;
    let detail = rule.description || rule.detail;

    const matchingQ = questions.find((q) => q.linkedChecklistId === rule.id);
    if (matchingQ && answers[matchingQ.id] !== undefined) {
      const chosen = matchingQ.options[answers[matchingQ.id]];
      if (chosen?.effectStatus) {
        status = chosen.effectStatus;
      }
      if (chosen?.effectNote) {
        detail = chosen.effectNote;
      }
    }

    if (doc && doc.confirmed && doc.fields.length > 0 && idx === 0) {
      const summaryValues = doc.fields
        .slice(0, 2)
        .map((f) => f.value.trim())
        .filter(Boolean)
        .join(' · ');
      const hasUncertain = doc.fields.some((f) => f.needsCheck && f.confidence < 0.75);
      if (summaryValues) {
        status = hasUncertain ? 'needs_confirmation' : 'ready';
        detail = `Confirmed from ${doc.fileName}: ${summaryValues}.${
          hasUncertain ? ' Please double-check the flagged field.' : ''
        }`;
      }
    }

    return {
      id: rule.id,
      title: rule.title,
      status,
      detail,
      nextStepHint: rule.nextStepHint || 'Verify requirements on the official portal.',
      sourceUrl: scheme.portalUrl,
      sourceLabel: scheme.portalLabel,
    };
  });
}

// Local 256-dim zero-token TF-IDF offline vector search (synced with src/utils/schemeVectorDb.ts)
const LOCAL_DIMS = 256;

function fnv1a(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s_-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function embedLocalMobile(text: string): number[] {
  const vec = new Float64Array(LOCAL_DIMS);
  const words = tokenizeWords(text);
  const add = (feat: string, weight: number) => {
    const h = fnv1a(feat);
    const idx = h % LOCAL_DIMS;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    add(`w:${w}`, 1.8);
    if (i + 1 < words.length) add(`b:${w}_${words[i + 1]}`, 1.25);
    if (w.length >= 4 && w.length <= 16) {
      for (let c = 0; c <= w.length - 3; c++) add(`c:${w.slice(c, c + 3)}`, 0.25);
    }
  }
  let sq = 0;
  for (let i = 0; i < LOCAL_DIMS; i++) sq += vec[i] * vec[i];
  const norm = Math.sqrt(sq) || 1;
  const out = new Array<number>(LOCAL_DIMS);
  for (let i = 0; i < LOCAL_DIMS; i++) out[i] = vec[i] / norm;
  return out;
}

export function searchMobileSchemesByVector(
  query: string,
  schemes: MobileScheme[],
  topK = 15
): Array<{ scheme: MobileScheme; score: number }> {
  const clean = query.trim();
  if (!clean) return [];
  const qVec = embedLocalMobile(clean);
  const qLower = clean.toLowerCase();

  const scored = schemes.map((scheme) => {
    const docText = [
      scheme.name,
      scheme.shortName,
      scheme.stateLabel,
      scheme.stateCode,
      scheme.sector,
      scheme.benefitLine || '',
      scheme.documentHint || '',
      scheme.summary,
    ].join(' ');
    const dVec = embedLocalMobile(docText);
    let score = 0;
    for (let i = 0; i < LOCAL_DIMS; i++) score += qVec[i] * dVec[i];
    if (docText.toLowerCase().includes(qLower)) score += 0.35;
    return { scheme, score };
  });

  return scored
    .filter((item) => item.score > 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * Minimal offline fallback used ONLY when the KaamSetu backend
 * cannot be reached on first launch. Live Path A / pgvector / Firestore bundle replaces this array.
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
    verifiedDate: '17 Dec 2026',
    rulesStatus: 'ready',
    questions: [
      {
        id: 'q_land',
        shortLabel: '1. Land record',
        title: 'Do you have your cultivable land record (7/12, Khatauni, or Pahani)?',
        subtitle: 'Land must be recorded in the farmer family member name.',
        why: 'Helps confirm landholding record readiness before applying.',
        linkedChecklistId: 'land',
        options: [
          {
            label: 'Yes, latest land record ready',
            hint: 'Name matches Aadhaar and revenue portal',
            effectStatus: 'ready',
            effectNote: 'Cultivable land paper confirmed by applicant.',
          },
          {
            label: 'Have old copy / joint khata',
            hint: 'Need to check latest online mutation extract',
            effectStatus: 'needs_confirmation',
            effectNote: 'Verify latest online 7/12 / Khatauni mutation copy.',
          },
          {
            label: 'Not yet obtained',
            hint: 'Need extract from Talathi / Tehsil / CSC',
            effectStatus: 'missing',
            effectNote: 'Download or obtain certified land record before portal submission.',
          },
        ],
      },
      {
        id: 'q_dbt',
        shortLabel: '2. Bank DBT seeding',
        title: 'Is your bank account Aadhaar-seeded (NPCI DBT enabled)?',
        subtitle: 'PM-KISAN instalments are transferred via Aadhaar-based DBT.',
        why: 'Most failed instalments happen due to inactive NPCI DBT mapping.',
        linkedChecklistId: 'dbt',
        options: [
          {
            label: 'Yes, DBT active',
            hint: 'Confirmed via bank passbook or NPCI check',
            effectStatus: 'ready',
            effectNote: 'Bank Aadhaar DBT seeding confirmed active.',
          },
          {
            label: 'Not sure',
            hint: 'Will verify DBT seeding at bank or CSC',
            effectStatus: 'needs_confirmation',
            effectNote: 'Ask bank branch to verify NPCI DBT mapper status.',
          },
        ],
      },
      {
        id: 'q_ekyc',
        shortLabel: '3. Portal e-KYC',
        title: 'Is an active mobile number linked for OTP e-KYC?',
        subtitle: 'e-KYC is mandatory on pmkisan.gov.in or via CSC biometric.',
        why: 'Ensures smooth e-KYC verification at portal or Jan Seva Kendra.',
        linkedChecklistId: 'ekyc',
        options: [
          {
            label: 'Yes, mobile linked & active',
            hint: 'Receives OTP without issue',
            effectStatus: 'ready',
            effectNote: 'Active mobile available for PM-KISAN OTP e-KYC.',
          },
          {
            label: 'Need biometric CSC e-KYC',
            hint: 'Mobile not linked or inactive',
            effectStatus: 'needs_confirmation',
            effectNote: 'Visit nearest CSC for biometric e-KYC.',
          },
        ],
      },
    ],
    checklist: [
      {
        id: 'land',
        title: '7/12 / Khatauni Land Paper',
        detail: 'Name and cultivable area must match land revenue portal.',
        description: 'Name and cultivable area must match land revenue portal.',
        status: 'needs_confirmation',
        defaultStatus: 'needs_confirmation',
        nextStepHint: 'Download latest digital 7/12 or Khatauni extract or upload photo to verify.',
      },
      {
        id: 'dbt',
        title: 'Bank Aadhaar DBT Link',
        detail: 'Ask your bank branch if NPCI DBT seeding is active.',
        description: 'Ask your bank branch if NPCI DBT seeding is active.',
        status: 'needs_confirmation',
        defaultStatus: 'needs_confirmation',
        nextStepHint: 'Confirm NPCI Aadhaar mapper status at your bank branch.',
      },
      {
        id: 'exclusion',
        title: 'Exclusion criteria check',
        detail: 'Verify institutional landholder & income tax exclusion rules.',
        description: 'Verify institutional landholder & income tax exclusion rules.',
        status: 'needs_confirmation',
        defaultStatus: 'needs_confirmation',
        nextStepHint: 'Review official exclusion criteria on pmkisan.gov.in.',
      },
      {
        id: 'ekyc',
        title: 'Active Mobile / CSC e-KYC',
        detail: 'Keep Aadhaar-linked mobile active or visit CSC for biometric e-KYC.',
        description: 'Keep Aadhaar-linked mobile active or visit CSC for biometric e-KYC.',
        status: 'missing',
        defaultStatus: 'missing',
        nextStepHint: 'Complete e-KYC on pmkisan.gov.in or at nearest CSC.',
      },
    ],
    sampleDoc: {
      fileName: 'satbara_7_12_sample.pdf',
      fileSize: '420 KB',
      pages: '1 page',
      excerptTitle: 'PAGE 1 EXCERPT (SAMPLE)',
      excerptLines: [
        'Village Form VII-XII (Satbara Extract)',
        'District: Pune · Taluka: Shirur · Village: Shirur',
        'Occupant Name: Ramesh Tukaram Patil · Area: 1.42 Ha',
      ],
      fields: [
        {
          id: 'name',
          label: 'Applicant / Landholder name',
          value: 'Ramesh Tukaram Patil',
          confidence: 0.94,
          pageRef: 'Page 1',
          needsCheck: false,
        },
        {
          id: 'area',
          label: 'Cultivable area (Ha)',
          value: '1.42',
          confidence: 0.89,
          pageRef: 'Page 1',
          needsCheck: false,
        },
        {
          id: 'khata',
          label: 'Ownership / Khata type',
          value: 'Joint Khata (#214)',
          confidence: 0.68,
          pageRef: 'Page 1',
          needsCheck: true,
        },
      ],
    },
  },
];
