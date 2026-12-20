import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { fetchAdminApi } from './api';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_MONETIZATION_CONFIG,
  OWNER_ADMIN_EMAIL,
  createDefaultSubscription,
  deriveLegacyGatesFromServices,
  getCurrentUsageMonth,
  getPlanPriceInr,
  normalizePlanServices,
  normalizeSubscriptionForMonth,
  type AdminTeamMember,
  type BillingCycle,
  type BillingLedgerRecord,
  type DataProviderMode,
  type DataProviderStatusReport,
  type MonetizationConfig,
  type NotificationLogRecord,
  type PaymentMode,
  type PlanId,
  type UserAnalyticsRecord,
  type UserContactSummary,
  type UserSubscriptionState,
} from './monetization';

function normalizeDataProviderMode(raw: unknown): DataProviderMode {
  if (
    raw === 'auto' ||
    raw === 'in_memory' ||
    raw === 'postgres_pgvector' ||
    raw === 'firestore'
  ) {
    return raw;
  }
  return 'auto';
}

function normalizeDataCacheTtlMinutes(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 360;
  return Math.max(1, Math.min(1440, Math.round(n)));
}

function sanitizeDataSyncNonce(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 64);
  return s || 'v1_boot';
}

export function generateAdminSyncNonce(): string {
  return `sync_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function checkIsOwnerAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if ((user.email || '').toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function loadMonetizationConfig(): Promise<MonetizationConfig> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'monetization'));
    if (!snap.exists()) return DEFAULT_MONETIZATION_CONFIG;
    const d = snap.data();
    const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
    const legacyGates = {
      gateDocumentScan: typeof d.gateDocumentScan === 'boolean' ? d.gateDocumentScan : true,
      gateLiveVoice: typeof d.gateLiveVoice === 'boolean' ? d.gateLiveVoice : true,
      gateOfficialVerify: typeof d.gateOfficialVerify === 'boolean' ? d.gateOfficialVerify : true,
      gatePrintExport: typeof d.gatePrintExport === 'boolean' ? d.gatePrintExport : true,
      gateDocumentVault: typeof d.gateDocumentVault === 'boolean' ? d.gateDocumentVault : true,
    };
    return {
      plusPriceInr: Number.isFinite(Number(d.plusPriceInr)) ? Number(d.plusPriceInr) : 49,
      plusYearlyInr: Number.isFinite(Number(d.plusYearlyInr)) ? Number(d.plusYearlyInr) : 399,
      cscPriceInr: Number.isFinite(Number(d.cscPriceInr)) ? Number(d.cscPriceInr) : 299,
      cscYearlyInr: Number.isFinite(Number(d.cscYearlyInr)) ? Number(d.cscYearlyInr) : 2499,
      freeDocScanLimit: Number.isFinite(Number(d.freeDocScanLimit)) ? Number(d.freeDocScanLimit) : 1,
      freeVoiceQueryLimit: Number.isFinite(Number(d.freeVoiceQueryLimit))
        ? Number(d.freeVoiceQueryLimit)
        : 5,
      ...legacyGates,
      planServices: normalizePlanServices(d.planServices, legacyGates),
      emailNotificationsEnabled:
        typeof d.emailNotificationsEnabled === 'boolean' ? d.emailNotificationsEnabled : true,
      smsNotificationsEnabled:
        typeof d.smsNotificationsEnabled === 'boolean' ? d.smsNotificationsEnabled : true,
      smsOnPlanPurchase: typeof d.smsOnPlanPurchase === 'boolean' ? d.smsOnPlanPurchase : true,
      requireMobileForPlan:
        typeof d.requireMobileForPlan === 'boolean' ? d.requireMobileForPlan : false,
      maintenanceMode: typeof d.maintenanceMode === 'boolean' ? d.maintenanceMode : false,
      maintenanceMessage:
        typeof d.maintenanceMessage === 'string' ? d.maintenanceMessage.slice(0, 240) : '',
      noticeMessage: typeof d.noticeMessage === 'string' ? d.noticeMessage.slice(0, 240) : '',
      noticeBadgeText:
        typeof d.noticeBadgeText === 'string' ? d.noticeBadgeText.slice(0, 64) : '',
      supportEmail: typeof d.supportEmail === 'string' ? d.supportEmail.slice(0, 160) : '',
      supportPhone: typeof d.supportPhone === 'string' ? d.supportPhone.slice(0, 32) : '',
      dataProviderMode: normalizeDataProviderMode(d.dataProviderMode),
      dataCacheTtlMinutes: normalizeDataCacheTtlMinutes(d.dataCacheTtlMinutes),
      dataSyncNonce: sanitizeDataSyncNonce(d.dataSyncNonce),
      updatedAtLabel: updatedAt
        ? updatedAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
        : undefined,
    };
  } catch {
    return DEFAULT_MONETIZATION_CONFIG;
  }
}

export async function saveMonetizationConfig(config: MonetizationConfig): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Owner admin sign-in required to update monetization settings.');
  }
  const ref = doc(db, 'app_config', 'monetization');
  const clampInt = (v: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.round(Number(v) || 0)));

  const normalizedServices = normalizePlanServices(config.planServices, config).map((svc) => ({
    key: svc.key,
    name: svc.name.slice(0, 80),
    description: svc.description.slice(0, 180),
    plans: svc.plans,
    builtIn: Boolean(svc.builtIn),
  }));
  const derivedGates = deriveLegacyGatesFromServices(normalizedServices);
  const nextSyncNonce = config.dataSyncNonce
    ? sanitizeDataSyncNonce(config.dataSyncNonce)
    : generateAdminSyncNonce();

  const payload = {
    plusPriceInr: clampInt(config.plusPriceInr, 0, 10000),
    plusYearlyInr: clampInt(config.plusYearlyInr, 0, 100000),
    cscPriceInr: clampInt(config.cscPriceInr, 0, 50000),
    cscYearlyInr: clampInt(config.cscYearlyInr, 0, 500000),
    freeDocScanLimit: clampInt(config.freeDocScanLimit, 0, 50),
    freeVoiceQueryLimit: clampInt(config.freeVoiceQueryLimit, 0, 200),
    gateDocumentScan: derivedGates.gateDocumentScan,
    gateLiveVoice: derivedGates.gateLiveVoice,
    gateOfficialVerify: derivedGates.gateOfficialVerify,
    gatePrintExport: derivedGates.gatePrintExport,
    gateDocumentVault: derivedGates.gateDocumentVault,
    planServices: normalizedServices,
    emailNotificationsEnabled:
      typeof config.emailNotificationsEnabled === 'boolean' ? config.emailNotificationsEnabled : true,
    smsNotificationsEnabled:
      typeof config.smsNotificationsEnabled === 'boolean' ? config.smsNotificationsEnabled : true,
    smsOnPlanPurchase:
      typeof config.smsOnPlanPurchase === 'boolean' ? config.smsOnPlanPurchase : true,
    requireMobileForPlan:
      typeof config.requireMobileForPlan === 'boolean' ? config.requireMobileForPlan : false,
    maintenanceMode: Boolean(config.maintenanceMode),
    maintenanceMessage: String(config.maintenanceMessage || '').trim().slice(0, 240),
    noticeMessage: String(config.noticeMessage || '').trim().slice(0, 240),
    noticeBadgeText: String(config.noticeBadgeText || '').trim().slice(0, 64),
    supportEmail: String(config.supportEmail || '').trim().slice(0, 160),
    supportPhone: String(config.supportPhone || '').trim().slice(0, 32),
    dataProviderMode: normalizeDataProviderMode(config.dataProviderMode),
    dataCacheTtlMinutes: normalizeDataCacheTtlMinutes(config.dataCacheTtlMinutes),
    dataSyncNonce: nextSyncNonce,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_config/monetization');
  }
  return nextSyncNonce;
}

export async function bumpFirestoreSyncNonce(syncNonce?: string): Promise<string> {
  const nextNonce = sanitizeDataSyncNonce(syncNonce || generateAdminSyncNonce());
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return nextNonce;
  try {
    const ref = doc(db, 'app_config', 'monetization');
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        dataSyncNonce: nextNonce,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal if rules/doc haven't initialized monetization yet
  }
  return nextNonce;
}

async function loadUserSubscription(uid: string): Promise<UserSubscriptionState> {
  const path = `users/${uid}/subscription/current`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'subscription', 'current'));
    if (!snap.exists()) return createDefaultSubscription();
    const d = snap.data();
    const planId: PlanId =
      d.planId === 'plus' || d.planId === 'csc_partner' ? d.planId : 'free';
    const billingCycle: BillingCycle = d.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const status = d.status === 'cancelled' ? 'cancelled' : 'active';
    const paymentMode: PaymentMode =
      d.paymentMode === 'razorpay' ||
      d.paymentMode === 'test_upi' ||
      d.paymentMode === 'test_card' ||
      d.paymentMode === 'admin_grant'
        ? d.paymentMode
        : 'free';

    return normalizeSubscriptionForMonth({
      planId,
      billingCycle,
      status,
      amountInr: Math.max(0, Math.round(Number(d.amountInr) || 0)),
      paymentMode,
      docScansUsed: Math.max(0, Math.round(Number(d.docScansUsed) || 0)),
      voiceQueriesUsed: Math.max(0, Math.round(Number(d.voiceQueriesUsed) || 0)),
      officialChecksUsed: Math.max(0, Math.round(Number(d.officialChecksUsed) || 0)),
      usageMonth:
        typeof d.usageMonth === 'string' && /^\d{4}-\d{2}$/.test(d.usageMonth)
          ? d.usageMonth
          : getCurrentUsageMonth(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function saveUserSubscription(uid: string, sub: UserSubscriptionState): Promise<void> {
  const path = `users/${uid}/subscription/current`;
  const ref = doc(db, 'users', uid, 'subscription', 'current');
  const normalized = normalizeSubscriptionForMonth(sub);

  const basePayload = {
    ownerId: uid,
    planId: normalized.planId,
    billingCycle: normalized.billingCycle,
    status: normalized.status,
    amountInr: Math.max(0, Math.min(500000, Math.round(normalized.amountInr))),
    paymentMode: normalized.paymentMode,
    docScansUsed: Math.max(0, Math.min(100000, Math.round(normalized.docScansUsed))),
    voiceQueriesUsed: Math.max(0, Math.min(100000, Math.round(normalized.voiceQueriesUsed))),
    officialChecksUsed: Math.max(0, Math.min(100000, Math.round(normalized.officialChecksUsed))),
    usageMonth: normalized.usageMonth,
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const { ownerId: _ignored, ...updatePayload } = basePayload;
      void _ignored;
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAdminAnalyticsData(): Promise<{
  users: UserAnalyticsRecord[];
  ledger: BillingLedgerRecord[];
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Owner admin authentication required.');
  }

  const usersQ = query(collection(db, 'user_analytics'), orderBy('updatedAt', 'desc'), limit(100));
  const ledgerQ = query(collection(db, 'billing_ledger'), orderBy('createdAt', 'desc'), limit(100));

  let usersSnap;
  try {
    usersSnap = await getDocs(usersQ);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'user_analytics');
  }

  let ledgerSnap;
  try {
    ledgerSnap = await getDocs(ledgerQ);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'billing_ledger');
  }

  const users: UserAnalyticsRecord[] = [];
  usersSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
    users.push({
      ownerId: String(d.ownerId || docSnap.id),
      displayLabel: String(d.displayLabel || 'Citizen User'),
      planId: d.planId === 'plus' || d.planId === 'csc_partner' ? d.planId : 'free',
      language: String(d.language || 'en'),
      lastSchemeId: String(d.lastSchemeId || 'pm_kisan'),
      lastSchemeName: String(d.lastSchemeName || 'PM-KISAN'),
      docScansCount: Number(d.docScansCount) || 0,
      voiceQueriesCount: Number(d.voiceQueriesCount) || 0,
      officialChecksCount: Number(d.officialChecksCount) || 0,
      sessionsCount: Number(d.sessionsCount) || 0,
      hasMobile: typeof d.hasMobile === 'boolean' ? d.hasMobile : undefined,
      mobileMasked: typeof d.mobileMasked === 'string' ? d.mobileMasked : undefined,
      smsOptIn: typeof d.smsOptIn === 'boolean' ? d.smsOptIn : undefined,
      updatedAtIso: updatedAt ? updatedAt.toISOString() : undefined,
    });
  });

  const ledger: BillingLedgerRecord[] = [];
  ledgerSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const createdAt = d.createdAt?.toDate ? d.createdAt.toDate() : null;
    ledger.push({
      txId: String(d.txId || docSnap.id),
      ownerId: String(d.ownerId || ''),
      customerLabel: String(d.customerLabel || 'Citizen User'),
      planId: d.planId === 'csc_partner' ? 'csc_partner' : 'plus',
      billingCycle: d.billingCycle === 'yearly' ? 'yearly' : 'monthly',
      amountInr: Number(d.amountInr) || 0,
      paymentMode:
        d.paymentMode === 'razorpay' ||
        d.paymentMode === 'test_card' ||
        d.paymentMode === 'admin_grant'
          ? d.paymentMode
          : 'test_upi',
      status: d.status === 'refunded' ? 'refunded' : 'succeeded',
      createdAtIso: createdAt ? createdAt.toISOString() : undefined,
    });
  });

  return { users, ledger };
}

export async function adminGrantUserPlan(params: {
  targetUser: UserAnalyticsRecord;
  planId: PlanId;
  config: MonetizationConfig;
}): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser || !adminUser.emailVerified) {
    throw new Error('Owner admin authentication required.');
  }
  const { targetUser, planId, config } = params;
  const existingSub = await loadUserSubscription(targetUser.ownerId).catch(() =>
    createDefaultSubscription()
  );
  const amountInr = planId === 'free' ? 0 : getPlanPriceInr(planId, 'monthly', config);
  const nextSub: UserSubscriptionState = {
    ...normalizeSubscriptionForMonth(existingSub),
    planId,
    billingCycle: 'monthly',
    status: 'active',
    amountInr,
    paymentMode: planId === 'free' ? 'free' : 'admin_grant',
  };

  await saveUserSubscription(targetUser.ownerId, nextSub);

  const analyticsRef = doc(db, 'user_analytics', targetUser.ownerId);
  try {
    await updateDoc(analyticsRef, {
      planId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `user_analytics/${targetUser.ownerId}`);
  }

  if (planId === 'plus' || planId === 'csc_partner') {
    const txId = `grant_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'billing_ledger', txId), {
        txId,
        ownerId: targetUser.ownerId,
        customerLabel: targetUser.displayLabel,
        planId,
        billingCycle: 'monthly',
        amountInr: 0,
        paymentMode: 'admin_grant',
        status: 'succeeded',
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `billing_ledger/${txId}`);
    }
  }
}

