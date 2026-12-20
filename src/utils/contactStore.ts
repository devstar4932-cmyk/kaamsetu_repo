import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { isValidEmailAddress, maskMobileNumber, normalizeMobileNumber } from './contactValidation';
import { sanitizeDisplayLabel, type PlanId } from './monetization';

export interface UserPrivateContact {
  email: string;
  mobileNumber: string;
  smsOptIn: boolean;
  emailOptIn: boolean;
  updatedAtIso?: string;
}

export const EMPTY_USER_CONTACT: UserPrivateContact = {
  email: '',
  mobileNumber: '',
  smsOptIn: true,
  emailOptIn: true,
};

export async function loadUserPrivateContact(uid: string): Promise<UserPrivateContact> {
  const path = `users/${uid}/private/contact`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'contact'));
    if (!snap.exists()) {
      return {
        ...EMPTY_USER_CONTACT,
        email: auth.currentUser?.email ? String(auth.currentUser.email).trim() : '',
      };
    }
    const d = snap.data();
    const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
    return {
      email: typeof d.email === 'string' ? d.email : '',
      mobileNumber: typeof d.mobileNumber === 'string' ? d.mobileNumber : '',
      smsOptIn: typeof d.smsOptIn === 'boolean' ? d.smsOptIn : true,
      emailOptIn: typeof d.emailOptIn === 'boolean' ? d.emailOptIn : true,
      updatedAtIso: updatedAt ? updatedAt.toISOString() : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPrivateContact(params: {
  uid: string;
  email?: string;
  mobileNumber: string;
  smsOptIn: boolean;
  emailOptIn?: boolean;
  analyticsContext?: {
    planId: PlanId;
    language: string;
    lastSchemeId: string;
    lastSchemeName: string;
    docScansCount: number;
    voiceQueriesCount: number;
    officialChecksCount: number;
    sessionsCount: number;
  };
}): Promise<UserPrivateContact> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.uid !== params.uid) {
    throw new Error('Please sign in with Google before saving contact details.');
  }

  const rawPhone = String(params.mobileNumber || '').trim();
  let normalizedPhone = '';
  if (rawPhone.length > 0) {
    const check = normalizeMobileNumber(rawPhone);
    if (!check.valid) {
      throw new Error(check.error || 'Enter a valid mobile number (e.g. 9876543210 or +919876543210).');
    }
    normalizedPhone = check.normalized;
  }

  const rawEmail = String(params.email ?? user.email ?? '').trim();
  const safeEmail = rawEmail && isValidEmailAddress(rawEmail) ? rawEmail.slice(0, 160) : '';
  const smsOptIn = Boolean(params.smsOptIn);
  const emailOptIn = typeof params.emailOptIn === 'boolean' ? params.emailOptIn : true;

  const contactPath = `users/${params.uid}/private/contact`;
  const contactRef = doc(db, 'users', params.uid, 'private', 'contact');

  try {
    const existing = await getDoc(contactRef);
    if (existing.exists()) {
      await updateDoc(contactRef, {
        email: safeEmail,
        mobileNumber: normalizedPhone,
        smsOptIn,
        emailOptIn,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(contactRef, {
        ownerId: params.uid,
        email: safeEmail,
        mobileNumber: normalizedPhone,
        smsOptIn,
        emailOptIn,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, contactPath);
  }

  // Sync non-PII masked status to user_analytics/{uid} so Admin Users tab shows SMS readiness cleanly
  const analyticsPath = `user_analytics/${params.uid}`;
  const analyticsRef = doc(db, 'user_analytics', params.uid);
  const hasMobile = normalizedPhone.length > 0;
  const mobileMasked = hasMobile ? maskMobileNumber(normalizedPhone).slice(0, 24) : '';

  try {
    const analyticsSnap = await getDoc(analyticsRef);
    if (analyticsSnap.exists()) {
      await updateDoc(analyticsRef, {
        hasMobile,
        mobileMasked,
        smsOptIn,
        updatedAt: serverTimestamp(),
      });
    } else {
      const ctx = params.analyticsContext;
      const safeLang = ctx?.language && /^[a-z]{2,4}$/.test(ctx.language) ? ctx.language : 'en';
      const safeSchemeId =
        (ctx?.lastSchemeId || 'pm_kisan')
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .slice(0, 64) || 'pm_kisan';
      await setDoc(analyticsRef, {
        ownerId: params.uid,
        displayLabel: sanitizeDisplayLabel(user.displayName, user.email),
        planId: ctx?.planId || 'free',
        language: safeLang,
        lastSchemeId: safeSchemeId,
        lastSchemeName: (ctx?.lastSchemeName || 'PM-KISAN Samman Nidhi').slice(0, 160),
        docScansCount: Math.max(0, Math.round(ctx?.docScansCount || 0)),
        voiceQueriesCount: Math.max(0, Math.round(ctx?.voiceQueriesCount || 0)),
        officialChecksCount: Math.max(0, Math.round(ctx?.officialChecksCount || 0)),
        sessionsCount: Math.max(1, Math.round(ctx?.sessionsCount || 1)),
        hasMobile,
        mobileMasked,
        smsOptIn,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, analyticsPath);
  }

  return {
    email: safeEmail,
    mobileNumber: normalizedPhone,
    smsOptIn,
    emailOptIn,
    updatedAtIso: new Date().toISOString(),
  };
}
