export type SchemeSector =
  | 'Agriculture'
  | 'Health'
  | 'Welfare'
  | 'Housing'
  | 'Education'
  | 'Employment';

export interface SchemeDefinition {
  id: string;
  name: string;
  shortName: string;
  level: 'central' | 'state';
  stateCode: string;
  stateLabel: string;
  sector: SchemeSector;
  summary: string;
  portalUrl: string;
  portalLabel: string;
  verifiedDate: string;
  rulesStatus: 'ready' | 'check_official';
  isPublished?: boolean;
  benefitLine: string;
  documentHint: string;
  questions: Array<Record<string, unknown>>;
  checklist: Array<{
    id: string;
    title: string;
    description: string;
    defaultStatus: string;
    nextStepHint: string;
  }>;
  sampleDoc: {
    fileName: string;
    fileSize: string;
    pages: string;
    excerptTitle: string;
    excerptLines: string[];
    fields: Array<Record<string, unknown>>;
  };
}

export interface GroundedSource {
  url: string;
  title?: string;
}

export const INDIAN_STATES: Array<{ code: string; name: string }> = [
  { code: 'all', name: 'All India / Central' },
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
  { code: 'dl', name: 'Delhi (NCT)' },
  { code: 'jk', name: 'Jammu & Kashmir' },
  { code: 'la', name: 'Ladakh' },
  { code: 'py', name: 'Puducherry' },
  { code: 'ch', name: 'Chandigarh' },
  { code: 'an', name: 'Andaman & Nicobar' },
  { code: 'dn', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: 'ld', name: 'Lakshadweep' },
];
