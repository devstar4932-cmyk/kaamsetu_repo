import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  isValidEmailAddress,
  maskMobileNumber,
  normalizeMobileNumber,
} from './src/utils/contactValidation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OWNER_ADMIN_EMAIL = 'myuniverse1008@gmail.com';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null = null;
function loadFirebaseAppletConfig(): FirebaseAppletConfig | null {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;

  let fileParsed: Partial<FirebaseAppletConfig> = {};
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf-8');
    fileParsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
  } catch {
    // Optional when running from env vars or isolated unit tests
  }

  const projectId = (
    process.env.GCP_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    fileParsed.projectId ||
    ''
  ).trim();
  const apiKey = (
    process.env.FIREBASE_WEB_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    fileParsed.apiKey ||
    ''
  ).trim();
  const firestoreDatabaseId = (
    process.env.FIRESTORE_DATABASE_ID ||
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    fileParsed.firestoreDatabaseId ||
    '(default)'
  ).trim();

  if (projectId && apiKey && firestoreDatabaseId) {
    cachedFirebaseConfig = { projectId, apiKey, firestoreDatabaseId };
    return cachedFirebaseConfig;
  }
  return null;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  token: string;
}

export interface VerifiedAdminCaller {
  uid: string;
  email: string;
}

export async function verifyFirebaseUserToken(authHeader?: string): Promise<VerifiedFirebaseUser> {
  const token = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!token || token.length < 20) {
    throw new Error('Missing or invalid Authorization Bearer token.');
  }
  const fbCfg = loadFirebaseAppletConfig();
  if (!fbCfg) {
    throw new Error('Firebase configuration is unavailable on the server.');
  }

  const lookupResp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbCfg.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    }
  );
  if (!lookupResp.ok) {
    throw new Error('Firebase ID token verification failed.');
  }
  const lookupData = (await lookupResp.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const fbUser = lookupData.users?.[0];
  if (!fbUser?.localId || !fbUser.email || !fbUser.emailVerified) {
    throw new Error('Verified Google account required.');
  }

  return {
    uid: fbUser.localId,
    email: fbUser.email.trim().toLowerCase(),
    token,
  };
}

