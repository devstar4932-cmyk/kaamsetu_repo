import { Platform } from 'react-native';

// Android emulator reaches host localhost via 10.0.2.2; iOS simulator uses localhost.
const DEFAULT_SPRING_BOOT_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080';

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_SPRING_BOOT_URL
).replace(/\/+$/, '');

export interface VoiceAskResponse {
  answer: string;
  followUps: string[];
  privacyWarning?: string | null;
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

export async function fetchSchemes(params?: {
  level?: string;
  state?: string;
  sector?: string;
  q?: string;
}): Promise<{ schemes: Array<Record<string, unknown>>; total: number }> {
  const qs = new URLSearchParams();
  if (params?.level) qs.set('level', params.level);
  if (params?.state) qs.set('state', params.state);
  if (params?.sector) qs.set('sector', params.sector);
  if (params?.q) qs.set('q', params.q);
  const res = await fetch(`${API_BASE_URL}/api/schemes${qs.toString() ? `?${qs}` : ''}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Failed to load schemes (${res.status})`);
  }
  return data;
}

export function mintVoiceToken(params: {
  languageName: string;
  schemeName: string;
  schemePortal: string;
}): Promise<{ token: string; sessionId: string; expiresAt: number; liveModel: string; wsPath: string }> {
  return postJson('/api/voice/session-token', params);
}
