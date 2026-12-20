import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_EXPORT_SCOPE,
  buildGcloudExportCommand,
  buildPgVectorCsv,
  buildPortableJsonExport,
  buildPostgresPgVectorSql,
  detectVectorSchemaInfo,
  formatPgVectorLiteral,
  sqlString,
  type DatabaseExportSnapshot,
} from './dbExport';
import { DEFAULT_MONETIZATION_CONFIG } from './monetization';

const sampleSnapshot: DatabaseExportSnapshot = {
  projectId: 'geminisprints26pnq-4932',
  databaseId: 'ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00',
  exportedAtIso: '2026-12-19T10:00:00.000Z',
  schemes: [
    {
      id: 'pm_kisan',
      name: "Farmer's PM-KISAN Benefit",
      shortName: 'PM-KISAN',
      level: 'central',
      stateCode: 'all',
      stateLabel: 'Central Govt',
      sector: 'Agriculture',
      summary: "Income support for farmer's family.",
      portalUrl: 'https://pmkisan.gov.in',
      portalLabel: 'pmkisan.gov.in',
      verifiedDate: '2026',
      rulesStatus: 'ready',
      benefitLine: '₹6,000/year DBT',
      documentHint: 'Aadhaar & land record',
      questions: [{ id: 'q1', title: "Farmer's land?" }],
      checklist: [
        {
          id: 'c1',
          title: 'Land Record',
          description: 'Khatauni / 7-12 extract',
          defaultStatus: 'ready',
          nextStepHint: 'Keep original ready',
        },
      ],
      sampleDoc: {
        fileName: 'pm_kisan_sample.pdf',
        fileSize: '400 KB',
        pages: '1 page',
        excerptTitle: 'Sample',
        excerptLines: ['Line 1'],
        fields: [],
      },
    },
  ],
  vectors: [
    {
      schemeId: 'pm_kisan',
      vectorModel: 'local-tfidf-256',
      dims: 4,
      vector: [0.5, -0.5, 0.5, 0.5],
      compactChunk: 'PM-KISAN | Central Govt | "Farmer\'s DBT"',
      contentHash: 'abc123',
    },
  ],
  users: [
    {
      ownerId: 'uid_123',
      displayLabel: "Ravi's Account",
      planId: 'plus',
      language: 'hi',
      lastSchemeId: 'pm_kisan',
      lastSchemeName: 'PM-KISAN',
      docScansCount: 3,
      voiceQueriesCount: 8,
      officialChecksCount: 2,
      sessionsCount: 1,
      updatedAtIso: '2026-12-19T09:00:00.000Z',
    },
  ],
  ledger: [
    {
      txId: 'tx_001',
      ownerId: 'uid_123',
      customerLabel: "Ravi's Account",
      planId: 'plus',
      billingCycle: 'monthly',
      amountInr: 49,
      paymentMode: 'razorpay',
      status: 'succeeded',
      createdAtIso: '2026-12-19T08:00:00.000Z',
    },
  ],
  monetizationConfig: DEFAULT_MONETIZATION_CONFIG,
  syncMeta: {
    seeded: true,
    schemeCount: 1,
    lastAddedCount: 1,
    lastSyncMode: 'initial-seed',
  },
  subscriptions: [
    {
      ownerId: 'uid_123',
      planId: 'plus',
      billingCycle: 'monthly',
      status: 'active',
      amountInr: 49,
      paymentMode: 'razorpay',
      docScansUsed: 2,
      voiceQueriesUsed: 4,
      officialChecksUsed: 1,
      usageMonth: '2026-12',
    },
  ],
  sessions: [
    {
      ownerId: 'uid_123',
      schemeId: 'pm_kisan',
      schemeName: 'PM-KISAN',
      language: 'hi',
      answers: { q1: 0 },
      docConfirmed: true,
      docSummary: 'Confirmed land doc',
      readyCount: 1,
      totalCount: 1,
      status: 'ready_to_submit',
    },
  ],
  savedDocuments: [
    {
      id: 'doc_1',
      ownerId: 'uid_123',
      docLabel: 'Land Extract',
      docCategory: 'land_record',
      fileName: 'land.pdf',
      fileSize: '120 KB',
      mimeType: 'application/pdf',
      schemeId: 'pm_kisan',
      schemeName: 'PM-KISAN',
      excerptTitle: 'EXTRACT',
      excerptLines: ['Survey 42'],
      fields: [{ label: 'Holder', value: 'Ravi' }],
    },
  ],
};

