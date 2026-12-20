export type MobilePlanId = 'free' | 'plus' | 'csc_partner';
export type MobileBillingCycle = 'monthly' | 'yearly';
export type MobilePaymentMode = 'free' | 'razorpay' | 'test_upi' | 'test_card' | 'admin_grant';

export type MobileGatedFeature =
  | 'document_scan'
  | 'live_voice'
  | 'voice_query'
  | 'official_verify'
  | 'print_export'
  | 'document_vault'
  | 'scheme_discovery'
  | 'email_readiness_report'
  | 'multi_citizen_desk'
  | (string & {});

export interface MobilePlanServiceDefinition {
  key: string;
  name: string;
  description: string;
  plans: MobilePlanId[];
  builtIn?: boolean;
}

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
  planServices?: MobilePlanServiceDefinition[];
  source?: string;
}

export interface MobileSubscriptionState {
  planId: MobilePlanId;
  billingCycle: MobileBillingCycle;
  status?: 'active' | 'cancelled';
  amountInr?: number;
  paymentMode?: MobilePaymentMode;
  lastTxId?: string;
  docScansUsed: number;
  voiceQueriesUsed: number;
  officialChecksUsed: number;
  usageMonth?: string;
}

export interface MobileFeatureAccessDecision {
  allowed: boolean;
  reason?: string;
  requiredPlan?: 'plus' | 'csc_partner';
  remaining?: number | null;
}

export const DEFAULT_MOBILE_PLAN_SERVICES: MobilePlanServiceDefinition[] = [
  {
    key: 'document_scan',
    name: 'Unlimited AI Document Scan (Zero-PII)',
    description: 'Scan land records, income/caste certificates, and PDFs without monthly limits.',
    plans: ['plus', 'csc_partner'],
    builtIn: true,
  },
  {
    key: 'voice_query',
    name: 'Unlimited Voice & Chat AI Queries',
    description: 'Ask follow-up questions about scheme rules in 23 Indian languages beyond free quota.',
    plans: ['plus', 'csc_partner'],
    builtIn: true,
  },
  {
    key: 'live_voice',
    name: 'Real-Time Hands-Free Live Voice Assistant',
    description: 'Interactive two-way streaming speech conversation in regional Indian languages.',
    plans: ['plus', 'csc_partner'],
    builtIn: true,
  },
  {
    key: 'official_verify',
    name: 'Live .gov.in Official Rules Verification',
    description: 'Ground eligibility rules directly against official government portals.',
    plans: ['plus', 'csc_partner'],
    builtIn: true,
  },
  {
    key: 'print_export',
    name: 'Printable / Exportable CSC Readiness Packet',
    description: 'Print or share formatted paperwork checklists for Jan Seva Kendra counters.',
    plans: ['plus', 'csc_partner'],
    builtIn: true,
  },
  {
    key: 'document_vault',
    name: 'Private Document Vault (Save & Reuse Papers)',
    description: 'Securely store extracted document fields (Zero-PII) for future applications.',
    plans: ['plus', 'csc_partner'],
    builtIn: true,
  },
  {
    key: 'scheme_discovery',
    name: 'Live AI Missing-Scheme Search & Sync',
    description: 'Search central or state schemes missing from catalog via Gemini + Google Search.',
    plans: ['free', 'plus', 'csc_partner'],
    builtIn: true,
  },
  {
    key: 'email_readiness_report',
    name: 'Email Readiness Summary Receipts',
    description: 'Send zero-PII checklist summaries and receipts via the async email microservice.',
    plans: ['plus', 'csc_partner'],
    builtIn: true,
  },
  {
    key: 'multi_citizen_desk',
    name: 'CSC / Jan Seva Multi-Citizen Operator Desk',
    description: 'Commercial desk license for village-level operators assisting walk-in applicants.',
    plans: ['csc_partner'],
    builtIn: true,
  },
];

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
  planServices: DEFAULT_MOBILE_PLAN_SERVICES.map((s) => ({ ...s, plans: [...s.plans] })),
  source: 'default',
};

const VALID_PLAN_IDS: ReadonlySet<string> = new Set(['free', 'plus', 'csc_partner']);

