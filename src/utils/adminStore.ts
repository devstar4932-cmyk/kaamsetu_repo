import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_MONETIZATION_CONFIG,
  createDefaultSubscription,
  getCurrentUsageMonth,
  getPlanPriceInr,
  normalizePlanServices,
  normalizeSubscriptionForMonth,
  sanitizeDisplayLabel,
  type BillingCycle,
  type BillingLedgerRecord,
  type MonetizationConfig,
  type PaymentMode,
  type PlanId,
  type UserSubscriptionState,
} from './monetization';
import {
  normalizeDataCacheTtlMinutes,
  normalizeDataProviderMode,
  sanitizeDataSyncNonce,
} from './dataProviderRouting';

const LOCAL_USAGE_KEY = 'kaamsetu_guest_usage_v1';

export function loadGuestSubscription(): UserSubscriptionState {
  try {
    const raw = window.localStorage.getItem(LOCAL_USAGE_KEY);
    if (!raw) return createDefaultSubscription();
    const parsed = JSON.parse(raw) as Partial<UserSubscriptionState>;
    return normalizeSubscriptionForMonth({
      ...createDefaultSubscription(),
      ...parsed,
      planId: 'free',
      paymentMode: 'free',
      amountInr: 0,
    });
  } catch {
    return createDefaultSubscription();
  }
}

export function saveGuestSubscription(sub: UserSubscriptionState): void {
  try {
    window.localStorage.setItem(LOCAL_USAGE_KEY, JSON.stringify(sub));
  } catch {
    // Ignore storage quota errors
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
      freeVoiceQueryLimit: Number.isFinite(Number(d.freeVoiceQueryLimit)) ? Number(d.freeVoiceQueryLimit) : 5,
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
      dataCacheTtlMinutes: normalizeDataCacheTtlMinutes(d.dataCacheTtlMinutes, 360),
      dataSyncNonce:
        typeof d.dataSyncNonce === 'string' ? sanitizeDataSyncNonce(d.dataSyncNonce) : 'v1_boot',
      updatedAtLabel: updatedAt
        ? updatedAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
        : undefined,
    };
  } catch {
    return DEFAULT_MONETIZATION_CONFIG;
  }
}

export function parseSubscriptionDocData(d?: DocumentData): UserSubscriptionState {
  if (!d) return createDefaultSubscription();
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
}

export async function loadUserSubscription(uid: string): Promise<UserSubscriptionState> {
  const path = `users/${uid}/subscription/current`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'subscription', 'current'));
    if (!snap.exists()) return createDefaultSubscription();
    return parseSubscriptionDocData(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToUserSubscription(
  uid: string,
  onNext: (sub: UserSubscriptionState) => void
): () => void {
  const path = `users/${uid}/subscription/current`;
  const ref = doc(db, 'users', uid, 'subscription', 'current');
  return onSnapshot(
    ref,
    (snap) => {
      onNext(snap.exists() ? parseSubscriptionDocData(snap.data()) : createDefaultSubscription());
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Structured error already logged by handleFirestoreError
      }
    }
  );
}

