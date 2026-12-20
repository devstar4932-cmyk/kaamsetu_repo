import type {
  BillingLedgerRecord,
  MonetizationConfig,
  UserAnalyticsRecord,
} from './monetization';
import type { SyncMetaRecord } from './schemeAdminStore';
import type { SchemeDefinition } from './types';
import type { SchemeVectorRecord } from './vectorIndex';

export interface ExportScope {
  includeCatalog: boolean;
  includeVectors: boolean;
  includeAnalytics: boolean;
  includeLedger: boolean;
  includeConfig: boolean;
  includeSubcollections: boolean;
}

export const DEFAULT_EXPORT_SCOPE: ExportScope = {
  includeCatalog: true,
  includeVectors: true,
  includeAnalytics: true,
  includeLedger: true,
  includeConfig: true,
  includeSubcollections: false,
};

export interface UserSubscriptionExportRow {
  ownerId: string;
  planId: string;
  billingCycle: string;
  status: string;
  amountInr: number;
  paymentMode: string;
  docScansUsed: number;
  voiceQueriesUsed: number;
  officialChecksUsed: number;
  usageMonth: string;
  updatedAtIso?: string;
}

export interface PreparationSessionExportRow {
  ownerId: string;
  schemeId: string;
  schemeName: string;
  language: string;
  answers: Record<string, number>;
  docConfirmed: boolean;
  docSummary?: string;
  readyCount: number;
  totalCount: number;
  status: string;
  updatedAtIso?: string;
}

export interface SavedDocumentExportRow {
  id: string;
  ownerId: string;
  docLabel: string;
  docCategory: string;
  fileName: string;
  fileSize: string;
  mimeType: string;
  schemeId: string;
  schemeName: string;
  excerptTitle: string;
  excerptLines: string[];
  fields: Array<Record<string, unknown>>;
  updatedAtIso?: string;
}

export interface DatabaseExportSnapshot {
  projectId: string;
  databaseId: string;
  exportedAtIso: string;
  schemes: SchemeDefinition[];
  vectors: SchemeVectorRecord[];
  users: UserAnalyticsRecord[];
  ledger: BillingLedgerRecord[];
  monetizationConfig: MonetizationConfig;
  syncMeta: SyncMetaRecord | null;
  subscriptions?: UserSubscriptionExportRow[];
  sessions?: PreparationSessionExportRow[];
  savedDocuments?: SavedDocumentExportRow[];
}

export interface VectorSchemaInfo {
  dims: number | null;
  isMixed: boolean;
  models: string[];
}

export function sqlString(value: string | null | undefined): string {
  if (value === null || value === undefined) return 'NULL';
  const cleaned = String(value).replace(/\0/g, '').replace(/'/g, "''");
  return `'${cleaned}'`;
}

export function sqlInt(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '0';
  return String(Math.round(value));
}

export function sqlBool(value: boolean | null | undefined): string {
  return value ? 'TRUE' : 'FALSE';
}

export function sqlTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'NOW()';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'NOW()';
  return `${sqlString(d.toISOString())}::timestamptz`;
}

export function sqlJsonb(value: unknown): string {
  const serialized = JSON.stringify(value ?? null);
  return `${sqlString(serialized)}::jsonb`;
}

export function formatPgVectorLiteral(vector: number[]): string {
  const nums = (Array.isArray(vector) ? vector : []).map((n) =>
    typeof n === 'number' && Number.isFinite(n) ? Number(n.toFixed(6)) : 0
  );
  return `'[${nums.join(',')}]'::vector`;
}

export function formatPgVectorArrayText(vector: number[]): string {
  const nums = (Array.isArray(vector) ? vector : []).map((n) =>
    typeof n === 'number' && Number.isFinite(n) ? Number(n.toFixed(6)) : 0
  );
  return `[${nums.join(',')}]`;
}

