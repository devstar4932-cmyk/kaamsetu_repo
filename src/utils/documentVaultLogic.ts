import type { ExtractedField, SchemeDefinition, UploadedDocumentState } from '../types';

export type DocCategory =
  | 'land_record'
  | 'income_cert'
  | 'ration_card'
  | 'domicile_caste'
  | 'bank_dbt'
  | 'identity_other';

export interface SavedDocumentRecord {
  id: string;
  ownerId: string;
  docLabel: string;
  docCategory: DocCategory;
  fileName: string;
  fileSize: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  schemeId: string;
  schemeName: string;
  excerptTitle: string;
  excerptLines: string[];
  fields: ExtractedField[];
  savedAtLabel?: string;
}

export const DOC_CATEGORIES: Array<{
  id: DocCategory;
  labelEn: string;
  labelHi: string;
}> = [
  { id: 'land_record', labelEn: 'Land Record (7/12 / Khatauni)', labelHi: 'भूमि रिकॉर्ड (7/12 / खतौनी)' },
  { id: 'income_cert', labelEn: 'Income Certificate', labelHi: 'आय प्रमाण पत्र' },
  { id: 'ration_card', labelEn: 'Ration Card', labelHi: 'राशन कार्ड' },
  { id: 'domicile_caste', labelEn: 'Domicile / Caste Certificate', labelHi: 'निवास / जाति प्रमाण पत्र' },
  { id: 'bank_dbt', labelEn: 'Bank DBT / Passbook', labelHi: 'बैंक DBT / पासबुक' },
  { id: 'identity_other', labelEn: 'Other Supporting Paper', labelHi: 'अन्य दस्तावेज़' },
];

