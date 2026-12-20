import type { DataProviderMode } from './dataProviderRouting';

export type PlanId = 'free' | 'plus' | 'csc_partner';
export type BillingCycle = 'monthly' | 'yearly';
export type PaymentMode = 'free' | 'razorpay' | 'test_upi' | 'test_card' | 'admin_grant';

export type GatedFeature =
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

export interface PlanServiceDefinition {
  key: string;
  name: string;
  description: string;
  plans: PlanId[];
  builtIn?: boolean;
}

export interface MonetizationConfig {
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
  planServices?: PlanServiceDefinition[];
  emailNotificationsEnabled?: boolean;
  smsNotificationsEnabled?: boolean;
  smsOnPlanPurchase?: boolean;
  requireMobileForPlan?: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  noticeMessage?: string;
  noticeBadgeText?: string;
  supportEmail?: string;
  supportPhone?: string;
  dataProviderMode?: DataProviderMode;
  dataCacheTtlMinutes?: number;
  dataSyncNonce?: string;
  updatedAtLabel?: string;
}

export interface UserSubscriptionState {
  planId: PlanId;
  billingCycle: BillingCycle;
  status: 'active' | 'cancelled';
  amountInr: number;
  paymentMode: PaymentMode;
  docScansUsed: number;
  voiceQueriesUsed: number;
  officialChecksUsed: number;
  usageMonth: string;
}

export interface UserAnalyticsRecord {
  ownerId: string;
  displayLabel: string;
  planId: PlanId;
  language: string;
  lastSchemeId: string;
  lastSchemeName: string;
  docScansCount: number;
  voiceQueriesCount: number;
  officialChecksCount: number;
  sessionsCount: number;
  hasMobile?: boolean;
  mobileMasked?: string;
  smsOptIn?: boolean;
  updatedAtIso?: string;
}

export interface BillingLedgerRecord {
  txId: string;
  ownerId: string;
  customerLabel: string;
  planId: 'plus' | 'csc_partner';
  billingCycle: BillingCycle;
  amountInr: number;
  paymentMode: 'razorpay' | 'test_upi' | 'test_card' | 'admin_grant';
  status: 'succeeded' | 'refunded';
  createdAtIso?: string;
}

export interface FeatureAccessDecision {
  allowed: boolean;
  reason?: string;
  requiredPlan?: 'plus' | 'csc_partner';
  remaining?: number | null;
}

export interface AdminMetricsSummary {
  totalUsers: number;
  freeUsers: number;
  plusUsers: number;
  cscUsers: number;
  paidSubscribers: number;
  conversionRatePct: number;
  mrrInr: number;
  totalRevenueInr: number;
  totalDocScans: number;
  totalVoiceQueries: number;
  totalOfficialChecks: number;
  totalAiActions: number;
  totalSchemes: number;
  topSchemes: Array<{ schemeId: string; schemeName: string; users: number }>;
  topLanguages: Array<{ language: string; users: number }>;
}

export const OWNER_ADMIN_EMAIL = 'myuniverse1008@gmail.com';

