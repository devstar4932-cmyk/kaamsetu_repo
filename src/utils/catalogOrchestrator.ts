import type { SchemeDefinition } from '../types';
import { apiUrl } from './apiBase';
import { loadMonetizationConfig } from './adminStore';
import {
  isCatalogCacheFresh,
  normalizeDataCacheTtlMinutes,
  normalizeDataProviderMode,
  sanitizeDataSyncNonce,
  type DataProviderSource,
} from './dataProviderRouting';
import {
  DEFAULT_MONETIZATION_CONFIG,
  normalizePlanServices,
  type MonetizationConfig,
} from './monetization';
import { loadSchemesFromFirestore } from './schemeCatalogStore';
import {
  buildLocalVectorRecord,
  loadSchemeVectorsFromFirestore,
  type SchemeVectorRecord,
} from './schemeVectorDb';

const CATALOG_CACHE_KEY = 'kaamsetu_catalog_bundle_v1';

interface CachedCatalogStorage {
  cachedAtMs: number;
  syncNonce: string;
  ttlMinutes: number;
  source: DataProviderSource;
  schemes: SchemeDefinition[];
  vectors: SchemeVectorRecord[];
  config: MonetizationConfig;
}

export interface LoadedCatalogBundle {
  schemes: SchemeDefinition[];
  vectors: Map<string, SchemeVectorRecord>;
  config: MonetizationConfig;
  activeSource: DataProviderSource;
  syncNonce: string;
  fromLocalCache: boolean;
}

function normalizeServerConfig(raw: unknown): MonetizationConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_MONETIZATION_CONFIG;
  const d = raw as Record<string, unknown>;
  const legacyGates = {
    gateDocumentScan: typeof d.gateDocumentScan === 'boolean' ? d.gateDocumentScan : true,
    gateLiveVoice: typeof d.gateLiveVoice === 'boolean' ? d.gateLiveVoice : true,
    gateOfficialVerify: typeof d.gateOfficialVerify === 'boolean' ? d.gateOfficialVerify : true,
    gatePrintExport: typeof d.gatePrintExport === 'boolean' ? d.gatePrintExport : true,
    gateDocumentVault: typeof d.gateDocumentVault === 'boolean' ? d.gateDocumentVault : true,
  };
  return {
    plusPriceInr: Number.isFinite(Number(d.plusPriceInr)) ? Number(d.plusPriceInr) : 49,
    plusYearlyInr: Number.isFinite(Number(d.plusYearlyInr)) ? Number(d.plusYearlyInr) : 399,
    cscPriceInr: Number.isFinite(Number(d.cscPriceInr)) ? Number(d.cscPriceInr) : 299,
    cscYearlyInr: Number.isFinite(Number(d.cscYearlyInr)) ? Number(d.cscYearlyInr) : 2499,
    freeDocScanLimit: Number.isFinite(Number(d.freeDocScanLimit)) ? Number(d.freeDocScanLimit) : 1,
    freeVoiceQueryLimit: Number.isFinite(Number(d.freeVoiceQueryLimit))
      ? Number(d.freeVoiceQueryLimit)
      : 5,
    ...legacyGates,
    planServices: normalizePlanServices(d.planServices, legacyGates),
    emailNotificationsEnabled:
      typeof d.emailNotificationsEnabled === 'boolean' ? d.emailNotificationsEnabled : true,
    smsNotificationsEnabled:
      typeof d.smsNotificationsEnabled === 'boolean' ? d.smsNotificationsEnabled : true,
    smsOnPlanPurchase: typeof d.smsOnPlanPurchase === 'boolean' ? d.smsOnPlanPurchase : true,
    requireMobileForPlan:
      typeof d.requireMobileForPlan === 'boolean' ? d.requireMobileForPlan : false,
    maintenanceMode: typeof d.maintenanceMode === 'boolean' ? d.maintenanceMode : false,
    maintenanceMessage:
      typeof d.maintenanceMessage === 'string' ? d.maintenanceMessage.slice(0, 240) : '',
    noticeMessage: typeof d.noticeMessage === 'string' ? d.noticeMessage.slice(0, 240) : '',
    noticeBadgeText:
      typeof d.noticeBadgeText === 'string' ? d.noticeBadgeText.slice(0, 64) : '',
    supportEmail: typeof d.supportEmail === 'string' ? d.supportEmail.slice(0, 160) : '',
    supportPhone: typeof d.supportPhone === 'string' ? d.supportPhone.slice(0, 32) : '',
    dataProviderMode: normalizeDataProviderMode(d.dataProviderMode),
    dataCacheTtlMinutes: normalizeDataCacheTtlMinutes(d.dataCacheTtlMinutes, 360),
    dataSyncNonce:
      typeof d.dataSyncNonce === 'string' ? sanitizeDataSyncNonce(d.dataSyncNonce) : 'v1_boot',
  };
}

