import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSavedDocumentPayload,
  hydrateUploadedDocFromVault,
  inferDocCategory,
  redactSensitiveValue,
} from './documentVaultLogic';
import type { UploadedDocumentState } from '../types';

test('redactSensitiveValue strips Aadhaar, bank account numbers, PAN, and OTPs', () => {
  assert.equal(
    redactSensitiveValue('Aadhaar 1234 5678 9012 and Account 12345678901234'),
    'Aadhaar [REDACTED-ID] and Account [REDACTED-ACC]'
  );
  assert.equal(redactSensitiveValue('PAN ABCDE1234F OTP: 482910'), 'PAN [REDACTED-PAN] [REDACTED-OTP]');
});

test('inferDocCategory detects common Indian government supporting documents', () => {
  assert.equal(inferDocCategory('7_12_extract_shirur.pdf', 'LAND RECORD'), 'land_record');
  assert.equal(inferDocCategory('income_cert_2026.jpg', 'Tehsildar Income'), 'income_cert');
  assert.equal(inferDocCategory('bpl_ration.png', 'NFSA Family Card'), 'ration_card');
  assert.equal(inferDocCategory('bank_passbook.jpg', 'DBT Mandate'), 'bank_dbt');
});

test('buildSavedDocumentPayload strictly enforces blueprint limits and redacts PII', () => {
  const uploaded: UploadedDocumentState = {
    fileName: '7_12_extract_sample.pdf',
    fileSize: '420 KB',
    mimeType: 'application/pdf',
    pagesLabel: '1 page',
    isSample: false,
    excerptTitle: '7/12 LAND EXTRACT',
    excerptLines: ['Village Shirur', 'Aadhaar 9999-8888-7777 linked'],
    fields: [
      {
        id: 'holder',
        label: 'Landholder',
        value: 'Ramesh Patil (PAN ABCDE1234F)',
        confidence: 0.94,
        pageRef: 'Page 1',
        needsCheck: false,
      },
    ],
    confirmed: true,
    extractedAtLabel: 'Just now',
  };

  const payload = buildSavedDocumentPayload({
    ownerId: 'uid_test_123',
    docLabel: 'Shirur 7/12 Extract',
    uploadedDoc: uploaded,
    scheme: { id: 'pm_kisan', name: 'PM-KISAN Samman Nidhi' },
  });

  assert.equal(payload.docCategory, 'land_record');
  assert.equal(payload.excerptLines[1], 'Aadhaar [REDACTED-ID] linked');
  assert.equal(payload.fields[0].value, 'Ramesh Patil (PAN [REDACTED-PAN])');
  assert.ok(payload.id.length >= 2 && payload.id.length <= 64);

  const hydrated = hydrateUploadedDocFromVault({ ...payload, savedAtLabel: '19 Dec 2026' });
  assert.equal(hydrated.confirmed, true);
  assert.equal(hydrated.fields[0].needsCheck, false);
  assert.match(hydrated.extractedAtLabel, /Loaded from Vault/);
});