export async function verifyAdminFirebaseToken(authHeader?: string): Promise<VerifiedAdminCaller> {
  const fbCfg = loadFirebaseAppletConfig();
  if (!fbCfg) {
    throw new Error('Firebase configuration is unavailable on the server.');
  }
  const { uid, email, token } = await verifyFirebaseUserToken(authHeader);
  if (email === OWNER_ADMIN_EMAIL) {
    return { uid, email };
  }

  // Also check /admins/{uid} allowlist document in Firestore using caller's ID token
  const adminDocUrl =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fbCfg.projectId)}` +
    `/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(uid)}`;
  const adminResp = await fetch(adminDocUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!adminResp.ok) {
    throw new Error('Owner Admin privileges required.');
  }
  return { uid, email };
}

const pendingSmsReceipts = new Map<string, { orderId: string; expiresAtMs: number }>();

export function recordVerifiedPaymentReceipt(txId: string, orderId: string): void {
  const cleanTx = String(txId || '').trim();
  const cleanOrder = String(orderId || '').trim();
  if (!cleanTx || !cleanOrder) return;
  const now = Date.now();
  if (pendingSmsReceipts.size >= 2000) {
    for (const [k, v] of pendingSmsReceipts.entries()) {
      if (v.expiresAtMs < now) pendingSmsReceipts.delete(k);
    }
    if (pendingSmsReceipts.size >= 2000) {
      pendingSmsReceipts.clear();
    }
  }
  pendingSmsReceipts.set(cleanTx, { orderId: cleanOrder, expiresAtMs: now + 15 * 60 * 1000 });
}

export function consumeVerifiedPaymentReceipt(txId?: string, orderId?: string): boolean {
  const cleanTx = String(txId || '').trim();
  const cleanOrder = String(orderId || '').trim();
  if (!cleanTx || !cleanOrder) return false;
  const entry = pendingSmsReceipts.get(cleanTx);
  if (!entry) return false;
  pendingSmsReceipts.delete(cleanTx);
  return entry.expiresAtMs >= Date.now() && entry.orderId === cleanOrder;
}

export async function isAuthorizedSyncJobRequest(params: {
  configuredSecret?: string;
  providedSecret?: string;
  authHeader?: string;
  adminVerifier?: (authHeader?: string) => Promise<VerifiedAdminCaller>;
}): Promise<{ authorized: boolean; reason?: string }> {
  const configured = String(params.configuredSecret || '').trim();
  const provided = String(params.providedSecret || '').trim();
  if (configured && provided) {
    const expectedBuf = Buffer.from(configured);
    const actualBuf = Buffer.from(provided);
    if (expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      return { authorized: true };
    }
  }
  const verifyAdmin = params.adminVerifier || verifyAdminFirebaseToken;
  if (typeof params.authHeader === 'string' && params.authHeader.startsWith('Bearer ')) {
    try {
      await verifyAdmin(params.authHeader);
      return { authorized: true };
    } catch (err) {
      return {
        authorized: false,
        reason: err instanceof Error ? err.message : 'Owner Admin authentication failed.',
      };
    }
  }
  return {
    authorized: false,
    reason: 'Valid X-Sync-Secret header or Owner Admin authentication required.',
  };
}

export interface NotificationProviderStatus {
  emailProvider: 'resend-https' | 'microservice' | 'log-only';
  smsProvider: 'twilio' | 'msg91' | 'log-only';
  emailConfigured: boolean;
  smsConfigured: boolean;
  limits: {
    maxGlobalPerDay: number;
    maxPerRecipientPerDay: number;
    globalSentToday: number;
    smsSentToday: number;
    emailSentToday: number;
    globalRemainingToday: number;
  };
}

class DailyDispatchLimiter {
  private dateKey = '';
  private globalCount = 0;
  private emailCount = 0;
  private smsCount = 0;
  private perTargetCounts = new Map<string, number>();

  private rolloverIfNeeded() {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.dateKey) {
      this.dateKey = today;
      this.globalCount = 0;
      this.emailCount = 0;
      this.smsCount = 0;
      this.perTargetCounts.clear();
    }
  }

  private getMaxGlobal(): number {
    return Math.max(10, Math.min(50000, Number(process.env.NOTIFICATION_MAX_GLOBAL_PER_DAY) || 500));
  }

  private getMaxPerRecipient(): number {
    return Math.max(1, Math.min(50, Number(process.env.NOTIFICATION_MAX_PER_RECIPIENT_PER_DAY) || 5));
  }

  tryConsume(channel: 'email' | 'sms', recipientKey: string): { allowed: boolean; reason?: string } {
    this.rolloverIfNeeded();
    const maxGlobal = this.getMaxGlobal();
    const maxPer = this.getMaxPerRecipient();
    if (this.globalCount >= maxGlobal) {
      return { allowed: false, reason: `Daily global limit (${maxGlobal}) reached.` };
    }
    const key = `${channel}:${recipientKey.toLowerCase()}`;
    const used = this.perTargetCounts.get(key) || 0;
    if (used >= maxPer) {
      return {
        allowed: false,
        reason: `Daily per-recipient ${channel.toUpperCase()} limit (${maxPer}) reached.`,
      };
    }
    this.globalCount += 1;
    if (channel === 'email') this.emailCount += 1;
    else this.smsCount += 1;
    this.perTargetCounts.set(key, used + 1);
    return { allowed: true };
  }

  snapshot() {
    this.rolloverIfNeeded();
    const maxGlobal = this.getMaxGlobal();
    return {
      maxGlobalPerDay: maxGlobal,
      maxPerRecipientPerDay: this.getMaxPerRecipient(),
      globalSentToday: this.globalCount,
      smsSentToday: this.smsCount,
      emailSentToday: this.emailCount,
      globalRemainingToday: Math.max(0, maxGlobal - this.globalCount),
    };
  }
}

export const notificationLimiter = new DailyDispatchLimiter();

export function getNotificationProviderStatus(): NotificationProviderStatus {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const notifServiceUrl = (process.env.NOTIFICATION_SERVICE_URL || '').trim();
  const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const msg91Key = (process.env.MSG91_AUTH_KEY || '').trim();

  const emailProvider: NotificationProviderStatus['emailProvider'] = resendKey
    ? 'resend-https'
    : notifServiceUrl
      ? 'microservice'
      : 'log-only';

  const smsProvider: NotificationProviderStatus['smsProvider'] =
    twilioSid && twilioToken && twilioFrom
      ? 'twilio'
      : msg91Key
        ? 'msg91'
        : 'log-only';

  return {
    emailProvider,
    smsProvider,
    emailConfigured: emailProvider !== 'log-only',
    smsConfigured: smsProvider !== 'log-only',
    limits: notificationLimiter.snapshot(),
  };
}

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildBroadcastEmailHtml(params: {
  recipientName: string;
  subject: string;
  message: string;
}): string {
  const safeName = escapeHtml(params.recipientName || 'KaamSetu Citizen');
  const safeSubject = escapeHtml(params.subject);
  const safeBody = escapeHtml(params.message).replace(/\n/g, '<br/>');
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f7f5f0;font-family:Arial,Helvetica,sans-serif;color:#17211f;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d9d6ce;border-radius:16px;padding:28px;">
    <div style="font-size:12px;font-weight:700;color:#0f5c4d;letter-spacing:0.04em;text-transform:uppercase;">KaamSetu · Official Update</div>
    <h1 style="margin:10px 0 10px;font-size:20px;color:#17211f;">${safeSubject}</h1>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#17211f;">Namaste ${safeName},</p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#3d4946;">${safeBody}</p>
    <p style="margin:18px 0 0;padding-top:14px;border-top:1px solid #e5e2da;font-size:12px;line-height:1.5;color:#6b7572;">
      KaamSetu is an independent civic scheme preparation assistant and never stores Aadhaar numbers, bank credentials, or OTPs.
    </p>
  </div>
</body>
</html>`;
}