const VALID_CATEGORIES = new Set<DocCategory>(DOC_CATEGORIES.map((c) => c.id));
const VALID_MIME = new Set<SavedDocumentRecord['mimeType']>([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

/**
 * Redacts Aadhaar (12 digits), long bank account numbers (11-18 digits), PAN, and OTP codes
 * before storing any document text in the subscriber's Document Vault.
 */
export function redactSensitiveValue(raw: string): string {
  return raw
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED-ID]')
    .replace(/\b\d{11,18}\b/g, '[REDACTED-ACC]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[REDACTED-PAN]')
    .replace(/\b(?:otp|one[\s-]?time[\s-]?password)\s*[:#-]?\s*\d{4,8}\b/gi, '[REDACTED-OTP]')
    .trim();
}

export function inferDocCategory(fileName: string, excerptTitle: string): DocCategory {
  const hay = `${fileName} ${excerptTitle}`.toLowerCase();
  if (/7[_/\s-]?12|khatauni|khasra|land|patta|rtc|ror|bhulekh/.test(hay)) return 'land_record';
  if (/income|aay|salary|ews/.test(hay)) return 'income_cert';
  if (/ration|bpl|apl|nfsa|family/.test(hay)) return 'ration_card';
  if (/domicile|caste|sc|st|obc|niwas|jati|birth/.test(hay)) return 'domicile_caste';
  if (/bank|passbook|dbt|ifsc|mandate/.test(hay)) return 'bank_dbt';
  return 'identity_other';
}

export function normalizeVaultDocId(raw?: string): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (cleaned.length >= 2) return cleaned;
  return `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function buildSavedDocumentPayload(params: {
  docId?: string;
  ownerId: string;
  docLabel: string;
  docCategory?: DocCategory;
  uploadedDoc: UploadedDocumentState;
  scheme: Pick<SchemeDefinition, 'id' | 'name'>;
}): Omit<SavedDocumentRecord, 'savedAtLabel'> {
  const id = normalizeVaultDocId(params.docId);
  const safeCategory: DocCategory =
    params.docCategory && VALID_CATEGORIES.has(params.docCategory)
      ? params.docCategory
      : inferDocCategory(params.uploadedDoc.fileName, params.uploadedDoc.excerptTitle);

  const safeMime: SavedDocumentRecord['mimeType'] = VALID_MIME.has(
    params.uploadedDoc.mimeType as SavedDocumentRecord['mimeType']
  )
    ? (params.uploadedDoc.mimeType as SavedDocumentRecord['mimeType'])
    : 'application/pdf';

  const safeLabel =
    redactSensitiveValue(params.docLabel || params.uploadedDoc.fileName || 'Saved Document').slice(
      0,
      120
    ) || 'Saved Document';

  const safeSchemeId = (params.scheme.id || 'general')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .slice(0, 64) || 'general';

  const safeExcerptLines = (params.uploadedDoc.excerptLines || [])
    .slice(0, 10)
    .map((line) => redactSensitiveValue(String(line)).slice(0, 220))
    .filter((line) => line.length > 0);

  const rawFields = (params.uploadedDoc.fields || []).slice(0, 15);
  const safeFields: ExtractedField[] =
    rawFields.length > 0
      ? rawFields.map((f, idx) => ({
          id:
            String(f.id || `field_${idx + 1}`)
              .replace(/[^a-zA-Z0-9_-]+/g, '_')
              .slice(0, 48) || `field_${idx + 1}`,
          label: redactSensitiveValue(String(f.label || `Field ${idx + 1}`)).slice(0, 80),
          value: redactSensitiveValue(String(f.value || '')).slice(0, 200),
          confidence:
            typeof f.confidence === 'number' && Number.isFinite(f.confidence)
              ? Math.max(0, Math.min(1, Math.round(f.confidence * 100) / 100))
              : 0.9,
          pageRef: String(f.pageRef || 'Page 1').slice(0, 32),
          needsCheck: Boolean(f.needsCheck),
          ...(f.helperNote ? { helperNote: redactSensitiveValue(String(f.helperNote)).slice(0, 200) } : {}),
        }))
      : [
          {
            id: 'document_status',
            label: 'Document',
            value: safeLabel,
            confidence: 0.95,
            pageRef: 'Page 1',
            needsCheck: false,
          },
        ];

  return {
    id,
    ownerId: params.ownerId.slice(0, 128),
    docLabel: safeLabel.length >= 2 ? safeLabel : 'Saved Document',
    docCategory: safeCategory,
    fileName: String(params.uploadedDoc.fileName || 'document.pdf').slice(0, 160),
    fileSize: String(params.uploadedDoc.fileSize || '120 KB').slice(0, 40),
    mimeType: safeMime,
    schemeId: safeSchemeId,
    schemeName: String(params.scheme.name || safeSchemeId).slice(0, 160),
    excerptTitle:
      redactSensitiveValue(String(params.uploadedDoc.excerptTitle || 'SAVED VAULT EXTRACT')).slice(
        0,
        160
      ) || 'SAVED VAULT EXTRACT',
    excerptLines: safeExcerptLines,
    fields: safeFields,
  };
}

export function hydrateUploadedDocFromVault(saved: SavedDocumentRecord): UploadedDocumentState {
  return {
    fileName: saved.fileName,
    fileSize: saved.fileSize,
    mimeType: saved.mimeType,
    pagesLabel: saved.mimeType === 'application/pdf' ? 'Saved PDF' : 'Saved image',
    isSample: false,
    excerptTitle: saved.excerptTitle,
    excerptLines: [...saved.excerptLines],
    fields: saved.fields.map((f) => ({ ...f, needsCheck: false })),
    confirmed: true,
    extractedAtLabel: saved.savedAtLabel
      ? `Loaded from Vault (${saved.savedAtLabel})`
      : 'Loaded from Vault',
  };
}

export function getDocCategoryLabel(category: DocCategory, language: string): string {
  const found = DOC_CATEGORIES.find((c) => c.id === category);
  if (!found) return language === 'hi' ? 'अन्य दस्तावेज़' : 'Other Supporting Paper';
  return language === 'hi' ? found.labelHi : found.labelEn;
}
