import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import { KaamSetuVectorDb, type VectorSchemeInput } from './vectorDb.ts';
import { DEFAULT_PLAN_SERVICES } from './src/utils/monetization.ts';
import { isValidEmailAddress, normalizeMobileNumber } from './src/utils/contactValidation.ts';
import {
  consumeVerifiedPaymentReceipt,
  dispatchEmailNotification,
  dispatchSmsNotification,
  getNotificationProviderStatus,
  isAuthorizedSyncJobRequest,
  recordVerifiedPaymentReceipt,
  verifyAdminFirebaseToken,
  verifyFirebaseUserToken,
} from './serverNotifications.ts';
import { KaamSetuDataOrchestrator } from './serverDataProvider.ts';
import type { DataProviderMode } from './src/utils/dataProviderRouting.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const apiOnlyMode = String(process.env.API_ONLY || '').toLowerCase() === 'true';

// Strict CORS origin allowlist for independently deployed Citizen & Admin frontends (never '*')
const DEFAULT_DEV_ORIGINS =
  'http://localhost:3000,http://localhost:3001,http://localhost:4173,http://localhost:5173,' +
  'http://127.0.0.1:3000,http://127.0.0.1:3001,http://127.0.0.1:4173,http://127.0.0.1:5173';
const ALLOWED_CORS_ORIGINS = new Set(
  [
    process.env.CORS_ALLOWED_ORIGINS || (isProduction ? '' : DEFAULT_DEV_ORIGINS),
    process.env.APP_URL || '',
    process.env.ADMIN_APP_URL || '',
    process.env.CITIZEN_APP_URL || '',
  ]
    .join(',')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => /^https?:\/\/[^/\s]+$/i.test(o))
);

function isOriginAllowed(origin: string): boolean {
  if (!origin) return false;
  if (ALLOWED_CORS_ORIGINS.has(origin)) return true;
  if (!isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?$/i.test(origin)) {
    return true;
  }
  if (/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\.cloudshell\.dev$/i.test(origin)) {
    return true;
  }
  if (/^https:\/\/ais-(dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.run\.app$/i.test(origin)) {
    return true;
  }
  return false;
}

// Ephemeral per-boot HMAC secret for minting short-lived voice session tokens
const VOICE_TOKEN_SECRET = process.env.VOICE_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface BackendScheme {
  id: string;
  name: string;
  shortName: string;
  level: string;
  stateCode: string;
  stateLabel: string;
  sector: string;
  summary: string;
  portalLabel: string;
  [key: string]: unknown;
}

// Load canonical scheme catalog strictly on the backend (43 Central + 28 States + 8 UTs)
const SCHEMES_PATH = path.resolve(__dirname, 'backend-data', 'schemes.json');
const BACKEND_SCHEMES: BackendScheme[] = JSON.parse(fs.readFileSync(SCHEMES_PATH, 'utf-8')) as BackendScheme[];

// Zero-token 256-dim local Vector DB initialized deterministically at boot (0 Gemini tokens)
const vectorDb = new KaamSetuVectorDb();
vectorDb.upsertAll(BACKEND_SCHEMES as unknown as VectorSchemeInput[]);

// Multi-source data orchestrator: Path A (In-Memory) > PostgreSQL + pgvector > Cloud Firestore
const dataOrchestrator = new KaamSetuDataOrchestrator(BACKEND_SCHEMES, vectorDb);
void dataOrchestrator.ensureBootHydrated().catch(() => undefined);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Dedicated v1beta clients for Gemini 3.8 TTS, Gemini 3.5 Transcribe, and Gemini 4 Live
const audioAi =
  process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

const liveAi = audioAi;

interface VoiceSessionPayload {
  sid: string;
  schemeName: string;
  schemePortal: string;
  languageName: string;
  checklistSummary: string;
  exp: number;
}

function mintVoiceSessionToken(payload: Omit<VoiceSessionPayload, 'sid' | 'exp'>): {
  token: string;
  sessionId: string;
  expiresAt: string;
} {
  const sid = crypto.randomUUID();
  const exp = Date.now() + 5 * 60 * 1000; // 5-minute ephemeral token
  const full: VoiceSessionPayload = { sid, ...payload, exp };
  const bodyB64 = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', VOICE_TOKEN_SECRET)
    .update(bodyB64)
    .digest('base64url');
  return {
    token: `${bodyB64}.${sig}`,
    sessionId: sid,
    expiresAt: new Date(exp).toISOString(),
  };
}

function verifyVoiceSessionToken(token: string): VoiceSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sig] = parts;
  const expected = crypto
    .createHmac('sha256', VOICE_TOKEN_SECRET)
    .update(bodyB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf-8')) as VoiceSessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function redactPII(text: string): string {
  return text
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED-ID]')
    .replace(/\b\d{11,18}\b/g, '[REDACTED-NUMBER]')
    .replace(/(otp\s*[:=-]?\s*)\d{4,6}/gi, '$1[REDACTED]');
}

function detectPIIWarning(text: string): string | null {
  const cleaned = text.replace(/[\s-]/g, '');
  if (/\b\d{12}\b/.test(cleaned)) {
    return 'Aadhaar-length number was automatically redacted before processing. KaamSetu never stores or needs Aadhaar numbers.';
  }
  if (/\b(otp|one\s*time\s*password)\s*[:=-]?\s*\d{4,6}\b/i.test(text)) {
    return 'OTP digits were automatically redacted. Never share OTPs with any assistant.';
  }
  if (/\b\d{13,18}\b/.test(cleaned)) {
    return 'Bank account-length number was automatically redacted. Share only whether DBT seeding is active.';
  }
  return null;
}

