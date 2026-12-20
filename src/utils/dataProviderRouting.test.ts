import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isCatalogCacheFresh,
  normalizeDataCacheTtlMinutes,
  normalizeDataProviderMode,
  resolveActiveDataProvider,
  sanitizeDataSyncNonce,
} from './dataProviderRouting';

test('auto mode prioritizes Path A (in_memory) when all 3 providers are available', () => {
  const decision = resolveActiveDataProvider('auto', {
    in_memory: { available: true },
    postgres_pgvector: { available: true },
    firestore: { available: true },
  });
  assert.equal(decision.activeSource, 'in_memory');
  assert.equal(decision.fallbackUsed, false);
  assert.deepEqual(decision.availableSources, ['in_memory', 'postgres_pgvector', 'firestore']);
});

test('auto mode prioritizes postgres_pgvector over firestore when in_memory is unavailable', () => {
  const decision = resolveActiveDataProvider('auto', {
    in_memory: { available: false, reason: 'Cold cache' },
    postgres_pgvector: { available: true },
    firestore: { available: true },
  });
  assert.equal(decision.activeSource, 'postgres_pgvector');
  assert.equal(decision.fallbackUsed, false);
});

test('explicit mode selects requested provider when available and falls back to Path A when offline', () => {
  const okPg = resolveActiveDataProvider('postgres_pgvector', {
    in_memory: { available: true },
    postgres_pgvector: { available: true },
    firestore: { available: true },
  });
  assert.equal(okPg.activeSource, 'postgres_pgvector');
  assert.equal(okPg.fallbackUsed, false);

  const offlinePg = resolveActiveDataProvider('postgres_pgvector', {
    in_memory: { available: true },
    postgres_pgvector: { available: false, reason: 'DATABASE_URL missing' },
    firestore: { available: true },
  });
  assert.equal(offlinePg.activeSource, 'in_memory');
  assert.equal(offlinePg.fallbackUsed, true);
});

test('cache freshness invalidates immediately on syncNonce mismatch or expired TTL', () => {
  const now = 1_750_000_000_000;
  assert.equal(
    isCatalogCacheFresh({
      cachedAtMs: now - 5 * 60_000,
      nowMs: now,
      ttlMinutes: 360,
      cachedNonce: 'sync_1',
      serverNonce: 'sync_1',
    }),
    true
  );

  // Admin synced new data -> nonce changed -> invalidate immediately even within TTL
  assert.equal(
    isCatalogCacheFresh({
      cachedAtMs: now - 10_000,
      nowMs: now,
      ttlMinutes: 360,
      cachedNonce: 'sync_1',
      serverNonce: 'sync_2',
    }),
    false
  );

  // TTL expired
  assert.equal(
    isCatalogCacheFresh({
      cachedAtMs: now - 61 * 60_000,
      nowMs: now,
      ttlMinutes: 60,
      cachedNonce: 'sync_1',
      serverNonce: 'sync_1',
    }),
    false
  );
});

test('mode, TTL, and nonce sanitizers clamp invalid inputs safely', () => {
  assert.equal(normalizeDataProviderMode('unknown'), 'auto');
  assert.equal(normalizeDataProviderMode('postgres_pgvector'), 'postgres_pgvector');
  assert.equal(normalizeDataCacheTtlMinutes(0), 1);
  assert.equal(normalizeDataCacheTtlMinutes(99999), 1440);
  assert.equal(sanitizeDataSyncNonce('sync 123!@#'), 'sync_123_');
});