export function sanitizeMobileServiceKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export function normalizeMobilePlanServices(
  rawServices: unknown,
  legacyGates?: Partial<
    Pick<
      MobileMonetizationConfig,
      'gateDocumentScan' | 'gateLiveVoice' | 'gateOfficialVerify' | 'gatePrintExport' | 'gateDocumentVault'
    >
  >
): MobilePlanServiceDefinition[] {
  const byKey = new Map<string, MobilePlanServiceDefinition>();

  for (const def of DEFAULT_MOBILE_PLAN_SERVICES) {
    let plans: MobilePlanId[] = [...def.plans];
    if (legacyGates && !Array.isArray(rawServices)) {
      const legacyGate =
        def.key === 'document_scan'
          ? legacyGates.gateDocumentScan
          : def.key === 'live_voice'
          ? legacyGates.gateLiveVoice
          : def.key === 'official_verify'
          ? legacyGates.gateOfficialVerify
          : def.key === 'print_export'
          ? legacyGates.gatePrintExport
          : def.key === 'document_vault'
          ? legacyGates.gateDocumentVault
          : undefined;
      if (legacyGate === false && !plans.includes('free')) {
        plans = ['free', ...plans];
      } else if (legacyGate === true) {
        plans = plans.filter((p) => p !== 'free');
      }
    }
    byKey.set(def.key, {
      key: def.key,
      name: def.name,
      description: def.description,
      plans,
      builtIn: true,
    });
  }

  if (Array.isArray(rawServices)) {
    for (const item of rawServices) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const key = sanitizeMobileServiceKey(String(obj.key || ''));
      if (!key) continue;
      const existing = byKey.get(key);
      const rawPlans = Array.isArray(obj.plans) ? obj.plans : [];
      const cleanedPlans = Array.from(
        new Set(
          rawPlans.filter((p): p is MobilePlanId => typeof p === 'string' && VALID_PLAN_IDS.has(p))
        )
      );
      if (existing) {
        byKey.set(key, {
          ...existing,
          name:
            typeof obj.name === 'string' && obj.name.trim().length >= 2
              ? obj.name.trim().slice(0, 80)
              : existing.name,
          description:
            typeof obj.description === 'string' && obj.description.trim().length >= 2
              ? obj.description.trim().slice(0, 180)
              : existing.description,
          plans: cleanedPlans,
          builtIn: true,
        });
      } else if (byKey.size < 30) {
        const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
        if (name.length < 2) continue;
        const description =
          typeof obj.description === 'string' ? obj.description.trim().slice(0, 180) : '';
        byKey.set(key, {
          key,
          name,
          description: description || 'Admin-configured plan service.',
          plans: cleanedPlans,
          builtIn: false,
        });
      }
    }
  }

  if (legacyGates && Array.isArray(rawServices)) {
    const syncLegacyFlag = (serviceKey: string, gated?: boolean) => {
      if (typeof gated !== 'boolean') return;
      const svc = byKey.get(serviceKey);
      if (!svc) return;
      const hasFree = svc.plans.includes('free');
      if (!gated && !hasFree) {
        byKey.set(serviceKey, { ...svc, plans: ['free', ...svc.plans] });
      }
    };
    syncLegacyFlag('document_scan', legacyGates.gateDocumentScan);
    syncLegacyFlag('live_voice', legacyGates.gateLiveVoice);
    syncLegacyFlag('official_verify', legacyGates.gateOfficialVerify);
    syncLegacyFlag('print_export', legacyGates.gatePrintExport);
    syncLegacyFlag('document_vault', legacyGates.gateDocumentVault);
  }

  return Array.from(byKey.values()).slice(0, 30);
}

export function resolveMobilePlanServices(
  config: MobileMonetizationConfig
): MobilePlanServiceDefinition[] {
  const hasExplicitMatrix = Array.isArray(config.planServices) && config.planServices.length > 0;
  if (!hasExplicitMatrix) {
    return normalizeMobilePlanServices(undefined, config);
  }
  const defaultMatrix = DEFAULT_MOBILE_MONETIZATION_CONFIG.planServices!;
  if (config.planServices === defaultMatrix) {
    return normalizeMobilePlanServices(undefined, config);
  }
  return normalizeMobilePlanServices(config.planServices);
}

export function getMobileServicesForPlan(
  planId: MobilePlanId,
  config: MobileMonetizationConfig
): MobilePlanServiceDefinition[] {
  return resolveMobilePlanServices(config).filter((svc) => svc.plans.includes(planId));
}

