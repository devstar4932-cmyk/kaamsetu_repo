/**
 * Pure SQLite DDL & query builders for KaamSetu React Native (expo-sqlite / FTS5).
 * Decoupled from native Expo imports so unit tests run directly under node:test.
 */

export const SQLITE_DB_NAME = 'kaamsetu_v1.db';
export const SQLITE_MAX_VAULT_DOCS = 100;

export const SQLITE_SCHEMA_STATEMENTS: readonly string[] = [
  `PRAGMA journal_mode = WAL;`,
  `CREATE TABLE IF NOT EXISTS kv_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS schemes (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    short_name TEXT NOT NULL,
    level TEXT NOT NULL,
    state_code TEXT NOT NULL,
    state_label TEXT NOT NULL,
    sector TEXT NOT NULL,
    summary TEXT NOT NULL,
    portal_label TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_schemes_level ON schemes(level);`,
  `CREATE INDEX IF NOT EXISTS idx_schemes_state ON schemes(state_code);`,
  `CREATE INDEX IF NOT EXISTS idx_schemes_sector ON schemes(sector);`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS schemes_fts USING fts5(
    id UNINDEXED,
    name,
    short_name,
    state_label,
    sector,
    summary,
    portal_label,
    tokenize = 'unicode61'
  );`,
  `CREATE TABLE IF NOT EXISTS scheme_answers (
    scheme_id TEXT PRIMARY KEY NOT NULL,
    answers_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS vault_docs (
    id TEXT PRIMARY KEY NOT NULL,
    category TEXT NOT NULL,
    scheme_id TEXT NOT NULL,
    label TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_vault_docs_sort ON vault_docs(sort_order ASC, updated_at DESC);`,
  `CREATE TABLE IF NOT EXISTS session_history (
    scheme_id TEXT PRIMARY KEY NOT NULL,
    status TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_session_history_updated ON session_history(updated_at DESC);`,
  `CREATE TABLE IF NOT EXISTS billing_history (
    tx_id TEXT PRIMARY KEY NOT NULL,
    plan_id TEXT NOT NULL,
    status TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_billing_history_created ON billing_history(created_at DESC);`,
];

/**
 * Sanitizes free-text citizen search input into a safe SQLite FTS5 prefix MATCH expression.
 * Strips FTS5 syntax operators to prevent malformed MATCH queries or injection.
 */
export function buildFtsMatchQuery(rawQuery: string): string {
  const tokens = String(rawQuery || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length >= 2)
    .slice(0, 8);
  if (tokens.length === 0) return '';
  return tokens.map((tok) => `"${tok}"*`).join(' AND ');
}

export interface SchemeFilterSpec {
  query?: string;
  level?: 'all' | 'central' | 'state';
  stateCode?: string;
  sector?: string;
  limit?: number;
}

/**
 * Builds parameterized SQL SELECT + args over `schemes` (joining `schemes_fts` when searching).
 */
export function buildSchemeFilterQuery(spec: SchemeFilterSpec): {
  sql: string;
  params: Array<string | number>;
  usesFts: boolean;
} {
  const ftsQuery = buildFtsMatchQuery(spec.query || '');
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (spec.level === 'central' || spec.level === 'state') {
    conditions.push('s.level = ?');
    params.push(spec.level);
  }
  if (spec.stateCode && spec.stateCode !== 'all') {
    conditions.push('(s.level = ? OR s.state_code = ?)');
    params.push('central', spec.stateCode.toLowerCase());
  }
  if (spec.sector && spec.sector !== 'All') {
    conditions.push('LOWER(s.sector) = ?');
    params.push(spec.sector.toLowerCase());
  }

  const maxRows = Math.max(1, Math.min(500, Math.round(spec.limit ?? 200)));

  if (ftsQuery) {
    const whereClause = [`schemes_fts MATCH ?`, ...conditions].join(' AND ');
    return {
      sql: `SELECT s.payload_json FROM schemes_fts f JOIN schemes s ON s.id = f.id WHERE ${whereClause} ORDER BY bm25(schemes_fts) LIMIT ?;`,
      params: [ftsQuery, ...params, maxRows],
      usesFts: true,
    };
  }

  const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
  return {
    sql: `SELECT s.payload_json FROM schemes s${whereClause} ORDER BY s.level ASC, s.short_name ASC LIMIT ?;`,
    params: [...params, maxRows],
    usesFts: false,
  };
}