export async function adminUpdateLedgerStatus(
  txId: string,
  status: 'succeeded' | 'refunded'
): Promise<void> {
  const path = `billing_ledger/${txId}`;
  try {
    await updateDoc(doc(db, 'billing_ledger', txId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadPerUserSubcollectionsForExport(userIds: string[]): Promise<{
  subscriptions: Array<{
    ownerId: string;
    planId: string;
    billingCycle: string;
    status: string;
    amountInr: number;
    paymentMode: string;
    docScansUsed: number;
    voiceQueriesUsed: number;
    officialChecksUsed: number;
    usageMonth: string;
    updatedAtIso?: string;
  }>;
  sessions: Array<{
    ownerId: string;
    schemeId: string;
    schemeName: string;
    language: string;
    answers: Record<string, number>;
    docConfirmed: boolean;
    docSummary?: string;
    readyCount: number;
    totalCount: number;
    status: string;
    updatedAtIso?: string;
  }>;
  savedDocuments: Array<{
    id: string;
    ownerId: string;
    docLabel: string;
    docCategory: string;
    fileName: string;
    fileSize: string;
    mimeType: string;
    schemeId: string;
    schemeName: string;
    excerptTitle: string;
    excerptLines: string[];
    fields: Array<Record<string, unknown>>;
    updatedAtIso?: string;
  }>;
}> {
  const adminUser = auth.currentUser;
  if (!adminUser || !adminUser.emailVerified) {
    throw new Error('Owner admin authentication required.');
  }

  const subscriptions: Array<{
    ownerId: string;
    planId: string;
    billingCycle: string;
    status: string;
    amountInr: number;
    paymentMode: string;
    docScansUsed: number;
    voiceQueriesUsed: number;
    officialChecksUsed: number;
    usageMonth: string;
    updatedAtIso?: string;
  }> = [];
  const sessions: Array<{
    ownerId: string;
    schemeId: string;
    schemeName: string;
    language: string;
    answers: Record<string, number>;
    docConfirmed: boolean;
    docSummary?: string;
    readyCount: number;
    totalCount: number;
    status: string;
    updatedAtIso?: string;
  }> = [];
  const savedDocuments: Array<{
    id: string;
    ownerId: string;
    docLabel: string;
    docCategory: string;
    fileName: string;
    fileSize: string;
    mimeType: string;
    schemeId: string;
    schemeName: string;
    excerptTitle: string;
    excerptLines: string[];
    fields: Array<Record<string, unknown>>;
    updatedAtIso?: string;
  }> = [];

  const boundedIds = userIds.filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id)).slice(0, 100);
  const CONCURRENCY = 5;

  for (let i = 0; i < boundedIds.length; i += CONCURRENCY) {
    const batch = boundedIds.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (uid) => {
        const [subRes, sessRes, vaultRes] = await Promise.allSettled([
          getDoc(doc(db, 'users', uid, 'subscription', 'current')),
          getDocs(query(collection(db, 'users', uid, 'sessions'), limit(25))),
          getDocs(query(collection(db, 'users', uid, 'saved_documents'), limit(30))),
        ]);

        if (subRes.status === 'fulfilled' && subRes.value.exists()) {
          const d = subRes.value.data();
          const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
          subscriptions.push({
            ownerId: uid,
            planId: String(d.planId || 'free'),
            billingCycle: String(d.billingCycle || 'monthly'),
            status: String(d.status || 'active'),
            amountInr: Number(d.amountInr) || 0,
            paymentMode: String(d.paymentMode || 'free'),
            docScansUsed: Number(d.docScansUsed) || 0,
            voiceQueriesUsed: Number(d.voiceQueriesUsed) || 0,
            officialChecksUsed: Number(d.officialChecksUsed) || 0,
            usageMonth: String(d.usageMonth || getCurrentUsageMonth()),
            updatedAtIso: updatedAt ? updatedAt.toISOString() : undefined,
          });
        }

        if (sessRes.status === 'fulfilled') {
          sessRes.value.forEach((docSnap) => {
            const d = docSnap.data();
            const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
            sessions.push({
              ownerId: uid,
              schemeId: String(d.schemeId || docSnap.id),
              schemeName: String(d.schemeName || d.schemeId || docSnap.id),
              language: String(d.language || 'en'),
              answers: typeof d.answers === 'object' && d.answers ? d.answers : {},
              docConfirmed: Boolean(d.docConfirmed),
              docSummary: typeof d.docSummary === 'string' ? d.docSummary : undefined,
              readyCount: Number(d.readyCount) || 0,
              totalCount: Number(d.totalCount) || 0,
              status: String(d.status || 'in_progress'),
              updatedAtIso: updatedAt ? updatedAt.toISOString() : undefined,
            });
          });
        }

        if (vaultRes.status === 'fulfilled') {
          vaultRes.value.forEach((docSnap) => {
            const d = docSnap.data();
            const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
            savedDocuments.push({
              id: String(d.id || docSnap.id),
              ownerId: uid,
              docLabel: String(d.docLabel || 'Saved Document'),
              docCategory: String(d.docCategory || 'identity_other'),
              fileName: String(d.fileName || 'document.pdf'),
              fileSize: String(d.fileSize || '120 KB'),
              mimeType: String(d.mimeType || 'application/pdf'),
              schemeId: String(d.schemeId || 'general'),
              schemeName: String(d.schemeName || 'General'),
              excerptTitle: String(d.excerptTitle || 'SAVED EXTRACT'),
              excerptLines: Array.isArray(d.excerptLines) ? d.excerptLines.map(String) : [],
              fields: Array.isArray(d.fields) ? d.fields : [],
              updatedAtIso: updatedAt ? updatedAt.toISOString() : undefined,
            });
          });
        }
      })
    );
  }

  return { subscriptions, sessions, savedDocuments };
}