test('sqlString escapes single quotes and strips null bytes', () => {
  assert.equal(sqlString("O'Reilly\0"), "'O''Reilly'");
  assert.equal(sqlString(null), 'NULL');
});

test('formatPgVectorLiteral formats numeric vector with ::vector cast', () => {
  assert.equal(formatPgVectorLiteral([0.5, -0.25, Number.NaN]), "'[0.5,-0.25,0]'::vector");
});

test('detectVectorSchemaInfo identifies single vs mixed dimensions', () => {
  const single = detectVectorSchemaInfo(sampleSnapshot.vectors);
  assert.equal(single.dims, 4);
  assert.equal(single.isMixed, false);

  const mixed = detectVectorSchemaInfo([
    ...sampleSnapshot.vectors,
    {
      schemeId: 'pm_awas',
      vectorModel: 'gemini-embedding-2-768',
      dims: 3,
      vector: [0.1, 0.2, 0.3],
      compactChunk: 'PMAY',
      contentHash: 'def456',
    },
  ]);
  assert.equal(mixed.dims, null);
  assert.equal(mixed.isMixed, true);
});

test('buildPostgresPgVectorSql emits pgvector extension, HNSW index, escaped strings, and ON CONFLICT upserts', () => {
  const sql = buildPostgresPgVectorSql(sampleSnapshot, {
    ...DEFAULT_EXPORT_SCOPE,
    includeSubcollections: true,
  });

  assert.match(sql, /CREATE EXTENSION IF NOT EXISTS vector;/);
  assert.match(sql, /embedding vector\(4\) NOT NULL/);
  assert.match(sql, /USING hnsw \(embedding vector_cosine_ops\)/);
  assert.match(sql, /'Farmer''s PM-KISAN Benefit'/);
  assert.match(sql, /'\[0\.5,-0\.5,0\.5,0\.5\]'::vector/);
  assert.match(sql, /ON CONFLICT \(scheme_id\) DO UPDATE SET/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS user_subscriptions/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS preparation_sessions/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS saved_documents/);
  assert.match(sql, /COMMIT;/);
});

test('buildPostgresPgVectorSql handles mixed dimensions safely without invalid HNSW index', () => {
  const mixedSnapshot: DatabaseExportSnapshot = {
    ...sampleSnapshot,
    vectors: [
      ...sampleSnapshot.vectors,
      {
        schemeId: 'pm_awas',
        vectorModel: 'gemini-embedding-2-768',
        dims: 2,
        vector: [0.1, 0.9],
        compactChunk: 'PMAY',
        contentHash: 'xyz',
      },
    ],
  };
  const sql = buildPostgresPgVectorSql(mixedSnapshot, DEFAULT_EXPORT_SCOPE);
  assert.match(sql, /embedding vector -- Mixed vector dimensions detected/);
  assert.doesNotMatch(sql, /USING hnsw/);
});

test('buildPgVectorCsv outputs RFC-4180 CSV with vector array text', () => {
  const csv = buildPgVectorCsv(sampleSnapshot.vectors);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], 'scheme_id,vector_model,dims,compact_chunk,content_hash,embedding');
  assert.match(lines[1], /^pm_kisan,local-tfidf-256,4,"PM-KISAN \| Central Govt \| ""Farmer's DBT""",abc123,"\[0\.5,-0\.5,0\.5,0\.5\]"$/);
});

test('buildPortableJsonExport honors selected scope sections', () => {
  const jsonText = buildPortableJsonExport(sampleSnapshot, {
    includeCatalog: true,
    includeVectors: false,
    includeAnalytics: false,
    includeLedger: false,
    includeConfig: false,
    includeSubcollections: false,
  });
  const parsed = JSON.parse(jsonText) as {
    format: string;
    counts: Record<string, number>;
    collections: Record<string, unknown>;
  };
  assert.equal(parsed.format, 'kaamsetu-firestore-snapshot-v1');
  assert.equal(parsed.counts.schemes, 1);
  assert.equal(parsed.collections.scheme_vectors, undefined);
  assert.equal(parsed.collections.user_analytics, undefined);
});

test('buildGcloudExportCommand formats project and database flags', () => {
  const cmd = buildGcloudExportCommand(
    'geminisprints26pnq-4932',
    'ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00'
  );
  assert.equal(
    cmd,
    'gcloud firestore export gs://kaamsetu-db-backups/firestore-export --database="ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00" --project="geminisprints26pnq-4932"'
  );
});
