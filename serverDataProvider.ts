import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Pool, type PoolConfig } from 'pg';
import { DEFAULT_MONETIZATION_CONFIG, DEFAULT_PLAN_SERVICES } from './src/utils/monetization.ts';
import {
  generateDataSyncNonce,
  normalizeDataCacheTtlMinutes,
  normalizeDataProviderMode,
  resolveActiveDataProvider,
  sanitizeDataSyncNonce,
  type DataProviderMode,
  type DataProviderSource,
  type ProviderHealthEntry,
  type ResolvedProviderDecision,
} from './src/utils/dataProviderRouting.ts';
import { embedLocal256, KaamSetuVectorDb, type VectorSchemeInput } from './vectorDb.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CatalogSchemeRecord {
  id: string;
  name: string;
  shortName: string;
  level: 'central' | 'state';
  stateCode: string;
  stateLabel: string;
  sector: string;
  summary: string;
  portalUrl: string;
  portalLabel: string;
  verifiedDate: string;
  rulesStatus: string;
  benefitLine: string;
  documentHint: string;
  questions: unknown[];
  checklist: unknown[];
  sampleDoc: Record<string, unknown>;
  isPublished?: boolean;
  [key: string]: unknown;
}

export interface CatalogVectorRecord {
  schemeId: string;
  vectorModel: string;
  dims: number;
  vector: number[];
  compactChunk: string;
  contentHash: string;
  isPublished?: boolean;
}

export interface DataProviderStatusReport {
  requestedMode: DataProviderMode;
  activeSource: DataProviderSource;
  fallbackUsed: boolean;
  reason: string;
  syncNonce: string;
  cacheTtlMinutes: number;
  lastSyncIso: string;
  providers: ProviderHealthEntry[];
}

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig | null {
  let fileParsed: Partial<FirebaseAppletConfig> = {};
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf-8');
    fileParsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
  } catch {
    // Optional when running from env vars or isolated test runs
  }

  const projectId = (
    process.env.GCP_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    fileParsed.projectId ||
    ''
  ).trim();
  const firestoreDatabaseId = (
    process.env.FIRESTORE_DATABASE_ID ||
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    fileParsed.firestoreDatabaseId ||
    ''
  ).trim();

  if (projectId && firestoreDatabaseId) {
    return { projectId, firestoreDatabaseId };
  }
  return null;
}

export function decodeFirestoreValue(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const v = raw as Record<string, unknown>;
  if ('stringValue' in v) return String(v.stringValue ?? '');
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return String(v.timestampValue ?? '');
  if ('nullValue' in v) return null;
  if ('arrayValue' in v && v.arrayValue && typeof v.arrayValue === 'object') {
    const vals = (v.arrayValue as { values?: unknown[] }).values;
    return Array.isArray(vals) ? vals.map((item) => decodeFirestoreValue(item)) : [];
  }
  if ('mapValue' in v && v.mapValue && typeof v.mapValue === 'object') {
    const fields = (v.mapValue as { fields?: Record<string, unknown> }).fields;
    if (!fields) return {};
    const out: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(fv);
    }
    return out;
  }
  return raw;
}

export function decodeFirestoreDocument(docJson: unknown): Record<string, unknown> | null {
  if (!docJson || typeof docJson !== 'object') return null;
  const fields = (docJson as { fields?: Record<string, unknown> }).fields;
  if (!fields || typeof fields !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function buildDefaultConfigMap(): Record<string, unknown> {
  return {
    ...DEFAULT_MONETIZATION_CONFIG,
    planServices: DEFAULT_PLAN_SERVICES,
    dataProviderMode: normalizeDataProviderMode(process.env.DATA_PROVIDER_MODE),
    dataCacheTtlMinutes: normalizeDataCacheTtlMinutes(process.env.DATA_CACHE_TTL_MINUTES, 360),
    dataSyncNonce: 'v1_boot',
  };
}

export function sanitizeSchemeRecord(raw: unknown): CatalogSchemeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.id !== 'string' || typeof d.name !== 'string') return null;
  return {
    id: d.id,
    name: d.name,
    shortName: String(d.shortName || d.name),
    level: d.level === 'state' ? 'state' : 'central',
    stateCode: String(d.stateCode || 'all'),
    stateLabel: String(d.stateLabel || 'Central Govt'),
    sector: String(d.sector || 'Welfare'),
    summary: String(d.summary || ''),
    portalUrl: String(d.portalUrl || 'https://www.myscheme.gov.in'),
    portalLabel: String(d.portalLabel || 'myscheme.gov.in'),
    verifiedDate: String(d.verifiedDate || 'Synced'),
    rulesStatus: d.rulesStatus === 'check_official' ? 'check_official' : 'ready',
    benefitLine: String(d.benefitLine || ''),
    documentHint: String(d.documentHint || ''),
    questions: Array.isArray(d.questions) ? d.questions : [],
    checklist: Array.isArray(d.checklist) ? d.checklist : [],
    sampleDoc:
      d.sampleDoc && typeof d.sampleDoc === 'object'
        ? (d.sampleDoc as Record<string, unknown>)
        : {
            fileName: `${d.id}_sample.pdf`,
            fileSize: '400 KB',
            pages: '1 page',
            excerptTitle: `${String(d.shortName || d.name)} Sample`,
            excerptLines: ['Non-sensitive preparation sample'],
            fields: [],
          },
    isPublished: typeof d.isPublished === 'boolean' ? d.isPublished : true,
  };
}