export async function loadUsersPrivateContacts(
  userIds: string[]
): Promise<Map<string, UserContactSummary>> {
  const adminUser = auth.currentUser;
  if (!adminUser || !adminUser.emailVerified) {
    return new Map();
  }
  const map = new Map<string, UserContactSummary>();
  const boundedIds = userIds.filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id)).slice(0, 200);
  const CONCURRENCY = 5;

  for (let i = 0; i < boundedIds.length; i += CONCURRENCY) {
    const batch = boundedIds.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async (uid) => {
        const snap = await getDoc(doc(db, 'users', uid, 'private', 'contact'));
        if (!snap.exists()) return null;
        const d = snap.data();
        return {
          uid,
          email: typeof d.email === 'string' ? d.email : '',
          mobileNumber: typeof d.mobileNumber === 'string' ? d.mobileNumber : '',
          smsOptIn: typeof d.smsOptIn === 'boolean' ? d.smsOptIn : true,
          emailOptIn: typeof d.emailOptIn === 'boolean' ? d.emailOptIn : true,
        } satisfies UserContactSummary;
      })
    );
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) {
        map.set(r.value.uid, r.value);
      }
    }
  }
  return map;
}

export async function loadNotificationLogs(): Promise<NotificationLogRecord[]> {
  const adminUser = auth.currentUser;
  if (!adminUser || !adminUser.emailVerified) {
    return [];
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'notification_logs'), orderBy('createdAt', 'desc'), limit(40))
    );
    const logs: NotificationLogRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const createdAt = d.createdAt?.toDate ? d.createdAt.toDate() : null;
      logs.push({
        logId: String(d.logId || docSnap.id),
        audience: d.audience === 'single' || d.audience === 'multi' ? d.audience : 'all',
        channels: Array.isArray(d.channels)
          ? d.channels.filter((c): c is 'email' | 'sms' => c === 'email' || c === 'sms')
          : ['email'],
        recipientCount: Number(d.recipientCount) || 0,
        emailSentCount: Number(d.emailSentCount) || 0,
        smsSentCount: Number(d.smsSentCount) || 0,
        failedCount: Number(d.failedCount) || 0,
        subject: String(d.subject || ''),
        messagePreview: String(d.messagePreview || ''),
        templateKey: String(d.templateKey || 'custom'),
        sentBy: String(d.sentBy || ''),
        sentByEmail: String(d.sentByEmail || ''),
        mode: String(d.mode || 'sandbox'),
        createdAtIso: createdAt ? createdAt.toISOString() : undefined,
      });
    });
    return logs;
  } catch {
    return [];
  }
}

