import * as FileSystem from 'expo-file-system';
import type { MobileScheme } from './schemes';
import type {
  MobileDataProviderSource,
  MobileMonetizationConfig,
  MobileSavedDoc,
  MobileSubscriptionState,
  MobileUserContact,
} from './monetization';
import {
  buildSchemeFilterQuery,
  SQLITE_DB_NAME,
  SQLITE_MAX_VAULT_DOCS,
  SQLITE_SCHEMA_STATEMENTS,
  type SchemeFilterSpec,
} from './sqliteSchema';

const memoryStore = new Map<string, string>();

interface SqliteDbLike {
  execAsync: (sql: string) => Promise<void>;
  runAsync: (sql: string, ...params: unknown[]) => Promise<unknown>;
  getAllAsync: <T>(sql: string, ...params: unknown[]) => Promise<T[]>;
  getFirstAsync: <T>(sql: string, ...params: unknown[]) => Promise<T | null>;
  withTransactionAsync?: (fn: () => Promise<void>) => Promise<void>;
}

let sqliteDbPromise: Promise<SqliteDbLike | null> | null = null;
let sqliteUnavailable = false;

function isWebPlatform(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as { Platform?: { OS?: string } };
    return rn?.Platform?.OS === 'web';
  } catch {
    return false;
  }
}

async function getSqliteDb(): Promise<SqliteDbLike | null> {
  if (sqliteUnavailable || isWebPlatform()) return null;
  if (!sqliteDbPromise) {
    sqliteDbPromise = (async () => {
      try {
        // Dynamic require keeps Expo Web and Node.js test environments decoupled from native SQLite.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const sqliteMod = require('expo-sqlite') as {
          openDatabaseAsync?: (name: string) => Promise<SqliteDbLike>;
        };
        if (typeof sqliteMod?.openDatabaseAsync !== 'function') {
          sqliteUnavailable = true;
          return null;
        }
        const db = await sqliteMod.openDatabaseAsync(SQLITE_DB_NAME);
        for (const stmt of SQLITE_SCHEMA_STATEMENTS) {
          await db.execAsync(stmt);
        }
        return db;
      } catch {
        sqliteUnavailable = true;
        return null;
      }
    })();
  }
  return sqliteDbPromise;
}

async function runInTransaction(db: SqliteDbLike, work: () => Promise<void>): Promise<void> {
  if (typeof db.withTransactionAsync === 'function') {
    await db.withTransactionAsync(work);
    return;
  }
  await db.execAsync('BEGIN TRANSACTION;');
  try {
    await work();
    await db.execAsync('COMMIT;');
  } catch (err) {
    try {
      await db.execAsync('ROLLBACK;');
    } catch {
      // Ignore rollback errors
    }
    throw err;
  }
}

async function readKvMeta(db: SqliteDbLike, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM kv_meta WHERE key = ? LIMIT 1;',
    key
  );
  return row ? row.value : null;
}

async function writeKvMeta(db: SqliteDbLike, key: string, value: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO kv_meta (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
    key,
    value,
    Date.now()
  );
}

async function readStoredString(fileName: string): Promise<string | null> {
  try {
    const dir = FileSystem.documentDirectory;
    if (!dir) return memoryStore.get(fileName) ?? null;
    const uri = `${dir}${fileName}`;
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return null;
    return await FileSystem.readAsStringAsync(uri);
  } catch {
    return memoryStore.get(fileName) ?? null;
  }
}

async function writeStoredString(fileName: string, content: string): Promise<void> {
  memoryStore.set(fileName, content);
  try {
    const dir = FileSystem.documentDirectory;
    if (!dir) return;
    await FileSystem.writeAsStringAsync(`${dir}${fileName}`, content);
  } catch {
    // Ignore storage write errors on restricted runtimes
  }
}