export async function saveUserSubscription(
  uid: string,
  sub: UserSubscriptionState
): Promise<void> {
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
      const updatePayload = { ...basePayload };
      delete (updatePayload as Record<string, unknown>).ownerId;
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

export async function upsertUserAnalyticsProfile(params: {
  uid: string;
  displayLabel: string;
  planId: PlanId;
  language: string;
  lastSchemeId: string;
  lastSchemeName: string;
  docScansCount: number;
  voiceQueriesCount: number;
  officialChecksCount: number;
  sessionsCount: number;
}): Promise<void> {
  const path = `user_analytics/${params.uid}`;
  const ref = doc(db, 'user_analytics', params.uid);
  const safeLang = /^[a-z]{2,4}$/.test(params.language) ? params.language : 'en';
  const safeSchemeId =
    params.lastSchemeId
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .slice(0, 64) || 'pm_kisan';

  const basePayload = {
    ownerId: params.uid,
    displayLabel: params.displayLabel.trim().slice(0, 80) || 'Citizen User',
    planId: params.planId,
    language: safeLang,
    lastSchemeId: safeSchemeId,
    lastSchemeName: params.lastSchemeName.trim().slice(0, 160) || 'PM-KISAN Samman Nidhi',
    docScansCount: Math.max(0, Math.min(100000, Math.round(params.docScansCount))),
    voiceQueriesCount: Math.max(0, Math.min(100000, Math.round(params.voiceQueriesCount))),
    officialChecksCount: Math.max(0, Math.min(100000, Math.round(params.officialChecksCount))),
    sessionsCount: Math.max(0, Math.min(10000, Math.round(params.sessionsCount))),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const updatePayload = { ...basePayload };
      delete (updatePayload as Record<string, unknown>).ownerId;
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

export async function activateSubscriptionCheckout(params: {
  planId: 'plus' | 'csc_partner';
  billingCycle: BillingCycle;
  paymentMode: 'razorpay' | 'test_upi' | 'test_card';
  verifiedTxId?: string;
  verifiedAmountInr?: number;
  config: MonetizationConfig;
  currentSub: UserSubscriptionState;
  language: string;
  lastSchemeId: string;
  lastSchemeName: string;
}): Promise<{ subscription: UserSubscriptionState; txId: string }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with Google to activate your subscription.');
  }

  const amountInr =
    typeof params.verifiedAmountInr === 'number' && params.verifiedAmountInr > 0
      ? Math.round(params.verifiedAmountInr)
      : getPlanPriceInr(params.planId, params.billingCycle, params.config);
  const nextSub: UserSubscriptionState = {
    ...normalizeSubscriptionForMonth(params.currentSub),
    planId: params.planId,
    billingCycle: params.billingCycle,
    status: 'active',
    amountInr,
    paymentMode: params.paymentMode,
  };

  await saveUserSubscription(user.uid, nextSub);

  const sanitizedTx = (params.verifiedTxId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 120);
  const txId =
    sanitizedTx.length >= 4
      ? sanitizedTx
      : `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const customerLabel = sanitizeDisplayLabel(user.displayName, user.email);
  try {
    await setDoc(doc(db, 'billing_ledger', txId), {
      txId,
      ownerId: user.uid,
      customerLabel,
      planId: params.planId,
      billingCycle: params.billingCycle,
      amountInr,
      paymentMode: params.paymentMode,
      status: 'succeeded',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `billing_ledger/${txId}`);
  }

  await upsertUserAnalyticsProfile({
    uid: user.uid,
    displayLabel: customerLabel,
    planId: nextSub.planId,
    language: params.language,
    lastSchemeId: params.lastSchemeId,
    lastSchemeName: params.lastSchemeName,
    docScansCount: nextSub.docScansUsed,
    voiceQueriesCount: nextSub.voiceQueriesUsed,
    officialChecksCount: nextSub.officialChecksUsed,
    sessionsCount: 1,
  });

  return { subscription: nextSub, txId };
}

export async function downgradeToFreePlan(params: {
  currentSub: UserSubscriptionState;
  language: string;
  lastSchemeId: string;
  lastSchemeName: string;
}): Promise<UserSubscriptionState> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in first.');
  }
  const nextSub: UserSubscriptionState = {
    ...normalizeSubscriptionForMonth(params.currentSub),
    planId: 'free',
    billingCycle: 'monthly',
    status: 'active',
    amountInr: 0,
    paymentMode: 'free',
  };
  await saveUserSubscription(user.uid, nextSub);
  await upsertUserAnalyticsProfile({
    uid: user.uid,
    displayLabel: sanitizeDisplayLabel(user.displayName, user.email),
    planId: 'free',
    language: params.language,
    lastSchemeId: params.lastSchemeId,
    lastSchemeName: params.lastSchemeName,
    docScansCount: nextSub.docScansUsed,
    voiceQueriesCount: nextSub.voiceQueriesUsed,
    officialChecksCount: nextSub.officialChecksUsed,
    sessionsCount: 1,
  });
  return nextSub;
}

/**
 * Loads up to 25 billing receipt entries owned by the authenticated user.
 * Uses `where('ownerId', '==', uid)` to satisfy firestore.rules list access.
 */
export async function loadUserBillingHistory(uid: string): Promise<BillingLedgerRecord[]> {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return [];
  const path = 'billing_ledger';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    const rows: BillingLedgerRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.txId !== 'string') return;
      const createdAt = d.createdAt?.toDate ? d.createdAt.toDate() : null;
      const planId = d.planId === 'csc_partner' ? 'csc_partner' : 'plus';
      const billingCycle: BillingCycle = d.billingCycle === 'yearly' ? 'yearly' : 'monthly';
      const paymentMode =
        d.paymentMode === 'razorpay' ||
        d.paymentMode === 'test_upi' ||
        d.paymentMode === 'test_card' ||
        d.paymentMode === 'admin_grant'
          ? d.paymentMode
          : 'test_upi';
      rows.push({
        txId: d.txId,
        ownerId: String(d.ownerId || uid),
        customerLabel: String(d.customerLabel || 'Citizen User'),
        planId,
        billingCycle,
        amountInr: Math.max(0, Math.round(Number(d.amountInr) || 0)),
        paymentMode,
        status: d.status === 'refunded' ? 'refunded' : 'succeeded',
        createdAtIso: createdAt ? createdAt.toISOString() : undefined,
      });
    });
    return rows.sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