export interface NotificationBackendStatus {
  emailProvider: string;
  emailMicroservice: string;
  emailConfigured: boolean;
  smsProvider: string;
  smsConfigured: boolean;
  limits: {
    maxPerRecipientPerDay: number;
    maxGlobalPerDay: number;
    globalSentToday: number;
  };
}

export async function fetchNotificationBackendStatus(): Promise<NotificationBackendStatus | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  try {
    const idToken = await user.getIdToken();
    const res = await fetchAdminApi('/api/admin/notifications/status', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return null;
    const d = (await res.json()) as Record<string, unknown>;
    const limits =
      d.limits && typeof d.limits === 'object' ? (d.limits as Record<string, unknown>) : {};
    return {
      emailProvider: String(d.emailProvider || 'log-only'),
      emailMicroservice: String(d.emailMicroservice || 'not-configured'),
      emailConfigured: Boolean(d.emailConfigured),
      smsProvider: String(d.smsProvider || 'log-only'),
      smsConfigured: Boolean(d.smsConfigured),
      limits: {
        maxPerRecipientPerDay: Number(limits.maxPerRecipientPerDay) || 5,
        maxGlobalPerDay: Number(limits.maxGlobalPerDay) || 500,
        globalSentToday: Number(limits.globalSentToday) || 0,
      },
    };
  } catch {
    return null;
  }
}

