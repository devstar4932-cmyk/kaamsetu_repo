import test from 'node:test';
import assert from 'node:assert/strict';
import {
  apiUrl,
  deriveCloudShellApiCandidates,
  fetchAdminApi,
  isRemoteHttpsTargetingLocalhost,
  normalizeApiOrigin,
} from './api';

test('normalizeApiOrigin extracts clean origin from full URLs and rejects invalid values', () => {
  assert.equal(normalizeApiOrigin('https://ais-dev-demo.run.app/admin/'), 'https://ais-dev-demo.run.app');
  assert.equal(normalizeApiOrigin('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(normalizeApiOrigin('  http://127.0.0.1:8080/api/health  '), 'http://127.0.0.1:8080');
  assert.equal(normalizeApiOrigin('javascript:alert(1)'), '');
  assert.equal(normalizeApiOrigin('localhost:3000'), '');
  assert.equal(normalizeApiOrigin(''), '');
});

test('apiUrl respects baseOverride and leading slashes', () => {
  assert.equal(apiUrl('api/data-provider/status', ''), '/api/data-provider/status');
  assert.equal(
    apiUrl('/api/admin/data-provider/sync', 'https://ais-dev-demo.run.app'),
    'https://ais-dev-demo.run.app/api/admin/data-provider/sync'
  );
});

test('deriveCloudShellApiCandidates swaps preview port prefix for 3000 and 8080', () => {
  assert.deepEqual(
    deriveCloudShellApiCandidates({
      protocol: 'https:',
      hostname: '3001-cs-12345.cs-asia-southeast1.cloudshell.dev',
    }),
    [
      'https://3000-cs-12345.cs-asia-southeast1.cloudshell.dev',
      'https://8080-cs-12345.cs-asia-southeast1.cloudshell.dev',
    ]
  );
  assert.deepEqual(
    deriveCloudShellApiCandidates({
      protocol: 'https:',
      hostname: 'ais-dev-demo.asia-northeast1.run.app',
    }),
    []
  );
});

test('fetchAdminApi retries idempotent GET once after transient network error', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    if (calls === 1) {
      throw new TypeError('Failed to fetch');
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  try {
    const res = await fetchAdminApi('/api/health');
    assert.equal(res.status, 200);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchAdminApi does not retry POST and reports method and path on failure', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;
  try {
    await assert.rejects(
      () => fetchAdminApi('/api/admin/data-provider/sync', { method: 'POST' }),
      /POST \/api\/admin\/data-provider\/sync.*same-origin/
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('isRemoteHttpsTargetingLocalhost flags http://localhost targets on remote HTTPS pages', () => {
  assert.equal(
    isRemoteHttpsTargetingLocalhost('http://localhost:8080', {
      protocol: 'https:',
      hostname: 'ais-dev-demo.asia-northeast1.run.app',
    }),
    true
  );
  assert.equal(
    isRemoteHttpsTargetingLocalhost('http://127.0.0.1:8080', {
      protocol: 'https:',
      hostname: '3001-cs-abc.cs-asia-southeast1.cloudshell.dev',
    }),
    true
  );
  assert.equal(
    isRemoteHttpsTargetingLocalhost('https://kaamsetu-api.run.app', {
      protocol: 'https:',
      hostname: 'kaamsetu-admin.run.app',
    }),
    false
  );
  assert.equal(
    isRemoteHttpsTargetingLocalhost('http://localhost:8080', {
      protocol: 'http:',
      hostname: 'localhost',
    }),
    false
  );
});
