export type PlanId = 'free' | 'plus' | 'csc_partner';
export type BillingCycle = 'monthly' | 'yearly';
export type PaymentMode = 'free' | 'razorpay' | 'test_upi' | 'test_card' | 'admin_grant';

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

export const OWNER_ADMIN_EMAIL = 'devstar4932@gcplab.me';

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
};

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