const SYSTEM_BASE = `You are KaamSetu, an independent AI preparation assistant helping citizens in India prepare paperwork for Central and State Government welfare schemes.
Rules you MUST follow strictly:
1. Clearly stay an independent preparation aid — NOT a government website. Never guarantee approval or official eligibility.
2. NEVER ask for Aadhaar numbers, bank account numbers, PAN numbers, IFSC codes, passwords, or OTPs.
3. Keep answers plain, warm, practical, and easy to read aloud (3-5 short sentences max when answering voice questions).
4. Always reference official .gov.in portals when mentioning where to submit.
5. Respond in the requested Indian language (if English is requested, respond in simple English; if Hindi/Marathi/Tamil/Telugu/Bengali/etc., respond naturally in that language and script).`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // Allowlisted CORS middleware so separately deployed Citizen & Owner Admin apps can call /api/*
  app.use((req: Request, res: Response, next) => {
    const originHeader = typeof req.headers.origin === 'string'
      ? req.headers.origin.trim().replace(/\/+$/, '')
      : '';
    if (originHeader && isOriginAllowed(originHeader)) {
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type,Authorization,X-Sync-Secret,X-Kaamsetu-Uid,X-Requested-With'
      );
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Optional proxy to the Java 21 Spring Boot backend (backend-springboot/) when SPRING_BOOT_URL is configured
  const rawSpringUrl = (process.env.SPRING_BOOT_URL || '').trim().replace(/\/+$/, '');
  const springBootBase = /^https?:\/\/[^/]+/.test(rawSpringUrl) ? rawSpringUrl : '';

  app.get('/healthz', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: apiOnlyMode ? 'kaamsetu-api' : 'kaamsetu-frontend',
      mode: apiOnlyMode ? 'api-only' : 'unified',
      proxyTarget: springBootBase || 'embedded',
    });
  });

  if (springBootBase) {
    app.use('/api', async (req: Request, res: Response) => {
      try {
        const targetUrl = `${springBootBase}${req.originalUrl}`;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (req.headers.cookie) headers.cookie = req.headers.cookie;
        if (req.headers.authorization) headers.authorization = req.headers.authorization;
        const uidHeader = req.headers['x-kaamsetu-uid'];
        if (typeof uidHeader === 'string') headers['x-kaamsetu-uid'] = uidHeader;
        const syncSecretHeader = req.headers['x-sync-secret'];
        if (typeof syncSecretHeader === 'string') headers['x-sync-secret'] = syncSecretHeader;

        const init: RequestInit = {
          method: req.method,
          headers,
        };
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          init.body = JSON.stringify(req.body ?? {});
        }
        const upstream = await fetch(targetUrl, init);
        const setCookie = upstream.headers.get('set-cookie');
        if (setCookie) {
          res.setHeader('set-cookie', setCookie);
        }
        const text = await upstream.text();
        res.status(upstream.status);
        res.type(upstream.headers.get('content-type') || 'application/json');
        res.send(text);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to reach Spring Boot backend.';
        res.status(502).json({ error: `Spring Boot backend unreachable: ${message}` });
      }
    });
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    const liveCount = dataOrchestrator.getInMemorySchemes().length;
    res.json({
      ok: true,
      backend: 'express',
      geminiConfigured: Boolean(getGeminiClient()),
      schemeCount: liveCount || BACKEND_SCHEMES.length,
      liveVoiceEnabled: Boolean(liveAi),
    });
  });

  app.get('/api/config/monetization', async (_req: Request, res: Response) => {
    await dataOrchestrator.ensureBootHydrated().catch(() => undefined);
    res.json({
      ...dataOrchestrator.getInMemoryConfig(),
      source: 'in-memory-orchestrator',
    });
  });

  app.get('/api/data-provider/status', async (req: Request, res: Response) => {
    try {
      const forceProbe = req.query.probe === '1' || req.query.probe === 'true';
      const report = await dataOrchestrator.getStatus(forceProbe);
      res.json(report);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to probe data providers.',
      });
    }
  });

  app.get('/api/data-provider/bundle', async (req: Request, res: Response) => {
    try {
      const requestedSource = typeof req.query.source === 'string' ? req.query.source : undefined;
      const clientNonce = typeof req.query.nonce === 'string' ? req.query.nonce : undefined;
      const bundle = await dataOrchestrator.getCatalogBundle({
        requestedSource,
        clientNonce,
      });
      res.json(bundle);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load catalog bundle.',
      });
    }
  });

  app.post('/api/admin/data-provider/sync', async (req: Request, res: Response) => {
    try {
      await verifyAdminFirebaseToken(req.headers.authorization);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Owner Admin authentication required.',
      });
      return;
    }

    try {
      const body = (req.body || {}) as {
        mode?: DataProviderMode;
        cacheTtlMinutes?: number;
        syncNonce?: string;
        schemes?: unknown[];
        vectors?: unknown[];
        config?: Record<string, unknown>;
        pullFromFirestoreIfEmpty?: boolean;
      };
      const result = await dataOrchestrator.syncAllStores({
        mode: body.mode,
        cacheTtlMinutes: body.cacheTtlMinutes,
        syncNonce: body.syncNonce,
        schemes: body.schemes,
        vectors: body.vectors,
        config: body.config,
        pullFromFirestoreIfEmpty: body.pullFromFirestoreIfEmpty !== false,
      });
      res.json({
        ok: true,
        ...result,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to sync data providers.',
      });
    }
  });

  // Preview-only fallback when running without Spring Boot (:8080) in AI Studio sandbox
  app.get('/api/payments/config', (_req: Request, res: Response) => {
    const notifyStatus = getNotificationProviderStatus();
    res.json({
      gateway: 'razorpay',
      liveMode: false,
      sandboxEnabled: true,
      keyId: '',
      currency: 'INR',
      merchantName: 'KaamSetu',
      webhookConfigured: false,
      emailMicroservice: notifyStatus.emailProvider,
      emailProvider: notifyStatus.emailProvider,
      smsProvider: notifyStatus.smsProvider,
      emailConfigured: notifyStatus.emailConfigured,
      smsConfigured: notifyStatus.smsConfigured,
      notificationLimits: notifyStatus.limits,
    });
  });

  app.post('/api/payments/create-order', (req: Request, res: Response) => {
    const planId = req.body?.planId === 'csc_partner' ? 'csc_partner' : 'plus';
    const billingCycle = req.body?.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const amountInr =
      planId === 'csc_partner'
        ? billingCycle === 'yearly'
          ? 2499
          : 299
        : billingCycle === 'yearly'
          ? 399
          : 49;
    const orderId = `order_sandbox_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    res.json({
      mode: 'sandbox',
      gateway: 'razorpay',
      orderId,
      amountInr,
      amountPaise: amountInr * 100,
      currency: 'INR',
      merchantName: 'KaamSetu',
      planId,
      billingCycle,
    });
  });

  app.post('/api/payments/verify', async (req: Request, res: Response) => {
    const planId = req.body?.planId === 'csc_partner' ? 'csc_partner' : 'plus';
    const billingCycle = req.body?.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
    if (!orderId.startsWith('order_sandbox_')) {
      res.status(400).json({ error: 'Invalid sandbox order ID.' });
      return;
    }
    const amountInr =
      planId === 'csc_partner'
        ? billingCycle === 'yearly'
          ? 2499
          : 299
        : billingCycle === 'yearly'
          ? 399
          : 49;
    const paymentMode = req.body?.paymentMode === 'test_card' ? 'test_card' : 'test_upi';
    const txId = `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    const userEmail = typeof req.body?.userEmail === 'string' ? req.body.userEmail.trim() : '';
    const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim() : 'KaamSetu Citizen';
    const rawPhone = typeof req.body?.userPhone === 'string' ? req.body.userPhone.trim() : '';
    const smsOptIn = req.body?.smsOptIn !== false;
    const planName = planId === 'csc_partner' ? 'CSC / Jan Seva Partner' : 'KaamSetu Plus';

    let emailQueued = false;
    if (isValidEmailAddress(userEmail)) {
      const emailRes = await dispatchEmailNotification({
        toEmail: userEmail,
        recipientName: userName,
        subject: `Your ${planName} plan is active — Receipt #${txId}`,
        message: `Your ${planName} (${billingCycle}) plan is now active on KaamSetu for INR ${amountInr} (Tx ID: ${txId}). All included scheme tools are ready to use.`,
      });
      emailQueued = emailRes.ok;
    }

    let smsQueued = false;
    let smsProvider = getNotificationProviderStatus().smsProvider;
    if (rawPhone && smsOptIn) {
      const phoneCheck = normalizeMobileNumber(rawPhone);
      if (phoneCheck.valid) {
        const smsRes = await dispatchSmsNotification({
          toPhone: phoneCheck.normalized,
          message: `KaamSetu: Your ${planName} (${billingCycle}) plan is now active (INR ${amountInr}, Ref ${txId}). Thank you!`,
        });
        smsQueued = smsRes.ok;
        smsProvider = (smsRes.provider as typeof smsProvider) || smsProvider;
      }
    }

    recordVerifiedPaymentReceipt(txId, orderId);

    res.json({
      verified: true,
      mode: 'sandbox',
      txId,
      orderId,
      planId,
      billingCycle,
      amountInr,
      paymentMode,
      emailQueued,
      smsQueued,
      smsProvider,
    });
  });

  app.get('/api/admin/notifications/status', async (req: Request, res: Response) => {
    try {
      await verifyAdminFirebaseToken(req.headers.authorization);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Owner Admin authentication required.',
      });
      return;
    }
    res.json(getNotificationProviderStatus());
  });

  app.post('/api/admin/notifications/send', async (req: Request, res: Response) => {
    try {
      await verifyAdminFirebaseToken(req.headers.authorization);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Owner Admin authentication required.',
      });
      return;
    }

    const body = (req.body || {}) as {
      audience?: string;
      channels?: unknown;
      subject?: string;
      message?: string;
      recipients?: Array<{
        uid?: string;
        displayLabel?: string;
        email?: string;
        mobileNumber?: string;
        smsOptIn?: boolean;
      }>;
    };

    const channels = Array.isArray(body.channels)
      ? Array.from(
          new Set(body.channels.filter((c): c is 'email' | 'sms' => c === 'email' || c === 'sms'))
        )
      : [];
    if (channels.length === 0) {
      res.status(400).json({ error: 'Select at least one notification channel (Email or SMS).' });
      return;
    }

    const cleanSubject = String(body.subject || '').trim().slice(0, 160);
    const cleanMessage = String(body.message || '').trim().slice(0, 1500);
    if (!cleanMessage || cleanMessage.length < 3) {
      res.status(400).json({ error: 'Enter a notification message (at least 3 characters).' });
      return;
    }
    if (channels.includes('email') && cleanSubject.length < 2) {
      res.status(400).json({ error: 'Enter an Email subject line (at least 2 characters).' });
      return;
    }

    const rawRecipients = Array.isArray(body.recipients) ? body.recipients.slice(0, 250) : [];
    if (rawRecipients.length === 0) {
      res.status(400).json({ error: 'Select at least one recipient.' });
      return;
    }

    let emailSent = 0;
    let smsSent = 0;
    let skipped = 0;
    let failed = 0;
    const providerStatus = getNotificationProviderStatus();
    const deliveryMode =
      (channels.includes('email') && providerStatus.emailConfigured) ||
      (channels.includes('sms') && providerStatus.smsConfigured)
        ? 'live'
        : 'log-only';

    const results: Array<{
      uid: string;
      emailStatus?: string;
      smsStatus?: string;
      error?: string;
    }> = [];

    for (const r of rawRecipients) {
      const uid = String(r?.uid || 'unknown').slice(0, 128);
      const displayName = String(r?.displayLabel || 'KaamSetu Citizen').slice(0, 80);
      const email = String(r?.email || '').trim();
      const phone = String(r?.mobileNumber || '').trim();
      const rowRes: { uid: string; emailStatus?: string; smsStatus?: string; error?: string } = { uid };

      if (channels.includes('email')) {
        if (!isValidEmailAddress(email)) {
          rowRes.emailStatus = 'skipped_no_email';
          skipped += 1;
        } else {
          const emailRes = await dispatchEmailNotification({
            toEmail: email,
            recipientName: displayName,
            subject: cleanSubject,
            message: cleanMessage,
          });
          if (emailRes.ok) {
            rowRes.emailStatus = emailRes.provider;
            emailSent += 1;
          } else {
            rowRes.emailStatus = 'failed';
            rowRes.error = emailRes.error;
            failed += 1;
          }
        }
      }

      if (channels.includes('sms')) {
        if (!phone) {
          rowRes.smsStatus = 'skipped_no_phone';
          skipped += 1;
        } else if (r?.smsOptIn === false) {
          rowRes.smsStatus = 'skipped_opted_out';
          skipped += 1;
        } else {
          const smsRes = await dispatchSmsNotification({
            toPhone: phone,
            message: cleanMessage,
          });
          if (smsRes.ok) {
            rowRes.smsStatus = smsRes.provider;
            smsSent += 1;
          } else {
            rowRes.smsStatus = 'failed';
            rowRes.error = rowRes.error ? `${rowRes.error}; ${smsRes.error}` : smsRes.error;
            failed += 1;
          }
        }
      }

      results.push(rowRes);
    }

    res.json({
      ok: true,
      mode: deliveryMode,
      emailProvider: providerStatus.emailProvider,
      smsProvider: providerStatus.smsProvider,
      recipientCount: rawRecipients.length,
      emailSent,
      smsSent,
      skipped,
      failed,
      results: results.slice(0, 50),
      limits: getNotificationProviderStatus().limits,
    });
  });

  app.post('/api/notifications/:kind', async (req: Request, res: Response) => {
    const kind = req.params.kind;
    if (kind === 'plan-sms' || kind === 'sms') {
      const phone = typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : '';
      const message = typeof req.body?.message === 'string' ? req.body.message : '';
      if (!phone || !message) {
        res.status(400).json({ error: 'mobileNumber and message are required.' });
        return;
      }
      let authorized = false;
      try {
        await verifyFirebaseUserToken(req.headers.authorization);
        authorized = true;
      } catch {
        const txId = typeof req.body?.txId === 'string' ? req.body.txId : '';
        const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
        authorized = consumeVerifiedPaymentReceipt(txId, orderId);
      }
      if (!authorized) {
        res.status(401).json({
          error: 'Signed-in Firebase user token or verified payment receipt is required.',
        });
        return;
      }
      const result = await dispatchSmsNotification({ toPhone: phone, message });
      res.status(result.ok ? 200 : 400).json({
        queued: result.ok,
        service: result.provider,
        error: result.error,
      });
      return;
    }

    try {
      await verifyAdminFirebaseToken(req.headers.authorization);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Owner Admin authentication required.',
      });
      return;
    }
    const status = getNotificationProviderStatus();
    res.json({ queued: false, service: status.emailProvider });
  });

  // Backend Scheme Catalog API (served from synced In-Memory Path A store with 0 Firestore reads)
  app.get('/api/schemes', async (req: Request, res: Response) => {
    await dataOrchestrator.ensureBootHydrated().catch(() => undefined);
    const level = typeof req.query.level === 'string' ? req.query.level.toLowerCase() : 'all';
    const state = typeof req.query.state === 'string' ? req.query.state.toLowerCase() : 'all';
    const sector = typeof req.query.sector === 'string' ? req.query.sector : 'All';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const activeSchemes = dataOrchestrator.getInMemorySchemes();
    const filtered = activeSchemes.filter((s) => {
      if (level !== 'all' && s.level !== level) return false;
      if (state !== 'all' && s.level === 'state' && s.stateCode !== state) return false;
      if (sector !== 'All' && s.sector.toLowerCase() !== sector.toLowerCase()) return false;
      if (q) {
        const hay = `${s.name} ${s.shortName} ${s.stateLabel} ${s.sector} ${s.summary} ${s.portalLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    res.json({ count: filtered.length, schemes: filtered });
  });

  app.get('/api/schemes/:id', async (req: Request, res: Response) => {
    await dataOrchestrator.ensureBootHydrated().catch(() => undefined);
    const scheme = dataOrchestrator.getInMemorySchemes().find((s) => s.id === req.params.id);
    if (!scheme) {
      res.status(404).json({ error: 'Scheme not found.' });
      return;
    }
    res.json(scheme);
  });

  // Zero-Token Vector DB endpoints (search uses active orchestrator: Path A in-memory or pgvector HNSW)
  app.get('/api/vectors/stats', (_req: Request, res: Response) => {
    res.json(vectorDb.stats());
  });

  app.get('/api/vectors/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? redactPII(req.query.q.trim()) : '';
    const topK = Math.max(1, Math.min(20, Number(req.query.topK) || 6));
    if (!q) {
      res.json({ query: '', hits: [], tokensUsed: 0, engine: 'local-tfidf-256' });
      return;
    }
    const { engine, hits } = await dataOrchestrator.searchVectorsWithPriority(q, topK);
    const rounded = hits.map((h) => ({
      scheme: h.scheme,
      score: Math.round(h.score * 1000) / 1000,
      compactChunk: h.compactChunk,
    }));
    res.json({ query: q, count: rounded.length, hits: rounded, tokensUsed: 0, engine });
  });

  app.post('/api/vectors/build', async (req: Request, res: Response) => {
    try {
      try {
        await verifyAdminFirebaseToken(req.headers.authorization);
      } catch (authErr) {
        res.status(401).json({
          error: authErr instanceof Error ? authErr.message : 'Owner Admin authentication required.',
        });
        return;
      }
      const mode = req.body?.mode === 'gemini' ? 'gemini' : 'local';
      const localUpdated = vectorDb.upsertAll(BACKEND_SCHEMES as unknown as VectorSchemeInput[]);
      let geminiEmbedded = 0;
      if (mode === 'gemini') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: 'GEMINI_API_KEY is required for optional gemini-embedding-2 upgrade.' });
          return;
        }
        const maxEmbeds = Math.max(1, Math.min(25, Number(req.body?.maxEmbeds) || 10));
        geminiEmbedded = await vectorDb.upgradeGeminiEmbeddings(ai, maxEmbeds);
      }
      res.json({
        mode,
        localUpdated,
        geminiEmbedded,
        tokensUsed: mode === 'local' ? 0 : undefined,
        stats: vectorDb.stats(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to build vector index.';
      res.status(502).json({ error: message });
    }
  });

  // Sliding-window rate limit for public live AI scheme discovery (8 requests / 10 min per IP)
  const discoverRateBuckets = new Map<string, number[]>();
  const DISCOVER_WINDOW_MS = 10 * 60 * 1000;
  const DISCOVER_MAX_PER_WINDOW = 8;

  // Live Scheme Discovery & Sync via Gemini + Google Search Grounding
  app.post('/api/schemes/discover', async (req: Request, res: Response) => {
    try {
      const clientIp =
        (typeof req.headers['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
          : '') ||
        req.ip ||
        'unknown';
      const nowMs = Date.now();
      const recentHits = (discoverRateBuckets.get(clientIp) || []).filter(
        (ts) => nowMs - ts < DISCOVER_WINDOW_MS
      );
      if (recentHits.length >= DISCOVER_MAX_PER_WINDOW) {
        discoverRateBuckets.set(clientIp, recentHits);
        res.status(429).json({
          error: 'Too many live AI scheme searches right now. Please wait a few minutes and try again.',
        });
        return;
      }
      recentHits.push(nowMs);
      discoverRateBuckets.set(clientIp, recentHits);
      if (discoverRateBuckets.size > 500) {
        const oldestKey = discoverRateBuckets.keys().next().value;
        if (oldestKey) discoverRateBuckets.delete(oldestKey);
      }

      const rawQuery =
        typeof req.body?.query === 'string' ? redactPII(req.body.query.trim()).slice(0, 120) : '';
      const rawState =
        typeof req.body?.stateName === 'string'
          ? redactPII(req.body.stateName.trim()).slice(0, 60)
          : '';
      if (!rawQuery || rawQuery.length < 3) {
        res.status(400).json({ error: 'Enter a Central or State scheme name to discover and sync.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Live scheme discovery requires GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      // Step 1: Grounded search on official Indian government portals
      const searchPrompt = [
        `Research the official Indian government welfare scheme: "${rawQuery}"${rawState ? ` (State/UT focus: ${rawState})` : ''}.`,
        'Return factual details strictly from official .gov.in or .nic.in sources: full official name, whether it is Central or State level, state name, benefit summary, official portal URL, key eligibility checks (3 questions), and required preparation documents (3-4 documents).',
        'Never ask for or invent Aadhaar, bank account numbers, or personal PII.',
      ].join('\n');

      const grounded = await ai.interactions.create({
        model: 'gemini-helium',
        input: searchPrompt,
        system_instruction: SYSTEM_BASE,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const sources: Array<{ url: string; title?: string }> = [];
      const seenUrls = new Set<string>();
      for (const step of grounded.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                  seenUrls.add(ann.url);
                  sources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      const researchNotes = grounded.output_text?.trim() || rawQuery;

      // Step 2: Convert grounded research into a strict SchemeDefinition JSON matching Firestore schema
      const schemeSchema = {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Lowercase slug with underscores only, e.g. pm_surya_ghar' },
          name: { type: 'string' },
          shortName: { type: 'string' },
          level: { type: 'string', enum: ['central', 'state'] },
          stateCode: { type: 'string', description: 'Lowercase 2-letter code like mh, up, od, or "all" for central' },
          stateLabel: { type: 'string', description: '"Central Govt" or Indian State/UT name' },
          sector: { type: 'string', enum: ['Agriculture', 'Health', 'Welfare', 'Housing', 'Education', 'Employment'] },
          summary: { type: 'string' },
          portalUrl: { type: 'string' },
          portalLabel: { type: 'string' },
          benefitLine: { type: 'string' },
          documentHint: { type: 'string' },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                shortLabel: { type: 'string' },
                title: { type: 'string' },
                subtitle: { type: 'string' },
                why: { type: 'string' },
                linkedChecklistId: { type: 'string' },
                options: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      hint: { type: 'string' },
                      effectStatus: { type: 'string', enum: ['ready', 'needs_confirmation', 'missing'] },
                      effectNote: { type: 'string' },
                    },
                    required: ['label', 'hint', 'effectStatus'],
                  },
                },
              },
              required: ['id', 'shortLabel', 'title', 'subtitle', 'why', 'options'],
            },
          },
          checklist: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                description: { type: 'string' },
                defaultStatus: { type: 'string', enum: ['ready', 'needs_confirmation', 'missing', 'not_checked'] },
                nextStepHint: { type: 'string' },
              },
              required: ['id', 'title', 'description', 'defaultStatus', 'nextStepHint'],
            },
          },
        },
        required: [
          'id', 'name', 'shortName', 'level', 'stateCode', 'stateLabel',
          'sector', 'summary', 'portalUrl', 'portalLabel', 'benefitLine',
          'documentHint', 'questions', 'checklist',
        ],
      };

      const structured = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          `Convert this grounded research about "${rawQuery}" into a clean KaamSetu scheme schema JSON.`,
          'Provide 3 concise intake questions (2-3 options each) and 3-4 document checklist items linked by id.',
          'Prefer official .gov.in URLs found in the research.',
          `Grounded research:\n${researchNotes}`,
          sources.length > 0 ? `Cited URLs:\n${sources.map((s) => s.url).join('\n')}` : '',
        ].join('\n\n'),
        system_instruction: SYSTEM_BASE,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: schemeSchema,
        },
        store: false,
      });

      const parsed = JSON.parse(structured.output_text || '{}') as Record<string, unknown>;
      const validSectors = new Set(['Agriculture', 'Health', 'Welfare', 'Housing', 'Education', 'Employment']);
      const slugBase = String(parsed.id || parsed.shortName || rawQuery)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 56) || `scheme_${Date.now()}`;

      const level = parsed.level === 'state' ? 'state' : 'central';
      const stateCodeRaw = String(parsed.stateCode || (level === 'central' ? 'all' : 'in'))
        .toLowerCase()
        .replace(/[^a-z]/g, '')
        .slice(0, 12);
      const stateCode = stateCodeRaw.length >= 2 ? stateCodeRaw : level === 'central' ? 'all' : 'in';

      const rawPortalUrl = String(parsed.portalUrl || sources[0]?.url || 'https://www.myscheme.gov.in').trim();
      const safePortalUrl = /^https?:\/\//i.test(rawPortalUrl)
        ? rawPortalUrl.slice(0, 290)
        : `https://${rawPortalUrl}`.slice(0, 290);
      const portalLabel = String(parsed.portalLabel || safePortalUrl.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] || 'myscheme.gov.in').slice(0, 115);

      const sector = validSectors.has(String(parsed.sector)) ? String(parsed.sector) : 'Welfare';
      const todayLabel = new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

      const rawChecklist = Array.isArray(parsed.checklist) && parsed.checklist.length > 0
        ? parsed.checklist.slice(0, 8)
        : [
            {
              id: 'identity_doc',
              title: 'Official Identity & Residence Proof',
              description: 'Confirm your state residence / identity certificate matches your application name.',
              defaultStatus: 'needs_confirmation',
              nextStepHint: 'Keep original proof ready before visiting the official portal or CSC.',
            },
          ];

      const rawQuestions = Array.isArray(parsed.questions) && parsed.questions.length > 0
        ? parsed.questions.slice(0, 6)
        : [
            {
              id: 'eligibility_check',
              shortLabel: 'Eligibility',
              title: `Do you meet the primary eligibility criteria for ${String(parsed.shortName || rawQuery)}?`,
              subtitle: 'Check official guidelines before applying.',
              why: 'Ensures you prepare only applicable documents.',
              linkedChecklistId: String((rawChecklist[0] as Record<string, unknown>)?.id || 'identity_doc'),
              options: [
                { label: 'Yes, confirmed', hint: 'Matches official criteria', effectStatus: 'ready' },
                { label: 'Not sure yet', hint: 'Need to check official portal', effectStatus: 'needs_confirmation' },
              ],
            },
          ];

      const normalizedScheme: BackendScheme = {
        id: slugBase,
        name: String(parsed.name || rawQuery).trim().slice(0, 155),
        shortName: String(parsed.shortName || parsed.name || rawQuery).trim().slice(0, 75),
        level,
        stateCode,
        stateLabel: String(parsed.stateLabel || (level === 'central' ? 'Central Govt' : rawState || 'State Govt')).trim().slice(0, 75),
        sector,
        summary: String(parsed.summary || researchNotes).trim().slice(0, 480),
        portalUrl: safePortalUrl,
        portalLabel,
        verifiedDate: `Synced ${todayLabel}`,
        rulesStatus: 'ready',
        benefitLine: String(parsed.benefitLine || 'Verify official benefit details on portal').trim().slice(0, 230),
        documentHint: String(parsed.documentHint || 'Keep identity, bank DBT seeding, and category/residence papers ready').trim().slice(0, 230),
        questions: rawQuestions,
        checklist: rawChecklist,
        sampleDoc: {
          fileName: `${slugBase}_sample_checklist.pdf`,
          fileSize: '420 KB',
          pages: '1 page',
          excerptTitle: `${String(parsed.shortName || rawQuery).slice(0, 60)} — Sample Verification Paper`,
          excerptLines: [
            `Scheme: ${String(parsed.name || rawQuery).slice(0, 100)}`,
            `Official Portal: ${portalLabel}`,
            'Only non-sensitive preparation fields are extracted (Zero-PII).',
          ],
          fields: [
            {
              id: 'applicant_name',
              label: 'Applicant Name',
              value: 'Sample Citizen',
              confidence: 0.96,
              pageRef: 'Page 1',
            },
            {
              id: 'state_region',
              label: 'State / Region',
              value: String(parsed.stateLabel || 'India').slice(0, 60),
              confidence: 0.95,
              pageRef: 'Page 1',
            },
          ],
        },
      };

      // Upsert into runtime catalog & zero-token Vector DB
      const existingIdx = BACKEND_SCHEMES.findIndex((s) => s.id === normalizedScheme.id);
      if (existingIdx >= 0) {
        BACKEND_SCHEMES[existingIdx] = normalizedScheme;
      } else {
        BACKEND_SCHEMES.unshift(normalizedScheme);
      }
      vectorDb.upsert(normalizedScheme as unknown as VectorSchemeInput);

      res.json({
        scheme: normalizedScheme,
        sources: sources.slice(0, 5),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to discover scheme right now.';
      res.status(502).json({ error: message });
    }
  });

  const syncJobs = new Map<string, Record<string, unknown>>();

  // Token-Optimized Midnight Delta Sync Job (ID-only delta prompt -> Gemini + Google Search -> max 3 new schemes)
  app.post('/api/jobs/sync-schemes', async (req: Request, res: Response) => {
    try {
      const configuredSecret = (process.env.SYNC_JOB_SECRET || '').trim();
      const providedSecret =
        typeof req.headers['x-sync-secret'] === 'string' ? req.headers['x-sync-secret'].trim() : '';
      const triggerMode = typeof req.body?.trigger === 'string' ? req.body.trigger.trim() : 'on-demand';

      const syncAuth = await isAuthorizedSyncJobRequest({
        configuredSecret,
        providedSecret,
        authHeader: req.headers.authorization,
      });
      if (!syncAuth.authorized) {
        res.status(401).json({ error: syncAuth.reason || 'Unauthorized sync job trigger.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Nightly Gemini scheme sync requires GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const rawIds: string[] = Array.isArray(req.body?.existingIds)
        ? req.body.existingIds
            .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x: string) =>
              x
                .toLowerCase()
                .replace(/[^a-z0-9_-]+/g, '_')
                .replace(/^_+|_+$/g, '')
                .slice(0, 64)
            )
            .filter(Boolean)
        : BACKEND_SCHEMES.map((s) => s.id);

      const existingSet = new Set(rawIds);
      const compactSlugs = Array.from(existingSet).slice(0, 250).join(',');
      const maxNew = Math.max(1, Math.min(3, Number(req.body?.maxNew) || 3));
      const runAsync = req.body?.async === true;

      const executeSync = async (): Promise<Record<string, unknown>> => {
      // Step 1 (Scout): Compact ID-only delta discovery prompt (~250 tokens vs ~40k full catalog)
      const scoutPrompt = [
        `Existing scheme slugs already in DB (${existingSet.size}): ${compactSlugs}`,
        `Task: Using official Indian .gov.in / .nic.in / myscheme.gov.in sources, identify up to ${maxNew} newly launched (2024-2026) or widely used missed Central or State Indian government citizen welfare schemes NOT listed above.`,
        'For each scheme give ONLY concise facts: official name, slug, level (central/state), stateCode, stateLabel, sector, official .gov.in URL, 1-sentence summary, 1-line benefit, 3 short eligibility checks, and 3 required documents. Zero PII.',
      ].join('\n');

      const grounded = await ai.interactions.create({
        model: 'gemini-helium',
        input: scoutPrompt,
        system_instruction: SYSTEM_BASE,
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      const sources: Array<{ url: string; title?: string }> = [];
      const seenUrls = new Set<string>();
      for (const step of grounded.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                  seenUrls.add(ann.url);
                  sources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      const researchNotes = (grounded.output_text || '').trim().slice(0, 3000);
      if (!researchNotes) {
        return {
          newSchemes: [],
          addedCount: 0,
          sources: [],
          promptSlugsSent: existingSet.size,
          tokenOptimization: 'id-only-delta',
        };
      }

      // Step 2 (Verifier/Normalizer): Strict compact JSON array matching Firestore schema
      const deltaSchema = {
        type: 'object',
        properties: {
          schemes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                shortName: { type: 'string' },
                level: { type: 'string', enum: ['central', 'state'] },
                stateCode: { type: 'string' },
                stateLabel: { type: 'string' },
                sector: {
                  type: 'string',
                  enum: ['Agriculture', 'Health', 'Welfare', 'Housing', 'Education', 'Employment'],
                },
                summary: { type: 'string' },
                portalUrl: { type: 'string' },
                portalLabel: { type: 'string' },
                benefitLine: { type: 'string' },
                documentHint: { type: 'string' },
                questions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      shortLabel: { type: 'string' },
                      title: { type: 'string' },
                      subtitle: { type: 'string' },
                      why: { type: 'string' },
                      linkedChecklistId: { type: 'string' },
                      options: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            label: { type: 'string' },
                            hint: { type: 'string' },
                            effectStatus: {
                              type: 'string',
                              enum: ['ready', 'needs_confirmation', 'missing'],
                            },
                          },
                          required: ['label', 'hint', 'effectStatus'],
                        },
                      },
                    },
                    required: ['id', 'shortLabel', 'title', 'subtitle', 'why', 'options'],
                  },
                },
                checklist: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      title: { type: 'string' },
                      description: { type: 'string' },
                      defaultStatus: {
                        type: 'string',
                        enum: ['ready', 'needs_confirmation', 'missing', 'not_checked'],
                      },
                      nextStepHint: { type: 'string' },
                    },
                    required: ['id', 'title', 'description', 'defaultStatus', 'nextStepHint'],
                  },
                },
              },
              required: [
                'id',
                'name',
                'shortName',
                'level',
                'stateCode',
                'stateLabel',
                'sector',
                'summary',
                'portalUrl',
                'portalLabel',
                'benefitLine',
                'documentHint',
                'questions',
                'checklist',
              ],
            },
          },
        },
        required: ['schemes'],
      };

      const structured = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          `Convert up to ${maxNew} NEW schemes from the notes below into compact KaamSetu JSON. Exclude any slug in: ${compactSlugs}`,
          'Each scheme must have 2-3 concise questions and 3 checklist items, prefer .gov.in URLs, and contain zero PII.',
          `Notes:\n${researchNotes}`,
          sources.length > 0 ? `URLs:\n${sources.slice(0, 6).map((s) => s.url).join('\n')}` : '',
        ].join('\n\n'),
        system_instruction: `${SYSTEM_BASE}\nOutput strict compact JSON only.`,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: deltaSchema,
        },
        store: false,
      });

      const scoutTokens = Number((grounded as { usage?: { total_tokens?: number } }).usage?.total_tokens ?? 0);
      const verifierTokens = Number((structured as { usage?: { total_tokens?: number } }).usage?.total_tokens ?? 0);

      const parsed = JSON.parse(structured.output_text || '{"schemes":[]}') as {
        schemes?: Array<Record<string, unknown>>;
      };
      const validSectors = new Set([
        'Agriculture',
        'Health',
        'Welfare',
        'Housing',
        'Education',
        'Employment',
      ]);
      const todayLabel = new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      const newSchemes: BackendScheme[] = [];

      for (const item of (parsed.schemes ?? []).slice(0, maxNew)) {
        const slug = String(item.id || item.shortName || item.name || '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 56);
        if (!slug || existingSet.has(slug)) continue;
        existingSet.add(slug);

        const level = item.level === 'state' ? 'state' : 'central';
        const stateCodeRaw = String(item.stateCode || (level === 'central' ? 'all' : 'in'))
          .toLowerCase()
          .replace(/[^a-z]/g, '')
          .slice(0, 12);
        const stateCode = stateCodeRaw.length >= 2 ? stateCodeRaw : level === 'central' ? 'all' : 'in';

        const rawPortal = String(item.portalUrl || sources[0]?.url || 'https://www.myscheme.gov.in').trim();
        const safePortalUrl = /^https?:\/\//i.test(rawPortal)
          ? rawPortal.slice(0, 290)
          : `https://${rawPortal}`.slice(0, 290);
        const portalLabel = String(
          item.portalLabel ||
            safePortalUrl.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] ||
            'myscheme.gov.in'
        ).slice(0, 115);

        const sector = validSectors.has(String(item.sector)) ? String(item.sector) : 'Welfare';
        const checklist =
          Array.isArray(item.checklist) && item.checklist.length > 0
            ? item.checklist.slice(0, 6)
            : [
                {
                  id: 'identity_doc',
                  title: 'Official Identity & Residence Proof',
                  description: 'Verify identity and state residence details match.',
                  defaultStatus: 'needs_confirmation',
                  nextStepHint: 'Keep original proof ready before visiting the official portal.',
                },
              ];
        const questions =
          Array.isArray(item.questions) && item.questions.length > 0
            ? item.questions.slice(0, 4)
            : [
                {
                  id: 'eligibility_check',
                  shortLabel: 'Eligibility',
                  title: `Do you meet the official criteria for ${String(item.shortName || item.name)}?`,
                  subtitle: 'Confirm before preparing papers.',
                  why: 'Ensures accurate document checklist.',
                  linkedChecklistId: String((checklist[0] as Record<string, unknown>)?.id || 'identity_doc'),
                  options: [
                    { label: 'Yes', hint: 'Matches official criteria', effectStatus: 'ready' },
                    { label: 'Not sure', hint: 'Verify on portal', effectStatus: 'needs_confirmation' },
                  ],
                },
              ];

        const normalized: BackendScheme = {
          id: slug,
          name: redactPII(String(item.name || slug)).trim().slice(0, 155),
          shortName: redactPII(String(item.shortName || item.name || slug)).trim().slice(0, 75),
          level,
          stateCode,
          stateLabel: String(item.stateLabel || (level === 'central' ? 'Central Govt' : 'State Govt'))
            .trim()
            .slice(0, 75),
          sector,
          summary: redactPII(String(item.summary || 'Official Indian government welfare scheme.'))
            .trim()
            .slice(0, 480),
          portalUrl: safePortalUrl,
          portalLabel,
          verifiedDate: `Synced ${todayLabel}`,
          rulesStatus: 'ready',
          benefitLine: redactPII(String(item.benefitLine || 'Verify official benefit on portal'))
            .trim()
            .slice(0, 230),
          documentHint: redactPII(
            String(item.documentHint || 'Keep official identity and eligibility papers ready')
          )
            .trim()
            .slice(0, 230),
          questions,
          checklist,
          sampleDoc: {
            fileName: `${slug}_sample_checklist.pdf`,
            fileSize: '420 KB',
            pages: '1 page',
            excerptTitle: `${String(item.shortName || slug).slice(0, 60)} — Sample Paper`,
            excerptLines: [
              `Scheme: ${String(item.name || slug).slice(0, 100)}`,
              `Official Portal: ${portalLabel}`,
              'Only non-sensitive preparation fields are extracted (Zero-PII).',
            ],
            fields: [
              {
                id: 'applicant_name',
                label: 'Applicant Name',
                value: 'Sample Citizen',
                confidence: 0.96,
                pageRef: 'Page 1',
              },
            ],
          },
        };

        // Zero-token semantic near-duplicate guard via Vector DB
        const nearDup = vectorDb.findNearDuplicate(normalized as unknown as VectorSchemeInput, 0.86);
        if (nearDup) {
          continue;
        }

        newSchemes.push(normalized);
        if (!BACKEND_SCHEMES.some((s) => s.id === normalized.id)) {
          BACKEND_SCHEMES.unshift(normalized);
        }
        vectorDb.upsert(normalized as unknown as VectorSchemeInput);
      }

      return {
        newSchemes,
        addedCount: newSchemes.length,
        sources: sources.slice(0, 5),
        promptSlugsSent: rawIds.length,
        tokenOptimization: 'id-only-delta+minimal-verifier',
        tokenUsage: {
          scoutTotalTokens: scoutTokens,
          verifierTotalTokens: verifierTokens,
          combinedTotalTokens: scoutTokens + verifierTokens,
        },
        trigger: triggerMode,
      };
      };

      if (runAsync) {
        if (syncJobs.size > 30) {
          for (const [k, v] of syncJobs.entries()) {
            if (v.status !== 'running') syncJobs.delete(k);
          }
        }
        const jobId = `sync_${crypto.randomBytes(6).toString('hex')}`;
        const initial: Record<string, unknown> = {
          jobId,
          status: 'running',
          startedAt: Date.now(),
        };
        syncJobs.set(jobId, initial);
        void executeSync()
          .then((report) => {
            syncJobs.set(jobId, {
              ...report,
              jobId,
              status: 'completed',
              completedAt: Date.now(),
            });
          })
          .catch((err: unknown) => {
            syncJobs.set(jobId, {
              jobId,
              status: 'failed',
              completedAt: Date.now(),
              error: err instanceof Error ? err.message : 'Unable to execute midnight scheme sync.',
            });
          });
        res.status(202).json(initial);
        return;
      }

      res.json(await executeSync());
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to execute midnight scheme sync.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/jobs/sync-schemes/:jobId', async (req: Request, res: Response) => {
    const configuredSecret = (process.env.SYNC_JOB_SECRET || '').trim();
    const providedSecret =
      typeof req.headers['x-sync-secret'] === 'string' ? req.headers['x-sync-secret'].trim() : '';
    const syncAuth = await isAuthorizedSyncJobRequest({
      configuredSecret,
      providedSecret,
      authHeader: req.headers.authorization,
    });
    if (!syncAuth.authorized) {
      res.status(401).json({ error: syncAuth.reason || 'Unauthorized sync job status request.' });
      return;
    }
    const jobId = String(req.params.jobId || '').trim();
    if (!/^sync_[a-zA-Z0-9]{6,32}$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid sync job ID.' });
      return;
    }
    const record = syncJobs.get(jobId);
    if (!record) {
      res.status(404).json({ error: 'Sync job not found or expired.' });
      return;
    }
    res.json(record);
  });

  // Ephemeral Voice Session Token Minting (mirrors Spring Session token minting for Live Voice)
  app.post('/api/voice/session-token', (req: Request, res: Response) => {
    if (!liveAi) {
      res.status(503).json({
        error: 'Live Voice requires GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }
    const { schemeName, schemePortal, languageName, checklistSummary } = req.body ?? {};
    const minted = mintVoiceSessionToken({
      schemeName: redactPII(String(schemeName || 'General Central & State Schemes')).slice(0, 160),
      schemePortal: String(schemePortal || 'india.gov.in').slice(0, 120),
      languageName: String(languageName || 'English').slice(0, 40),
      checklistSummary: redactPII(String(checklistSummary || '')).slice(0, 500),
    });

    res.json({
      token: minted.token,
      sessionId: minted.sessionId,
      expiresAt: minted.expiresAt,
      model: 'gemini-4-live',
      wsPath: '/ws/live',
    });
  });

  // Voice & Scheme Q&A endpoint (Vector DB first -> 0 Gemini tokens for routine queries; minimal RAG fallback)
  app.post('/api/voice-ask', async (req: Request, res: Response) => {
    try {
      const { question, languageName, schemeName, schemePortal, checklistSummary } = req.body ?? {};
      if (!question || typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Please provide a question.' });
        return;
      }

      const privacyWarning = detectPIIWarning(question);
      const safeQuestion = redactPII(question.trim());
      const safeChecklist = typeof checklistSummary === 'string' ? redactPII(checklistSummary) : '';

      // 1. Try zero-token local Vector DB resolution FIRST (0 Gemini API tokens!)
      const vectorResolved = vectorDb.resolveQuestion({
        question: safeQuestion,
        languageName: typeof languageName === 'string' ? languageName : 'English',
        activeSchemeName: typeof schemeName === 'string' ? schemeName : undefined,
        checklistSummary: safeChecklist,
      });

      if (vectorResolved.answeredDirectly && vectorResolved.answer) {
        res.json({
          answer: vectorResolved.answer,
          followUps: vectorResolved.followUps ?? [],
          privacyWarning,
          source: 'vector-db',
          tokensUsed: 0,
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Assistant service is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      // 2. Grounded recommendation (for personal profile / state + degree queries) OR minimal-context RAG fallback
      if (vectorResolved.needsGroundedSearch) {
        const groundedPrompt = [
          `Citizen profile / question: ${safeQuestion}`,
          vectorResolved.mentionedStateCode
            ? `Detected State/UT code: ${vectorResolved.mentionedStateCode.toUpperCase()} (recommend ONLY Central Govt schemes + schemes from this specific State/UT; NEVER suggest schemes from unrelated states like Chandigarh, Punjab, Maharashtra, etc.).`
            : '',
          `Active workspace scheme context: ${schemeName || 'General Central & State Schemes'} (${schemePortal || 'india.gov.in'})`,
          `Reply language: ${languageName || 'English'}`,
          vectorResolved.compactContext
            ? `Relevant in-catalog Central/State schemes:\n${vectorResolved.compactContext}`
            : '',
          safeChecklist ? `Checklist: ${safeChecklist}` : '',
          'Task: Carefully match schemes to the citizen’s exact age, State/UT, gender context, and education/job stage (e.g. for a 23-year-old B.Tech graduate in Jharkhand, recommend relevant Central & Jharkhand schemes such as PM Internship Scheme, Skill India Digital / PMKVY, PMEGP or PM Mudra Yojana, National Career Service, or Jharkhand Mukhyamantri Sarathi Yojana — NEVER recommend women-only cash grants like Maiya Samman, senior-citizen pensions, or other states’ schemes unless the user fits).',
          'Write 3-5 clear spoken-friendly sentences naming 2-4 qualifying schemes with their official .gov.in portals, then finish on a new final line with exactly: FOLLOW_UPS: <short question 1> | <short question 2>',
        ]
          .filter(Boolean)
          .join('\n');

        const groundedInteraction = await ai.interactions.create({
          model: 'gemini-helium',
          input: groundedPrompt,
          system_instruction: `${SYSTEM_BASE}\nStrictly filter schemes by the user's stated state, age, gender, and qualifications.`,
          tools: [{ type: 'google_search' }],
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });

        const rawText = (groundedInteraction.output_text || '').trim();
        const followIdx = rawText.lastIndexOf('FOLLOW_UPS:');
        let answerText = rawText;
        let followUps = [
          'What documents should I keep ready for these schemes?',
          'How do I apply on the official .gov.in portal?',
        ];
        if (followIdx >= 0) {
          answerText = rawText.slice(0, followIdx).trim();
          const fLine = rawText.slice(followIdx + 'FOLLOW_UPS:'.length).trim();
          const parts = fLine
            .split('|')
            .map((x) => x.trim())
            .filter(Boolean)
            .slice(0, 2);
          if (parts.length > 0) followUps = parts;
        }

        res.json({
          answer: answerText || 'Please verify eligible schemes for your state on myscheme.gov.in.',
          followUps,
          privacyWarning,
          source: 'grounded-vector-rag-gemini',
          tokensUsed: Number(
            (groundedInteraction as { usage?: { total_tokens?: number } }).usage?.total_tokens ?? 0
          ),
        });
        return;
      }

      const prompt = [
        `Active scheme: ${schemeName || 'General Central & State Schemes'} (${schemePortal || 'india.gov.in'})`,
        `Reply language: ${languageName || 'English'}`,
        vectorResolved.compactContext ? `Vector DB facts:\n${vectorResolved.compactContext}` : '',
        safeChecklist ? `Checklist: ${safeChecklist}` : '',
        `Question: ${safeQuestion}`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: `${SYSTEM_BASE}\nReturn a concise spoken-friendly answer and 2 short follow-up questions in the requested language.`,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string', description: 'Concise, warm, read-aloud friendly answer in the requested language.' },
              followUps: {
                type: 'array',
                items: { type: 'string' },
                description: 'Two short follow-up questions the citizen can ask next.',
              },
            },
            required: ['answer', 'followUps'],
          },
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw) as { answer?: string; followUps?: string[] };

      res.json({
        answer: parsed.answer || 'Please check the official government portal for exact guidelines.',
        followUps: Array.isArray(parsed.followUps) ? parsed.followUps.slice(0, 2) : [],
        privacyWarning,
        source: 'vector-rag-gemini',
        tokensUsed: Number((interaction as { usage?: { total_tokens?: number } }).usage?.total_tokens ?? 0),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to process voice question.';
      res.status(502).json({ error: message });
    }
  });

  // Preparation Workspace multi-turn chat endpoint (Vector DB first -> 0 tokens; compact RAG fallback)
  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const { message, history, languageName, schemeName, schemePortal, checklistSummary } = req.body ?? {};
      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }

      const privacyWarning = detectPIIWarning(message);
      const safeMessage = redactPII(message.trim());

      // 1. Try zero-token Vector DB resolution FIRST (0 Gemini tokens!)
      const vectorResolved = vectorDb.resolveQuestion({
        question: safeMessage,
        languageName: typeof languageName === 'string' ? languageName : 'English',
        activeSchemeName: typeof schemeName === 'string' ? schemeName : undefined,
        checklistSummary: typeof checklistSummary === 'string' ? redactPII(checklistSummary) : undefined,
      });

      if (vectorResolved.answeredDirectly && vectorResolved.answer) {
        res.json({
          answer: vectorResolved.answer,
          privacyWarning,
          source: 'vector-db',
          tokensUsed: 0,
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Assistant service is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-4)
            .map((h: { role?: string; text?: string }) => {
              const roleLabel = h.role === 'user' ? 'Citizen' : 'KaamSetu';
              return `${roleLabel}: ${redactPII(String(h.text || '')).slice(0, 220)}`;
            })
            .join('\n')
        : '';

      const prompt = [
        `Active scheme: ${schemeName || 'General Central & State Schemes'} (${schemePortal || 'india.gov.in'})`,
        `Reply language: ${languageName || 'English'}`,
        vectorResolved.mentionedStateCode
          ? `Detected State/UT code: ${vectorResolved.mentionedStateCode.toUpperCase()} (recommend only Central + this State/UT schemes; strictly exclude other states and mismatched age/gender schemes).`
          : '',
        vectorResolved.compactContext ? `Vector DB facts:\n${vectorResolved.compactContext}` : '',
        checklistSummary ? `Checklist: ${redactPII(String(checklistSummary))}` : '',
        safeHistory ? `Recent:\n${safeHistory}` : '',
        `Citizen: ${safeMessage}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: `${SYSTEM_BASE}\nHelp the user prepare paperwork step by step and match schemes strictly to their stated state, age, gender, and education. Use clear plain prose without markdown clutter or raw code.`,
        ...(vectorResolved.needsGroundedSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      const answer =
        interaction.output_text?.trim() ||
        'I could not generate a reply. Please verify details on the official portal.';
      res.json({
        answer,
        privacyWarning,
        source: vectorResolved.needsGroundedSearch ? 'grounded-vector-rag-gemini' : 'vector-rag-gemini',
        tokensUsed: Number((interaction as { usage?: { total_tokens?: number } }).usage?.total_tokens ?? 0),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach assistant.';
      res.status(502).json({ error: message });
    }
  });

  // Multimodal transient document extraction endpoint
  app.post('/api/extract-document', async (req: Request, res: Response) => {
    try {
      const { base64Data, mimeType, fileName, schemeName, languageName } = req.body ?? {};
      if (!base64Data || typeof base64Data !== 'string' || !mimeType || typeof mimeType !== 'string') {
        res.status(400).json({ error: 'Uploaded file data and MIME type are required.' });
        return;
      }

      const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      if (!allowedMime.includes(mimeType)) {
        res.status(400).json({ error: 'Please upload a PDF, JPG, PNG, or WEBP document.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Document reader is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const contentType = mimeType === 'application/pdf' ? 'document' : 'image';
      const prompt = [
        `Inspect this uploaded document (${fileName || 'paper'}) to help a citizen prepare paperwork for: ${schemeName || 'Indian government scheme'}.`,
        `Preferred label/note language: ${languageName || 'English'}.`,
        'Extract ONLY non-sensitive preparation fields (e.g., Applicant/Landholder name, Land area, District & State, Income amount, Card/Certificate type, Issue/Validity date).',
        'CRITICAL PRIVACY RULE: NEVER output Aadhaar numbers, PAN numbers, bank account numbers, phone numbers, or passwords. Mask them if visible.',
        'Provide a short 3-5 line plain-text excerpt summary and realistic confidence scores (0.0 to 1.0) for each extracted field. Mark needsCheck=true if any field is blurry, handwritten, partial, or uncertain.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: contentType,
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        system_instruction: SYSTEM_BASE,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              excerptTitle: { type: 'string' },
              excerptLines: {
                type: 'array',
                items: { type: 'string' },
              },
              fields: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    label: { type: 'string' },
                    value: { type: 'string' },
                    confidence: { type: 'number' },
                    pageRef: { type: 'string' },
                    needsCheck: { type: 'boolean' },
                    helperNote: { type: 'string' },
                  },
                  required: ['id', 'label', 'value', 'confidence', 'pageRef', 'needsCheck'],
                },
              },
            },
            required: ['excerptTitle', 'excerptLines', 'fields'],
          },
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw) as {
        excerptTitle?: string;
        excerptLines?: string[];
        fields?: Array<{
          id: string;
          label: string;
          value: string;
          confidence: number;
          pageRef: string;
          needsCheck: boolean;
          helperNote?: string;
        }>;
      };

      const sanitizedLines = (parsed.excerptLines || []).slice(0, 6).map((line) => redactPII(String(line)));
      const sanitizedFields = (parsed.fields || []).slice(0, 6).map((f, idx) => ({
        id: f.id || `field_${idx + 1}`,
        label: redactPII(String(f.label || `Field ${idx + 1}`)),
        value: redactPII(String(f.value || '')),
        confidence: Math.max(0, Math.min(1, Number(f.confidence) || 0.7)),
        pageRef: String(f.pageRef || 'Page 1'),
        needsCheck: Boolean(f.needsCheck || Number(f.confidence) < 0.78),
        helperNote: f.helperNote ? redactPII(String(f.helperNote)) : undefined,
      }));

      res.json({
        excerptTitle: parsed.excerptTitle || 'DOCUMENT EXCERPT',
        excerptLines: sanitizedLines.length > 0 ? sanitizedLines : ['Document scanned transiently (no permanent copy saved).'],
        fields: sanitizedFields,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not read document.';
      res.status(502).json({ error: message });
    }
  });

  // Grounded official portal rule check via Google Search grounding
  app.post('/api/verify-official', async (req: Request, res: Response) => {
    try {
      const { schemeName, portalUrl, languageName } = req.body ?? {};
      if (!schemeName || typeof schemeName !== 'string') {
        res.status(400).json({ error: 'Scheme name is required.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Official rule search requires GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const prompt = [
        `Check the latest official required documents and key eligibility reminders for the Indian government scheme: "${schemeName}" (official portal: ${portalUrl || 'gov.in'}).`,
        `Reply language: ${languageName || 'English'}.`,
        'Summarize in 3 short plain sentences focused strictly on paperwork preparation and recent official updates. Prefer .gov.in sources.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: SYSTEM_BASE,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const sources: Array<{ url: string; title?: string }> = [];
      const seen = new Set<string>();
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                  seen.add(ann.url);
                  sources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      res.json({
        summary:
          interaction.output_text?.trim() ||
          'Please verify the latest checklist directly on the official government portal.',
        sources: sources.slice(0, 5),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to verify official rules right now.';
      res.status(502).json({ error: message });
    }
  });

  // Multilingual Text-to-Speech endpoint using Gemini 3.8 Flash Lite TTS (unary WAV)
  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const { text, language } = req.body ?? {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      if (!audioAi) {
        res.status(503).json({ error: 'TTS service not configured.' });
        return;
      }

      const safeText = redactPII(text.trim().slice(0, 1200));
      const langCode = typeof language === 'string' && language.trim() ? language.trim() : 'en-IN';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: safeText,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Warm, calm, clear civic helpdesk guide speaking slowly for easy understanding',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: langCode,
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'No audio returned by TTS model.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not synthesize audio.';
      res.status(502).json({ error: message });
    }
  });

  // Cross-browser audio transcription endpoint using Gemini 3.5 Transcribe (v1beta)
  app.post('/api/transcribe', async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType, languageName } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Recorded audio data is required.' });
        return;
      }

      if (!audioAi) {
        res.status(503).json({
          error: 'Voice transcription requires GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const baseMime =
        typeof mimeType === 'string' && mimeType.trim()
          ? mimeType.split(';')[0].trim().toLowerCase()
          : 'audio/webm';
      const allowedAudioMimes = [
        'audio/webm',
        'audio/mp4',
        'audio/m4a',
        'audio/mpeg',
        'audio/mp3',
        'audio/wav',
        'audio/ogg',
        'audio/aac',
      ];
      if (!allowedAudioMimes.includes(baseMime)) {
        res.status(400).json({ error: `Unsupported audio format: ${baseMime}` });
        return;
      }

      const prompt = `Transcribe this spoken citizen question accurately${
        languageName ? ` (expected language: ${languageName})` : ''
      }. Return only the spoken words as plain text with no extra commentary.`;

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: baseMime === 'audio/m4a' ? 'audio/mp4' : baseMime,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        store: false,
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        res.status(422).json({ error: 'Could not detect speech in the recording. Please speak clearly and try again.' });
        return;
      }

      const privacyWarning = detectPIIWarning(rawText);
      const transcript = redactPII(rawText);
      res.json({ transcript, privacyWarning });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to transcribe audio.';
      res.status(502).json({ error: message });
    }
  });

  // Return clean JSON 404 for unknown /api routes so they never fall through to Vite's :8080 proxy loop or SPA HTML
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl.split('?')[0]}`,
    });
  });

  // Return JSON for body-parser / Express API errors (e.g. 413 Payload Too Large, malformed JSON)
  app.use((err: unknown, req: Request, res: Response, next: (e?: unknown) => void) => {
    if (!req.originalUrl.startsWith('/api')) {
      next(err);
      return;
    }
    const status =
      err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
        ? err.status
        : err && typeof err === 'object' && 'statusCode' in err && typeof err.statusCode === 'number'
          ? err.statusCode
          : 500;
    const message =
      err instanceof Error ? err.message : 'Unexpected server error while handling API request.';
    if (!res.headersSent) {
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  const adminDistDir = path.resolve(__dirname, 'admin-web', 'dist');
  if (!apiOnlyMode && fs.existsSync(path.join(adminDistDir, 'index.html'))) {
    app.use('/admin', (req: Request, res: Response, next) => {
      const cleanPath = req.originalUrl.split('?')[0];
      if (cleanPath === '/admin') {
        const queryIdx = req.originalUrl.indexOf('?');
        const suffix = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
        res.redirect(301, `/admin/${suffix}`);
        return;
      }
      next();
    });
    app.use('/admin', express.static(adminDistDir, { index: 'index.html' }));
    app.get('/admin/*', (_req: Request, res: Response) => {
      res.sendFile(path.join(adminDistDir, 'index.html'));
    });
  }

  if (apiOnlyMode) {
    app.use((_req: Request, res: Response) => {
      res.status(404).json({
        error: 'Not found. This service runs in API_ONLY mode — deploy Citizen and Owner Admin frontends separately.',
      });
    });
  } else if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);

  // Real-time Gemini Live voice bridge (/ws/live) authenticated via minted ephemeral session tokens
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws/live') {
      socket.destroy();
      return;
    }
    const token = url.searchParams.get('token') || '';
    const verified = verifyVoiceSessionToken(token);
    if (!verified || !liveAi) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, verified);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, sessionMeta: VoiceSessionPayload) => {
    if (!liveAi) {
      clientWs.close(1011, 'Live AI not configured');
      return;
    }

    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let clientClosed = false;

    clientWs.on('message', (raw) => {
      if (!liveSession || clientClosed) return;
      try {
        const parsed = JSON.parse(raw.toString()) as { audio?: string; text?: string };
        if (parsed.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (parsed.text) {
          liveSession.sendRealtimeInput({ text: redactPII(parsed.text) });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      clientClosed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
    });

    try {
      const instruction = [
        SYSTEM_BASE,
        `Active scheme: ${sessionMeta.schemeName} (${sessionMeta.schemePortal}).`,
        `Speak warmly in ${sessionMeta.languageName}. Keep replies concise (2-4 short sentences).`,
        sessionMeta.checklistSummary ? `Current checklist: ${sessionMeta.checklistSummary}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
          systemInstruction: instruction,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== 1) return;
            const sc = message.serverContent;
            if (sc?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ inputTranscript: redactPII(sc.inputTranscription.text) })
              );
            }
            if (sc?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: redactPII(sc.outputTranscription.text) })
              );
            }
            for (const part of sc?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (sc?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === 1) {
              const msg = err instanceof Error ? err.message : 'Live session error.';
              clientWs.send(JSON.stringify({ error: msg }));
            }
          },
          onclose: (ev?: { code?: number; reason?: string }) => {
            if (clientWs.readyState === 1) {
              const code = ev?.code;
              const reason = (ev?.reason || '').trim();
              if ((code && code !== 1000 && code !== 1005) || reason) {
                clientWs.send(
                  JSON.stringify({
                    error: reason || `Live voice stream closed (code ${code || 1006}).`,
                  })
                );
              }
              clientWs.close(
                code && code >= 1000 && code <= 4999 && code !== 1005 && code !== 1006
                  ? code
                  : 1000
              );
            }
          },
        },
      });

      if (clientClosed || clientWs.readyState !== 1) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        return;
      }

      clientWs.send(JSON.stringify({ ready: true, sessionId: sessionMeta.sid }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not open Gemini Live session.';
      if (clientWs.readyState === 1) {
        clientWs.send(JSON.stringify({ error: msg }));
        clientWs.close(1011);
      }
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`KaamSetu server listening on http://localhost:${PORT} (${BACKEND_SCHEMES.length} schemes loaded)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KaamSetu server:', err);
  process.exit(1);
});