export function sanitizeVectorRecord(raw: unknown): CatalogVectorRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.schemeId !== 'string' || !Array.isArray(d.vector) || d.vector.length < 64) {
    return null;
  }
  return {
    schemeId: d.schemeId,
    vectorModel:
      d.vectorModel === 'gemini-embedding-2-768' ? 'gemini-embedding-2-768' : 'local-tfidf-256',
    dims: Number(d.dims) || d.vector.length,
    vector: d.vector.map((n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0)),
    compactChunk: String(d.compactChunk || ''),
    contentHash: String(d.contentHash || ''),
    isPublished: typeof d.isPublished === 'boolean' ? d.isPublished : true,
  };
}

class PostgresPgVectorAdapter {
  private pool: Pool | null = null;
  private lastUrl = '';

  private getConnectionUrl(): string {
    return (
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.PG_CONNECTION_STRING ||
      ''
    ).trim();
  }

  private getPool(): Pool | null {
    const connUrl = this.getConnectionUrl();
    if (!connUrl) return null;
    if (!this.pool || this.lastUrl !== connUrl) {
      if (this.pool) {
        void this.pool.end().catch(() => undefined);
      }
      const cfg: PoolConfig = {
        connectionString: connUrl,
        max: 5,
        connectionTimeoutMillis: 3500,
        idleTimeoutMillis: 30000,
      };
      if (String(process.env.PG_SSL || '').toLowerCase() === 'true') {
        cfg.ssl = { rejectUnauthorized: false };
      }
      this.pool = new Pool(cfg);
      this.lastUrl = connUrl;
    }
    return this.pool;
  }

  isConfigured(): boolean {
    return Boolean(this.getConnectionUrl());
  }

  async probe(): Promise<ProviderHealthEntry> {
    const start = Date.now();
    const pool = this.getPool();
    if (!pool) {
      return {
        source: 'postgres_pgvector',
        label: 'PostgreSQL + pgvector',
        available: false,
        configured: false,
        schemeCount: 0,
        vectorCount: 0,
        pgVectorEnabled: false,
        reason: 'DATABASE_URL not set (running in zero-cost mode).',
      };
    }
    try {
      await pool.query('SELECT 1');
      const extRes = await pool.query<{ has_vec: boolean }>(
        `SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'vector') AS has_vec`
      );
      const pgVectorEnabled = Boolean(extRes.rows[0]?.has_vec);
      let schemeCount = 0;
      let vectorCount = 0;
      try {
        const sCount = await pool.query<{ c: string }>(
          'SELECT COUNT(*)::text AS c FROM schemes WHERE is_published = TRUE'
        );
        schemeCount = Number(sCount.rows[0]?.c || 0);
      } catch {
        schemeCount = 0;
      }
      try {
        const vCount = await pool.query<{ c: string }>(
          'SELECT COUNT(*)::text AS c FROM scheme_vectors WHERE is_published = TRUE'
        );
        vectorCount = Number(vCount.rows[0]?.c || 0);
      } catch {
        vectorCount = 0;
      }
      return {
        source: 'postgres_pgvector',
        label: 'PostgreSQL + pgvector',
        available: true,
        configured: true,
        schemeCount,
        vectorCount,
        pgVectorEnabled,
        latencyMs: Date.now() - start,
        reason: pgVectorEnabled
          ? 'PostgreSQL + pgvector extension ready.'
          : 'PostgreSQL connected (vector extension will auto-initialize on sync).',
      };
    } catch (err) {
      return {
        source: 'postgres_pgvector',
        label: 'PostgreSQL + pgvector',
        available: false,
        configured: true,
        schemeCount: 0,
        vectorCount: 0,
        pgVectorEnabled: false,
        latencyMs: Date.now() - start,
        reason: err instanceof Error ? err.message.slice(0, 140) : 'PostgreSQL unreachable.',
      };
    }
  }

