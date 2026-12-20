import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMobileSensitiveNumbers,
  isSafeHttpUrl,
  MOBILE_LANGUAGES,
  normalizeApiScheme,
  redactMobilePii,
} from './schemes.ts';
import {
  canUseMobileFeature,
  createDefaultMobileSubscription,
  DEFAULT_MOBILE_MONETIZATION_CONFIG,
  getMobileServicesForPlan,
  maskMobilePhoneNumber,
  normalizeMobilePhoneNumber,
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

  it('enforces monetization gates and dynamic Admin planServices matrix across plans', () => {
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
    assert.equal(canUseMobileFeature('live_voice', freeSub, cfg).allowed, false);
    assert.equal(canUseMobileFeature('scheme_discovery', freeSub, cfg).allowed, true);

    const unlockedVaultCfg = normalizeMonetizationConfig({ gateDocumentVault: false });
    assert.equal(canUseMobileFeature('document_vault', freeSub, unlockedVaultCfg).allowed, true);

    const plusSub = { ...freeSub, planId: 'plus' as const, docScansUsed: 50 };
    assert.equal(canUseMobileFeature('document_scan', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('official_verify', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('document_vault', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('live_voice', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('multi_citizen_desk', plusSub, cfg).allowed, false);

    // Admin moves official_verify strictly to csc_partner and adds a custom feature
    const adminUpdatedCfg = normalizeMonetizationConfig({
      planServices: [
        { key: 'official_verify', plans: ['csc_partner'] },
        {
          key: 'whatsapp_alerts',
          name: 'WhatsApp Scheme Deadline Alerts',
          description: 'Deadline notifications for saved schemes.',
          plans: ['plus', 'csc_partner'],
        },
      ],
    });
    assert.equal(canUseMobileFeature('official_verify', plusSub, adminUpdatedCfg).allowed, false);
    assert.equal(
      canUseMobileFeature('official_verify', { ...freeSub, planId: 'csc_partner' }, adminUpdatedCfg)
        .allowed,
      true
    );
    const plusServices = getMobileServicesForPlan('plus', adminUpdatedCfg);
    assert.ok(plusServices.some((s) => s.key === 'whatsapp_alerts'));
  });

  it('syncs all 23 Indian languages, PII detection/redaction, and i18n defaults', () => {
    assert.equal(MOBILE_LANGUAGES.length, 23);
    assert.ok(detectMobileSensitiveNumbers('My Aadhaar is 1234 5678 9012'));
    assert.equal(
      redactMobilePii('ID 1234 5678 9012 and PAN ABCDE1234F'),
      'ID [REDACTED-ID] and PAN [REDACTED-PAN]'
    );
    assert.equal(getMobileStrings('hi').tabs.schemes, 'योजनाएँ');
    assert.equal(getMobileStrings('en').tabs.schemes, 'Schemes');
    assert.equal(DEFAULT_MOBILE_MONETIZATION_CONFIG.plusPriceInr, 49);
  });

  it('normalizes +91 Indian mobile numbers and admin app customization flags', () => {
    const valid10 = normalizeMobilePhoneNumber('9876543210');
    assert.equal(valid10.valid, true);
    assert.equal(valid10.normalized, '+919876543210');
    assert.equal(maskMobilePhoneNumber('9876543210'), '+91 ******3210');

    const invalid = normalizeMobilePhoneNumber('12345');
    assert.equal(invalid.valid, false);

    const cfg = normalizeMonetizationConfig({
      requireMobileForPlan: true,
      smsNotificationsEnabled: false,
      maintenanceMode: true,
      maintenanceMessage: 'Nightly sync active',
      noticeMessage: 'Custom notice banner',
      supportPhone: '+91 1800-000-000',
    });
    assert.equal(cfg.requireMobileForPlan, true);
    assert.equal(cfg.smsNotificationsEnabled, false);
    assert.equal(cfg.maintenanceMode, true);
    assert.equal(cfg.maintenanceMessage, 'Nightly sync active');
    assert.equal(cfg.noticeMessage, 'Custom notice banner');
    assert.equal(cfg.supportPhone, '+91 1800-000-000');
  });
});
