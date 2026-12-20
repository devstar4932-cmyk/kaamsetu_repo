import { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  Loader2,
  Terminal,
} from 'lucide-react';
import { loadPerUserSubcollectionsForExport } from './adminStore';
import {
  DEFAULT_EXPORT_SCOPE,
  buildGcloudExportCommand,
  buildPgVectorCsv,
  buildPortableJsonExport,
  buildPostgresPgVectorSql,
  detectVectorSchemaInfo,
  type DatabaseExportSnapshot,
  type ExportScope,
} from './dbExport';
import { firebaseProjectId, firestoreDatabaseId } from './firebase';
import type {
  BillingLedgerRecord,
  MonetizationConfig,
  UserAnalyticsRecord,
} from './monetization';
import type { SyncMetaRecord } from './schemeAdminStore';
import type { SchemeDefinition } from './types';
import type { SchemeVectorRecord } from './vectorIndex';

interface DbExportSectionProps {
  schemes: SchemeDefinition[];
  vectors: SchemeVectorRecord[];
  users: UserAnalyticsRecord[];
  ledger: BillingLedgerRecord[];
  monetizationConfig: MonetizationConfig;
  syncMeta: SyncMetaRecord | null;
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DbExportSection({
  schemes,
  vectors,
  users,
  ledger,
  monetizationConfig,
  syncMeta,
}: DbExportSectionProps) {
  const [scope, setScope] = useState<ExportScope>(DEFAULT_EXPORT_SCOPE);
  const [gcsBucketUri, setGcsBucketUri] = useState('gs://kaamsetu-db-backups/firestore-export');
  const [exportingFormat, setExportingFormat] = useState<'sql' | 'json' | 'csv' | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const vectorInfo = useMemo(() => detectVectorSchemaInfo(vectors), [vectors]);

  const anyCollectionSelected =
    scope.includeCatalog ||
    scope.includeVectors ||
    scope.includeAnalytics ||
    scope.includeLedger ||
    scope.includeConfig ||
    scope.includeSubcollections;

  const gcloudCommand = useMemo(
    () =>
      buildGcloudExportCommand(
        firebaseProjectId,
        firestoreDatabaseId,
        gcsBucketUri.trim() || 'gs://kaamsetu-db-backups/firestore-export'
      ),
    [gcsBucketUri]
  );

  const psqlImportCommand = `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f kaamsetu-postgres-pgvector.sql`;
  const pgvectorQuerySample = `SELECT s.id, s.short_name, 1 - (v.embedding <=> $1::vector) AS cosine_score
FROM scheme_vectors v
JOIN schemes s ON s.id = v.scheme_id
ORDER BY v.embedding <=> $1::vector
LIMIT 5;`;

  const previewSqlDdl = useMemo(() => {
    const emptySnap: DatabaseExportSnapshot = {
      projectId: firebaseProjectId,
      databaseId: firestoreDatabaseId,
      exportedAtIso: new Date().toISOString(),
      schemes: [],
      vectors,
      users: [],
      ledger: [],
      monetizationConfig,
      syncMeta,
    };
    const full = buildPostgresPgVectorSql(emptySnap, scope);
    return full.split('-- 3. Monetization Config')[0].trim();
  }, [vectors, monetizationConfig, syncMeta, scope]);

  const handleCopyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const buildSnapshotForExport = async (): Promise<DatabaseExportSnapshot> => {
    const base: DatabaseExportSnapshot = {
      projectId: firebaseProjectId,
      databaseId: firestoreDatabaseId,
      exportedAtIso: new Date().toISOString(),
      schemes,
      vectors,
      users,
      ledger,
      monetizationConfig,
      syncMeta,
    };

    if (scope.includeSubcollections && users.length > 0) {
      const subData = await loadPerUserSubcollectionsForExport(users.map((u) => u.ownerId));
      base.subscriptions = subData.subscriptions;
      base.sessions = subData.sessions;
      base.savedDocuments = subData.savedDocuments;
    }

    return base;
  };

  const handleExport = async (format: 'sql' | 'json' | 'csv') => {
    if (exportingFormat) return;
    if (format !== 'csv' && !anyCollectionSelected) {
      setExportFeedback({
        type: 'error',
        message: 'Select at least one dataset before exporting.',
      });
      return;
    }
    if (format === 'csv' && vectors.length === 0) {
      setExportFeedback({
        type: 'error',
        message: 'No vector embeddings are loaded yet. Sync vectors in Scheme Catalog first.',
      });
      return;
    }

    setExportingFormat(format);
    setExportFeedback(null);
    const dateStamp = new Date().toISOString().slice(0, 10);

    try {
      if (format === 'csv') {
        const csv = buildPgVectorCsv(vectors);
        triggerFileDownload(
          `kaamsetu-pgvector-vectors-${dateStamp}.csv`,
          csv,
          'text/csv;charset=utf-8'
        );
        setExportFeedback({
          type: 'success',
          message: `Exported ${vectors.length} scheme vector embedding(s) as pgvector CSV.`,
        });
        return;
      }

      const snapshot = await buildSnapshotForExport();

      if (format === 'sql') {
        const sql = buildPostgresPgVectorSql(snapshot, scope);
        triggerFileDownload(
          `kaamsetu-postgres-pgvector-${dateStamp}.sql`,
          sql,
          'application/sql;charset=utf-8'
        );
        setExportFeedback({
          type: 'success',
          message: `Generated PostgreSQL + pgvector SQL dump (${schemes.length} schemes, ${vectors.length} vectors, ${users.length} users, ${ledger.length} ledger rows${
            scope.includeSubcollections
              ? `, ${(snapshot.subscriptions ?? []).length} subscriptions, ${(snapshot.sessions ?? []).length} sessions`
              : ''
          }).`,
        });
      } else {
        const json = buildPortableJsonExport(snapshot, scope);
        triggerFileDownload(
          `kaamsetu-firestore-snapshot-${dateStamp}.json`,
          json,
          'application/json;charset=utf-8'
        );
        setExportFeedback({
          type: 'success',
          message: 'Exported portable JSON snapshot bundle for PostgreSQL / Cloud SQL / ETL scripts.',
        });
      }
    } catch (err) {
      setExportFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to complete database export.',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const toggleScope = (key: keyof ExportScope) => {
    setScope((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Live Exportable Dataset Counts */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-surface-lowest border border-outline-variant rounded-[16px] divide-y sm:divide-y-0 sm:divide-x divide-outline-variant">
        <div className="p-5 flex flex-col gap-1">
          <span className="text-xs text-on-surface-variant">Schemes Catalog</span>
          <span className="font-headline text-[26px] font-bold text-on-surface tabular-nums">
            {schemes.length}
          </span>
          <span className="text-xs text-on-surface-variant">Table: schemes (JSONB checklists)</span>
        </div>
        <div className="p-5 flex flex-col gap-1">
          <span className="text-xs text-on-surface-variant">Vector Embeddings</span>
          <span className="font-headline text-[26px] font-bold text-primary tabular-nums">
            {vectors.length}
          </span>
          <span className="text-xs text-on-surface-variant tabular-nums">
            {vectorInfo.isMixed
              ? 'Mixed dimensions (pgvector)'
              : `pgvector vector(${vectorInfo.dims ?? 256}) + HNSW`}
          </span>
        </div>
        <div className="p-5 flex flex-col gap-1">
          <span className="text-xs text-on-surface-variant">User Profiles</span>
          <span className="font-headline text-[26px] font-bold text-on-surface tabular-nums">
            {users.length}
          </span>
          <span className="text-xs text-on-surface-variant">Table: user_analytics</span>
        </div>
        <div className="p-5 flex flex-col gap-1">
          <span className="text-xs text-on-surface-variant">Billing Ledger</span>
          <span className="font-headline text-[26px] font-bold text-on-surface tabular-nums">
            {ledger.length}
          </span>
          <span className="text-xs text-on-surface-variant">Table: billing_ledger</span>
        </div>
      </section>

      {/* Main Export & Migration Card */}
      <section className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <h2 className="font-headline text-[17px] font-semibold text-on-surface">
              Export Firestore Data for PostgreSQL &amp; pgvector
            </h2>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Download an idempotent <code className="font-mono">pgvector</code> SQL migration script, a portable JSON snapshot, or a CSV vector file ready for PostgreSQL <code className="font-mono">COPY</code> (Cloud SQL, Supabase, Neon, or self-hosted Postgres).
          </p>
        </div>

        {/* Scope Selector */}
        <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-3">
          <div className="text-xs font-semibold text-on-surface">
            Select Datasets to Include
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs text-on-surface">
            {(
              [
                ['includeCatalog', `Schemes Catalog (${schemes.length})`],
                ['includeVectors', `Vector Embeddings (${vectors.length})`],
                ['includeAnalytics', `User Analytics (${users.length})`],
                ['includeLedger', `Billing Ledger (${ledger.length})`],
                ['includeConfig', 'Pricing & Sync Metadata'],
                [
                  'includeSubcollections',
                  'Per-user Subscriptions, Sessions & Vault (fetches on export)',
                ],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="inline-flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scope[key]}
                  onChange={() => toggleScope(key)}
                  className="w-4 h-4 mt-0.5 accent-primary cursor-pointer shrink-0"
                />
                <span className="leading-snug">{label}</span>
              </label>
            ))}
          </div>
        </div>

        {exportFeedback && (
          <div
            role="status"
            className={`rounded-[12px] px-4 py-3 text-xs border ${
              exportFeedback.type === 'success'
                ? 'bg-success-container/60 border-primary/25 text-on-surface'
                : 'bg-warning-container/70 border-outline-variant text-on-warning-container'
            }`}
          >
            {exportFeedback.message}
          </div>
        )}

        {/* Export Format Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => void handleExport('sql')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 cursor-pointer ks-focus"
          >
            {exportingFormat === 'sql' ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Download PostgreSQL + pgvector (.sql)</span>
          </button>

          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => void handleExport('json')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] border border-outline-variant bg-surface-low text-on-surface text-xs font-semibold hover:bg-surface-container disabled:opacity-60 cursor-pointer ks-focus"
          >
            {exportingFormat === 'json' ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileJson className="w-4 h-4 text-primary" aria-hidden="true" />
            )}
            <span>Download JSON Snapshot (.json)</span>
          </button>

          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => void handleExport('csv')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] border border-outline-variant bg-surface-low text-on-surface text-xs font-semibold hover:bg-surface-container disabled:opacity-60 cursor-pointer ks-focus"
          >
            {exportingFormat === 'csv' ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-primary" aria-hidden="true" />
            )}
            <span>Download pgvector Vectors (.csv)</span>
          </button>
        </div>
      </section>

      {/* Migration Commands & Bulk Backup Options */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 flex flex-col gap-3.5">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <h3 className="font-headline text-[15px] font-semibold text-on-surface">
              1. Import into PostgreSQL + pgvector
            </h3>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Works on Cloud SQL for PostgreSQL, Supabase, Neon, or local Docker Postgres with the <code className="font-mono">pgvector</code> extension enabled.
          </p>

          <div className="rounded-[10px] border border-outline-variant bg-surface-low p-3 flex items-center justify-between gap-2">
            <code className="font-mono text-[11px] text-on-surface overflow-x-auto whitespace-nowrap">
              {psqlImportCommand}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyText('psql', psqlImportCommand)}
              aria-label="Copy psql import command"
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] border border-outline-variant bg-surface-lowest text-[11px] font-semibold text-on-surface hover:bg-surface-container cursor-pointer"
            >
              {copiedId === 'psql' ? (
                <Check className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedId === 'psql' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
              <span>Sample pgvector cosine similarity query (Spring Boot / JDBC)</span>
              <button
                type="button"
                onClick={() => void handleCopyText('pgvec_sql', pgvectorQuerySample)}
                className="text-primary font-semibold hover:underline cursor-pointer"
              >
                {copiedId === 'pgvec_sql' ? 'Copied' : 'Copy SQL'}
              </button>
            </div>
            <pre className="rounded-[10px] border border-outline-variant bg-surface-low p-3 font-mono text-[11px] text-on-surface overflow-x-auto leading-relaxed">
              {pgvectorQuerySample}
            </pre>
          </div>
        </div>

        <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 flex flex-col gap-3.5">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <h3 className="font-headline text-[15px] font-semibold text-on-surface">
              2. Full-Scale Cloud Shell Managed Backup (GCS)
            </h3>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            When the database grows past a few thousand citizen records, run Google Cloud&apos;s managed Firestore export to a Cloud Storage bucket, then load into Cloud SQL / Dataflow / BigQuery without browser memory limits.
          </p>

          <label className="flex flex-col gap-1 text-[11px] font-medium text-on-surface">
            <span>Target Cloud Storage Bucket URI</span>
            <input
              type="text"
              value={gcsBucketUri}
              onChange={(e) => setGcsBucketUri(e.target.value)}
              className="px-3 py-2 rounded-[8px] bg-surface-low border border-outline-variant font-mono text-xs text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none"
            />
          </label>

          <div className="rounded-[10px] border border-outline-variant bg-surface-low p-3 flex items-center justify-between gap-2">
            <code className="font-mono text-[11px] text-on-surface overflow-x-auto whitespace-nowrap">
              {gcloudCommand}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyText('gcloud', gcloudCommand)}
              aria-label="Copy gcloud firestore export command"
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] border border-outline-variant bg-surface-lowest text-[11px] font-semibold text-on-surface hover:bg-surface-container cursor-pointer"
            >
              {copiedId === 'gcloud' ? (
                <Check className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedId === 'gcloud' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* DDL Preview */}
      <section className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-headline text-[15px] font-semibold text-on-surface">
              PostgreSQL + pgvector Schema Preview
            </h3>
            <p className="text-xs text-on-surface-variant">
              Auto-generated DDL matching your selected tables and current vector dimensionality.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyText('ddl', previewSqlDdl)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-outline-variant bg-surface-low text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer"
          >
            {copiedId === 'ddl' ? (
              <Check className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copiedId === 'ddl' ? 'Copied DDL' : 'Copy DDL'}</span>
          </button>
        </div>

        <pre className="rounded-[12px] border border-outline-variant bg-surface-low p-4 font-mono text-[11px] text-on-surface overflow-x-auto max-h-72 leading-relaxed">
          {previewSqlDdl}
        </pre>
      </section>
    </div>
  );
}
