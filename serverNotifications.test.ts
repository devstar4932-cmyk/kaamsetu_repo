import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBroadcastEmailHtml,
  consumeVerifiedPaymentReceipt,
  dispatchEmailNotification,
  dispatchSmsNotification,
  escapeHtml,
  getNotificationProviderStatus,
  isAuthorizedSyncJobRequest,
  recordVerifiedPaymentReceipt,
} from './serverNotifications';

test('escapeHtml neutralizes HTML injection in broadcast emails', () => {
  const escaped = escapeHtml('<script>alert("xss")</script> & More');
  assert.equal(escaped.includes('<script>'), false);
  assert.equal(escaped.includes('&lt;script&gt;'), true);

  const html = buildBroadcastEmailHtml({
    recipientName: '<b>Ravi</b>',
    subject: 'Alert <img src=x>',
    message: 'Line 1\nLine 2',
  });
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('&lt;b&gt;Ravi&lt;/b&gt;'), true);
  assert.equal(html.includes('Line 1<br/>Line 2'), true);
});

test('dispatchEmailNotification and dispatchSmsNotification validate inputs and work safely in log-only mode', async () => {
  const badEmail = await dispatchEmailNotification({
    toEmail: 'invalid-email',
    recipientName: 'User',
    subject: 'Test',
    message: 'Hello',
  });
  assert.equal(badEmail.ok, false);

  const okEmail = await dispatchEmailNotification({
    toEmail: 'test.user@example.in',
    recipientName: 'Test User',
    subject: 'KaamSetu Notice',
    message: 'Your checklist is ready.',
  });
  assert.equal(okEmail.ok, true);
  assert.equal(okEmail.provider, 'log-only');

  const badSms = await dispatchSmsNotification({
    toPhone: '12345',
    message: 'Test',
  });
  assert.equal(badSms.ok, false);

  const okSms = await dispatchSmsNotification({
    toPhone: '9876543210',
    message: 'KaamSetu Plus plan activated.',
  });
  assert.equal(okSms.ok, true);
  assert.equal(okSms.provider, 'log-only');

  const status = getNotificationProviderStatus();
  assert.equal(status.limits.emailSentToday >= 1, true);
  assert.equal(status.limits.smsSentToday >= 1, true);
});

test('isAuthorizedSyncJobRequest enforces fail-closed secret or admin verification', async () => {
  const unconfigured = await isAuthorizedSyncJobRequest({
    configuredSecret: '',
    providedSecret: '',
  });
  assert.equal(unconfigured.authorized, false);

  const mismatch = await isAuthorizedSyncJobRequest({
    configuredSecret: 'top-secret-sync-123',
    providedSecret: 'wrong-secret',
  });
  assert.equal(mismatch.authorized, false);

  const matched = await isAuthorizedSyncJobRequest({
    configuredSecret: 'top-secret-sync-123',
    providedSecret: 'top-secret-sync-123',
  });
  assert.equal(matched.authorized, true);

  const adminOk = await isAuthorizedSyncJobRequest({
    configuredSecret: '',
    authHeader: 'Bearer valid-admin-token-placeholder',
    adminVerifier: async () => ({ uid: 'admin-1', email: 'myuniverse1008@gmail.com' }),
  });
  assert.equal(adminOk.authorized, true);

  const adminRejected = await isAuthorizedSyncJobRequest({
    configuredSecret: '',
    authHeader: 'Bearer non-admin-token-placeholder',
    adminVerifier: async () => {
      throw new Error('Owner Admin privileges required.');
    },
  });
  assert.equal(adminRejected.authorized, false);
});

test('recordVerifiedPaymentReceipt enforces orderId match and single-use consumption', () => {
  recordVerifiedPaymentReceipt('tx_test_991', 'order_test_991');

  assert.equal(consumeVerifiedPaymentReceipt('tx_unknown', 'order_test_991'), false);
  // Mismatched orderId consumes & rejects the pending receipt safely
  recordVerifiedPaymentReceipt('tx_test_992', 'order_test_992');
  assert.equal(consumeVerifiedPaymentReceipt('tx_test_992', 'order_wrong'), false);
  assert.equal(consumeVerifiedPaymentReceipt('tx_test_992', 'order_test_992'), false);

  // Valid pair succeeds once and cannot be replayed
  assert.equal(consumeVerifiedPaymentReceipt('tx_test_991', 'order_test_991'), true);
  assert.equal(consumeVerifiedPaymentReceipt('tx_test_991', 'order_test_991'), false);
});

