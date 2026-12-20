import { Platform } from 'react-native';
import { normalizeApiScheme, type MobileScheme } from '../data/schemes';
import {
  DEFAULT_MOBILE_MONETIZATION_CONFIG,
  normalizeMonetizationConfig,
  type MobileBillingCycle,
  type MobileDataProviderMode,
  type MobileDataProviderSource,
  type MobileMonetizationConfig,
} from '../data/monetization';

declare const process: { env?: Record<string, string | undefined> } | undefined;

// Express backend defaults to port 3000; Android emulator maps host localhost to 10.0.2.2.
const HOST_DEFAULT = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
const DEFAULT_EXPRESS_URL = `http://${HOST_DEFAULT}:3000`;
const DEFAULT_SPRING_BOOT_URL = `http://${HOST_DEFAULT}:8080`;

const ENV_API_BASE_URL =
  typeof process !== 'undefined' ? process?.env?.EXPO_PUBLIC_API_BASE_URL : undefined;

export function normalizeMobileApiUrl(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export const API_BASE_URL = normalizeMobileApiUrl(ENV_API_BASE_URL || DEFAULT_EXPRESS_URL);

let activeApiBaseUrl = API_BASE_URL;

export function getMobileApiBaseUrl(): string {
  return activeApiBaseUrl;
}

export function setMobileApiBaseUrl(url: string): string {
  const normalized = normalizeMobileApiUrl(url);
  activeApiBaseUrl = normalized || API_BASE_URL;
  return activeApiBaseUrl;
}

export function getDefaultCandidateApiUrls(): string[] {
  const set = new Set<string>();
  if (activeApiBaseUrl) set.add(activeApiBaseUrl);
  if (ENV_API_BASE_URL) set.add(normalizeMobileApiUrl(ENV_API_BASE_URL));
  set.add(DEFAULT_EXPRESS_URL);
  set.add(DEFAULT_SPRING_BOOT_URL);
  return Array.from(set).filter(Boolean);
}

export function resolveMobileWsUrl(pathWithQuery: string): string {
  const clean = pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`;
  const wsBase = getMobileApiBaseUrl().replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
  return `${wsBase}${clean}`;
}

export interface VoiceAskResponse {
  answer: string;
  followUps: string[];
  privacyWarning?: string | null;
  source?: string;
  tokensUsed?: number;
}

export interface ExtractedField {
  id: string;
  label: string;
  value: string;
  confidence: number;
  pageRef: string;
  needsCheck: boolean;
  helperNote?: string;
}

export interface ExtractDocResponse {
  excerptTitle: string;
  excerptLines: string[];
  fields: ExtractedField[];
}

export interface VerifyOfficialResponse {
  summary: string;
  sources: Array<{ url: string; title?: string }>;
}

export interface VectorSearchHit {
  scheme: MobileScheme;
  score: number;
  compactChunk: string;
}

export interface VectorSearchResponse {
  query: string;
  count: number;
  tokensUsed: number;
  engine: string;
  hits: VectorSearchHit[];
}

export interface MobileCatalogBundleResponse {
  unchanged: boolean;
  activeSource: MobileDataProviderSource;
  requestedMode: MobileDataProviderMode;
  fallbackUsed: boolean;
  reason?: string;
  syncNonce: string;
  cacheTtlMinutes: number;
  lastSyncIso?: string;
  schemes?: MobileScheme[];
  config?: MobileMonetizationConfig;
  baseUrlUsed: string;
}

export interface MobileDataProviderStatus {
  requestedMode: MobileDataProviderMode;
  activeSource: MobileDataProviderSource;
  providers: Array<{
    source: MobileDataProviderSource;
    available: boolean;
    schemeCount: number;
    latencyMs?: number;
    error?: string;
  }>;
}

export interface MobilePaymentGatewayConfig {
  gateway: 'razorpay';
  liveMode: boolean;
  sandboxEnabled: boolean;
  keyId: string;
  currency: string;
  merchantName: string;
  webhookConfigured: boolean;
  emailMicroservice: string;
  smsProvider?: string;
  smsConfigured?: boolean;
}

export interface MobilePaymentOrder {
  mode: 'razorpay' | 'sandbox';
  gateway: 'razorpay';
  keyId?: string;
  orderId: string;
  receipt?: string;
  amountInr: number;
  amountPaise: number;
  currency: string;
  merchantName: string;
}

export interface MobileVerifiedPayment {
  verified: boolean;
  mode: 'razorpay' | 'sandbox';
  txId: string;
  orderId: string;
  amountInr: number;
  paymentMode: 'razorpay' | 'test_upi' | 'test_card';
  emailQueued: boolean;
  smsQueued?: boolean;
  smsProvider?: string;
}

async function fetchJsonAtBase<T>(baseUrl: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, init);
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      String(data?.error || data?.message || `Request failed (${res.status})`)
    );
  }
  return data as T;
}

async function getJson<T>(path: string): Promise<T> {
  return fetchJsonAtBase<T>(getMobileApiBaseUrl(), path, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
}

async function postJson<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return fetchJsonAtBase<T>(getMobileApiBaseUrl(), path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function voiceAsk(params: {
  question: string;
  languageName: string;
  schemeName: string;
  schemePortal: string;
  checklistSummary: string;
}): Promise<VoiceAskResponse> {
  return postJson<VoiceAskResponse>('/api/voice-ask', params);
}

export function chatWorkspace(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  languageName: string;
  schemeName: string;
  schemePortal: string;
  checklistSummary: string;
}): Promise<{ answer: string; privacyWarning?: string | null; source?: string }> {
  return postJson('/api/chat', params);
}

export function synthesizeSpeech(params: {
  text: string;
  language: string;
}): Promise<{ audioBase64: string; mimeType: string }> {
  return postJson('/api/tts', params);
}

export function extractDocument(params: {
  base64Data: string;
  mimeType: string;
  fileName: string;
  schemeName: string;
  languageName: string;
}): Promise<ExtractDocResponse> {
  return postJson<ExtractDocResponse>('/api/extract-document', params);
}

export function verifyOfficialRules(params: {
  schemeName: string;
  portalUrl: string;
  languageName: string;
}): Promise<VerifyOfficialResponse> {
  return postJson<VerifyOfficialResponse>('/api/verify-official', params);
}

export function transcribeAudio(params: {
  audioBase64: string;
  mimeType: string;
  languageName: string;
}): Promise<{ transcript: string; privacyWarning?: string | null }> {
  return postJson<{ transcript: string; privacyWarning?: string | null }>('/api/transcribe', params);
}

/**
 * Fetches Path A / PostgreSQL+pgvector / Firestore catalog bundle from `/api/data-provider/bundle`.
 * Automatically checks `:3000` (Express) and `:8080` (Spring Boot) and falls back cleanly to `/api/schemes`.
 */
export async function fetchCatalogBundle(params?: {
  clientNonce?: string;
  requestedSource?: MobileDataProviderMode;
}): Promise<MobileCatalogBundleResponse> {
  const qs = new URLSearchParams();
  if (params?.clientNonce) qs.set('nonce', params.clientNonce);
  if (params?.requestedSource && params.requestedSource !== 'auto') {
    qs.set('source', params.requestedSource);
  }
  const bundlePath = `/api/data-provider/bundle${qs.toString() ? `?${qs.toString()}` : ''}`;

  const candidates = getDefaultCandidateApiUrls();
  let lastError: unknown;

  for (const base of candidates) {
    try {
      const raw = await fetchJsonAtBase<Record<string, unknown>>(base, bundlePath, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      setMobileApiBaseUrl(base);

      const rawSchemes = Array.isArray(raw.schemes) ? (raw.schemes as Array<Record<string, unknown>>) : null;
      const schemes = rawSchemes
        ? rawSchemes
            .map((item) => normalizeApiScheme(item))
            .filter((item): item is MobileScheme => item !== null)
        : undefined;

      const config =
        raw.config && typeof raw.config === 'object'
          ? normalizeMonetizationConfig(raw.config as Record<string, unknown>)
          : undefined;

      const activeSource: MobileDataProviderSource =
        raw.activeSource === 'postgres_pgvector' || raw.activeSource === 'firestore'
          ? raw.activeSource
          : 'in_memory';

      const requestedMode: MobileDataProviderMode =
        raw.requestedMode === 'in_memory' ||
        raw.requestedMode === 'postgres_pgvector' ||
        raw.requestedMode === 'firestore'
          ? raw.requestedMode
          : 'auto';

      return {
        unchanged: Boolean(raw.unchanged),
        activeSource,
        requestedMode,
        fallbackUsed: Boolean(raw.fallbackUsed),
        reason: typeof raw.reason === 'string' ? raw.reason : undefined,
        syncNonce: String(raw.syncNonce || config?.dataSyncNonce || 'v1_boot'),
        cacheTtlMinutes:
          typeof raw.cacheTtlMinutes === 'number'
            ? raw.cacheTtlMinutes
            : config?.dataCacheTtlMinutes ?? 360,
        lastSyncIso: typeof raw.lastSyncIso === 'string' ? raw.lastSyncIso : undefined,
        schemes,
        config,
        baseUrlUsed: base,
      };
    } catch (err) {
      lastError = err;
      // Fallback: if this base supports `/api/schemes` + `/api/config/monetization` (e.g. Spring Boot `:8080`)
      try {
        const [schemeRes, configRes] = await Promise.all([
          fetchJsonAtBase<{ schemes?: Array<Record<string, unknown>> }>(base, '/api/schemes', {
            method: 'GET',
            headers: { Accept: 'application/json' },
          }),
          fetchJsonAtBase<Record<string, unknown>>(base, '/api/config/monetization', {
            method: 'GET',
            headers: { Accept: 'application/json' },
          }).catch(() => ({})),
        ]);
        const normalizedSchemes = (schemeRes.schemes || [])
          .map((item) => normalizeApiScheme(item))
          .filter((item): item is MobileScheme => item !== null);

        if (normalizedSchemes.length > 0) {
          setMobileApiBaseUrl(base);
          const cfg = normalizeMonetizationConfig(configRes);
          return {
            unchanged: false,
            activeSource: 'in_memory',
            requestedMode: cfg.dataProviderMode || 'auto',
            fallbackUsed: true,
            syncNonce: cfg.dataSyncNonce || 'v1_boot',
            cacheTtlMinutes: cfg.dataCacheTtlMinutes || 360,
            schemes: normalizedSchemes,
            config: cfg,
            baseUrlUsed: base,
          };
        }
      } catch {
        // Continue trying next base URL
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to reach KaamSetu backend API.');
}

export async function fetchDataProviderStatus(): Promise<MobileDataProviderStatus | null> {
  try {
    return await getJson<MobileDataProviderStatus>('/api/data-provider/status');
  } catch {
    return null;
  }
}

/**
 * Fetches live Central & State schemes from `GET /api/schemes`.
 */
export async function fetchSchemes(params?: {
  level?: string;
  state?: string;
  sector?: string;
  q?: string;
}): Promise<{ schemes: MobileScheme[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.level && params.level !== 'all') qs.set('level', params.level);
  if (params?.state && params.state !== 'all') qs.set('state', params.state);
  if (params?.sector && params.sector !== 'All') qs.set('sector', params.sector);
  if (params?.q) qs.set('q', params.q);

  const data = await getJson<{
    schemes?: Array<Record<string, unknown>>;
    total?: number;
    count?: number;
  }>(`/api/schemes${qs.toString() ? `?${qs}` : ''}`);
  const normalized = (data.schemes || [])
    .map((item) => normalizeApiScheme(item))
    .filter((item): item is MobileScheme => item !== null);
  return { schemes: normalized, total: data.count ?? data.total ?? normalized.length };
}

/**
 * Zero-token semantic vector search against `GET /api/vectors/search`.
 */
export async function vectorSearchSchemes(
  query: string,
  topK = 12
): Promise<VectorSearchResponse> {
  const qs = new URLSearchParams({ q: query.trim(), topK: String(topK) });
  const data = await getJson<{
    query?: string;
    count?: number;
    tokensUsed?: number;
    engine?: string;
    hits?: Array<{ scheme?: Record<string, unknown>; score?: number; compactChunk?: string }>;
  }>(`/api/vectors/search?${qs.toString()}`);

  const hits: VectorSearchHit[] = [];
  for (const h of data.hits || []) {
    if (!h?.scheme) continue;
    const scheme = normalizeApiScheme(h.scheme);
    if (!scheme) continue;
    hits.push({
      scheme,
      score: typeof h.score === 'number' ? h.score : 0,
      compactChunk: String(h.compactChunk || ''),
    });
  }

  return {
    query: data.query ?? query,
    count: hits.length,
    tokensUsed: data.tokensUsed ?? 0,
    engine: data.engine ?? 'local-tfidf-256',
    hits,
  };
}

/**
 * Loads live monetization pricing, planServices matrix & feature gate switches published by the Owner Admin app
 * via `GET /api/config/monetization`.
 */
export async function fetchMonetizationConfig(): Promise<MobileMonetizationConfig> {
  const data = await getJson<Record<string, unknown>>('/api/config/monetization');
  return normalizeMonetizationConfig(data);
}

export async function fetchPaymentGatewayConfig(): Promise<MobilePaymentGatewayConfig> {
  try {
    const data = await getJson<Record<string, unknown>>('/api/payments/config');
    const liveMode = Boolean(data.liveMode) && Boolean(data.keyId);
    return {
      gateway: 'razorpay',
      liveMode,
      sandboxEnabled: typeof data.sandboxEnabled === 'boolean' ? data.sandboxEnabled : !liveMode,
      keyId: liveMode ? String(data.keyId || '').trim() : '',
      currency: String(data.currency || 'INR'),
      merchantName: String(data.merchantName || 'KaamSetu'),
      webhookConfigured: Boolean(data.webhookConfigured),
      emailMicroservice: String(data.emailMicroservice || 'not-configured'),
      smsProvider: String(data.smsProvider || 'log-only'),
      smsConfigured: Boolean(data.smsConfigured),
    };
  } catch {
    return {
      gateway: 'razorpay',
      liveMode: false,
      sandboxEnabled: true,
      keyId: '',
      currency: 'INR',
      merchantName: 'KaamSetu',
      webhookConfigured: false,
      emailMicroservice: 'not-configured',
      smsProvider: 'log-only',
      smsConfigured: false,
    };
  }
}

export function createPaymentOrder(params: {
  planId: 'plus' | 'csc_partner';
  billingCycle: MobileBillingCycle;
  userId?: string;
  userEmail?: string;
  userName?: string;
}): Promise<MobilePaymentOrder> {
  return postJson<MobilePaymentOrder>('/api/payments/create-order', params);
}

export function verifyPaymentOrder(params: {
  mode: 'razorpay' | 'sandbox';
  orderId: string;
  paymentId?: string;
  signature?: string;
  planId: 'plus' | 'csc_partner';
  billingCycle: MobileBillingCycle;
  paymentMode: 'razorpay' | 'test_upi' | 'test_card';
  userEmail?: string;
  userName?: string;
  userPhone?: string;
  smsOptIn?: boolean;
}): Promise<MobileVerifiedPayment> {
  return postJson<MobileVerifiedPayment>('/api/payments/verify', params);
}

export async function sendPlanSmsNotification(params: {
  mobileNumber: string;
  message: string;
  txId?: string;
  orderId?: string;
}): Promise<{ queued: boolean; service: string; error?: string }> {
  try {
    return await postJson<{ queued: boolean; service: string; error?: string }>(
      '/api/notifications/plan-sms',
      params
    );
  } catch (err) {
    return {
      queued: false,
      service: 'offline',
      error: err instanceof Error ? err.message : 'Unable to reach notification service.',
    };
  }
}

export interface DiscoverSchemeResponse {
  scheme: MobileScheme;
  sources: Array<{ url: string; title?: string }>;
}

/**
 * Discovers a missing Central/State government scheme live via backend Gemini + Google Search
 * and syncs it into the active Data Orchestrator (Path A / PostgreSQL+pgvector / Firestore).
 */
export async function discoverScheme(params: {
  query: string;
  stateName?: string;
}): Promise<DiscoverSchemeResponse> {
  const data = await postJson<{
    scheme?: Record<string, unknown>;
    sources?: Array<{ url: string; title?: string }>;
  }>('/api/schemes/discover', {
    query: params.query.trim(),
    stateName: params.stateName || '',
  });
  const normalized = data.scheme ? normalizeApiScheme(data.scheme) : null;
  if (!normalized) {
    throw new Error('Could not structure scheme details from official sources.');
  }
  return {
    scheme: normalized,
    sources: Array.isArray(data.sources) ? data.sources.slice(0, 4) : [],
  };
}

export function mintVoiceToken(params: {
  languageName: string;
  schemeName: string;
  schemePortal: string;
}): Promise<{ token: string; sessionId: string; expiresAt: number; liveModel: string; wsPath: string }> {
  return postJson('/api/voice/session-token', params);
}

export { DEFAULT_MOBILE_MONETIZATION_CONFIG };
