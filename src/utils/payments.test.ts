import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PAYMENT_GATEWAY_CONFIG, normalizePaymentGatewayConfig } from './payments';

test('normalizes live Razorpay config when keyId and liveMode are present', () => {
  const cfg = normalizePaymentGatewayConfig({
    gateway: 'razorpay',
    liveMode: true,
    sandboxEnabled: false,
    keyId: 'rzp_live_123456',
    currency: 'INR',
    merchantName: 'KaamSetu',
    webhookConfigured: true,
    emailMicroservice: 'connected',
  });
  assert.equal(cfg.liveMode, true);
  assert.equal(cfg.sandboxEnabled, false);
  assert.equal(cfg.keyId, 'rzp_live_123456');
  assert.equal(cfg.emailMicroservice, 'connected');
});

test('falls back to sandbox mode if keyId is blank even when liveMode flag is true', () => {
  const cfg = normalizePaymentGatewayConfig({
    gateway: 'razorpay',
    liveMode: true,
    keyId: '   ',
  });
  assert.equal(cfg.liveMode, false);
  assert.equal(cfg.keyId, '');
  assert.equal(cfg.currency, 'INR');
});

test('returns default sandbox config on invalid input', () => {
  assert.deepEqual(normalizePaymentGatewayConfig(null), DEFAULT_PAYMENT_GATEWAY_CONFIG);
});
