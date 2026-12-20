export type AppView =
  | 'home'
  | 'directory'
  | 'intake'
  | 'document'
  | 'report'
  | 'voice'
  | 'workspace'
  | 'pricing'
  | 'profile';

export type GovLevel = 'all' | 'central' | 'state';

export type SchemeSector =
  | 'All'
  | 'Agriculture'
  | 'Health'
  | 'Welfare'
  | 'Housing'
  | 'Education'
  | 'Employment';

export type ReadinessStatus =
  | 'ready'
  | 'needs_confirmation'
  | 'missing'
  | 'not_checked';

export interface IntakeOption {
  label: string;
  hint: string;
  effectStatus?: ReadinessStatus;
  effectNote?: string;
}

export interface IntakeQuestion {
  id: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  why: string;
  linkedChecklistId?: string;
  options: IntakeOption[];
}

export interface ChecklistRuleItem {
  id: string;
  title: string;
  description: string;
  defaultStatus: ReadinessStatus;
  nextStepHint: string;
}

export interface SchemeDefinition {
  id: string;
  name: string;
  shortName: string;
  level: 'central' | 'state';
  stateCode: string; // 'all' for central
  stateLabel: string;
  sector: Exclude<SchemeSector, 'All'>;
  summary: string;
  portalUrl: string;
  portalLabel: string;
  verifiedDate: string;
  rulesStatus: 'ready' | 'check_official';
  benefitLine: string;
  documentHint: string;
  questions: IntakeQuestion[];
  checklist: ChecklistRuleItem[];
  sampleDoc: {
    fileName: string;
    fileSize: string;
    pages: string;
    excerptTitle: string;
    excerptLines: string[];
    fields: ExtractedField[];
  };
}

export interface ExtractedField {
  id: string;
  label: string;
  value: string;
  confidence: number; // 0 to 1
  pageRef: string;
  evidence?: string;
  needsCheck?: boolean;
  helperNote?: string;
  placeholder?: string;
}

export interface UploadedDocumentState {
  fileName: string;
  fileSize: string;
  mimeType: string;
  pagesLabel: string;
  previewUrl?: string; // transient blob/data URL, never stored permanently
  isSample: boolean;
  excerptTitle: string;
  excerptLines: string[];
  fields: ExtractedField[];
  confirmed: boolean;
  extractedAtLabel: string;
}

export interface ChecklistEvaluatedItem {
  id: string;
  title: string;
  status: ReadinessStatus;
  detail: string;
  nextStepHint: string;
  sourceUrl: string;
  sourceLabel: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  privacyWarning?: string;
  suggestedActions?: { label: string; target: AppView }[];
}

export interface VoiceTurn {
  id: string;
  question: string;
  answer: string;
  languageCode: string;
  schemeId: string;
  privacyWarning?: string;
  timestamp: string;
}

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  bcp47: string;
}

export interface GroundedSource {
  url: string;
  title?: string;
}