  async ensureSchema(): Promise<void> {
    const pool = this.getPool();
    if (!pool) return;
    await pool.query('CREATE EXTENSION IF NOT EXISTS vector;');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schemes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        short_name TEXT NOT NULL,
        level TEXT NOT NULL,
        state_code TEXT NOT NULL,
        state_label TEXT NOT NULL,
        sector TEXT NOT NULL,
        summary TEXT NOT NULL,
        portal_url TEXT NOT NULL,
        portal_label TEXT NOT NULL,
        verified_date TEXT NOT NULL,
        rules_status TEXT NOT NULL,
        benefit_line TEXT NOT NULL,
        document_hint TEXT NOT NULL,
        questions JSONB NOT NULL DEFAULT '[]'::jsonb,
        checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
        sample_doc JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_published BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS scheme_vectors (
        scheme_id TEXT PRIMARY KEY REFERENCES schemes(id) ON DELETE CASCADE,
        vector_model TEXT NOT NULL,
        dims INTEGER NOT NULL,
        embedding vector(256) NOT NULL,
        compact_chunk TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        is_published BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_scheme_vectors_embedding
        ON scheme_vectors USING hnsw (embedding vector_cosine_ops);
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS monetization_config (
        config_id TEXT PRIMARY KEY,
        config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        data_provider_mode TEXT NOT NULL DEFAULT 'auto',
        data_cache_ttl_minutes INTEGER NOT NULL DEFAULT 360,
        data_sync_nonce TEXT NOT NULL DEFAULT 'v1_boot',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  async syncCatalog(params: {
    schemes: CatalogSchemeRecord[];
    vectors: CatalogVectorRecord[];
    config: Record<string, unknown>;
    syncNonce: string;
  }): Promise<boolean> {
    const pool = this.getPool();
    if (!pool) return false;
    await this.ensureSchema();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const publishedIds: string[] = [];
      for (const s of params.schemes) {
        const isPub = s.isPublished !== false;
        if (isPub) publishedIds.push(s.id);
        await client.query(
          `INSERT INTO schemes (
            id, name, short_name, level, state_code, state_label, sector, summary,
            portal_url, portal_label, verified_date, rules_status, benefit_line, document_hint,
            questions, checklist, sample_doc, is_published, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17::jsonb,$18,NOW())
          ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name,
            short_name = EXCLUDED.short_name,
            level = EXCLUDED.level,
            state_code = EXCLUDED.state_code,
            state_label = EXCLUDED.state_label,
            sector = EXCLUDED.sector,
            summary = EXCLUDED.summary,
            portal_url = EXCLUDED.portal_url,
            portal_label = EXCLUDED.portal_label,
            verified_date = EXCLUDED.verified_date,
            rules_status = EXCLUDED.rules_status,
            benefit_line = EXCLUDED.benefit_line,
            document_hint = EXCLUDED.document_hint,
            questions = EXCLUDED.questions,
            checklist = EXCLUDED.checklist,
            sample_doc = EXCLUDED.sample_doc,
            is_published = EXCLUDED.is_published,
            updated_at = NOW()`,
          [
            s.id,
            s.name,
            s.shortName,
            s.level,
            s.stateCode,
            s.stateLabel,
            s.sector,
            s.summary,
            s.portalUrl,
            s.portalLabel,
            s.verifiedDate,
            s.rulesStatus,
            s.benefitLine,
            s.documentHint,
            JSON.stringify(s.questions ?? []),
            JSON.stringify(s.checklist ?? []),
            JSON.stringify(s.sampleDoc ?? {}),
            isPub,
          ]
        );
      }

      if (publishedIds.length > 0) {
        await client.query(
          'UPDATE schemes SET is_published = FALSE, updated_at = NOW() WHERE NOT (id = ANY($1::text[]))',
          [publishedIds]
        );
      }

      for (const v of params.vectors) {
        const vec256 = v.vector.slice(0, 256);
        if (vec256.length !== 256) continue;
        const vecLit = `[${vec256.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0)).join(',')}]`;
        await client.query(
          `INSERT INTO scheme_vectors (
            scheme_id, vector_model, dims, embedding, compact_chunk, content_hash, is_published, updated_at
          ) VALUES ($1,$2,256,$3::vector,$4,$5,$6,NOW())
          ON CONFLICT (scheme_id) DO UPDATE SET
            vector_model = EXCLUDED.vector_model,
            dims = EXCLUDED.dims,
            embedding = EXCLUDED.embedding,
            compact_chunk = EXCLUDED.compact_chunk,
            content_hash = EXCLUDED.content_hash,
            is_published = EXCLUDED.is_published,
            updated_at = NOW()`,
          [v.schemeId, v.vectorModel, vecLit, v.compactChunk, v.contentHash, v.isPublished !== false]
        );
      }

      await client.query(
        `INSERT INTO monetization_config (
          config_id, config_json, data_provider_mode, data_cache_ttl_minutes, data_sync_nonce, updated_at
        ) VALUES ('monetization', $1::jsonb, $2, $3, $4, NOW())
        ON CONFLICT (config_id) DO UPDATE SET
          config_json = EXCLUDED.config_json,
          data_provider_mode = EXCLUDED.data_provider_mode,
          data_cache_ttl_minutes = EXCLUDED.data_cache_ttl_minutes,
          data_sync_nonce = EXCLUDED.data_sync_nonce,
          updated_at = NOW()`,
        [
          JSON.stringify(params.config),
          normalizeDataProviderMode(params.config.dataProviderMode),
          normalizeDataCacheTtlMinutes(params.config.dataCacheTtlMinutes, 360),
          params.syncNonce,
        ]
      );

      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async loadCatalog(): Promise<{
    schemes: CatalogSchemeRecord[];
    vectors: CatalogVectorRecord[];
    config: Record<string, unknown> | null;
    syncNonce: string | null;
  } | null> {
    const pool = this.getPool();
    if (!pool) return null;
    try {
      const sRes = await pool.query<{
        id: string;
        name: string;
        short_name: string;
        level: string;
        state_code: string;
        state_label: string;
        sector: string;
        summary: string;
        portal_url: string;
        portal_label: string;
        verified_date: string;
        rules_status: string;
        benefit_line: string;
        document_hint: string;
        questions: unknown;
        checklist: unknown;
        sample_doc: unknown;
      }>('SELECT * FROM schemes WHERE is_published = TRUE ORDER BY id ASC LIMIT 200');

      const vRes = await pool.query<{
        scheme_id: string;
        vector_model: string;
        dims: number;
        embedding_text: string;
        compact_chunk: string;
        content_hash: string;
      }>(
        'SELECT scheme_id, vector_model, dims, embedding::text AS embedding_text, compact_chunk, content_hash FROM scheme_vectors WHERE is_published = TRUE LIMIT 200'
      );

      const cRes = await pool.query<{
        config_json: Record<string, unknown>;
        data_sync_nonce: string;
      }>(`SELECT config_json, data_sync_nonce FROM monetization_config WHERE config_id = 'monetization'`);

      const schemes: CatalogSchemeRecord[] = sRes.rows
        .map((r) =>
          sanitizeSchemeRecord({
            id: r.id,
            name: r.name,
            shortName: r.short_name,
            level: r.level,
            stateCode: r.state_code,
            stateLabel: r.state_label,
            sector: r.sector,
            summary: r.summary,
            portalUrl: r.portal_url,
            portalLabel: r.portal_label,
            verifiedDate: r.verified_date,
            rulesStatus: r.rules_status,
            benefitLine: r.benefit_line,
            documentHint: r.document_hint,
            questions: r.questions,
            checklist: r.checklist,
            sampleDoc: r.sample_doc,
            isPublished: true,
          })
        )
        .filter((s): s is CatalogSchemeRecord => s !== null);

      const vectors: CatalogVectorRecord[] = [];
      for (const r of vRes.rows) {
        const parsedNums = r.embedding_text
          .replace(/^\[|\]$/g, '')
          .split(',')
          .map((n) => Number(n));
        if (parsedNums.length >= 64) {
          vectors.push({
            schemeId: r.scheme_id,
            vectorModel: r.vector_model,
            dims: r.dims || parsedNums.length,
            vector: parsedNums,
            compactChunk: r.compact_chunk,
            contentHash: r.content_hash,
            isPublished: true,
          });
        }
      }

      const cfgRow = cRes.rows[0];
      return {
        schemes,
        vectors,
        config: cfgRow?.config_json ?? null,
        syncNonce: cfgRow?.data_sync_nonce ?? null,
      };
    } catch {
      return null;
    }
  }

  async searchVectors(
    queryVector: number[],
    topK = 6
  ): Promise<Array<{ scheme: CatalogSchemeRecord; score: number; compactChunk: string }>> {
    const pool = this.getPool();
    if (!pool || queryVector.length !== 256) return [];
    const vecLit = `[${queryVector.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0)).join(',')}]`;
    const limitVal = Math.max(1, Math.min(20, topK));
    const res = await pool.query<{
      id: string;
      name: string;
      short_name: string;
      level: string;
      state_code: string;
      state_label: string;
      sector: string;
      summary: string;
      portal_url: string;
      portal_label: string;
      verified_date: string;
      rules_status: string;
      benefit_line: string;
      document_hint: string;
      questions: unknown;
      checklist: unknown;
      sample_doc: unknown;
      compact_chunk: string;
      score: number;
    }>(
      `SELECT s.*, sv.compact_chunk, (1 - (sv.embedding <=> $1::vector)) AS score
       FROM scheme_vectors sv
       JOIN schemes s ON s.id = sv.scheme_id
       WHERE s.is_published = TRUE AND sv.is_published = TRUE
       ORDER BY sv.embedding <=> $1::vector ASC
       LIMIT $2`,
      [vecLit, limitVal]
    );
    const hits: Array<{ scheme: CatalogSchemeRecord; score: number; compactChunk: string }> = [];
    for (const r of res.rows) {
      const scheme = sanitizeSchemeRecord({
        id: r.id,
        name: r.name,
        shortName: r.short_name,
        level: r.level,
        stateCode: r.state_code,
        stateLabel: r.state_label,
        sector: r.sector,
        summary: r.summary,
        portalUrl: r.portal_url,
        portalLabel: r.portal_label,
        verifiedDate: r.verified_date,
        rulesStatus: r.rules_status,
        benefitLine: r.benefit_line,
        documentHint: r.document_hint,
        questions: r.questions,
        checklist: r.checklist,
        sampleDoc: r.sample_doc,
        isPublished: true,
      });
      if (scheme && Number(r.score) > 0.05) {
        hits.push({
          scheme,
          score: Math.round(Number(r.score) * 10000) / 10000,
          compactChunk: String(r.compact_chunk || ''),
        });
      }
    }
    return hits;
  }
}

export class KaamSetuDataOrchestrator {
  private schemes: CatalogSchemeRecord[] = [];
  private vectors: CatalogVectorRecord[] = [];
  private vectorDb: KaamSetuVectorDb;
  private config: Record<string, unknown>;
  private requestedMode: DataProviderMode;
  private cacheTtlMinutes: number;
  private syncNonce: string;
  private lastSyncIso: string;
  private postgres = new PostgresPgVectorAdapter();
  private bootHydrated = false;
  private firestoreProbeCache: { checkedAt: number; entry: ProviderHealthEntry } | null = null;

  constructor(baselineSchemes: unknown[], baselineVectorDb: KaamSetuVectorDb) {
    this.vectorDb = baselineVectorDb;
    this.schemes = baselineSchemes
      .map((s) => sanitizeSchemeRecord(s))
      .filter((s): s is CatalogSchemeRecord => s !== null && s.isPublished !== false);
    this.vectors = this.buildVectorsFromSchemes(this.schemes);
    this.config = buildDefaultConfigMap();
    this.requestedMode = normalizeDataProviderMode(process.env.DATA_PROVIDER_MODE);
    this.cacheTtlMinutes = normalizeDataCacheTtlMinutes(process.env.DATA_CACHE_TTL_MINUTES, 360);
    this.syncNonce = 'v1_boot';
    this.lastSyncIso = new Date().toISOString();
  }

  private buildVectorsFromSchemes(schemes: CatalogSchemeRecord[]): CatalogVectorRecord[] {
    this.vectorDb.upsertAll(schemes as unknown as VectorSchemeInput[]);
    return this.vectorDb.exportEntries().map((entry) => ({
      schemeId: entry.scheme.id,
      vectorModel: 'local-tfidf-256',
      dims: entry.localVector.length,
      vector: entry.localVector,
      compactChunk: entry.compactChunk,
      contentHash: entry.contentHash,
      isPublished: true,
    }));
  }

  private async fetchFirestorePublicState(): Promise<{
    available: boolean;
    latencyMs: number;
    schemes: CatalogSchemeRecord[];
    vectors: CatalogVectorRecord[];
    config: Record<string, unknown> | null;
    reason?: string;
  }> {
    const start = Date.now();
    const fbCfg = loadFirebaseAppletConfig();
    if (!fbCfg) {
      return {
        available: false,
        latencyMs: Date.now() - start,
        schemes: [],
        vectors: [],
        config: null,
        reason: 'Firebase projectId / firestoreDatabaseId not configured.',
      };
    }

    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fbCfg.projectId)}/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents`;
    const runPublishedQuery = (collectionId: string) =>
      fetch(`${base}:runQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'isPublished' },
                op: 'EQUAL',
                value: { booleanValue: true },
              },
            },
            limit: 500,
          },
        }),
      });

    try {
      const [cfgRes, schemesRes, vectorsRes] = await Promise.all([
        fetch(`${base}/app_config/monetization`),
        runPublishedQuery('schemes'),
        runPublishedQuery('scheme_vectors'),
      ]);

      if (!schemesRes.ok && !cfgRes.ok) {
        return {
          available: false,
          latencyMs: Date.now() - start,
          schemes: [],
          vectors: [],
          config: null,
          reason: `Firestore REST HTTP ${schemesRes.status}`,
        };
      }

      const config = cfgRes.ok ? decodeFirestoreDocument(await cfgRes.json()) : null;

      let schemes: CatalogSchemeRecord[] = [];
      let schemesReason = 'Cloud Firestore REST reachable.';
      if (schemesRes.ok) {
        const rows = (await schemesRes.json()) as Array<{ document?: unknown }>;
        schemes = (Array.isArray(rows) ? rows : [])
          .filter((row) => Boolean(row?.document))
          .map((row) => sanitizeSchemeRecord(decodeFirestoreDocument(row.document)))
          .filter((s): s is CatalogSchemeRecord => s !== null && s.isPublished !== false);
      } else {
        schemesReason = `Schemes query HTTP ${schemesRes.status} (using local seed fallback).`;
      }

      let vectors: CatalogVectorRecord[] = [];
      if (vectorsRes.ok) {
        const rows = (await vectorsRes.json()) as Array<{ document?: unknown }>;
        vectors = (Array.isArray(rows) ? rows : [])
          .filter((row) => Boolean(row?.document))
          .map((row) => sanitizeVectorRecord(decodeFirestoreDocument(row.document)))
          .filter((v): v is CatalogVectorRecord => v !== null && v.isPublished !== false);
      }

      return {
        available: schemesRes.ok || cfgRes.ok,
        latencyMs: Date.now() - start,
        schemes,
        vectors,
        config,
        reason: schemesReason,
      };
    } catch (err) {
      return {
        available: false,
        latencyMs: Date.now() - start,
        schemes: [],
        vectors: [],
        config: null,
        reason: err instanceof Error ? err.message.slice(0, 140) : 'Firestore unreachable.',
      };
    }
  }

  /**
   * Hydrates Path A server RAM (and Postgres if configured) once at boot from Firestore
   * so all citizen reads run out of RAM with 0 per-visitor Firestore reads.
   */
  async ensureBootHydrated(): Promise<void> {
    if (this.bootHydrated) return;
    this.bootHydrated = true;

    const fsState = await this.fetchFirestorePublicState();
    this.firestoreProbeCache = {
      checkedAt: Date.now(),
      entry: {
        source: 'firestore',
        label: 'Cloud Firestore',
        available: fsState.available,
        configured: Boolean(loadFirebaseAppletConfig()),
        schemeCount: fsState.schemes.length,
        vectorCount: fsState.vectors.length,
        latencyMs: fsState.latencyMs,
        lastSyncIso: this.lastSyncIso,
        reason: fsState.reason,
      },
    };

    if (fsState.available) {
      if (fsState.schemes.length > 0) {
        this.schemes = fsState.schemes;
        this.vectors =
          fsState.vectors.length > 0
            ? fsState.vectors
            : this.buildVectorsFromSchemes(this.schemes);
        this.vectorDb.upsertAll(this.schemes as unknown as VectorSchemeInput[]);
      }
      if (fsState.config) {
        this.applyConfigObject(fsState.config);
      }
      this.lastSyncIso = new Date().toISOString();
    }

    // Also sync Postgres if DATABASE_URL is configured
    if (this.postgres.isConfigured()) {
      await this.postgres
        .syncCatalog({
          schemes: this.schemes,
          vectors: this.vectors,
          config: this.config,
          syncNonce: this.syncNonce,
        })
        .catch(() => undefined);
    }
  }

  private applyConfigObject(raw: Record<string, unknown>) {
    this.config = {
      ...this.config,
      ...raw,
    };
    if ('dataProviderMode' in raw) {
      this.requestedMode = normalizeDataProviderMode(raw.dataProviderMode);
    }
    if ('dataCacheTtlMinutes' in raw) {
      this.cacheTtlMinutes = normalizeDataCacheTtlMinutes(raw.dataCacheTtlMinutes, 360);
    }
    if ('dataSyncNonce' in raw && raw.dataSyncNonce) {
      this.syncNonce = sanitizeDataSyncNonce(raw.dataSyncNonce);
    }
  }

  private async probeFirestore(forceFresh = false): Promise<ProviderHealthEntry> {
    const now = Date.now();
    if (!forceFresh && this.firestoreProbeCache && now - this.firestoreProbeCache.checkedAt < 60_000) {
      return this.firestoreProbeCache.entry;
    }
    const fbCfg = loadFirebaseAppletConfig();
    if (!fbCfg) {
      return {
        source: 'firestore',
        label: 'Cloud Firestore',
        available: false,
        configured: false,
        schemeCount: 0,
        vectorCount: 0,
        reason: 'Firebase projectId / firestoreDatabaseId not configured.',
      };
    }
    const start = Date.now();
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fbCfg.projectId)}/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents`;
    try {
      // Lightweight single-doc ping (1 read unit) instead of scanning entire collections
      const res = await fetch(`${base}/app_config/monetization`);
      const entry: ProviderHealthEntry = {
        source: 'firestore',
        label: 'Cloud Firestore',
        available: res.ok || res.status === 404,
        configured: true,
        schemeCount: this.schemes.length,
        vectorCount: this.vectors.length,
        latencyMs: Date.now() - start,
        lastSyncIso: this.lastSyncIso,
        reason: res.ok ? 'Cloud Firestore connected.' : `Firestore HTTP ${res.status}`,
      };
      this.firestoreProbeCache = { checkedAt: now, entry };
      return entry;
    } catch (err) {
      const entry: ProviderHealthEntry = {
        source: 'firestore',
        label: 'Cloud Firestore',
        available: false,
        configured: true,
        schemeCount: 0,
        vectorCount: 0,
        latencyMs: Date.now() - start,
        reason: err instanceof Error ? err.message.slice(0, 140) : 'Firestore unreachable.',
      };
      this.firestoreProbeCache = { checkedAt: now, entry };
      return entry;
    }
  }

  async getStatus(forceProbe = false): Promise<DataProviderStatusReport> {
    await this.ensureBootHydrated();
    const memEntry: ProviderHealthEntry = {
      source: 'in_memory',
      label: 'Path A: In-Memory + Browser Cache',
      available: this.schemes.length > 0,
      configured: true,
      schemeCount: this.schemes.length,
      vectorCount: this.vectors.length,
      latencyMs: 1,
      lastSyncIso: this.lastSyncIso,
      reason: 'Server RAM + client localStorage warm (0 Firestore reads/visit).',
    };
    const [pgEntry, fsEntry] = await Promise.all([
      this.postgres.probe(),
      this.probeFirestore(forceProbe),
    ]);
    const providerMap: Record<DataProviderSource, ProviderHealthEntry> = {
      in_memory: memEntry,
      postgres_pgvector: pgEntry,
      firestore: fsEntry,
    };
    const decision: ResolvedProviderDecision = resolveActiveDataProvider(
      this.requestedMode,
      providerMap
    );
    return {
      requestedMode: decision.requestedMode,
      activeSource: decision.activeSource,
      fallbackUsed: decision.fallbackUsed,
      reason: decision.reason,
      syncNonce: this.syncNonce,
      cacheTtlMinutes: this.cacheTtlMinutes,
      lastSyncIso: this.lastSyncIso,
      providers: [memEntry, pgEntry, fsEntry],
    };
  }

  async getCatalogBundle(params?: {
    requestedSource?: string;
    clientNonce?: string;
  }): Promise<Record<string, unknown>> {
    await this.ensureBootHydrated();
    const overrideMode = params?.requestedSource
      ? normalizeDataProviderMode(params.requestedSource)
      : this.requestedMode;
    const status = await this.getStatus(false);
    const providerBySource = Object.fromEntries(
      status.providers.map((p) => [p.source, p])
    ) as Partial<Record<DataProviderSource, ProviderHealthEntry>>;
    const decision = resolveActiveDataProvider(overrideMode, providerBySource);

    if (
      decision.activeSource === 'in_memory' &&
      params?.clientNonce &&
      params.clientNonce === this.syncNonce
    ) {
      return {
        unchanged: true,
        activeSource: decision.activeSource,
        requestedMode: decision.requestedMode,
        fallbackUsed: decision.fallbackUsed,
        reason: decision.reason,
        syncNonce: this.syncNonce,
        cacheTtlMinutes: this.cacheTtlMinutes,
        lastSyncIso: this.lastSyncIso,
      };
    }

    if (decision.activeSource === 'postgres_pgvector') {
      const pgData = await this.postgres.loadCatalog();
      if (pgData && pgData.schemes.length > 0) {
        return {
          unchanged: false,
          activeSource: 'postgres_pgvector',
          requestedMode: decision.requestedMode,
          fallbackUsed: decision.fallbackUsed,
          reason: decision.reason,
          syncNonce: pgData.syncNonce || this.syncNonce,
          cacheTtlMinutes: this.cacheTtlMinutes,
          lastSyncIso: this.lastSyncIso,
          schemes: pgData.schemes,
          vectors: pgData.vectors,
          config: pgData.config ?? this.config,
        };
      }
    }

    if (decision.activeSource === 'firestore') {
      const fsState = await this.fetchFirestorePublicState();
      if (fsState.available && fsState.schemes.length > 0) {
        return {
          unchanged: false,
          activeSource: 'firestore',
          requestedMode: decision.requestedMode,
          fallbackUsed: decision.fallbackUsed,
          reason: decision.reason,
          syncNonce: this.syncNonce,
          cacheTtlMinutes: this.cacheTtlMinutes,
          lastSyncIso: this.lastSyncIso,
          schemes: fsState.schemes,
          vectors: fsState.vectors,
          config: fsState.config ?? this.config,
        };
      }
    }

    // Default / Path A (in_memory) response (0 Firestore reads)
    return {
      unchanged: false,
      activeSource: decision.activeSource,
      requestedMode: decision.requestedMode,
      fallbackUsed: decision.fallbackUsed,
      reason: decision.reason,
      syncNonce: this.syncNonce,
      cacheTtlMinutes: this.cacheTtlMinutes,
      lastSyncIso: this.lastSyncIso,
      schemes: this.schemes,
      vectors: this.vectors,
      config: this.config,
    };
  }

  getInMemorySchemes(): CatalogSchemeRecord[] {
    return this.schemes;
  }

  getInMemoryConfig(): Record<string, unknown> {
    return {
      ...this.config,
      dataProviderMode: this.requestedMode,
      dataCacheTtlMinutes: this.cacheTtlMinutes,
      dataSyncNonce: this.syncNonce,
    };
  }

  async searchVectorsWithPriority(queryText: string, topK = 6): Promise<{
    engine: string;
    hits: Array<{ scheme: unknown; score: number; compactChunk: string }>;
  }> {
    await this.ensureBootHydrated();
    const status = await this.getStatus(false);
    if (status.activeSource === 'postgres_pgvector') {
      try {
        const qVec = embedLocal256(queryText);
        const pgHits = await this.postgres.searchVectors(qVec, topK);
        if (pgHits.length > 0) {
          return {
            engine: 'postgres-pgvector-hnsw',
            hits: pgHits,
          };
        }
      } catch {
        // Fall through cleanly to Path A in-memory vector search
      }
    }
    const localHits = this.vectorDb.search(queryText, topK).map((h) => ({
      scheme: h.entry.scheme,
      score: h.score,
      compactChunk: h.entry.compactChunk,
    }));
    return {
      engine: 'local-tfidf-256-in-memory',
      hits: localHits,
    };
  }

  async syncAllStores(params: {
    mode?: DataProviderMode;
    cacheTtlMinutes?: number;
    syncNonce?: string;
    schemes?: unknown[];
    vectors?: unknown[];
    config?: Record<string, unknown>;
    pullFromFirestoreIfEmpty?: boolean;
  }): Promise<{
    status: DataProviderStatusReport;
    postgresSynced: boolean;
    firestorePulled: boolean;
  }> {
    this.bootHydrated = true;
    if (params.mode !== undefined) {
      this.requestedMode = normalizeDataProviderMode(params.mode);
    }
    if (params.cacheTtlMinutes !== undefined) {
      this.cacheTtlMinutes = normalizeDataCacheTtlMinutes(params.cacheTtlMinutes, 360);
    }
    if (params.config && typeof params.config === 'object') {
      this.applyConfigObject(params.config);
    }

    let firestorePulled = false;
    if (Array.isArray(params.schemes) && params.schemes.length > 0) {
      const cleaned = params.schemes
        .map((s) => sanitizeSchemeRecord(s))
        .filter((s): s is CatalogSchemeRecord => s !== null && s.isPublished !== false);
      if (cleaned.length > 0) {
        this.schemes = cleaned;
        this.vectorDb.upsertAll(cleaned as unknown as VectorSchemeInput[]);
      }
    } else if (params.pullFromFirestoreIfEmpty) {
      const fsState = await this.fetchFirestorePublicState();
      if (fsState.available) {
        firestorePulled = true;
        if (fsState.schemes.length > 0) {
          this.schemes = fsState.schemes;
          this.vectorDb.upsertAll(this.schemes as unknown as VectorSchemeInput[]);
        }
        if (fsState.vectors.length > 0) {
          this.vectors = fsState.vectors;
        }
        if (fsState.config && !params.config) {
          this.applyConfigObject(fsState.config);
        }
      }
    }

    if (Array.isArray(params.vectors) && params.vectors.length > 0) {
      const cleanedVecs = params.vectors
        .map((v) => sanitizeVectorRecord(v))
        .filter((v): v is CatalogVectorRecord => v !== null && v.isPublished !== false);
      if (cleanedVecs.length > 0) {
        this.vectors = cleanedVecs;
      }
    } else {
      this.vectors = this.buildVectorsFromSchemes(this.schemes);
    }

    this.syncNonce = params.syncNonce
      ? sanitizeDataSyncNonce(params.syncNonce)
      : generateDataSyncNonce();
    this.config = {
      ...this.config,
      dataProviderMode: this.requestedMode,
      dataCacheTtlMinutes: this.cacheTtlMinutes,
      dataSyncNonce: this.syncNonce,
    };
    this.lastSyncIso = new Date().toISOString();

    let postgresSynced = false;
    if (this.postgres.isConfigured()) {
      postgresSynced = await this.postgres
        .syncCatalog({
          schemes: this.schemes,
          vectors: this.vectors,
          config: this.config,
          syncNonce: this.syncNonce,
        })
        .catch(() => false);
    }

    const status = await this.getStatus(true);
    return { status, postgresSynced, firestorePulled };
  }
}
