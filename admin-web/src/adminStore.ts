import {
  collection,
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
  type BillingCycle,
  type BillingLedgerRecord,
  type MonetizationConfig,
  type PaymentMode,
  type PlanId,
  type UserAnalyticsRecord,
  type UserSubscriptionState,
} from './monetization';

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
      updatedAtLabel: updatedAt
        ? updatedAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
        : undefined,
    };
  } catch {
    return DEFAULT_MONETIZATION_CONFIG;
  }
}

export async function saveMonetizationConfig(config: MonetizationConfig): Promise<void> {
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