function buildVectorMap(
  schemes: SchemeDefinition[],
  rawVectors?: unknown[]
): { map: Map<string, SchemeVectorRecord>; list: SchemeVectorRecord[] } {
  const map = new Map<string, SchemeVectorRecord>();
  if (Array.isArray(rawVectors)) {
    for (const item of rawVectors) {
      if (!item || typeof item !== 'object') continue;
      const v = item as Record<string, unknown>;
      if (typeof v.schemeId === 'string' && Array.isArray(v.vector) && v.vector.length >= 64) {
        map.set(v.schemeId, {
          schemeId: v.schemeId,
          vectorModel:
            v.vectorModel === 'gemini-embedding-2-768'
              ? 'gemini-embedding-2-768'
              : 'local-tfidf-256',
          dims: Number(v.dims) || v.vector.length,
          vector: v.vector as number[],
          compactChunk: String(v.compactChunk || ''),
          contentHash: String(v.contentHash || ''),
        });
      }
    }
  }
  for (const s of schemes) {
    if (!map.has(s.id)) {
      map.set(s.id, buildLocalVectorRecord(s));
    }
  }
  return { map, list: Array.from(map.values()) };
}

export function readCachedCatalogSnapshot(): CachedCatalogStorage | null {
  try {
    const raw = window.localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedCatalogStorage>;
    if (!Array.isArray(parsed.schemes) || parsed.schemes.length === 0) return null;
    return {
      cachedAtMs: Number(parsed.cachedAtMs) || 0,
      syncNonce: sanitizeDataSyncNonce(parsed.syncNonce),
      ttlMinutes: normalizeDataCacheTtlMinutes(parsed.ttlMinutes, 360),
      source:
        parsed.source === 'postgres_pgvector' || parsed.source === 'firestore'
          ? parsed.source
          : 'in_memory',
      schemes: parsed.schemes,
      vectors: Array.isArray(parsed.vectors) ? parsed.vectors : [],
      config: normalizeServerConfig(parsed.config),
    };
  } catch {
    return null;
  }
}

export function writeCachedCatalogSnapshot(snapshot: CachedCatalogStorage): void {
  try {
    // Store schemes + config (vectors can be re-derived instantaneously if storage is tight)
    const compact: CachedCatalogStorage = {
      ...snapshot,
      vectors: [],
    };
    window.localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore localStorage quota limits
  }
}

export function invalidateLocalCatalogCache(): void {
  try {
    window.localStorage.removeItem(CATALOG_CACHE_KEY);
  } catch {
    // Ignore
  }
}

export function getInstantCachedCatalogBundle(): LoadedCatalogBundle | null {
  const cached = readCachedCatalogSnapshot();
  if (!cached) return null;
  if (
    !isCatalogCacheFresh({
      cachedAtMs: cached.cachedAtMs,
      ttlMinutes: cached.ttlMinutes,
    })
  ) {
    return null;
  }
  const { map } = buildVectorMap(cached.schemes, cached.vectors);
  return {
    schemes: cached.schemes,
    vectors: map,
    config: cached.config,
    activeSource: cached.source,
    syncNonce: cached.syncNonce,
    fromLocalCache: true,
  };
}

