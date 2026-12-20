import { Platform } from 'react-native';
import { normalizeApiScheme, type MobileScheme } from '../data/schemes';
import {
  normalizeMonetizationConfig,
  type MobileBillingCycle,
  type MobileMonetizationConfig,
} from '../data/monetization';

declare const process: { env?: Record<string, string | undefined> } | undefined;

// Android emulator reaches host localhost via 10.0.2.2; iOS simulator uses localhost.
const DEFAULT_SPRING_BOOT_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080';

const ENV_API_BASE_URL =
  typeof process !== 'undefined' ? process?.env?.EXPO_PUBLIC_API_BASE_URL : undefined;

export const API_BASE_URL = (ENV_API_BASE_URL || DEFAULT_SPRING_BOOT_URL).replace(/\/+$/, '');

export function resolveMobileWsUrl(pathWithQuery: string): string {
  const clean = pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`;
  const wsBase = API_BASE_URL.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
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

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
  }
  return data as T;
}

async function postJson<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
  }
  return data as T;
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
 * Fetches live Central & State schemes from Spring Boot `GET /api/schemes`
 * (hydrated from Cloud Firestore `schemes` collection).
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

  const data = await getJson<{ schemes?: Array<Record<string, unknown>>; total?: number }>(
    `/api/schemes${qs.toString() ? `?${qs}` : ''}`
  );
  const normalized = (data.schemes || [])
    .map((item) => normalizeApiScheme(item))
    .filter((item): item is MobileScheme => item !== null);
  return { schemes: normalized, total: data.total ?? normalized.length };
}

/**
 * Zero-token semantic vector search against Spring Boot `GET /api/vectors/search`.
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
 * via Spring Boot `GET /api/config/monetization` (backed by Firestore `app_config/monetization`).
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

export interface DiscoverSchemeResponse {
  scheme: MobileScheme;
  sources: Array<{ url: string; title?: string }>;
}

/**
 * Discovers a missing Central/State government scheme live via backend Gemini + Google Search
 * and syncs it into the backend Cloud Firestore DB & Vector index.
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
