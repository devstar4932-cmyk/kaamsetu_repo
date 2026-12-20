const CUSTOM_API_BASE_KEY = 'kaamsetu_admin_api_base';

export function normalizeApiOrigin(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

let cachedResolvedBase: string | null = null;

export function getCustomApiBaseUrl(): string {
  try {
    if (typeof window === 'undefined') return '';
    return normalizeApiOrigin(window.localStorage.getItem(CUSTOM_API_BASE_KEY) || '');
  } catch {
    return '';
  }
}

export function setCustomApiBaseUrl(rawUrl: string): string {
  const normalized = normalizeApiOrigin(rawUrl);
  cachedResolvedBase = null;
  try {
    if (typeof window !== 'undefined') {
      if (normalized) {
        window.localStorage.setItem(CUSTOM_API_BASE_KEY, normalized);
      } else {
        window.localStorage.removeItem(CUSTOM_API_BASE_KEY);
      }
    }
  } catch {
    // Ignore storage errors
  }
  return normalized;
}

export function getApiBaseUrl(): string {
  const customUrl = getCustomApiBaseUrl();
  if (customUrl) return customUrl;
  const envUrl = normalizeApiOrigin(import.meta.env?.VITE_API_BASE_URL);
  if (envUrl) return envUrl;
  if (cachedResolvedBase !== null) return cachedResolvedBase;
  return '';
}

export function apiUrl(path: string, baseOverride?: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = baseOverride !== undefined ? baseOverride : getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function getApiCandidateBases(): string[] {
  const customUrl = getCustomApiBaseUrl();
  if (customUrl) return [customUrl];

  const envUrl = normalizeApiOrigin(import.meta.env?.VITE_API_BASE_URL);
  if (envUrl) return [envUrl];

  const candidates: string[] = [];
  if (cachedResolvedBase) {
    candidates.push(cachedResolvedBase);
  }
  // Prefer same-origin (/api proxy in Vite or unified Express /admin mount) first
  candidates.push('');

  const citizenEnvUrl = normalizeApiOrigin(import.meta.env?.VITE_CITIZEN_APP_URL);
  if (citizenEnvUrl) {
    candidates.push(citizenEnvUrl);
  }

  if (typeof window !== 'undefined') {
    const { protocol, hostname, port } = window.location;
    const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
    if (isLocalHost) {
      for (const p of ['3000', '8080']) {
        if (port !== p) {
          candidates.push(`http://${hostname}:${p}`);
          if (hostname === '127.0.0.1') {
            candidates.push(`http://localhost:${p}`);
          }
        }
      }
    } else if (port === '3001' || port === '4173' || port === '5173') {
      candidates.push(`${protocol}//${hostname}:3000`);
      candidates.push(`${protocol}//${hostname}:8080`);
    }
  }

  return Array.from(new Set(candidates));
}

export async function fetchAdminApi(path: string, init?: RequestInit): Promise<Response> {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const bases = getApiCandidateBases();
  let lastNetworkErr: unknown = null;
  let lastBadResponse: Response | null = null;

  for (const base of bases) {
    const url = apiUrl(cleanPath, base);
    try {
      const res = await fetch(url, init);
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const isStaticHtmlFallback =
        base === '' &&
        contentType.includes('text/html') &&
        cleanPath.startsWith('/api/');
      const isProxyUnavailable =
        base === '' && (res.status === 502 || res.status === 503 || res.status === 504 || res.status === 404);

      if ((isStaticHtmlFallback || isProxyUnavailable) && bases.length > 1) {
        lastBadResponse = res;
        continue;
      }

      if (base && (res.ok || res.status === 400 || res.status === 401 || res.status === 403 || res.status === 429)) {
        cachedResolvedBase = base;
      }
      return res;
    } catch (err) {
      lastNetworkErr = err;
    }
  }

  if (lastBadResponse) {
    return lastBadResponse;
  }

  const triedList = bases.map((b) => b || 'same-origin (/api)').join(', ');
  const detail = lastNetworkErr instanceof Error ? lastNetworkErr.message : 'Network error';
  throw new Error(
    `Backend API unreachable (${detail}). Tried: ${triedList}. Set your Backend URL in the left sidebar (or open /admin on your backend server).`
  );
}

export function getCitizenAppUrl(): string {
  const envUrl = normalizeApiOrigin(import.meta.env?.VITE_CITIZEN_APP_URL);
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined') {
    if (window.location.pathname.startsWith('/admin')) {
      return window.location.origin;
    }
    if (window.location.port === '3001') {
      return `${window.location.protocol}//${window.location.hostname}:3000`;
    }
  }
  return '';
}