async function readStoredJson<T>(fileName: string): Promise<T | null> {
  const raw = await readStoredString(fileName);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeStoredJson(fileName: string, value: unknown): Promise<void> {
  try {
    await writeStoredString(fileName, JSON.stringify(value));
  } catch {
    // Ignore serialization errors
  }
}

export interface MobileCachedCatalogSnapshot {
  cachedAtMs: number;
  syncNonce: string;
  ttlMinutes: number;
  activeSource: MobileDataProviderSource;
  schemes: MobileScheme[];
  config: MobileMonetizationConfig;
}

interface CatalogMetaPayload {
  cachedAtMs: number;
  syncNonce: string;
  ttlMinutes: number;
  activeSource: MobileDataProviderSource;
  config: MobileMonetizationConfig;
}

const CATALOG_CACHE_FILE = 'kaamsetu_catalog_bundle_v1.json';
const SUBSCRIPTION_FILE = 'kaamsetu_subscription_v1.json';
const VAULT_FILE = 'kaamsetu_vault_v1.json';
const ANSWERS_FILE = 'kaamsetu_answers_v1.json';
const CONTACT_FILE = 'kaamsetu_contact_v1.json';
const API_URL_FILE = 'kaamsetu_api_url_v1.txt';
const WORK_HISTORY_FILE = 'kaamsetu_work_history_v1.json';
const BILLING_HISTORY_FILE = 'kaamsetu_billing_history_v1.json';

const META_CATALOG = 'catalog_meta';
const META_SUBSCRIPTION = 'subscription';
const META_CONTACT = 'contact';
const META_API_URL = 'api_base_url';

export interface MobileWorkHistoryEntry {
  schemeId: string;
  schemeName: string;
  stateLabel: string;
  sector: string;
  readyCount: number;
  totalCount: number;
  docConfirmed: boolean;
  docSummary?: string;
  status: 'in_progress' | 'ready_to_submit';
  languageCode: string;
  updatedAtMs: number;
}

export interface MobileBillingReceipt {
  txId: string;
  planId: 'plus' | 'csc_partner';
  billingCycle: 'monthly' | 'yearly';
  amountInr: number;
  paymentMode: 'razorpay' | 'test_upi' | 'test_card' | 'admin_grant';
  status: 'succeeded' | 'refunded';
  createdAtMs: number;
}

export async function loadCachedCatalogSnapshot(): Promise<MobileCachedCatalogSnapshot | null> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const rawMeta = await readKvMeta(db, META_CATALOG);
      if (rawMeta) {
        const meta = JSON.parse(rawMeta) as CatalogMetaPayload;
        const rows = await db.getAllAsync<{ payload_json: string }>(
          'SELECT payload_json FROM schemes ORDER BY level ASC, short_name ASC;'
        );
        const schemes: MobileScheme[] = [];
        for (const row of rows) {
          try {
            schemes.push(JSON.parse(row.payload_json) as MobileScheme);
          } catch {
            // Skip malformed cached row
          }
        }
        if (schemes.length > 0 && meta?.config) {
          return {
            cachedAtMs: meta.cachedAtMs,
            syncNonce: meta.syncNonce,
            ttlMinutes: meta.ttlMinutes,
            activeSource: meta.activeSource,
            schemes,
            config: meta.config,
          };
        }
      }
    } catch {
      // Fall back to FileSystem cache
    }
  }
  return readStoredJson<MobileCachedCatalogSnapshot>(CATALOG_CACHE_FILE);
}

export async function saveCachedCatalogSnapshot(
  snapshot: MobileCachedCatalogSnapshot
): Promise<void> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const now = Date.now();
      const meta: CatalogMetaPayload = {
        cachedAtMs: snapshot.cachedAtMs,
        syncNonce: snapshot.syncNonce,
        ttlMinutes: snapshot.ttlMinutes,
        activeSource: snapshot.activeSource,
        config: snapshot.config,
      };
      await runInTransaction(db, async () => {
        await db.runAsync('DELETE FROM schemes;');
        await db.runAsync('DELETE FROM schemes_fts;');
        for (const scheme of snapshot.schemes) {
          const payloadJson = JSON.stringify(scheme);
          await db.runAsync(
            `INSERT INTO schemes (
              id, name, short_name, level, state_code, state_label,
              sector, summary, portal_label, payload_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
            scheme.id,
            scheme.name,
            scheme.shortName,
            scheme.level,
            (scheme.stateCode || 'all').toLowerCase(),
            scheme.stateLabel,
            scheme.sector,
            scheme.summary,
            scheme.portalLabel,
            payloadJson,
            now
          );
          await db.runAsync(
            `INSERT INTO schemes_fts (
              id, name, short_name, state_label, sector, summary, portal_label
            ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
            scheme.id,
            scheme.name,
            scheme.shortName,
            scheme.stateLabel,
            scheme.sector,
            `${scheme.summary} ${scheme.benefitLine || ''}`.trim(),
            scheme.portalLabel
          );
        }
        await writeKvMeta(db, META_CATALOG, JSON.stringify(meta));
      });
      return;
    } catch {
      // Fall back to FileSystem cache
    }
  }
  await writeStoredJson(CATALOG_CACHE_FILE, snapshot);
}

