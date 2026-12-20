import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidEmailAddress,
  maskMobileNumber,
  normalizeMobileNumber,
} from './contactValidation';

test('normalizeMobileNumber formats Indian 10-digit and +91 numbers into E.164', () => {
  assert.deepEqual(normalizeMobileNumber('9876543210'), {
    valid: true,
    normalized: '+919876543210',
  });
  assert.deepEqual(normalizeMobileNumber('0 98765-43210'), {
    valid: true,
    normalized: '+919876543210',
  });
  assert.deepEqual(normalizeMobileNumber('919876543210'), {
    valid: true,
    normalized: '+919876543210',
  });
  assert.deepEqual(normalizeMobileNumber('+91 98765 43210'), {
    valid: true,
    normalized: '+919876543210',
  });
  assert.deepEqual(normalizeMobileNumber('+14155550199'), {
    valid: true,
    normalized: '+14155550199',
  });
});

test('normalizeMobileNumber rejects invalid Indian or malformed phone numbers', () => {
  assert.equal(normalizeMobileNumber('').valid, false);
  assert.equal(normalizeMobileNumber('12345').valid, false);
  assert.equal(normalizeMobileNumber('1234567890').valid, false);
  assert.equal(normalizeMobileNumber('+911234567890').valid, false);
});

test('maskMobileNumber masks sensitive digits for analytics and logs', () => {
  assert.equal(maskMobileNumber('+919876543210'), '+91 ******3210');
  assert.equal(maskMobileNumber('9876543210'), '+91 ******3210');
  assert.equal(maskMobileNumber(''), '');
});

test('isValidEmailAddress rejects header injection and invalid emails', () => {
  assert.equal(isValidEmailAddress('citizen@example.in'), true);
  assert.equal(isValidEmailAddress('bad\r\nbcc@evil.com'), false);
  assert.equal(isValidEmailAddress('not-an-email'), false);
});
