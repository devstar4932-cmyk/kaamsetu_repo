function normalizeOrigin(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\/[^/\s]+/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function getApiBaseUrl(): string {
  const envUrl = normalizeOrigin(import.meta.env.VITE_API_BASE_URL);
  if (envUrl) return envUrl;
  // Local dev default: standalone Owner Admin (:3001) targets the Java 21 Spring Boot backend (:8080)
  if (typeof window !== 'undefined' && window.location.port === '3001') {
    return 'http://localhost:8080';
  }
  return '';
}

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function getCitizenAppUrl(): string {
  const envUrl = normalizeOrigin(import.meta.env.VITE_CITIZEN_APP_URL);
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined' && window.location.port === '3001') {
    return 'http://localhost:3000';
  }
  return '';
}
