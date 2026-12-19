import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveApiUrl, resolveWsUrl } from './apiBase.ts';

test('resolveApiUrl keeps relative path when VITE_API_BASE_URL is empty', () => {
  assert.equal(resolveApiUrl('/api/chat', ''), '/api/chat');
  assert.equal(resolveApiUrl('api/schemes', ''), '/api/schemes');
});

test('resolveApiUrl joins configured backend origin without double slashes', () => {
  assert.equal(
    resolveApiUrl('/api/chat', 'https://kaamsetu-api.run.app/'),
    'https://kaamsetu-api.run.app/api/chat'
  );
  assert.equal(
    resolveApiUrl('api/schemes', 'http://localhost:8080'),
    'http://localhost:8080/api/schemes'
  );
});

test('resolveApiUrl ignores invalid non-http schemes safely', () => {
  assert.equal(resolveApiUrl('/api/chat', 'javascript:alert(1)'), '/api/chat');
});

test('resolveWsUrl upgrades https to wss and http to ws for split deployments', () => {
  assert.equal(
    resolveWsUrl('/ws/live?token=abc', 'https://kaamsetu-api.run.app/'),
    'wss://kaamsetu-api.run.app/ws/live?token=abc'
  );
  assert.equal(
    resolveWsUrl('/ws/live', 'http://localhost:8080'),
    'ws://localhost:8080/ws/live'
  );
  assert.equal(
    resolveWsUrl('/ws/live', '', { protocol: 'https:', host: 'citizen.kaamsetu.in' }),
    'wss://citizen.kaamsetu.in/ws/live'
  );
});
