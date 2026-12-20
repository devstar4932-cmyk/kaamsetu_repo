import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractAuthErrorCode,
  formatAdminAuthError,
  resolveAuthorizedDomainSuggestion,
} from './authErrors';

test('suggests parent cloudshell.dev domain for Cloud Shell preview hosts', () => {
  assert.equal(
    resolveAuthorizedDomainSuggestion('3001-cs-1234567890-default.cs-asia-southeast1-abcd.cloudshell.dev'),
    'cloudshell.dev'
  );
  assert.equal(resolveAuthorizedDomainSuggestion('admin.kaamsetu.in'), 'admin.kaamsetu.in');
});

test('formats auth/unauthorized-domain with actionable Cloud Shell guidance', () => {
  const err = Object.assign(new Error('Firebase: Error (auth/unauthorized-domain).'), {
    code: 'auth/unauthorized-domain',
  });
  const info = formatAdminAuthError(
    err,
    '3001-cs-999-default.cs-us-central1-test.cloudshell.dev'
  );
  assert.equal(info.code, 'auth/unauthorized-domain');
  assert.equal(info.domainToAuthorize, 'cloudshell.dev');
  assert.equal(info.canTryRedirect, false);
  assert.match(info.message, /cloudshell\.dev/);
});

test('formats popup-blocked errors with redirect fallback enabled', () => {
  const info = formatAdminAuthError({ code: 'auth/popup-blocked' }, 'localhost');
  assert.equal(info.code, 'auth/popup-blocked');
  assert.equal(info.canTryRedirect, true);
  assert.equal(info.domainToAuthorize, undefined);
});

test('extracts error code from message string when code property is absent', () => {
  assert.equal(
    extractAuthErrorCode(new Error('Firebase: Error (auth/network-request-failed).')),
    'auth/network-request-failed'
  );
});