/**
 * Offline SQLite FTS5 + indexed filter query for all cached schemes (96+ / up to 500).
 * Returns `null` when SQLite is unavailable so callers fall back to in-memory TF-IDF search.
 */
export async function searchOfflineSchemesSqlite(
  spec: SchemeFilterSpec
): Promise<MobileScheme[] | null> {
  const db = await getSqliteDb();
  if (!db) return null;
  try {
    const { sql, params } = buildSchemeFilterQuery(spec);
    const rows = await db.getAllAsync<{ payload_json: string }>(sql, ...params);
    const results: MobileScheme[] = [];
    for (const row of rows) {
      try {
        results.push(JSON.parse(row.payload_json) as MobileScheme);
      } catch {
        // Skip malformed row
      }
    }
    return results;
  } catch {
    return null;
  }
}

export async function getSqliteSchemeCount(): Promise<number | null> {
  const db = await getSqliteDb();
  if (!db) return null;
  try {
    const row = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM schemes;');
    return typeof row?.cnt === 'number' ? row.cnt : 0;
  } catch {
    return null;
  }
}

export async function loadPersistedSubscription(): Promise<MobileSubscriptionState | null> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const raw = await readKvMeta(db, META_SUBSCRIPTION);
      if (raw) return JSON.parse(raw) as MobileSubscriptionState;
    } catch {
      // Fall back
    }
  }
  return readStoredJson<MobileSubscriptionState>(SUBSCRIPTION_FILE);
}

export async function savePersistedSubscription(sub: MobileSubscriptionState): Promise<void> {
  const db = await getSqliteDb();
  if (db) {
    try {
      await writeKvMeta(db, META_SUBSCRIPTION, JSON.stringify(sub));
      return;
    } catch {
      // Fall back
    }
  }
  await writeStoredJson(SUBSCRIPTION_FILE, sub);
}

export async function loadPersistedVaultDocs(): Promise<MobileSavedDoc[] | null> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const rows = await db.getAllAsync<{ payload_json: string }>(
        'SELECT payload_json FROM vault_docs ORDER BY sort_order ASC, updated_at DESC LIMIT ?;',
        SQLITE_MAX_VAULT_DOCS
      );
      if (rows.length > 0) {
        const docs: MobileSavedDoc[] = [];
        for (const row of rows) {
          try {
            docs.push(JSON.parse(row.payload_json) as MobileSavedDoc);
          } catch {
            // Skip malformed row
          }
        }
        return docs;
      }
    } catch {
      // Fall back
    }
  }
  return readStoredJson<MobileSavedDoc[]>(VAULT_FILE);
}