export async function dispatchAdminNotifications(params: {
  audience: 'single' | 'multi' | 'all';
  channels: Array<'email' | 'sms'>;
  subject: string;
  message: string;
  templateKey: string;
  recipients: Array<{
    uid: string;
    displayLabel: string;
    email?: string;
    mobileNumber?: string;
    smsOptIn?: boolean;
    emailOptIn?: boolean;
    planId?: string;
  }>;
}): Promise<{
  logRecord: NotificationLogRecord;
  emailMode: string;
  smsMode: string;
  results: Array<{ uid: string; emailStatus?: string; smsStatus?: string }>;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Owner admin sign-in required.');
  }
  const idToken = await user.getIdToken();
  const res = await fetchAdminApi('/api/admin/notifications/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      audience: params.audience,
      channels: params.channels,
      subject: params.subject,
      message: params.message,
      templateKey: params.templateKey,
      recipients: params.recipients,
    }),
  });

  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      String(body.message || body.error || `Notification dispatch failed (${res.status}).`)
    );
  }

  const logId = `nlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const safeChannels: Array<'email' | 'sms'> = params.channels.length
    ? params.channels.slice(0, 2)
    : ['email'];
  const recipientCount = Math.max(
    0,
    Math.min(500, Math.round(Number(body.recipientCount) || params.recipients.length))
  );
  const emailSentCount = Math.max(0, Math.min(500, Math.round(Number(body.emailSentCount) || 0)));
  const smsSentCount = Math.max(0, Math.min(500, Math.round(Number(body.smsSentCount) || 0)));
  const failedCount = Math.max(0, Math.min(500, Math.round(Number(body.failedCount) || 0)));
  const mode = String(body.mode || 'sandbox').slice(0, 32) || 'sandbox';
  const subject = String(params.subject || '').trim().slice(0, 160);
  const messagePreview =
    String(params.message || '').trim().replace(/\s+/g, ' ').slice(0, 240) ||
    'Notification dispatched';
  const templateKey =
    String(params.templateKey || 'custom').trim().slice(0, 64) || 'custom';
  const sentByEmail = String(user.email || OWNER_ADMIN_EMAIL).slice(0, 160);

  try {
    await setDoc(doc(db, 'notification_logs', logId), {
      logId,
      audience: params.audience,
      channels: safeChannels,
      recipientCount,
      emailSentCount,
      smsSentCount,
      failedCount,
      subject,
      messagePreview,
      templateKey,
      sentBy: user.uid,
      sentByEmail,
      mode,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notification_logs/${logId}`);
  }

  return {
    logRecord: {
      logId,
      audience: params.audience,
      channels: safeChannels,
      recipientCount,
      emailSentCount,
      smsSentCount,
      failedCount,
      subject,
      messagePreview,
      templateKey,
      sentBy: user.uid,
      sentByEmail,
      mode,
      createdAtIso: new Date().toISOString(),
    },
    emailMode: String(body.emailMode || 'log-only'),
    smsMode: String(body.smsMode || 'log-only'),
    results: Array.isArray(body.results)
      ? (body.results as Array<{ uid: string; emailStatus?: string; smsStatus?: string }>)
      : [],
  };
}