export async function dispatchEmailNotification(params: {
  toEmail: string;
  recipientName: string;
  subject: string;
  message: string;
}): Promise<{ ok: boolean; provider: string; error?: string }> {
  const email = params.toEmail.trim();
  if (!isValidEmailAddress(email)) {
    return { ok: false, provider: 'none', error: 'Invalid recipient email.' };
  }
  const limit = notificationLimiter.tryConsume('email', email);
  if (!limit.allowed) {
    return { ok: false, provider: 'rate-limited', error: limit.reason };
  }

  const cleanSubject = params.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 160) || 'KaamSetu Notification';
  const cleanMessage = params.message.trim().slice(0, 1500);
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.EMAIL_FROM || 'no-reply@kaamsetu.in').trim();
  const fromName = (process.env.EMAIL_FROM_NAME || 'KaamSetu Updates').replace(/[\r\n<>]+/g, '').trim();

  if (resendKey) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${fromName} <${fromEmail}>`,
          to: [email],
          subject: cleanSubject,
          html: buildBroadcastEmailHtml({
            recipientName: params.recipientName,
            subject: cleanSubject,
            message: cleanMessage,
          }),
          text: `Namaste ${params.recipientName || 'Citizen'},\n\n${cleanMessage}\n\n— KaamSetu Team`,
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        return { ok: false, provider: 'resend-https', error: `Resend HTTP ${resp.status}: ${errText.slice(0, 120)}` };
      }
      return { ok: true, provider: 'resend-https' };
    } catch (err) {
      return {
        ok: false,
        provider: 'resend-https',
        error: err instanceof Error ? err.message : 'Resend request failed.',
      };
    }
  }

  console.info(
    `[LOG-ONLY EMAIL] to=${email.slice(0, 2)}***@${email.split('@')[1] || '***'} | subject=${cleanSubject}`
  );
  return { ok: true, provider: 'log-only' };
}

export async function dispatchSmsNotification(params: {
  toPhone: string;
  message: string;
}): Promise<{ ok: boolean; provider: string; error?: string }> {
  const norm = normalizeMobileNumber(params.toPhone);
  if (!norm.valid) {
    return { ok: false, provider: 'none', error: norm.error || 'Invalid mobile number.' };
  }
  const limit = notificationLimiter.tryConsume('sms', norm.normalized);
  if (!limit.allowed) {
    return { ok: false, provider: 'rate-limited', error: limit.reason };
  }

  const cleanText = params.message.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 480);
  const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const msg91Key = (process.env.MSG91_AUTH_KEY || '').trim();
  const msg91Sender = (process.env.MSG91_SENDER_ID || 'KMSETU').trim().slice(0, 6);
  const msg91TemplateId = (process.env.MSG91_TEMPLATE_ID || '').trim();

  if (twilioSid && twilioToken && twilioFrom) {
    try {
      const form = new URLSearchParams({
        To: norm.normalized,
        From: twilioFrom,
        Body: cleanText,
      });
      const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        }
      );
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        return { ok: false, provider: 'twilio', error: `Twilio HTTP ${resp.status}: ${errText.slice(0, 120)}` };
      }
      return { ok: true, provider: 'twilio' };
    } catch (err) {
      return {
        ok: false,
        provider: 'twilio',
        error: err instanceof Error ? err.message : 'Twilio SMS failed.',
      };
    }
  }

  if (msg91Key) {
    try {
      const mobileDigits = norm.normalized.replace(/^\+/, '');
      const resp = await fetch('https://control.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: {
          authkey: msg91Key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          template_id: msg91TemplateId || undefined,
          sender: msg91Sender,
          short_url: '0',
          recipients: [{ mobiles: mobileDigits, message: cleanText }],
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        return { ok: false, provider: 'msg91', error: `MSG91 HTTP ${resp.status}: ${errText.slice(0, 120)}` };
      }
      return { ok: true, provider: 'msg91' };
    } catch (err) {
      return {
        ok: false,
        provider: 'msg91',
        error: err instanceof Error ? err.message : 'MSG91 SMS failed.',
      };
    }
  }

  console.info(
    `[LOG-ONLY SMS] to=${maskMobileNumber(norm.normalized)} | chars=${cleanText.length} | body=${cleanText.slice(0, 80)}`
  );
  return { ok: true, provider: 'log-only' };
}