export async function savePersistedVaultDocs(docs: MobileSavedDoc[]): Promise<void> {
  const capped = docs.slice(0, SQLITE_MAX_VAULT_DOCS);
  const db = await getSqliteDb();
  if (db) {
    try {
      const now = Date.now();
      await runInTransaction(db, async () => {
        await db.runAsync('DELETE FROM vault_docs;');
        for (let i = 0; i < capped.length; i += 1) {
          const doc = capped[i];
          await db.runAsync(
            `INSERT INTO vault_docs (
              id, category, scheme_id, label, payload_json, sort_order, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
            doc.id,
            doc.category,
            doc.schemeId,
            doc.label,
            JSON.stringify(doc),
            i,
            now
          );
        }
      });
      return;
    } catch {
      // Fall back
    }
  }
  await writeStoredJson(VAULT_FILE, capped);
}

export async function loadPersistedAnswers(): Promise<
  Record<string, Record<string, number>> | null
> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const rows = await db.getAllAsync<{ scheme_id: string; answers_json: string }>(
        'SELECT scheme_id, answers_json FROM scheme_answers;'
      );
      if (rows.length > 0) {
        const out: Record<string, Record<string, number>> = {};
        for (const row of rows) {
          try {
            out[row.scheme_id] = JSON.parse(row.answers_json) as Record<string, number>;
          } catch {
            // Skip malformed row
          }
        }
        return out;
      }
    } catch {
      // Fall back
    }
  }
  return readStoredJson<Record<string, Record<string, number>>>(ANSWERS_FILE);
}

export async function savePersistedAnswers(
  answers: Record<string, Record<string, number>>
): Promise<void> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const now = Date.now();
      const entries = Object.entries(answers);
      await runInTransaction(db, async () => {
        await db.runAsync('DELETE FROM scheme_answers;');
        for (const [schemeId, map] of entries) {
          await db.runAsync(
            `INSERT INTO scheme_answers (scheme_id, answers_json, updated_at)
             VALUES (?, ?, ?);`,
            schemeId,
            JSON.stringify(map),
            now
          );
        }
      });
      return;
    } catch {
      // Fall back
    }
  }
  await writeStoredJson(ANSWERS_FILE, answers);
}

export async function loadPersistedContact(): Promise<MobileUserContact | null> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const raw = await readKvMeta(db, META_CONTACT);
      if (raw) return JSON.parse(raw) as MobileUserContact;
    } catch {
      // Fall back
    }
  }
  return readStoredJson<MobileUserContact>(CONTACT_FILE);
}

export async function savePersistedContact(contact: MobileUserContact): Promise<void> {
  const db = await getSqliteDb();
  if (db) {
    try {
      await writeKvMeta(db, META_CONTACT, JSON.stringify(contact));
      return;
    } catch {
      // Fall back
    }
  }
  await writeStoredJson(CONTACT_FILE, contact);
}

export async function loadPersistedApiBaseUrl(): Promise<string | null> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const raw = await readKvMeta(db, META_API_URL);
      if (raw !== null) return raw;
    } catch {
      // Fall back
    }
  }
  return readStoredString(API_URL_FILE);
}

export async function savePersistedApiBaseUrl(url: string): Promise<void> {
  const db = await getSqliteDb();
  if (db) {
    try {
      await writeKvMeta(db, META_API_URL, url);
      return;
    } catch {
      // Fall back
    }
  }
  await writeStoredString(API_URL_FILE, url);
}

export async function loadPersistedWorkHistory(): Promise<MobileWorkHistoryEntry[] | null> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const rows = await db.getAllAsync<{ payload_json: string }>(
        'SELECT payload_json FROM session_history ORDER BY updated_at DESC LIMIT 100;'
      );
      if (rows.length > 0) {
        const out: MobileWorkHistoryEntry[] = [];
        for (const row of rows) {
          try {
            out.push(JSON.parse(row.payload_json) as MobileWorkHistoryEntry);
          } catch {
            // Skip malformed row
          }
        }
        return out;
      }
    } catch {
      // Fall back
    }
  }
  return readStoredJson<MobileWorkHistoryEntry[]>(WORK_HISTORY_FILE);
}

export async function savePersistedWorkHistory(entries: MobileWorkHistoryEntry[]): Promise<void> {
  const capped = [...entries]
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, 100);
  const db = await getSqliteDb();
  if (db) {
    try {
      await runInTransaction(db, async () => {
        await db.runAsync('DELETE FROM session_history;');
        for (const item of capped) {
          await db.runAsync(
            `INSERT INTO session_history (scheme_id, status, payload_json, updated_at)
             VALUES (?, ?, ?, ?);`,
            item.schemeId,
            item.status,
            JSON.stringify(item),
            item.updatedAtMs
          );
        }
      });
      return;
    } catch {
      // Fall back
    }
  }
  await writeStoredJson(WORK_HISTORY_FILE, capped);
}

export async function loadPersistedBillingHistory(): Promise<MobileBillingReceipt[] | null> {
  const db = await getSqliteDb();
  if (db) {
    try {
      const rows = await db.getAllAsync<{ payload_json: string }>(
        'SELECT payload_json FROM billing_history ORDER BY created_at DESC LIMIT 100;'
      );
      if (rows.length > 0) {
        const out: MobileBillingReceipt[] = [];
        for (const row of rows) {
          try {
            out.push(JSON.parse(row.payload_json) as MobileBillingReceipt);
          } catch {
            // Skip malformed row
          }
        }
        return out;
      }
    } catch {
      // Fall back
    }
  }
  return readStoredJson<MobileBillingReceipt[]>(BILLING_HISTORY_FILE);
}

export async function savePersistedBillingHistory(receipts: MobileBillingReceipt[]): Promise<void> {
  const capped = [...receipts]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 100);
  const db = await getSqliteDb();
  if (db) {
    try {
      await runInTransaction(db, async () => {
        await db.runAsync('DELETE FROM billing_history;');
        for (const tx of capped) {
          await db.runAsync(
            `INSERT INTO billing_history (tx_id, plan_id, status, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?);`,
            tx.txId,
            tx.planId,
            tx.status,
            JSON.stringify(tx),
            tx.createdAtMs
          );
        }
      });
      return;
    } catch {
      // Fall back
    }
  }
  await writeStoredJson(BILLING_HISTORY_FILE, capped);
}