export function detectVectorSchemaInfo(vectors: SchemeVectorRecord[]): VectorSchemaInfo {
  const dimsSet = new Set<number>();
  const modelsSet = new Set<string>();
  for (const rec of vectors) {
    const dim = Array.isArray(rec.vector) && rec.vector.length > 0 ? rec.vector.length : rec.dims;
    if (Number.isFinite(dim) && dim > 0) {
      dimsSet.add(dim);
    }
    if (rec.vectorModel) {
      modelsSet.add(rec.vectorModel);
    }
  }
  const dimsList = [...dimsSet];
  return {
    dims: dimsList.length === 1 ? dimsList[0] : dimsList.length === 0 ? 256 : null,
    isMixed: dimsList.length > 1,
    models: [...modelsSet],
  };
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '').replace(/\0/g, '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPgVectorCsv(vectors: SchemeVectorRecord[]): string {
  const header = ['scheme_id', 'vector_model', 'dims', 'compact_chunk', 'content_hash', 'embedding'];
  const lines = [header.join(',')];
  for (const rec of vectors) {
    const vecArr = Array.isArray(rec.vector) ? rec.vector : [];
    const dims = vecArr.length > 0 ? vecArr.length : rec.dims;
    lines.push(
      [
        escapeCsvCell(rec.schemeId),
        escapeCsvCell(rec.vectorModel),
        escapeCsvCell(String(dims)),
        escapeCsvCell(rec.compactChunk),
        escapeCsvCell(rec.contentHash),
        escapeCsvCell(formatPgVectorArrayText(vecArr)),
      ].join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

export function buildPortableJsonExport(
  snapshot: DatabaseExportSnapshot,
  scope: ExportScope
): string {
  const vectorInfo = detectVectorSchemaInfo(snapshot.vectors);
  const collections: Record<string, unknown> = {};
  const counts: Record<string, number> = {};

  if (scope.includeCatalog) {
    collections.schemes = snapshot.schemes;
    counts.schemes = snapshot.schemes.length;
  }
  if (scope.includeVectors) {
    collections.scheme_vectors = snapshot.vectors;
    counts.scheme_vectors = snapshot.vectors.length;
  }
  if (scope.includeAnalytics) {
    collections.user_analytics = snapshot.users;
    counts.user_analytics = snapshot.users.length;
  }
  if (scope.includeLedger) {
    collections.billing_ledger = snapshot.ledger;
    counts.billing_ledger = snapshot.ledger.length;
  }
  if (scope.includeConfig) {
    collections.app_config = { monetization: snapshot.monetizationConfig };
    collections.sync_meta = snapshot.syncMeta ? { catalog: snapshot.syncMeta } : {};
    counts.app_config = 1;
    counts.sync_meta = snapshot.syncMeta ? 1 : 0;
  }
  if (scope.includeSubcollections) {
    const subs = snapshot.subscriptions ?? [];
    const sess = snapshot.sessions ?? [];
    const docs = snapshot.savedDocuments ?? [];
    collections.user_subscriptions = subs;
    collections.preparation_sessions = sess;
    collections.saved_documents = docs;
    counts.user_subscriptions = subs.length;
    counts.preparation_sessions = sess.length;
    counts.saved_documents = docs.length;
  }

  return `${JSON.stringify(
    {
      format: 'kaamsetu-firestore-snapshot-v1',
      source: {
        provider: 'cloud-firestore',
        projectId: snapshot.projectId,
        databaseId: snapshot.databaseId,
      },
      exportedAtIso: snapshot.exportedAtIso,
      vectorSummary: vectorInfo,
      counts,
      collections,
    },
    null,
    2
  )}\n`;
}

export function buildPostgresPgVectorSql(
  snapshot: DatabaseExportSnapshot,
  scope: ExportScope
): string {
  const vectorInfo = detectVectorSchemaInfo(snapshot.vectors);
  const vectorColumnDef = vectorInfo.isMixed
    ? 'vector -- Mixed vector dimensions detected; cast or normalize to vector(256)/vector(768) before creating an HNSW index'
    : `vector(${vectorInfo.dims ?? 256})`;

  const out: string[] = [
    '-- ============================================================================',
    '-- KaamSetu PostgreSQL + pgvector Migration & Data Export',
    `-- Source Project : ${snapshot.projectId}`,
    `-- Firestore DB   : ${snapshot.databaseId}`,
    `-- Exported At    : ${snapshot.exportedAtIso}`,
    '-- Target Engine  : PostgreSQL 15+ with pgvector extension',
    '-- ============================================================================',
    '',
    'BEGIN;',
    '',
    'CREATE EXTENSION IF NOT EXISTS vector;',
    '',
  ];

  if (scope.includeCatalog || scope.includeVectors) {
    out.push(
      'CREATE TABLE IF NOT EXISTS schemes (',
      '  id TEXT PRIMARY KEY,',
      '  name TEXT NOT NULL,',
      '  short_name TEXT NOT NULL,',
      '  level TEXT NOT NULL,',
      '  state_code TEXT NOT NULL,',
      '  state_label TEXT NOT NULL,',
      '  sector TEXT NOT NULL,',
      '  summary TEXT NOT NULL,',
      '  portal_url TEXT NOT NULL,',
      '  portal_label TEXT NOT NULL,',
      '  verified_date TEXT NOT NULL,',
      '  rules_status TEXT NOT NULL,',
      '  benefit_line TEXT NOT NULL,',
      '  document_hint TEXT NOT NULL,',
      "  questions JSONB NOT NULL DEFAULT '[]'::jsonb,",
      "  checklist JSONB NOT NULL DEFAULT '[]'::jsonb,",
      "  sample_doc JSONB NOT NULL DEFAULT '{}'::jsonb,",
      '  is_published BOOLEAN NOT NULL DEFAULT TRUE,',
      '  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()',
      ');',
      ''
    );
  }

  if (scope.includeVectors) {
    out.push(
      'CREATE TABLE IF NOT EXISTS scheme_vectors (',
      '  scheme_id TEXT PRIMARY KEY REFERENCES schemes(id) ON DELETE CASCADE,',
      '  vector_model TEXT NOT NULL,',
      '  dims INTEGER NOT NULL,',
      `  embedding ${vectorColumnDef} NOT NULL,`,
      '  compact_chunk TEXT NOT NULL,',
      '  content_hash TEXT NOT NULL,',
      '  is_published BOOLEAN NOT NULL DEFAULT TRUE,',
      '  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()',
      ');',
      ''
    );
    if (!vectorInfo.isMixed) {
      out.push(
        'CREATE INDEX IF NOT EXISTS idx_scheme_vectors_embedding',
        '  ON scheme_vectors USING hnsw (embedding vector_cosine_ops);',
        ''
      );
    }
  }

  if (scope.includeConfig) {
    out.push(
      'CREATE TABLE IF NOT EXISTS monetization_config (',
      '  config_id TEXT PRIMARY KEY,',
      '  plus_price_inr INTEGER NOT NULL,',
      '  plus_yearly_inr INTEGER NOT NULL,',
      '  csc_price_inr INTEGER NOT NULL,',
      '  csc_yearly_inr INTEGER NOT NULL,',
      '  free_doc_scan_limit INTEGER NOT NULL,',
      '  free_voice_query_limit INTEGER NOT NULL,',
      '  gate_document_scan BOOLEAN NOT NULL,',
      '  gate_live_voice BOOLEAN NOT NULL,',
      '  gate_official_verify BOOLEAN NOT NULL,',
      '  gate_print_export BOOLEAN NOT NULL,',
      '  gate_document_vault BOOLEAN NOT NULL,',
      "  plan_services JSONB NOT NULL DEFAULT '[]'::jsonb,",
      '  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS sync_meta (',
      '  meta_id TEXT PRIMARY KEY,',
      '  seeded BOOLEAN NOT NULL,',
      '  scheme_count INTEGER NOT NULL,',
      '  last_added_count INTEGER NOT NULL,',
      '  last_sync_mode TEXT NOT NULL,',
      '  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()',
      ');',
      ''
    );
  }

  if (scope.includeAnalytics || scope.includeSubcollections) {
    out.push(
      'CREATE TABLE IF NOT EXISTS user_analytics (',
      '  owner_id TEXT PRIMARY KEY,',
      '  display_label TEXT NOT NULL,',
      '  plan_id TEXT NOT NULL,',
      '  language TEXT NOT NULL,',
      '  last_scheme_id TEXT NOT NULL,',
      '  last_scheme_name TEXT NOT NULL,',
      '  doc_scans_count INTEGER NOT NULL DEFAULT 0,',
      '  voice_queries_count INTEGER NOT NULL DEFAULT 0,',
      '  official_checks_count INTEGER NOT NULL DEFAULT 0,',
      '  sessions_count INTEGER NOT NULL DEFAULT 0,',
      '  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()',
      ');',
      ''
    );
  }

  if (scope.includeLedger) {
    out.push(
      'CREATE TABLE IF NOT EXISTS billing_ledger (',
      '  tx_id TEXT PRIMARY KEY,',
      '  owner_id TEXT NOT NULL,',
      '  customer_label TEXT NOT NULL,',
      '  plan_id TEXT NOT NULL,',
      '  billing_cycle TEXT NOT NULL,',
      '  amount_inr INTEGER NOT NULL,',
      '  payment_mode TEXT NOT NULL,',
      '  status TEXT NOT NULL,',
      '  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()',
      ');',
      'CREATE INDEX IF NOT EXISTS idx_billing_ledger_owner ON billing_ledger (owner_id, created_at DESC);',
      ''
    );
  }

  if (scope.includeSubcollections) {
    out.push(
      'CREATE TABLE IF NOT EXISTS user_subscriptions (',
      '  owner_id TEXT PRIMARY KEY,',
      '  plan_id TEXT NOT NULL,',
      '  billing_cycle TEXT NOT NULL,',
      '  status TEXT NOT NULL,',
      '  amount_inr INTEGER NOT NULL,',
      '  payment_mode TEXT NOT NULL,',
      '  doc_scans_used INTEGER NOT NULL DEFAULT 0,',
      '  voice_queries_used INTEGER NOT NULL DEFAULT 0,',
      '  official_checks_used INTEGER NOT NULL DEFAULT 0,',
      '  usage_month TEXT NOT NULL,',
      '  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS preparation_sessions (',
      '  owner_id TEXT NOT NULL,',
      '  scheme_id TEXT NOT NULL,',
      '  scheme_name TEXT NOT NULL,',
      '  language TEXT NOT NULL,',
      "  answers JSONB NOT NULL DEFAULT '{}'::jsonb,",
      '  doc_confirmed BOOLEAN NOT NULL DEFAULT FALSE,',
      '  doc_summary TEXT,',
      '  ready_count INTEGER NOT NULL DEFAULT 0,',
      '  total_count INTEGER NOT NULL DEFAULT 0,',
      '  status TEXT NOT NULL,',
      '  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),',
      '  PRIMARY KEY (owner_id, scheme_id)',
      ');',
      '',
      'CREATE TABLE IF NOT EXISTS saved_documents (',
      '  owner_id TEXT NOT NULL,',
      '  doc_id TEXT NOT NULL,',
      '  doc_label TEXT NOT NULL,',
      '  doc_category TEXT NOT NULL,',
      '  file_name TEXT NOT NULL,',
      '  file_size TEXT NOT NULL,',
      '  mime_type TEXT NOT NULL,',
      '  scheme_id TEXT NOT NULL,',
      '  scheme_name TEXT NOT NULL,',
      '  excerpt_title TEXT NOT NULL,',
      "  excerpt_lines JSONB NOT NULL DEFAULT '[]'::jsonb,",
      "  fields JSONB NOT NULL DEFAULT '[]'::jsonb,",
      '  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),',
      '  PRIMARY KEY (owner_id, doc_id)',
      ');',
      ''
    );
  }

  // Data Inserts (Idempotent ON CONFLICT upserts)
  if (scope.includeCatalog && snapshot.schemes.length > 0) {
    out.push('-- 1. Schemes Catalog');
    for (const s of snapshot.schemes) {
      out.push(
        `INSERT INTO schemes (id, name, short_name, level, state_code, state_label, sector, summary, portal_url, portal_label, verified_date, rules_status, benefit_line, document_hint, questions, checklist, sample_doc, is_published, updated_at) VALUES (${[
          sqlString(s.id),
          sqlString(s.name),
          sqlString(s.shortName),
          sqlString(s.level),
          sqlString(s.stateCode),
          sqlString(s.stateLabel),
          sqlString(s.sector),
          sqlString(s.summary),
          sqlString(s.portalUrl),
          sqlString(s.portalLabel),
          sqlString(s.verifiedDate),
          sqlString(s.rulesStatus),
          sqlString(s.benefitLine),
          sqlString(s.documentHint),
          sqlJsonb(s.questions ?? []),
          sqlJsonb(s.checklist ?? []),
          sqlJsonb(s.sampleDoc ?? {}),
          'TRUE',
          'NOW()',
        ].join(', ')}) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, short_name = EXCLUDED.short_name, level = EXCLUDED.level, state_code = EXCLUDED.state_code, state_label = EXCLUDED.state_label, sector = EXCLUDED.sector, summary = EXCLUDED.summary, portal_url = EXCLUDED.portal_url, portal_label = EXCLUDED.portal_label, verified_date = EXCLUDED.verified_date, rules_status = EXCLUDED.rules_status, benefit_line = EXCLUDED.benefit_line, document_hint = EXCLUDED.document_hint, questions = EXCLUDED.questions, checklist = EXCLUDED.checklist, sample_doc = EXCLUDED.sample_doc, updated_at = NOW();`
      );
    }
    out.push('');
  }

  if (scope.includeVectors && snapshot.vectors.length > 0) {
    const schemeIdSet = new Set(snapshot.schemes.map((s) => s.id));
    out.push('-- 2. pgvector Scheme Embeddings');
    for (const v of snapshot.vectors) {
      if (!schemeIdSet.has(v.schemeId) && scope.includeCatalog) {
        // Ensure FK target exists if a vector points to an unpublished/archived scheme
        out.push(
          `INSERT INTO schemes (id, name, short_name, level, state_code, state_label, sector, summary, portal_url, portal_label, verified_date, rules_status, benefit_line, document_hint, is_published) VALUES (${sqlString(v.schemeId)}, ${sqlString(v.schemeId)}, ${sqlString(v.schemeId)}, 'central', 'all', 'Central Govt', 'Welfare', ${sqlString(v.compactChunk)}, 'https://www.myscheme.gov.in', 'myscheme.gov.in', '2026', 'check_official', 'See official portal', 'Official documents', FALSE) ON CONFLICT (id) DO NOTHING;`
        );
      }
      const vecArr = Array.isArray(v.vector) ? v.vector : [];
      const dims = vecArr.length > 0 ? vecArr.length : v.dims;
      out.push(
        `INSERT INTO scheme_vectors (scheme_id, vector_model, dims, embedding, compact_chunk, content_hash, is_published, updated_at) VALUES (${[
          sqlString(v.schemeId),
          sqlString(v.vectorModel),
          sqlInt(dims),
          formatPgVectorLiteral(vecArr),
          sqlString(v.compactChunk),
          sqlString(v.contentHash),
          'TRUE',
          'NOW()',
        ].join(', ')}) ON CONFLICT (scheme_id) DO UPDATE SET vector_model = EXCLUDED.vector_model, dims = EXCLUDED.dims, embedding = EXCLUDED.embedding, compact_chunk = EXCLUDED.compact_chunk, content_hash = EXCLUDED.content_hash, updated_at = NOW();`
      );
    }
    out.push('');
  }

  if (scope.includeConfig) {
    const cfg = snapshot.monetizationConfig;
    out.push('-- 3. Monetization Config & Sync Telemetry');
    out.push(
      `INSERT INTO monetization_config (config_id, plus_price_inr, plus_yearly_inr, csc_price_inr, csc_yearly_inr, free_doc_scan_limit, free_voice_query_limit, gate_document_scan, gate_live_voice, gate_official_verify, gate_print_export, gate_document_vault, plan_services, updated_at) VALUES (${[
        sqlString('monetization'),
        sqlInt(cfg.plusPriceInr),
        sqlInt(cfg.plusYearlyInr),
        sqlInt(cfg.cscPriceInr),
        sqlInt(cfg.cscYearlyInr),
        sqlInt(cfg.freeDocScanLimit),
        sqlInt(cfg.freeVoiceQueryLimit),
        sqlBool(cfg.gateDocumentScan),
        sqlBool(cfg.gateLiveVoice),
        sqlBool(cfg.gateOfficialVerify),
        sqlBool(cfg.gatePrintExport),
        sqlBool(cfg.gateDocumentVault),
        sqlJsonb(cfg.planServices ?? []),
        'NOW()',
      ].join(', ')}) ON CONFLICT (config_id) DO UPDATE SET plus_price_inr = EXCLUDED.plus_price_inr, plus_yearly_inr = EXCLUDED.plus_yearly_inr, csc_price_inr = EXCLUDED.csc_price_inr, csc_yearly_inr = EXCLUDED.csc_yearly_inr, free_doc_scan_limit = EXCLUDED.free_doc_scan_limit, free_voice_query_limit = EXCLUDED.free_voice_query_limit, gate_document_scan = EXCLUDED.gate_document_scan, gate_live_voice = EXCLUDED.gate_live_voice, gate_official_verify = EXCLUDED.gate_official_verify, gate_print_export = EXCLUDED.gate_print_export, gate_document_vault = EXCLUDED.gate_document_vault, plan_services = EXCLUDED.plan_services, updated_at = NOW();`
    );
    if (snapshot.syncMeta) {
      const m = snapshot.syncMeta;
      out.push(
        `INSERT INTO sync_meta (meta_id, seeded, scheme_count, last_added_count, last_sync_mode, updated_at) VALUES (${[
          sqlString('catalog'),
          sqlBool(m.seeded),
          sqlInt(m.schemeCount),
          sqlInt(m.lastAddedCount),
          sqlString(m.lastSyncMode),
          'NOW()',
        ].join(', ')}) ON CONFLICT (meta_id) DO UPDATE SET seeded = EXCLUDED.seeded, scheme_count = EXCLUDED.scheme_count, last_added_count = EXCLUDED.last_added_count, last_sync_mode = EXCLUDED.last_sync_mode, updated_at = NOW();`
      );
    }
    out.push('');
  }

  if (scope.includeAnalytics && snapshot.users.length > 0) {
    out.push('-- 4. User Analytics Profiles');
    for (const u of snapshot.users) {
      out.push(
        `INSERT INTO user_analytics (owner_id, display_label, plan_id, language, last_scheme_id, last_scheme_name, doc_scans_count, voice_queries_count, official_checks_count, sessions_count, updated_at) VALUES (${[
          sqlString(u.ownerId),
          sqlString(u.displayLabel),
          sqlString(u.planId),
          sqlString(u.language),
          sqlString(u.lastSchemeId),
          sqlString(u.lastSchemeName),
          sqlInt(u.docScansCount),
          sqlInt(u.voiceQueriesCount),
          sqlInt(u.officialChecksCount),
          sqlInt(u.sessionsCount),
          sqlTimestamp(u.updatedAtIso),
        ].join(', ')}) ON CONFLICT (owner_id) DO UPDATE SET display_label = EXCLUDED.display_label, plan_id = EXCLUDED.plan_id, language = EXCLUDED.language, last_scheme_id = EXCLUDED.last_scheme_id, last_scheme_name = EXCLUDED.last_scheme_name, doc_scans_count = EXCLUDED.doc_scans_count, voice_queries_count = EXCLUDED.voice_queries_count, official_checks_count = EXCLUDED.official_checks_count, sessions_count = EXCLUDED.sessions_count, updated_at = EXCLUDED.updated_at;`
      );
    }
    out.push('');
  }

  if (scope.includeLedger && snapshot.ledger.length > 0) {
    out.push('-- 5. Billing Ledger');
    for (const tx of snapshot.ledger) {
      out.push(
        `INSERT INTO billing_ledger (tx_id, owner_id, customer_label, plan_id, billing_cycle, amount_inr, payment_mode, status, created_at) VALUES (${[
          sqlString(tx.txId),
          sqlString(tx.ownerId),
          sqlString(tx.customerLabel),
          sqlString(tx.planId),
          sqlString(tx.billingCycle),
          sqlInt(tx.amountInr),
          sqlString(tx.paymentMode),
          sqlString(tx.status),
          sqlTimestamp(tx.createdAtIso),
        ].join(', ')}) ON CONFLICT (tx_id) DO UPDATE SET status = EXCLUDED.status;`
      );
    }
    out.push('');
  }

  if (scope.includeSubcollections) {
    const subs = snapshot.subscriptions ?? [];
    const sess = snapshot.sessions ?? [];
    const docs = snapshot.savedDocuments ?? [];

    if (subs.length > 0) {
      out.push('-- 6. Per-User Subscriptions');
      for (const s of subs) {
        out.push(
          `INSERT INTO user_subscriptions (owner_id, plan_id, billing_cycle, status, amount_inr, payment_mode, doc_scans_used, voice_queries_used, official_checks_used, usage_month, updated_at) VALUES (${[
            sqlString(s.ownerId),
            sqlString(s.planId),
            sqlString(s.billingCycle),
            sqlString(s.status),
            sqlInt(s.amountInr),
            sqlString(s.paymentMode),
            sqlInt(s.docScansUsed),
            sqlInt(s.voiceQueriesUsed),
            sqlInt(s.officialChecksUsed),
            sqlString(s.usageMonth),
            sqlTimestamp(s.updatedAtIso),
          ].join(', ')}) ON CONFLICT (owner_id) DO UPDATE SET plan_id = EXCLUDED.plan_id, billing_cycle = EXCLUDED.billing_cycle, status = EXCLUDED.status, amount_inr = EXCLUDED.amount_inr, payment_mode = EXCLUDED.payment_mode, doc_scans_used = EXCLUDED.doc_scans_used, voice_queries_used = EXCLUDED.voice_queries_used, official_checks_used = EXCLUDED.official_checks_used, usage_month = EXCLUDED.usage_month, updated_at = EXCLUDED.updated_at;`
        );
      }
      out.push('');
    }

    if (sess.length > 0) {
      out.push('-- 7. Preparation Sessions');
      for (const ps of sess) {
        out.push(
          `INSERT INTO preparation_sessions (owner_id, scheme_id, scheme_name, language, answers, doc_confirmed, doc_summary, ready_count, total_count, status, updated_at) VALUES (${[
            sqlString(ps.ownerId),
            sqlString(ps.schemeId),
            sqlString(ps.schemeName),
            sqlString(ps.language),
            sqlJsonb(ps.answers ?? {}),
            sqlBool(ps.docConfirmed),
            sqlString(ps.docSummary ?? null),
            sqlInt(ps.readyCount),
            sqlInt(ps.totalCount),
            sqlString(ps.status),
            sqlTimestamp(ps.updatedAtIso),
          ].join(', ')}) ON CONFLICT (owner_id, scheme_id) DO UPDATE SET scheme_name = EXCLUDED.scheme_name, language = EXCLUDED.language, answers = EXCLUDED.answers, doc_confirmed = EXCLUDED.doc_confirmed, doc_summary = EXCLUDED.doc_summary, ready_count = EXCLUDED.ready_count, total_count = EXCLUDED.total_count, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at;`
        );
      }
      out.push('');
    }

    if (docs.length > 0) {
      out.push('-- 8. Saved Document Vault');
      for (const d of docs) {
        out.push(
          `INSERT INTO saved_documents (owner_id, doc_id, doc_label, doc_category, file_name, file_size, mime_type, scheme_id, scheme_name, excerpt_title, excerpt_lines, fields, updated_at) VALUES (${[
            sqlString(d.ownerId),
            sqlString(d.id),
            sqlString(d.docLabel),
            sqlString(d.docCategory),
            sqlString(d.fileName),
            sqlString(d.fileSize),
            sqlString(d.mimeType),
            sqlString(d.schemeId),
            sqlString(d.schemeName),
            sqlString(d.excerptTitle),
            sqlJsonb(d.excerptLines ?? []),
            sqlJsonb(d.fields ?? []),
            sqlTimestamp(d.updatedAtIso),
          ].join(', ')}) ON CONFLICT (owner_id, doc_id) DO UPDATE SET doc_label = EXCLUDED.doc_label, doc_category = EXCLUDED.doc_category, excerpt_title = EXCLUDED.excerpt_title, excerpt_lines = EXCLUDED.excerpt_lines, fields = EXCLUDED.fields, updated_at = EXCLUDED.updated_at;`
        );
      }
      out.push('');
    }
  }

  out.push('COMMIT;');
  out.push('');
  return out.join('\n');
}

export function buildGcloudExportCommand(
  projectId: string,
  databaseId: string,
  bucketUri = 'gs://kaamsetu-db-backups/firestore-export'
): string {
  return `gcloud firestore export ${bucketUri} --database="${databaseId}" --project="${projectId}"`;
}
