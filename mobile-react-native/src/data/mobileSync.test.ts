import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMobileSensitiveNumbers,
  evaluateMobileChecklist,
  FALLBACK_OFFLINE_SCHEMES,
  isSafeHttpUrl,
  MOBILE_INDIAN_STATES,
  MOBILE_LANGUAGES,
  MOBILE_SECTORS,
  normalizeApiScheme,
  redactMobilePii,
  searchMobileSchemesByVector,
  type MobileUploadedDoc,
} from './schemes.ts';
import {
  buildMobileSavedDocRecord,
  canUseMobileFeature,
  createDefaultMobileSubscription,
  DEFAULT_MOBILE_MONETIZATION_CONFIG,
  getMobileDocCategoryLabel,
  getMobileServicesForPlan,
  hydrateMobileDocFromVault,
  inferMobileDocCategory,
  isMobileCatalogCacheFresh,
  isMobilePaidPlan,
  maskMobilePhoneNumber,
  normalizeMobilePhoneNumber,
  normalizeMonetizationConfig,
} from './monetization.ts';
import { getMobileStrings } from './i18n.ts';
import {
  buildFtsMatchQuery,
  buildSchemeFilterQuery,
  SQLITE_DB_NAME,
  SQLITE_MAX_VAULT_DOCS,
  SQLITE_SCHEMA_STATEMENTS,
} from './sqliteSchema.ts';