export const DEFAULT_PLAN_SERVICES: PlanServiceDefinition[] = [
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
    description: 'Print or download formatted paperwork checklists for Jan Seva Kendra counters.',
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

export const DEFAULT_MONETIZATION_CONFIG: MonetizationConfig = {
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
  planServices: DEFAULT_PLAN_SERVICES.map((s) => ({ ...s, plans: [...s.plans] })),
  emailNotificationsEnabled: true,
  smsNotificationsEnabled: true,
  smsOnPlanPurchase: true,
  requireMobileForPlan: false,
  maintenanceMode: false,
  maintenanceMessage: '',
  noticeMessage: '',
  noticeBadgeText: '',
  supportEmail: '',
  supportPhone: '',
  dataProviderMode: 'auto',
  dataCacheTtlMinutes: 360,
  dataSyncNonce: 'v1_boot',
};

const VALID_PLAN_IDS: ReadonlySet<string> = new Set(['free', 'plus', 'csc_partner']);

export function sanitizeServiceKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export function normalizePlanServices(
  rawServices: unknown,
  legacyGates?: Partial<
    Pick<
      MonetizationConfig,
      'gateDocumentScan' | 'gateLiveVoice' | 'gateOfficialVerify' | 'gatePrintExport' | 'gateDocumentVault'
    >
  >
): PlanServiceDefinition[] {
  const byKey = new Map<string, PlanServiceDefinition>();

  // 1. Seed defaults, applying legacy gate* flags if an older Firestore doc has no planServices array yet
  for (const def of DEFAULT_PLAN_SERVICES) {
    let plans: PlanId[] = [...def.plans];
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

  // 2. Apply stored overrides & custom admin-added features (capped at 30 entries matching Firestore rules)
  if (Array.isArray(rawServices)) {
    for (const item of rawServices) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const key = sanitizeServiceKey(String(obj.key || ''));
      if (!key) continue;
      const existing = byKey.get(key);
      const rawPlans = Array.isArray(obj.plans) ? obj.plans : [];
      const cleanedPlans = Array.from(
        new Set(
          rawPlans
            .filter((p): p is PlanId => typeof p === 'string' && VALID_PLAN_IDS.has(p))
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

  // If caller explicitly toggled legacy gate* booleans on a custom/test config object without touching planServices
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

export function deriveLegacyGatesFromServices(services: PlanServiceDefinition[]): {
  gateDocumentScan: boolean;
  gateLiveVoice: boolean;
  gateOfficialVerify: boolean;
  gatePrintExport: boolean;
  gateDocumentVault: boolean;
} {
  const isFree = (key: string, defaultGated: boolean) => {
    const svc = services.find((s) => s.key === key);
    if (!svc) return defaultGated;
    return !svc.plans.includes('free');
  };
  return {
    gateDocumentScan: isFree('document_scan', true),
    gateLiveVoice: isFree('live_voice', true),
    gateOfficialVerify: isFree('official_verify', true),
    gatePrintExport: isFree('print_export', true),
    gateDocumentVault: isFree('document_vault', true),
  };
}

export function resolvePlanServices(config: MonetizationConfig): PlanServiceDefinition[] {
  const hasExplicitMatrix = Array.isArray(config.planServices) && config.planServices.length > 0;
  if (!hasExplicitMatrix) {
    return normalizePlanServices(undefined, config);
  }
  // Respect legacy gate* booleans set directly in code/tests (e.g. `{ ...DEFAULT_MONETIZATION_CONFIG, gateLiveVoice: false }`)
  const defaultMatrix = DEFAULT_MONETIZATION_CONFIG.planServices!;
  const isSameAsDefaultRef = config.planServices === defaultMatrix;
  if (isSameAsDefaultRef) {
    return normalizePlanServices(undefined, config);
  }
  return normalizePlanServices(config.planServices);
}

export function getServicesForPlan(
  planId: PlanId,
  config: MonetizationConfig
): PlanServiceDefinition[] {
  return resolvePlanServices(config).filter((svc) => svc.plans.includes(planId));
}

export function getCurrentUsageMonth(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function createDefaultSubscription(now: Date = new Date()): UserSubscriptionState {
  return {
    planId: 'free',
    billingCycle: 'monthly',
    status: 'active',
    amountInr: 0,
    paymentMode: 'free',
    docScansUsed: 0,
    voiceQueriesUsed: 0,
    officialChecksUsed: 0,
    usageMonth: getCurrentUsageMonth(now),
  };
}

export function normalizeSubscriptionForMonth(
  sub: UserSubscriptionState,
  now: Date = new Date()
): UserSubscriptionState {
  const currentMonth = getCurrentUsageMonth(now);
  if (sub.usageMonth === currentMonth) return sub;
  return {
    ...sub,
    docScansUsed: 0,
    voiceQueriesUsed: 0,
    officialChecksUsed: 0,
    usageMonth: currentMonth,
  };
}

export function getPlanPriceInr(
  planId: PlanId,
  billingCycle: BillingCycle,
  config: MonetizationConfig
): number {
  if (planId === 'free') return 0;
  if (planId === 'plus') {
    return billingCycle === 'yearly' ? config.plusYearlyInr : config.plusPriceInr;
  }
  return billingCycle === 'yearly' ? config.cscYearlyInr : config.cscPriceInr;
}

export function isPaidPlan(sub: UserSubscriptionState): boolean {
  return sub.status === 'active' && (sub.planId === 'plus' || sub.planId === 'csc_partner');
}

function getMinimumRequiredPlan(plans: PlanId[]): 'plus' | 'csc_partner' | undefined {
  if (plans.includes('plus')) return 'plus';
  if (plans.includes('csc_partner')) return 'csc_partner';
  return undefined;
}

function formatPlanName(plan?: 'plus' | 'csc_partner'): string {
  return plan === 'csc_partner' ? 'CSC / Jan Seva Partner' : 'KaamSetu Plus';
}

export function canUseFeature(
  feature: GatedFeature,
  subscription: UserSubscriptionState,
  config: MonetizationConfig
): FeatureAccessDecision {
  const sub = normalizeSubscriptionForMonth(subscription);
  const effectivePlan: PlanId =
    sub.status === 'active' ? sub.planId : 'free';

  const services = resolvePlanServices(config);
  const rule = services.find((s) => s.key === feature);

  // If service is not defined or has no active plans at all, treat as disabled by Admin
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

  // Direct inclusion on the user's active plan grants full access
  if (rule.plans.includes(effectivePlan)) {
    return { allowed: true, remaining: null };
  }

  // Monthly free trial allowances apply on Free Citizen tier for document_scan & voice_query
  if (effectivePlan === 'free') {
    if (feature === 'document_scan') {
      const remaining = Math.max(0, config.freeDocScanLimit - sub.docScansUsed);
      if (remaining > 0) {
        return { allowed: true, remaining };
      }
      const nextPlan = getMinimumRequiredPlan(rule.plans) || 'plus';
      return {
        allowed: false,
        requiredPlan: nextPlan,
        remaining: 0,
        reason: `Free plan includes ${config.freeDocScanLimit} AI document scan per month. Upgrade to ${formatPlanName(nextPlan)} for unlimited document verification.`,
      };
    }

    if (feature === 'voice_query') {
      const remaining = Math.max(0, config.freeVoiceQueryLimit - sub.voiceQueriesUsed);
      if (remaining > 0) {
        return { allowed: true, remaining };
      }
      const nextPlan = getMinimumRequiredPlan(rule.plans) || 'plus';
      return {
        allowed: false,
        requiredPlan: nextPlan,
        remaining: 0,
        reason: `Free plan includes ${config.freeVoiceQueryLimit} voice/chat questions per month. Upgrade to ${formatPlanName(nextPlan)} for unlimited multilingual voice guidance.`,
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

export function sanitizeDisplayLabel(
  displayName?: string | null,
  email?: string | null
): string {
  const cleanName = (displayName || '').trim().replace(/\s+/g, ' ');
  if (cleanName.length >= 2) {
    return cleanName.slice(0, 60);
  }
  const cleanEmail = (email || '').trim();
  const atIdx = cleanEmail.indexOf('@');
  if (atIdx > 1) {
    const local = cleanEmail.slice(0, atIdx);
    const domain = cleanEmail.slice(atIdx + 1);
    const prefix = local.slice(0, Math.min(3, local.length));
    return `${prefix}***@${domain}`.slice(0, 60);
  }
  return 'Citizen User';
}

export function computeAdminMetrics(
  users: UserAnalyticsRecord[],
  ledger: BillingLedgerRecord[],
  config: MonetizationConfig,
  totalSchemes: number
): AdminMetricsSummary {
  let freeUsers = 0;
  let plusUsers = 0;
  let cscUsers = 0;
  let totalDocScans = 0;
  let totalVoiceQueries = 0;
  let totalOfficialChecks = 0;

  const schemeCounts = new Map<string, { schemeId: string; schemeName: string; users: number }>();
  const langCounts = new Map<string, number>();

  for (const u of users) {
    if (u.planId === 'plus') plusUsers += 1;
    else if (u.planId === 'csc_partner') cscUsers += 1;
    else freeUsers += 1;

    totalDocScans += Math.max(0, u.docScansCount || 0);
    totalVoiceQueries += Math.max(0, u.voiceQueriesCount || 0);
    totalOfficialChecks += Math.max(0, u.officialChecksCount || 0);

    if (u.lastSchemeId) {
      const existing = schemeCounts.get(u.lastSchemeId);
      if (existing) {
        existing.users += 1;
      } else {
        schemeCounts.set(u.lastSchemeId, {
          schemeId: u.lastSchemeId,
          schemeName: u.lastSchemeName || u.lastSchemeId,
          users: 1,
        });
      }
    }

    if (u.language) {
      langCounts.set(u.language, (langCounts.get(u.language) || 0) + 1);
    }
  }

  const paidSubscribers = plusUsers + cscUsers;
  const totalUsers = users.length;
  const conversionRatePct =
    totalUsers > 0 ? Math.round((paidSubscribers / totalUsers) * 1000) / 10 : 0;

  const mrrInr = plusUsers * config.plusPriceInr + cscUsers * config.cscPriceInr;
  const totalRevenueInr = ledger
    .filter((entry) => entry.status === 'succeeded')
    .reduce((sum, entry) => sum + Math.max(0, entry.amountInr || 0), 0);

  const topSchemes = Array.from(schemeCounts.values())
    .sort((a, b) => b.users - a.users)
    .slice(0, 6);

  const topLanguages = Array.from(langCounts.entries())
    .map(([language, count]) => ({ language, users: count }))
    .sort((a, b) => b.users - a.users)
    .slice(0, 6);

  return {
    totalUsers,
    freeUsers,
    plusUsers,
    cscUsers,
    paidSubscribers,
    conversionRatePct,
    mrrInr,
    totalRevenueInr,
    totalDocScans,
    totalVoiceQueries,
    totalOfficialChecks,
    totalAiActions: totalDocScans + totalVoiceQueries + totalOfficialChecks,
    totalSchemes,
    topSchemes,
    topLanguages,
  };
}
