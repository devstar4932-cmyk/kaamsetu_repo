import test from 'node:test';
import assert from 'node:assert/strict';
import { apiUrl, normalizeApiOrigin } from './api';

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
