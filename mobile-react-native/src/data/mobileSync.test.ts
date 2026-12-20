import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isSafeHttpUrl, normalizeApiScheme } from './schemes.ts';
import {
  canUseMobileFeature,
  createDefaultMobileSubscription,
  DEFAULT_MOBILE_MONETIZATION_CONFIG,
  normalizeMonetizationConfig,
} from './monetization.ts';
import { getMobileStrings } from './i18n.ts';

describe('mobile-react-native sync logic', () => {
  it('normalizes Spring Boot / Firestore scheme payload including sampleDoc and checklist', () => {
    const normalized = normalizeApiScheme({
      id: 'pm_surya_ghar',
      name: 'PM Surya Ghar Muft Bijli Yojana',
      shortName: 'PM Surya Ghar',
      level: 'central',
      stateCode: 'all',
      stateLabel: 'Central Govt',
      sector: 'Energy',
      summary: 'Rooftop solar subsidy for households.',
      portalUrl: 'https://pmsuryaghar.gov.in',
      portalLabel: 'pmsuryaghar.gov.in',
      checklist: [
        {
          id: 'bill',
          title: 'Electricity Bill',
          description: 'Recent consumer bill copy.',
          defaultStatus: 'ready',
        },
      ],
      sampleDoc: {
        excerptTitle: 'ELECTRICITY BILL EXCERPT',
        excerptLines: ['Consumer No: 12345'],
        fields: [
          {
            id: 'consumer',
            label: 'Consumer Name',
            value: 'Asha Devi',
            confidence: 0.91,
            pageRef: 'Page 1',
          },
        ],
      },
    });

    assert.ok(normalized);
    assert.equal(normalized.id, 'pm_surya_ghar');
    assert.equal(normalized.checklist.length, 1);
    assert.equal(normalized.checklist[0].status, 'ready');
    assert.equal(normalized.sampleDoc?.fields[0].value, 'Asha Devi');
  });

  it('rejects non-http(s) URLs in isSafeHttpUrl and sanitizes unsafe portalUrl', () => {
    assert.equal(isSafeHttpUrl('https://pmkisan.gov.in'), true);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('tel:123456'), false);

    const normalized = normalizeApiScheme({
      id: 'bad_url_scheme',
      name: 'Test Scheme',
      portalUrl: 'javascript:alert(1)',
    });
    assert.ok(normalized);
    assert.equal(normalized.portalUrl, 'https://www.india.gov.in');
  });

  it('enforces monetization gates and unlocks on Plus plan', () => {
    const cfg = normalizeMonetizationConfig({
      plusPriceInr: 79,
      freeDocScanLimit: 1,
      freeVoiceQueryLimit: 2,
      gateDocumentScan: true,
      gateOfficialVerify: true,
    });
    assert.equal(cfg.plusPriceInr, 79);

    const freeSub = createDefaultMobileSubscription();
    assert.equal(canUseMobileFeature('document_scan', freeSub, cfg).allowed, true);
    assert.equal(
      canUseMobileFeature('document_scan', { ...freeSub, docScansUsed: 1 }, cfg).allowed,
      false
    );
    assert.equal(canUseMobileFeature('official_verify', freeSub, cfg).allowed, false);
    assert.equal(canUseMobileFeature('document_vault', freeSub, cfg).allowed, false);

    const unlockedVaultCfg = normalizeMonetizationConfig({ gateDocumentVault: false });
    assert.equal(canUseMobileFeature('document_vault', freeSub, unlockedVaultCfg).allowed, true);

    const plusSub = { ...freeSub, planId: 'plus' as const, docScansUsed: 50 };
    assert.equal(canUseMobileFeature('document_scan', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('official_verify', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('document_vault', plusSub, cfg).allowed, true);
  });

  it('returns translated mobile UI strings for Hindi and defaults cleanly', () => {
    assert.equal(getMobileStrings('hi').tabs.schemes, 'योजनाएँ');
    assert.equal(getMobileStrings('en').tabs.schemes, 'Schemes');
    assert.equal(DEFAULT_MOBILE_MONETIZATION_CONFIG.plusPriceInr, 49);
  });
});
