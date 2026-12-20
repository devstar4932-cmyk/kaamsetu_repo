export type MobilePlanId = 'free' | 'plus' | 'csc_partner';
export type MobileBillingCycle = 'monthly' | 'yearly';
export type MobileGatedFeature =
  | 'document_scan'
  | 'voice_query'
  | 'official_verify'
  | 'document_vault';

export interface MobileMonetizationConfig {
  plusPriceInr: number;
  plusYearlyInr: number;
  cscPriceInr: number;
  cscYearlyInr: number;
  freeDocScanLimit: number;
  freeVoiceQueryLimit: number;
  gateDocumentScan: boolean;
  gateLiveVoice: boolean;
  gateOfficialVerify: boolean;
  gatePrintExport: boolean;
  gateDocumentVault: boolean;
  source?: string;
}

export interface MobileSubscriptionState {
  planId: MobilePlanId;
  billingCycle: MobileBillingCycle;
  docScansUsed: number;
  voiceQueriesUsed: number;
  officialChecksUsed: number;
}

export interface MobileFeatureAccessDecision {
  allowed: boolean;
  reason?: string;
  remaining?: number | null;
}

export const DEFAULT_MOBILE_MONETIZATION_CONFIG: MobileMonetizationConfig = {
  plusPriceInr: 49,
  plusYearlyInr: 399,
  cscPriceInr: 299,
  cscYearlyInr: 2499,
  freeDocScanLimit: 1,
  freeVoiceQueryLimit: 5,
  gateDocumentScan: true,
  gateLiveVoice: true,
  gateOfficialVerify: true,
  gatePrintExport: true,
  gateDocumentVault: true,
  source: 'default',
};

export function createDefaultMobileSubscription(): MobileSubscriptionState {
  return {
    planId: 'free',
    billingCycle: 'monthly',
    docScansUsed: 0,
    voiceQueriesUsed: 0,
    officialChecksUsed: 0,
  };
}

export function normalizeMonetizationConfig(
  raw: Record<string, unknown> | null | undefined
): MobileMonetizationConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_MOBILE_MONETIZATION_CONFIG;
  }
  const num = (key: string, fallback: number): number => {
    const v = raw[key];
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : fallback;
  };
  const bool = (key: string, fallback: boolean): boolean => {
    const v = raw[key];
    return typeof v === 'boolean' ? v : fallback;
  };
  return {
    plusPriceInr: num('plusPriceInr', DEFAULT_MOBILE_MONETIZATION_CONFIG.plusPriceInr),
    plusYearlyInr: num('plusYearlyInr', DEFAULT_MOBILE_MONETIZATION_CONFIG.plusYearlyInr),
    cscPriceInr: num('cscPriceInr', DEFAULT_MOBILE_MONETIZATION_CONFIG.cscPriceInr),
    cscYearlyInr: num('cscYearlyInr', DEFAULT_MOBILE_MONETIZATION_CONFIG.cscYearlyInr),
    freeDocScanLimit: num('freeDocScanLimit', DEFAULT_MOBILE_MONETIZATION_CONFIG.freeDocScanLimit),
    freeVoiceQueryLimit: num('freeVoiceQueryLimit', DEFAULT_MOBILE_MONETIZATION_CONFIG.freeVoiceQueryLimit),
    gateDocumentScan: bool('gateDocumentScan', DEFAULT_MOBILE_MONETIZATION_CONFIG.gateDocumentScan),
    gateLiveVoice: bool('gateLiveVoice', DEFAULT_MOBILE_MONETIZATION_CONFIG.gateLiveVoice),
    gateOfficialVerify: bool('gateOfficialVerify', DEFAULT_MOBILE_MONETIZATION_CONFIG.gateOfficialVerify),
    gatePrintExport: bool('gatePrintExport', DEFAULT_MOBILE_MONETIZATION_CONFIG.gatePrintExport),
    gateDocumentVault: bool('gateDocumentVault', DEFAULT_MOBILE_MONETIZATION_CONFIG.gateDocumentVault),
    source: typeof raw.source === 'string' ? raw.source : 'default',
  };
}

export function getMobilePlanPriceInr(
  planId: MobilePlanId,
  cycle: MobileBillingCycle,
  config: MobileMonetizationConfig
): number {
  if (planId === 'free') return 0;
  if (planId === 'plus') {
    return cycle === 'yearly' ? config.plusYearlyInr : config.plusPriceInr;
  }
  return cycle === 'yearly' ? config.cscYearlyInr : config.cscPriceInr;
}

export function canUseMobileFeature(
  feature: MobileGatedFeature,
  sub: MobileSubscriptionState,
  config: MobileMonetizationConfig
): MobileFeatureAccessDecision {
  if (sub.planId === 'plus' || sub.planId === 'csc_partner') {
    return { allowed: true, remaining: null };
  }
  if (feature === 'document_scan') {
    if (!config.gateDocumentScan) return { allowed: true, remaining: null };
    const remaining = Math.max(0, config.freeDocScanLimit - sub.docScansUsed);
    if (remaining > 0) return { allowed: true, remaining };
    return {
      allowed: false,
      remaining: 0,
      reason: `Free plan includes ${config.freeDocScanLimit} document scan per month. Upgrade to KaamSetu Plus for unlimited scans.`,
    };
  }
  if (feature === 'voice_query') {
    const remaining = Math.max(0, config.freeVoiceQueryLimit - sub.voiceQueriesUsed);
    if (remaining > 0) return { allowed: true, remaining };
    return {
      allowed: false,
      remaining: 0,
      reason: `Free plan includes ${config.freeVoiceQueryLimit} voice questions per month. Upgrade to KaamSetu Plus for unlimited voice help.`,
    };
  }
  if (feature === 'document_vault') {
    if (!config.gateDocumentVault) return { allowed: true, remaining: null };
    return {
      allowed: false,
      remaining: 0,
      reason: 'Private Document Vault (save & reuse verified documents across schemes) is included in KaamSetu Plus & CSC Partner plans.',
    };
  }
  if (!config.gateOfficialVerify) return { allowed: true, remaining: null };
  return {
    allowed: false,
    remaining: 0,
    reason: 'Live .gov.in official rules verification is included in KaamSetu Plus & CSC Partner plans.',
  };
}