export async function loadAdminsAllowlist(): Promise<AdminTeamMember[]> {
  const adminUser = auth.currentUser;
  if (!adminUser || !adminUser.emailVerified) return [];
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
    const items: AdminTeamMember[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const createdAt = d.createdAt?.toDate ? d.createdAt.toDate() : null;
      items.push({
        uid: String(d.uid || docSnap.id),
        email: String(d.email || ''),
        role: d.role === 'owner' ? 'owner' : 'admin',
        addedBy: String(d.addedBy || ''),
        createdAtIso: createdAt ? createdAt.toISOString() : undefined,
      });
    });
    return items;
  } catch {
    return [];
  }
}

export async function addCoAdmin(params: {
  uid: string;
  email: string;
  role?: 'owner' | 'admin';
}): Promise<AdminTeamMember> {
  const adminUser = auth.currentUser;
  if (!adminUser || !adminUser.emailVerified) {
    throw new Error('Owner admin sign-in required.');
  }
  const uid = params.uid.trim();
  const email = params.email.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new Error('Enter a valid Firebase UID (letters, numbers, underscore, or hyphen).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) {
    throw new Error('Enter a valid co-admin email address.');
  }
  const role: 'owner' | 'admin' = params.role === 'owner' ? 'owner' : 'admin';
  const path = `admins/${uid}`;
  try {
    await setDoc(doc(db, 'admins', uid), {
      uid,
      email,
      role,
      addedBy: adminUser.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return {
    uid,
    email,
    role,
    addedBy: adminUser.uid,
    createdAtIso: new Date().toISOString(),
  };
}

export async function removeCoAdmin(uid: string): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser || !adminUser.emailVerified) {
    throw new Error('Owner admin sign-in required.');
  }
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const DEFAULT_PRIORITY_ORDER: DataProviderMode[] = ['in_memory', 'postgres_pgvector', 'firestore'];

function normalizeDataProviderStatusReport(raw: unknown): DataProviderStatusReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const rawProviders = d.providers;
  const providersList: DataProviderStatusReport['providers'] = [];

  if (Array.isArray(rawProviders)) {
    for (const item of rawProviders) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const source = p.source;
      if (source !== 'in_memory' && source !== 'postgres_pgvector' && source !== 'firestore') {
        continue;
      }
      providersList.push({
        source,
        label: String(p.label || source),
        available: Boolean(p.available),
        configured: Boolean(p.configured),
        schemeCount: Number(p.schemeCount) || 0,
        vectorCount: Number(p.vectorCount) || 0,
        pgVectorEnabled: typeof p.pgVectorEnabled === 'boolean' ? p.pgVectorEnabled : undefined,
        latencyMs: typeof p.latencyMs === 'number' ? p.latencyMs : undefined,
        lastSyncIso: typeof p.lastSyncIso === 'string' ? p.lastSyncIso : undefined,
        reason: typeof p.reason === 'string' ? p.reason : undefined,
      });
    }
  } else if (rawProviders && typeof rawProviders === 'object') {
    for (const [k, item] of Object.entries(rawProviders as Record<string, unknown>)) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const source = p.source || k;
      if (source !== 'in_memory' && source !== 'postgres_pgvector' && source !== 'firestore') {
        continue;
      }
      providersList.push({
        source,
        label: String(p.label || source),
        available: Boolean(p.available),
        configured: Boolean(p.configured),
        schemeCount: Number(p.schemeCount) || 0,
        vectorCount: Number(p.vectorCount) || 0,
        pgVectorEnabled: typeof p.pgVectorEnabled === 'boolean' ? p.pgVectorEnabled : undefined,
        latencyMs: typeof p.latencyMs === 'number' ? p.latencyMs : undefined,
        lastSyncIso: typeof p.lastSyncIso === 'string' ? p.lastSyncIso : undefined,
        reason: typeof p.reason === 'string' ? p.reason : undefined,
      });
    }
  }

  const activeSource =
    d.activeSource === 'postgres_pgvector' || d.activeSource === 'firestore'
      ? d.activeSource
      : 'in_memory';

  return {
    requestedMode: normalizeDataProviderMode(d.requestedMode ?? d.configuredMode),
    activeSource,
    fallbackUsed: Boolean(d.fallbackUsed),
    reason: String(d.reason || d.decisionReason || 'Auto priority active (Path A In-Memory first).'),
    priorityOrder: Array.isArray(d.priorityOrder)
      ? d.priorityOrder.filter(
          (s): s is 'in_memory' | 'postgres_pgvector' | 'firestore' =>
            s === 'in_memory' || s === 'postgres_pgvector' || s === 'firestore'
        )
      : (DEFAULT_PRIORITY_ORDER.slice(0) as Array<'in_memory' | 'postgres_pgvector' | 'firestore'>),
    cacheTtlMinutes: normalizeDataCacheTtlMinutes(d.cacheTtlMinutes),
    syncNonce: sanitizeDataSyncNonce(d.syncNonce),
    lastSyncIso: String(d.lastSyncIso || d.lastGlobalSyncIso || new Date().toISOString()),
    providers: providersList,
  };
}

