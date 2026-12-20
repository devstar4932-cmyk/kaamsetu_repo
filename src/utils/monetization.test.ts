import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MONETIZATION_CONFIG,
  DEFAULT_PLAN_SERVICES,
  canUseFeature,
  computeAdminMetrics,
  createDefaultSubscription,
  getPlanPriceInr,
  getServicesForPlan,
  normalizeSubscriptionForMonth,
  sanitizeDisplayLabel,
  type BillingLedgerRecord,
  type MonetizationConfig,
  type UserAnalyticsRecord,
} from './monetization';

test('free plan enforces monthly document scan and voice limits', () => {
  const freeSub = createDefaultSubscription(new Date('2026-12-19T00:00:00Z'));

  // First document scan allowed
  const firstScan = canUseFeature('document_scan', freeSub, DEFAULT_MONETIZATION_CONFIG);
  assert.equal(firstScan.allowed, true);
  assert.equal(firstScan.remaining, 1);

  // Second document scan blocked when limit is 1
  const secondScan = canUseFeature(
    'document_scan',
    { ...freeSub, docScansUsed: 1 },
    DEFAULT_MONETIZATION_CONFIG
  );
  assert.equal(secondScan.allowed, false);
  assert.equal(secondScan.requiredPlan, 'plus');

  // Live voice & official verify blocked for free plan when gated
  assert.equal(canUseFeature('live_voice', freeSub, DEFAULT_MONETIZATION_CONFIG).allowed, false);
  assert.equal(canUseFeature('official_verify', freeSub, DEFAULT_MONETIZATION_CONFIG).allowed, false);
  assert.equal(canUseFeature('print_export', freeSub, DEFAULT_MONETIZATION_CONFIG).allowed, false);
  assert.equal(canUseFeature('document_vault', freeSub, DEFAULT_MONETIZATION_CONFIG).allowed, false);
});

test('admin gate toggles immediately unlock features for free users when disabled', () => {
  const freeSub = { ...createDefaultSubscription(), docScansUsed: 5 };
  const openConfig = {
    ...DEFAULT_MONETIZATION_CONFIG,
    gateDocumentScan: false,
    gateLiveVoice: false,
    gateOfficialVerify: false,
    gatePrintExport: false,
    gateDocumentVault: false,
  };

  assert.equal(canUseFeature('document_scan', freeSub, openConfig).allowed, true);
  assert.equal(canUseFeature('live_voice', freeSub, openConfig).allowed, true);
  assert.equal(canUseFeature('official_verify', freeSub, openConfig).allowed, true);
  assert.equal(canUseFeature('print_export', freeSub, openConfig).allowed, true);
  assert.equal(canUseFeature('document_vault', freeSub, openConfig).allowed, true);
});

test('paid Plus and CSC Partner plans unlock all features without caps', () => {
  const plusSub = {
    ...createDefaultSubscription(),
    planId: 'plus' as const,
    docScansUsed: 42,
    voiceQueriesUsed: 99,
  };
  assert.equal(canUseFeature('document_scan', plusSub, DEFAULT_MONETIZATION_CONFIG).allowed, true);
  assert.equal(canUseFeature('voice_query', plusSub, DEFAULT_MONETIZATION_CONFIG).allowed, true);
  assert.equal(canUseFeature('live_voice', plusSub, DEFAULT_MONETIZATION_CONFIG).allowed, true);
  assert.equal(canUseFeature('official_verify', plusSub, DEFAULT_MONETIZATION_CONFIG).allowed, true);
  assert.equal(canUseFeature('print_export', plusSub, DEFAULT_MONETIZATION_CONFIG).allowed, true);
  assert.equal(canUseFeature('document_vault', plusSub, DEFAULT_MONETIZATION_CONFIG).allowed, true);
});

test('monthly usage resets automatically on month rollover', () => {
  const oldMonthSub = {
    ...createDefaultSubscription(new Date('2026-11-15T00:00:00Z')),
    docScansUsed: 1,
    voiceQueriesUsed: 5,
  };
  const rolled = normalizeSubscriptionForMonth(oldMonthSub, new Date('2026-12-01T00:00:00Z'));
  assert.equal(rolled.usageMonth, '2026-12');
  assert.equal(rolled.docScansUsed, 0);
  assert.equal(rolled.voiceQueriesUsed, 0);
});

