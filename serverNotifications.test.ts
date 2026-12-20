import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBroadcastEmailHtml,
  dispatchEmailNotification,
  dispatchSmsNotification,
  escapeHtml,
  getNotificationProviderStatus,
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