export function getCurrentMobileUsageMonth(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function createDefaultMobileSubscription(now: Date = new Date()): MobileSubscriptionState {
  return {
    planId: 'free',
    billingCycle: 'monthly',
    status: 'active',
    amountInr: 0,
    paymentMode: 'free',
    docScansUsed: 0,
    voiceQueriesUsed: 0,
    officialChecksUsed: 0,
    usageMonth: getCurrentMobileUsageMonth(now),
  };
}

export function normalizeMobileSubscriptionForMonth(
  sub: MobileSubscriptionState,
  now: Date = new Date()
): MobileSubscriptionState {
  const currentMonth = getCurrentMobileUsageMonth(now);
  if (sub.usageMonth === currentMonth) return sub;
  return {
    ...sub,
    docScansUsed: 0,
    voiceQueriesUsed: 0,
    officialChecksUsed: 0,
    usageMonth: currentMonth,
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
  const legacyGates = {
    gateDocumentScan: bool('gateDocumentScan', DEFAULT_MOBILE_MONETIZATION_CONFIG.gateDocumentScan),
    gateLiveVoice: bool('gateLiveVoice', DEFAULT_MOBILE_MONETIZATION_CONFIG.gateLiveVoice),
    gateOfficialVerify: bool('gateOfficialVerify', DEFAULT_MOBILE_MONETIZATION_CONFIG.gateOfficialVerify),
    gatePrintExport: bool('gatePrintExport', DEFAULT_MOBILE_MONETIZATION_CONFIG.gatePrintExport),
    gateDocumentVault: bool('gateDocumentVault', DEFAULT_MOBILE_MONETIZATION_CONFIG.gateDocumentVault),
  };
  const planServices = normalizeMobilePlanServices(raw.planServices, legacyGates);

  const isGated = (key: string, fallback: boolean): boolean => {
    const svc = planServices.find((s) => s.key === key);
    return svc ? !svc.plans.includes('free') : fallback;
  };

  return {
    plusPriceInr: num('plusPriceInr', DEFAULT_MOBILE_MONETIZATION_CONFIG.plusPriceInr),
    plusYearlyInr: num('plusYearlyInr', DEFAULT_MOBILE_MONETIZATION_CONFIG.plusYearlyInr),
    cscPriceInr: num('cscPriceInr', DEFAULT_MOBILE_MONETIZATION_CONFIG.cscPriceInr),
    cscYearlyInr: num('cscYearlyInr', DEFAULT_MOBILE_MONETIZATION_CONFIG.cscYearlyInr),
    freeDocScanLimit: num('freeDocScanLimit', DEFAULT_MOBILE_MONETIZATION_CONFIG.freeDocScanLimit),
    freeVoiceQueryLimit: num('freeVoiceQueryLimit', DEFAULT_MOBILE_MONETIZATION_CONFIG.freeVoiceQueryLimit),
    gateDocumentScan: isGated('document_scan', legacyGates.gateDocumentScan),
    gateLiveVoice: isGated('live_voice', legacyGates.gateLiveVoice),
    gateOfficialVerify: isGated('official_verify', legacyGates.gateOfficialVerify),
    gatePrintExport: isGated('print_export', legacyGates.gatePrintExport),
    gateDocumentVault: isGated('document_vault', legacyGates.gateDocumentVault),
    planServices,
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

function getMinimumRequiredPlan(plans: MobilePlanId[]): 'plus' | 'csc_partner' | undefined {
  if (plans.includes('plus')) return 'plus';
  if (plans.includes('csc_partner')) return 'csc_partner';
  return undefined;
}

function formatPlanName(plan?: 'plus' | 'csc_partner'): string {
  return plan === 'csc_partner' ? 'CSC / Jan Seva Partner' : 'KaamSetu Plus';
}

export function canUseMobileFeature(
  feature: MobileGatedFeature,
  sub: MobileSubscriptionState,
  config: MobileMonetizationConfig
): MobileFeatureAccessDecision {
  const normalizedSub = sub.usageMonth ? normalizeMobileSubscriptionForMonth(sub) : sub;
  const effectivePlan: MobilePlanId =
    normalizedSub.status === 'cancelled' ? 'free' : normalizedSub.planId;

  const services = resolveMobilePlanServices(config);
  const rule = services.find((s) => s.key === feature);

  if (!rule) {
    return {
      allowed: false,
      remaining: 0,
      reason: 'This service is not enabled on your current plan.',
    };
  }

  if (rule.plans.length === 0) {
    return {
      allowed: false,
      remaining: 0,
      reason: `${rule.name} is currently disabled by the application administrator.`,
    };
  }

  if (rule.plans.includes(effectivePlan)) {
    return { allowed: true, remaining: null };
  }

  if (effectivePlan === 'free') {
    if (feature === 'document_scan') {
      const remaining = Math.max(0, config.freeDocScanLimit - normalizedSub.docScansUsed);
      if (remaining > 0) return { allowed: true, remaining };
      const nextPlan = getMinimumRequiredPlan(rule.plans) || 'plus';
      return {
        allowed: false,
        requiredPlan: nextPlan,
        remaining: 0,
        reason: `Free plan includes ${config.freeDocScanLimit} document scan per month. Upgrade to ${formatPlanName(nextPlan)} for unlimited scans.`,
      };
    }
    if (feature === 'voice_query') {
      const remaining = Math.max(0, config.freeVoiceQueryLimit - normalizedSub.voiceQueriesUsed);
      if (remaining > 0) return { allowed: true, remaining };
      const nextPlan = getMinimumRequiredPlan(rule.plans) || 'plus';
      return {
        allowed: false,
        requiredPlan: nextPlan,
        remaining: 0,
        reason: `Free plan includes ${config.freeVoiceQueryLimit} voice questions per month. Upgrade to ${formatPlanName(nextPlan)} for unlimited voice help.`,
      };
    }
  }

  const requiredPlan = getMinimumRequiredPlan(rule.plans);
  return {
    allowed: false,
    requiredPlan,
    remaining: 0,
    reason: requiredPlan
      ? `${rule.name} is included in ${formatPlanName(requiredPlan)}. Upgrade your plan to unlock it.`
      : `${rule.name} is currently unavailable for your plan.`,
  };
}