test('plan pricing and admin analytics metrics compute MRR, revenue, and conversion accurately', () => {
  assert.equal(getPlanPriceInr('free', 'monthly', DEFAULT_MONETIZATION_CONFIG), 0);
  assert.equal(getPlanPriceInr('plus', 'monthly', DEFAULT_MONETIZATION_CONFIG), 49);
  assert.equal(getPlanPriceInr('plus', 'yearly', DEFAULT_MONETIZATION_CONFIG), 399);
  assert.equal(getPlanPriceInr('csc_partner', 'monthly', DEFAULT_MONETIZATION_CONFIG), 299);

  const users: UserAnalyticsRecord[] = [
    {
      ownerId: 'u1',
      displayLabel: 'Ramesh K',
      planId: 'plus',
      language: 'hi',
      lastSchemeId: 'pm_kisan',
      lastSchemeName: 'PM-KISAN Samman Nidhi',
      docScansCount: 4,
      voiceQueriesCount: 12,
      officialChecksCount: 2,
      sessionsCount: 3,
    },
    {
      ownerId: 'u2',
      displayLabel: 'Seva Kendra Pune',
      planId: 'csc_partner',
      language: 'mr',
      lastSchemeId: 'pm_kisan',
      lastSchemeName: 'PM-KISAN Samman Nidhi',
      docScansCount: 20,
      voiceQueriesCount: 30,
      officialChecksCount: 8,
      sessionsCount: 15,
    },
    {
      ownerId: 'u3',
      displayLabel: 'Meera D',
      planId: 'free',
      language: 'hi',
      lastSchemeId: 'ayushman_bharat',
      lastSchemeName: 'Ayushman Bharat',
      docScansCount: 1,
      voiceQueriesCount: 3,
      officialChecksCount: 0,
      sessionsCount: 1,
    },
  ];

  const ledger: BillingLedgerRecord[] = [
    {
      txId: 'tx_1',
      ownerId: 'u1',
      customerLabel: 'Ramesh K',
      planId: 'plus',
      billingCycle: 'monthly',
      amountInr: 49,
      paymentMode: 'test_upi',
      status: 'succeeded',
    },
    {
      txId: 'tx_2',
      ownerId: 'u2',
      customerLabel: 'Seva Kendra Pune',
      planId: 'csc_partner',
      billingCycle: 'monthly',
      amountInr: 299,
      paymentMode: 'test_card',
      status: 'succeeded',
    },
    {
      txId: 'tx_3',
      ownerId: 'u3',
      customerLabel: 'Meera D',
      planId: 'plus',
      billingCycle: 'monthly',
      amountInr: 49,
      paymentMode: 'test_upi',
      status: 'refunded',
    },
  ];

  const summary = computeAdminMetrics(users, ledger, DEFAULT_MONETIZATION_CONFIG, 46);
  assert.equal(summary.totalUsers, 3);
  assert.equal(summary.paidSubscribers, 2);
  assert.equal(summary.conversionRatePct, 66.7);
  assert.equal(summary.mrrInr, 348);
  assert.equal(summary.totalRevenueInr, 348); // refunded excluded
  assert.equal(summary.totalAiActions, 80);
  assert.equal(summary.topSchemes[0].schemeId, 'pm_kisan');
  assert.equal(summary.topSchemes[0].users, 2);
  assert.equal(summary.topLanguages[0].language, 'hi');
});

test('sanitizeDisplayLabel masks email addresses to protect PII', () => {
  assert.equal(sanitizeDisplayLabel('Anita Sharma', 'anita@example.com'), 'Anita Sharma');
  assert.equal(sanitizeDisplayLabel(null, 'citizen99@example.com'), 'cit***@example.com');
  assert.equal(sanitizeDisplayLabel('', ''), 'Citizen User');
});

test('admin can move a service strictly to CSC Partner, disable a service everywhere, and add custom future services', () => {
  const customMatrixConfig: MonetizationConfig = {
    ...DEFAULT_MONETIZATION_CONFIG,
    planServices: [
      ...DEFAULT_PLAN_SERVICES.map((svc) => {
        if (svc.key === 'document_vault') {
          return { ...svc, plans: ['csc_partner' as const] };
        }
        if (svc.key === 'live_voice') {
          return { ...svc, plans: [] };
        }
        return svc;
      }),
      {
        key: 'whatsapp_alerts',
        name: 'WhatsApp Status Alerts',
        description: 'Receive application reminders on WhatsApp.',
        plans: ['plus', 'csc_partner'],
        builtIn: false,
      },
    ],
  };

  const plusSub = { ...createDefaultSubscription(), planId: 'plus' as const };
  const cscSub = { ...createDefaultSubscription(), planId: 'csc_partner' as const };
  const freeSub = createDefaultSubscription();

  // Moving document_vault to csc_partner blocks Plus and allows CSC Partner
  const plusVault = canUseFeature('document_vault', plusSub, customMatrixConfig);
  assert.equal(plusVault.allowed, false);
  assert.equal(plusVault.requiredPlan, 'csc_partner');
  assert.equal(canUseFeature('document_vault', cscSub, customMatrixConfig).allowed, true);

  // Disabling live_voice (plans: []) blocks all tiers including CSC Partner
  const disabledDecision = canUseFeature('live_voice', cscSub, customMatrixConfig);
  assert.equal(disabledDecision.allowed, false);
  assert.match(disabledDecision.reason || '', /disabled/i);

  // Custom future service appears on assigned plan lists and enforces entitlement
  const plusList = getServicesForPlan('plus', customMatrixConfig).map((s) => s.key);
  const cscList = getServicesForPlan('csc_partner', customMatrixConfig).map((s) => s.key);
  assert.equal(plusList.includes('whatsapp_alerts'), true);
  assert.equal(plusList.includes('document_vault'), false);
  assert.equal(plusList.includes('live_voice'), false);
  assert.equal(cscList.includes('document_vault'), true);

  assert.equal(canUseFeature('whatsapp_alerts', freeSub, customMatrixConfig).allowed, false);
  assert.equal(canUseFeature('whatsapp_alerts', plusSub, customMatrixConfig).allowed, true);
});
