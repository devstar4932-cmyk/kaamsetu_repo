export type DataProviderSource = 'in_memory' | 'postgres_pgvector' | 'firestore';
export type DataProviderMode = 'auto' | DataProviderSource;

export interface ProviderHealthEntry {
  source: DataProviderSource;
  label: string;
  available: boolean;
  configured: boolean;
  schemeCount: number;
  vectorCount: number;
  pgVectorEnabled?: boolean;
  latencyMs?: number;
  lastSyncIso?: string;
  reason?: string;
}

export interface ResolvedProviderDecision {
  requestedMode: DataProviderMode;
  activeSource: DataProviderSource;
  fallbackUsed: boolean;
  availableSources: DataProviderSource[];
  reason: string;
}

// Path A (in_memory) always has top priority whenever multiple providers are available.
export const AUTO_PRIORITY_ORDER: readonly DataProviderSource[] = [
  'in_memory',
  'postgres_pgvector',
  'firestore',
];

export function normalizeDataProviderMode(raw: unknown): DataProviderMode {
  if (
    raw === 'auto' ||
    raw === 'in_memory' ||
    raw === 'postgres_pgvector' ||
    raw === 'firestore'
  ) {
    return raw;
  }
  return 'auto';
}

export function normalizeDataCacheTtlMinutes(raw: unknown, fallback = 360): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(1440, Math.round(num)));
}

export function sanitizeDataSyncNonce(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 64);
  return cleaned || 'v1_initial';
}

export function generateDataSyncNonce(nowMs: number = Date.now()): string {
  return `sync_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function resolveActiveDataProvider(
  requestedMode: DataProviderMode,
  providers: Partial<Record<DataProviderSource, Pick<ProviderHealthEntry, 'available' | 'reason'>>>
): ResolvedProviderDecision {
  const availableSources = AUTO_PRIORITY_ORDER.filter((src) => Boolean(providers[src]?.available));

  if (requestedMode === 'auto') {
    if (availableSources.length > 0) {
      const winner = availableSources[0];
      return {
        requestedMode,
        activeSource: winner,
        fallbackUsed: false,
        availableSources,
        reason:
          availableSources.length > 1 && winner === 'in_memory'
            ? `Multiple data sources available (${availableSources.join(', ')}); prioritizing Path A (in_memory).`
            : `Auto-selected available provider: ${winner}.`,
      };
    }
    return {
      requestedMode,
      activeSource: 'in_memory',
      fallbackUsed: true,
      availableSources: [],
      reason: 'No providers reported healthy; defaulting to embedded Path A in-memory fallback.',
    };
  }

  if (providers[requestedMode]?.available) {
    return {
      requestedMode,
      activeSource: requestedMode,
      fallbackUsed: false,
      availableSources,
      reason: `Using admin-configured provider: ${requestedMode}.`,
    };
  }

  // Fallback honoring Path A priority if explicitly requested provider is offline
  const fallback = availableSources[0] ?? 'in_memory';
  return {
    requestedMode,
    activeSource: fallback,
    fallbackUsed: true,
    availableSources,
    reason: `Requested provider "${requestedMode}" unavailable (${providers[requestedMode]?.reason || 'offline'}); failing over to ${fallback}.`,
  };
}

export function isCatalogCacheFresh(params: {
  cachedAtMs: number;
  nowMs?: number;
  ttlMinutes: number;
  cachedNonce?: string;
  serverNonce?: string;
}): boolean {
  const now = params.nowMs ?? Date.now();
  if (!Number.isFinite(params.cachedAtMs) || params.cachedAtMs <= 0) return false;
  if (params.serverNonce && params.cachedNonce !== params.serverNonce) {
    return false;
  }
  const ttlMs = normalizeDataCacheTtlMinutes(params.ttlMinutes) * 60_000;
  return now - params.cachedAtMs < ttlMs;
}