/**
 * Loads the Citizen catalog + vectors + monetization config using admin-configured priority:
 * - Path A (`in_memory` -> localStorage + backend RAM, 0 Firestore reads)
 * - PostgreSQL + `pgvector` (if enabled & available)
 * - Cloud Firestore direct fallback (never removed; always preserved)
 */
export async function loadCatalogWithPriority(): Promise<LoadedCatalogBundle> {
  const localCached = readCachedCatalogSnapshot();
  const cachedNonce = localCached?.syncNonce || '';

  try {
    const qs = cachedNonce ? `?nonce=${encodeURIComponent(cachedNonce)}` : '';
    const res = await fetch(apiUrl(`/api/data-provider/bundle${qs}`), {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const payload = (await res.json()) as {
        unchanged?: boolean;
        activeSource?: DataProviderSource;
        syncNonce?: string;
        cacheTtlMinutes?: number;
        schemes?: SchemeDefinition[];
        vectors?: unknown[];
        config?: unknown;
      };

      const activeSource: DataProviderSource =
        payload.activeSource === 'postgres_pgvector' || payload.activeSource === 'firestore'
          ? payload.activeSource
          : 'in_memory';
      const serverNonce = sanitizeDataSyncNonce(payload.syncNonce);
      const ttlMinutes = normalizeDataCacheTtlMinutes(payload.cacheTtlMinutes, 360);

      // Fast-path 0-read / 200-byte response when local cache matches server RAM syncNonce
      if (
        payload.unchanged &&
        localCached &&
        isCatalogCacheFresh({
          cachedAtMs: localCached.cachedAtMs,
          ttlMinutes,
          cachedNonce: localCached.syncNonce,
          serverNonce,
        })
      ) {
        const { map } = buildVectorMap(localCached.schemes, localCached.vectors);
        return {
          schemes: localCached.schemes,
          vectors: map,
          config: localCached.config,
          activeSource,
          syncNonce: serverNonce,
          fromLocalCache: true,
        };
      }

      // If admin explicitly switched to 'firestore', read directly via Firebase client SDK
      // so citizen sees live Firestore writes immediately
      if (activeSource !== 'firestore' && Array.isArray(payload.schemes) && payload.schemes.length > 0) {
        const cfg = normalizeServerConfig(payload.config);
        const { map, list } = buildVectorMap(payload.schemes, payload.vectors);
        writeCachedCatalogSnapshot({
          cachedAtMs: Date.now(),
          syncNonce: serverNonce,
          ttlMinutes,
          source: activeSource,
          schemes: payload.schemes,
          vectors: list,
          config: cfg,
        });
        return {
          schemes: payload.schemes,
          vectors: map,
          config: cfg,
          activeSource,
          syncNonce: serverNonce,
          fromLocalCache: false,
        };
      }
    }
  } catch {
    // Backend unavailable; fall back seamlessly to local cache or Cloud Firestore
  }

  // Fallback / Direct Cloud Firestore path (always preserved)
  const [firestoreLoaded, loadedVectors, loadedConfig] = await Promise.all([
    loadSchemesFromFirestore(),
    loadSchemeVectorsFromFirestore().catch(() => new Map<string, SchemeVectorRecord>()),
    loadMonetizationConfig().catch(() => DEFAULT_MONETIZATION_CONFIG),
  ]);
  const syncNonce = sanitizeDataSyncNonce(loadedConfig.dataSyncNonce);
  const ttlMinutes = normalizeDataCacheTtlMinutes(loadedConfig.dataCacheTtlMinutes, 360);
  if (firestoreLoaded.length > 0) {
    writeCachedCatalogSnapshot({
      cachedAtMs: Date.now(),
      syncNonce,
      ttlMinutes,
      source: 'firestore',
      schemes: firestoreLoaded,
      vectors: [],
      config: loadedConfig,
    });
  }
  return {
    schemes: firestoreLoaded,
    vectors: loadedVectors,
    config: loadedConfig,
    activeSource: 'firestore',
    syncNonce,
    fromLocalCache: false,
  };
}
