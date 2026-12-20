import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { KaamSetuVectorDb, type VectorSchemeInput } from './vectorDb.ts';
import { KaamSetuDataOrchestrator } from './serverDataProvider.ts';

const baselineSchemes = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'backend-data', 'schemes.json'), 'utf-8')
) as unknown[];

test('KaamSetuDataOrchestrator prioritizes Path A in_memory and bumps syncNonce on sync', async () => {
  const vecDb = new KaamSetuVectorDb();
  vecDb.upsertAll(baselineSchemes as VectorSchemeInput[]);
  const orch = new KaamSetuDataOrchestrator(baselineSchemes, vecDb);

  const bundle1 = await orch.getCatalogBundle({});
  assert.equal(bundle1.activeSource, 'in_memory');
  assert.equal(bundle1.unchanged, false);
  assert.ok(Array.isArray(bundle1.schemes) && (bundle1.schemes as unknown[]).length > 10);

  // Matching client syncNonce returns lightweight unchanged: true (0 Firestore reads)
  const bundleUnchanged = await orch.getCatalogBundle({
    clientNonce: String(bundle1.syncNonce),
  });
  assert.equal(bundleUnchanged.unchanged, true);
  assert.equal(bundleUnchanged.activeSource, 'in_memory');

  // Admin sync bumps syncNonce -> invalidates client cache immediately
  const syncRes = await orch.syncAllStores({
    mode: 'auto',
    cacheTtlMinutes: 120,
    syncNonce: 'sync_admin_test_99',
  });
  assert.equal(syncRes.status.activeSource, 'in_memory');
  assert.equal(syncRes.status.syncNonce, 'sync_admin_test_99');
  assert.equal(syncRes.status.cacheTtlMinutes, 120);

  const bundleAfterAdminSync = await orch.getCatalogBundle({
    clientNonce: String(bundle1.syncNonce),
  });
  assert.equal(bundleAfterAdminSync.unchanged, false);
  assert.equal(bundleAfterAdminSync.syncNonce, 'sync_admin_test_99');
});

test('KaamSetuDataOrchestrator falls back cleanly to Path A if postgres_pgvector is requested without DATABASE_URL', async () => {
  const prevUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const vecDb = new KaamSetuVectorDb();
    vecDb.upsertAll(baselineSchemes as VectorSchemeInput[]);
    const orch = new KaamSetuDataOrchestrator(baselineSchemes, vecDb);

    await orch.syncAllStores({ mode: 'postgres_pgvector' });
    const status = await orch.getStatus(false);
    assert.equal(status.requestedMode, 'postgres_pgvector');
    assert.equal(status.activeSource, 'in_memory');
    assert.equal(status.fallbackUsed, true);
    const pgProvider = status.providers.find((p) => p.source === 'postgres_pgvector');
    assert.equal(pgProvider?.available, false);
    assert.equal(pgProvider?.configured, false);
  } finally {
    if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
  }
});
