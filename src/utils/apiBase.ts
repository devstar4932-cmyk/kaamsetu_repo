/**
 * Resolves Backend API and WebSocket URLs so the Citizen Frontend can run
 * either unified (same-origin) or independently deployed on a separate host/CDN
 * pointing to a scaled backend via `VITE_API_BASE_URL`.
 */

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\/[^/\s]+/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function getApiBaseUrl(): string {
  const envVal =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_API_BASE_URL as string | undefined)
      : undefined;
  return normalizeBaseUrl(envVal);
}

export function resolveApiUrl(path: string, baseUrl: string = getApiBaseUrl()): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const cleanBase = normalizeBaseUrl(baseUrl);
  return cleanBase ? `${cleanBase}${cleanPath}` : cleanPath;
}

export function apiUrl(path: string): string {
  return resolveApiUrl(path, getApiBaseUrl());
}

export function resolveWsUrl(
  path: string,
  baseUrl: string = getApiBaseUrl(),
  locationLike?: { protocol: string; host: string }
): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const cleanBase = normalizeBaseUrl(baseUrl);
  if (cleanBase) {
    const wsBase = cleanBase.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}${cleanPath}`;
  }
  const loc =
    locationLike ||
    (typeof window !== 'undefined'
      ? { protocol: window.location.protocol, host: window.location.host }
      : { protocol: 'http:', host: 'localhost:3000' });
  const wsProto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${loc.host}${cleanPath}`;
}

export function wsUrl(path: string): string {
  return resolveWsUrl(path, getApiBaseUrl());
}