export async function fetchDataProviderStatus(
  forceProbe = false
): Promise<DataProviderStatusReport | null> {
  try {
    const qs = forceProbe ? '?probe=1' : '';
    const res = await fetchAdminApi(`/api/data-provider/status${qs}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    return normalizeDataProviderStatusReport(json);
  } catch {
    return null;
  }
}

export async function syncAllDataProviders(params: {
  mode?: DataProviderMode;
  cacheTtlMinutes?: number;
  syncNonce?: string;
  schemes?: unknown[];
  vectors?: unknown[];
  config?: Record<string, unknown>;
  pullFromFirestoreIfEmpty?: boolean;
}): Promise<{
  ok: boolean;
  syncNonce: string;
  schemeCount: number;
  vectorCount: number;
  postgresSynced: boolean;
  status: DataProviderStatusReport;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Owner admin sign-in required to sync data engines.');
  }
  const idToken = await user.getIdToken();
  const res = await fetchAdminApi('/api/admin/data-provider/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      ...params,
      pullFromFirestoreIfEmpty: params.pullFromFirestoreIfEmpty ?? true,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(body.error || body.message || `Data engine sync failed (${res.status}).`));
  }
  const normalizedStatus = normalizeDataProviderStatusReport(body.status);
  const inMemoryEntry = normalizedStatus?.providers.find((p) => p.source === 'in_memory');
  return {
    ok: Boolean(body.ok ?? true),
    syncNonce: normalizedStatus?.syncNonce || sanitizeDataSyncNonce(body.syncNonce || params.syncNonce),
    schemeCount:
      Number(body.schemeCount) ||
      inMemoryEntry?.schemeCount ||
      (Array.isArray(params.schemes) ? params.schemes.length : 0),
    vectorCount:
      Number(body.vectorCount) ||
      inMemoryEntry?.vectorCount ||
      (Array.isArray(params.vectors) ? params.vectors.length : 0),
    postgresSynced: Boolean(body.postgresSynced),
    status: normalizedStatus || {
      requestedMode: params.mode || 'auto',
      activeSource: 'in_memory',
      fallbackUsed: false,
      reason: 'Synced.',
      priorityOrder: ['in_memory', 'postgres_pgvector', 'firestore'],
      cacheTtlMinutes: normalizeDataCacheTtlMinutes(params.cacheTtlMinutes),
      syncNonce: sanitizeDataSyncNonce(params.syncNonce),
      lastSyncIso: new Date().toISOString(),
      providers: [],
    },
  };
}