describe('mobile-react-native sync logic', () => {
  it('normalizes scheme payload including sampleDoc, questions, fallback question, and checklist', () => {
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
      verifiedDate: '17 Dec 2026',
      checklist: [
        {
          id: 'bill',
          title: 'Electricity Bill',
          description: 'Recent consumer bill copy.',
          defaultStatus: 'ready',
          nextStepHint: 'Keep latest 2 months electricity bill ready.',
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
    assert.equal(normalized.verifiedDate, '17 Dec 2026');
    assert.equal(normalized.checklist.length, 1);
    assert.equal(normalized.checklist[0].status, 'ready');
    assert.equal(normalized.checklist[0].nextStepHint, 'Keep latest 2 months electricity bill ready.');
    assert.equal(normalized.questions.length, 1);
    assert.equal(normalized.questions[0].id, 'primary_docs');
    assert.equal(normalized.sampleDoc?.fields[0].value, 'Asha Devi');
  });

  it('evaluates checklist deterministically from guided intake answers and confirmed document', () => {
    const pmKisan = FALLBACK_OFFLINE_SCHEMES[0];
    const baseEval = evaluateMobileChecklist(pmKisan, {}, null);
    assert.equal(baseEval.length, 4);
    assert.equal(baseEval[1].status, 'needs_confirmation');

    const answeredEval = evaluateMobileChecklist(
      pmKisan,
      { q_land: 0, q_dbt: 0, q_ekyc: 0 },
      null
    );
    assert.equal(answeredEval[0].status, 'ready');
    assert.equal(answeredEval[1].status, 'ready');
    assert.equal(answeredEval[3].status, 'ready');

    const confirmedDoc: MobileUploadedDoc = {
      fileName: 'satbara_extract.jpg',
      fileSize: 'Photo Scan',
      mimeType: 'image/jpeg',
      pagesLabel: '1 page',
      isSample: false,
      excerptTitle: 'SATBARA EXTRACT',
      excerptLines: ['Name: Ramesh Patil'],
      fields: [
        {
          id: 'name',
          label: 'Farmer Name',
          value: 'Ramesh Patil',
          confidence: 0.92,
          pageRef: 'Page 1',
          needsCheck: false,
        },
      ],
      confirmed: true,
      extractedAtLabel: '10:30 AM',
    };
    const docEval = evaluateMobileChecklist(pmKisan, { q_land: 2 }, confirmedDoc);
    assert.equal(docEval[0].status, 'ready');
    assert.ok(docEval[0].detail.includes('Confirmed from satbara_extract.jpg'));
  });

  it('supports offline 256-dim TF-IDF vector search and all 37 States/UTs + 7 sectors', () => {
    assert.equal(MOBILE_INDIAN_STATES.length, 37);
    assert.ok(MOBILE_INDIAN_STATES.some((s) => s.code === 'mh' && s.name === 'Maharashtra'));
    assert.ok(MOBILE_INDIAN_STATES.some((s) => s.code === 'dl' && s.name.includes('Delhi')));
    assert.ok(MOBILE_SECTORS.includes('Agriculture'));

    const hits = searchMobileSchemesByVector('kisan farmer land satbara', FALLBACK_OFFLINE_SCHEMES, 5);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].scheme.id, 'pm_kisan');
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

  it('enforces monetization gates, dynamic Admin planServices matrix, and paid-plan helper', () => {
    const cfg = normalizeMonetizationConfig({
      plusPriceInr: 79,
      freeDocScanLimit: 1,
      freeVoiceQueryLimit: 2,
      gateDocumentScan: true,
      gateOfficialVerify: true,
    });
    assert.equal(cfg.plusPriceInr, 79);

    const freeSub = createDefaultMobileSubscription();
    assert.equal(isMobilePaidPlan(freeSub), false);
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
    assert.equal(isMobilePaidPlan(plusSub), true);
    assert.equal(canUseMobileFeature('document_scan', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('official_verify', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('document_vault', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('live_voice', plusSub, cfg).allowed, true);
    assert.equal(canUseMobileFeature('multi_citizen_desk', plusSub, cfg).allowed, false);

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

  it('infers Zero-PII Document Vault categories and hydrates saved records cleanly', () => {
    assert.equal(inferMobileDocCategory('satbara_7_12_sample.pdf', 'LAND EXTRACT'), 'land_record');
    assert.equal(inferMobileDocCategory('income_2026.jpg', 'Tehsildar Income'), 'income_cert');
    assert.equal(getMobileDocCategoryLabel('land_record', 'hi'), 'भूमि रिकॉर्ड (7/12 / खतौनी)');

    const doc: MobileUploadedDoc = {
      fileName: 'satbara_7_12.pdf',
      fileSize: '420 KB',
      mimeType: 'application/pdf',
      pagesLabel: '1 page',
      isSample: true,
      excerptTitle: 'Aadhaar 1234 5678 9012 Extract',
      excerptLines: ['Holder PAN ABCDE1234F · Area 1.42 Ha'],
      fields: [
        {
          id: 'name',
          label: 'Farmer Name',
          value: 'Ramesh Patil 1234 5678 9012',
          confidence: 0.9,
          pageRef: 'Page 1',
          needsCheck: true,
        },
      ],
      confirmed: true,
      extractedAtLabel: 'Sample extract',
    };
    const record = buildMobileSavedDocRecord({
      label: 'My Satbara',
      uploadedDoc: doc,
      scheme: FALLBACK_OFFLINE_SCHEMES[0],
    });
    assert.equal(record.category, 'land_record');
    assert.ok(!record.excerptTitle.includes('1234 5678 9012'));
    assert.ok(!record.excerptLines[0].includes('ABCDE1234F'));
    assert.ok(!record.fields[0].value.includes('1234 5678 9012'));

    const hydrated = hydrateMobileDocFromVault(record);
    assert.equal(hydrated.confirmed, true);
    assert.equal(hydrated.fields[0].needsCheck, false);
  });

  it('validates Path A catalog cache freshness based on TTL and syncNonce', () => {
    const now = 1_700_000_000_000;
    assert.equal(
      isMobileCatalogCacheFresh({
        cachedAtMs: now - 5 * 60_000,
        nowMs: now,
        ttlMinutes: 60,
        cachedNonce: 'nonce_1',
        serverNonce: 'nonce_1',
      }),
      true
    );
    assert.equal(
      isMobileCatalogCacheFresh({
        cachedAtMs: now - 5 * 60_000,
        nowMs: now,
        ttlMinutes: 60,
        cachedNonce: 'nonce_1',
        serverNonce: 'nonce_2',
      }),
      false
    );
    assert.equal(
      isMobileCatalogCacheFresh({
        cachedAtMs: now - 120 * 60_000,
        nowMs: now,
        ttlMinutes: 60,
        cachedNonce: 'nonce_1',
        serverNonce: 'nonce_1',
      }),
      false
    );
  });

  it('syncs all 23 Indian languages, PII detection/redaction, and expanded i18n strings', () => {
    assert.equal(MOBILE_LANGUAGES.length, 23);
    assert.ok(detectMobileSensitiveNumbers('My Aadhaar is 1234 5678 9012'));
    assert.equal(
      redactMobilePii('ID 1234 5678 9012 and PAN ABCDE1234F'),
      'ID [REDACTED-ID] and PAN [REDACTED-PAN]'
    );
    assert.equal(getMobileStrings('hi').tabs.schemes, 'योजनाएँ');
    assert.equal(getMobileStrings('hi').intake.generateReport, 'रिपोर्ट बनाएँ');
    assert.equal(getMobileStrings('en').tabs.schemes, 'Schemes');
    assert.equal(getMobileStrings('en').stepHeader.step2, 'Share details');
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
      noticeBadgeText: 'NEW',
      dataProviderMode: 'postgres_pgvector',
      dataCacheTtlMinutes: 120,
      supportPhone: '+91 1800-000-000',
    });
    assert.equal(cfg.requireMobileForPlan, true);
    assert.equal(cfg.smsNotificationsEnabled, false);
    assert.equal(cfg.maintenanceMode, true);
    assert.equal(cfg.maintenanceMessage, 'Nightly sync active');
    assert.equal(cfg.noticeMessage, 'Custom notice banner');
    assert.equal(cfg.noticeBadgeText, 'NEW');
    assert.equal(cfg.dataProviderMode, 'postgres_pgvector');
    assert.equal(cfg.dataCacheTtlMinutes, 120);
    assert.equal(cfg.supportPhone, '+91 1800-000-000');
  });

  it('defines indexed SQLite FTS5 schema and builds safe parameterized scheme queries', () => {
    assert.equal(SQLITE_DB_NAME, 'kaamsetu_v1.db');
    assert.equal(SQLITE_MAX_VAULT_DOCS, 100);
    const ddlJoined = SQLITE_SCHEMA_STATEMENTS.join('\n');
    for (const table of [
      'kv_meta',
      'schemes',
      'schemes_fts',
      'scheme_answers',
      'vault_docs',
      'session_history',
      'billing_history',
    ]) {
      assert.ok(ddlJoined.includes(table), `Missing SQLite table ${table}`);
    }
    assert.ok(ddlJoined.includes('fts5('));
    assert.ok(ddlJoined.includes("tokenize = 'unicode61'"));

    assert.equal(buildFtsMatchQuery('PM-KISAN "OR" 1; DROP TABLE schemes;--'), '"pm"* AND "kisan"* AND "or"* AND "drop"* AND "table"* AND "schemes"*');
    assert.equal(buildFtsMatchQuery('a'), '');
    assert.equal(buildFtsMatchQuery('किसान सम्मान'), '"किसान"* AND "सम्मान"*');
    assert.equal(
      buildFtsMatchQuery('one two three four five six seven eight nine ten').split(' AND ').length,
      8
    );

    const browseAll = buildSchemeFilterQuery({ level: 'all', stateCode: 'all', sector: 'All', limit: 999 });
    assert.equal(browseAll.usesFts, false);
    assert.deepEqual(browseAll.params, [500]);
    assert.ok(browseAll.sql.includes('FROM schemes s'));

    const filteredFts = buildSchemeFilterQuery({
      query: 'Solar Rooftop',
      level: 'state',
      stateCode: 'MH',
      sector: 'Energy',
      limit: 0,
    });
    assert.equal(filteredFts.usesFts, true);
    assert.ok(filteredFts.sql.includes('schemes_fts MATCH ?'));
    assert.ok(filteredFts.sql.includes('ORDER BY bm25(schemes_fts)'));
    assert.deepEqual(filteredFts.params, [
      '"solar"* AND "rooftop"*',
      'state',
      'central',
      'mh',
      'energy',
      1,
    ]);
  });
});
