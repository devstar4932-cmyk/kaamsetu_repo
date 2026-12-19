import { useMemo, useState } from 'react';
import {
  Search,
  Mic,
  ExternalLink,
  ArrowLeft,
  Database,
  RefreshCw,
  Sparkles,
  Clock,
  Loader2,
} from 'lucide-react';
import { INDIAN_STATES, formatStr, getPageStrings } from '../data/languages';
import type { SyncMetaRecord } from '../utils/schemeCatalogStore';
import { searchSchemesByVector, type SchemeVectorRecord } from '../utils/schemeVectorDb';
import type { AppView, GovLevel, GroundedSource, SchemeDefinition, SchemeSector } from '../types';

interface SchemeDirectoryViewProps {
  language: string;
  schemes: SchemeDefinition[];
  vectorMap: Map<string, SchemeVectorRecord>;
  syncMeta: SyncMetaRecord | null;
  isSignedIn: boolean;
  initialQuery: string;
  onNavigate: (view: AppView) => void;
  onSelectSchemeAndPrepare: (schemeId: string, destination?: AppView) => void;
  onSignIn: () => void;
  onRunNightlySync: () => Promise<{
    addedSchemes: SchemeDefinition[];
    sources: GroundedSource[];
    promptSlugsSent: number;
  }>;
  onDiscoverNewScheme: (
    query: string,
    stateName?: string
  ) => Promise<{ scheme: SchemeDefinition; sources: GroundedSource[] }>;
}

const SECTORS: SchemeSector[] = [
  'All',
  'Agriculture',
  'Health',
  'Welfare',
  'Housing',
  'Education',
  'Employment',
];

export function SchemeDirectoryView({
  language,
  schemes,
  vectorMap,
  syncMeta,
  isSignedIn,
  initialQuery,
  onNavigate,
  onSelectSchemeAndPrepare,
  onSignIn,
  onRunNightlySync,
  onDiscoverNewScheme,
}: SchemeDirectoryViewProps) {
  const p = getPageStrings(language);
  const sectorLabel: Record<SchemeSector, string> = {
    All: p.allSectors,
    Agriculture: p.sectorAgriculture,
    Health: p.sectorHealth,
    Welfare: p.sectorWelfare,
    Housing: p.sectorHousing,
    Education: p.sectorEducation,
    Employment: p.sectorEmployment,
  };
  const [query, setQuery] = useState(initialQuery);
  const [govLevel, setGovLevel] = useState<GovLevel>('all');
  const [selectedState, setSelectedState] = useState('all');
  const [selectedSector, setSelectedSector] = useState<SchemeSector>('All');

  const [discoverInput, setDiscoverInput] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [runningDeltaSync, setRunningDeltaSync] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    sources?: GroundedSource[];
    schemeId?: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const basePool = schemes.filter((s) => {
      if (govLevel !== 'all' && s.level !== govLevel) return false;
      if (selectedState !== 'all') {
        if (s.level === 'state' && s.stateCode !== selectedState) return false;
      }
      if (selectedSector !== 'All' && s.sector !== selectedSector) return false;
      return true;
    });

    if (!q) return basePool;

    // Combine exact lexical match + zero-token semantic Vector DB ranking
    const lexicalHits = basePool.filter((s) => {
      const hay = `${s.name} ${s.shortName} ${s.stateLabel} ${s.sector} ${s.summary} ${s.portalLabel} ${s.benefitLine}`.toLowerCase();
      return hay.includes(q);
    });
    const vectorHits = searchSchemesByVector(q, basePool, vectorMap, 24).map((h) => h.scheme);
    const seen = new Set<string>();
    const combined: SchemeDefinition[] = [];
    for (const s of [...lexicalHits, ...vectorHits]) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        combined.push(s);
      }
    }
    return combined;
  }, [schemes, vectorMap, query, govLevel, selectedState, selectedSector]);

  const resetFilters = () => {
    setQuery('');
    setGovLevel('all');
    setSelectedState('all');
    setSelectedSector('All');
  };

  const handleRunNightlySync = async () => {
    setRunningDeltaSync(true);
    setSyncFeedback(null);
    try {
      const res = await onRunNightlySync();
      setSyncFeedback({
        type: 'success',
        message:
          res.addedSchemes.length > 0
            ? `Midnight Gemini delta sync added ${res.addedSchemes.length} new scheme(s) to Firestore DB (${res.addedSchemes.map((s) => s.shortName).join(', ')}). Sent only ${res.promptSlugsSent} compact IDs to minimize tokens.`
            : `Checked official sources using compact ID-only delta prompt (${res.promptSlugsSent} slugs). No duplicate schemes added.`,
        sources: res.sources,
        schemeId: res.addedSchemes[0]?.id,
      });
    } catch (err) {
      setSyncFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to run delta sync.',
      });
    } finally {
      setRunningDeltaSync(false);
    }
  };

  const handleDiscoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = discoverInput.trim();
    if (cleaned.length < 3 || discovering) return;
    setDiscovering(true);
    setSyncFeedback(null);
    try {
      const selectedStateLabel =
        selectedState !== 'all'
          ? INDIAN_STATES.find((st) => st.code === selectedState)?.name
          : undefined;
      const res = await onDiscoverNewScheme(cleaned, selectedStateLabel);
      setDiscoverInput('');
      setSyncFeedback({
        type: 'success',
        message: `Discovered "${res.scheme.name}" via official sources and stored it in Cloud Firestore DB.`,
        sources: res.sources,
        schemeId: res.scheme.id,
      });
    } catch (err) {
      setSyncFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not discover scheme right now.',
      });
    } finally {
      setDiscovering(false);
    }
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
      {/* Header & Search */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5 max-w-2xl">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline w-fit cursor-pointer mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{p.backToHome}</span>
          </button>
          <h1 className="font-headline text-[26px] sm:text-[28px] leading-[1.22] font-semibold text-on-surface">
            {p.dirTitle}
          </h1>
          <p className="text-[15px] text-on-surface-variant leading-relaxed">
            {p.dirSub}
          </p>
        </div>

        <div className="relative flex items-center w-full md:w-80 shrink-0">
          <Search
            className="w-4 h-4 absolute left-3 text-on-surface-variant pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={p.dirSearchPlaceholder}
            placeholder={p.dirSearchPlaceholder}
            className="w-full pl-9 pr-11 py-2.5 rounded-[12px] bg-surface-lowest border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onNavigate('voice')}
            aria-label="Speak scheme name"
            title="Search by voice"
            className="absolute right-1.5 w-8 h-8 rounded-[8px] bg-primary/10 text-primary flex items-center justify-center hover:bg-primary/15 cursor-pointer ks-focus"
          >
            <Mic className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Cloud Firestore DB & Scheduled Midnight Gemini Sync Panel */}
      <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Database className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-on-surface">
                  {p.dirDbHeading}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-semibold tabular-nums">
                  {formatStr(p.dirDbCountTpl, { count: schemes.length })}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-on-surface-variant">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>{p.dirScheduledTpl}{syncMeta?.updatedAtLabel ? ` · ${syncMeta.updatedAtLabel}` : ''}</span>
                </span>
              </div>
              <p className="text-xs text-on-surface-variant">
                {p.dirDbDesc}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSignedIn ? (
              <button
                type="button"
                onClick={() => void handleRunNightlySync()}
                disabled={runningDeltaSync}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-surface-low border border-outline-variant text-xs font-semibold text-primary hover:bg-surface-container disabled:opacity-60 cursor-pointer ks-focus whitespace-nowrap"
              >
                {runningDeltaSync ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{runningDeltaSync ? p.dirSyncing : p.dirRunSyncNow}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-surface-low border border-outline-variant text-xs font-semibold text-primary hover:bg-surface-container cursor-pointer ks-focus whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{p.dirSignInToSync}</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleDiscoverSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={discoverInput}
            onChange={(e) => setDiscoverInput(e.target.value)}
            aria-label={p.dirDiscoverPlaceholder}
            placeholder={p.dirDiscoverPlaceholder}
            className="flex-1 px-3.5 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant focus:bg-surface-lowest focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={discovering || discoverInput.trim().length < 3 || !isSignedIn}
            title={!isSignedIn ? p.dirSignInToSync : undefined}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-50 transition-colors cursor-pointer ks-focus whitespace-nowrap shrink-0"
          >
            {discovering ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{discovering ? p.dirDiscovering : p.dirDiscoverBtn}</span>
          </button>
        </form>

        {syncFeedback && (
          <div
            className={`rounded-[12px] px-3.5 py-2.5 text-xs flex flex-col gap-1.5 border ${
              syncFeedback.type === 'success'
                ? 'bg-success-container/60 border-primary/25 text-on-surface'
                : 'bg-warning-container/60 border-outline-variant text-on-warning-container'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{syncFeedback.message}</span>
              {syncFeedback.schemeId && (
                <button
                  type="button"
                  onClick={() => onSelectSchemeAndPrepare(syncFeedback.schemeId!, 'intake')}
                  className="font-semibold text-primary hover:underline cursor-pointer shrink-0"
                >
                  Prepare this scheme →
                </button>
              )}
            </div>
            {syncFeedback.sources && syncFeedback.sources.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="text-[11px] text-on-surface-variant">Official sources:</span>
                {syncFeedback.sources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-primary hover:underline"
                  >
                    <span>{src.title || src.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Filter Bar */}
      <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Government level"
            className="inline-flex items-center bg-surface-low rounded-full p-0.5 border border-outline-variant"
          >
            {(
              [
                ['all', p.allSchemes],
                ['central', p.centralGovt],
                ['state', p.stateGovt],
              ] as Array<[GovLevel, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setGovLevel(val)}
                className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  govLevel === val
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={selectedState}
            onChange={(e) => setSelectedState(e.target.value)}
            aria-label="Select State or UT"
            className="pl-3 pr-8 py-1.5 rounded-[10px] bg-surface-low border border-outline-variant text-xs font-semibold text-on-surface focus:border-primary focus:outline-none cursor-pointer"
          >
            {INDIAN_STATES.map((st) => (
              <option key={st.code} value={st.code}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SECTORS.map((sector) => (
            <button
              key={sector}
              type="button"
              onClick={() => setSelectedSector(sector)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedSector === sector
                  ? 'bg-primary/12 text-primary'
                  : 'bg-surface-low text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              {sectorLabel[sector]}
            </button>
          ))}
        </div>
      </section>

      {/* Result count line */}
      <div className="flex items-center justify-between text-xs text-on-surface-variant">
        <span className="tabular-nums">
          {formatStr(p.dirShowingTpl, { shown: filtered.length, total: schemes.length })}
        </span>
        {(query || govLevel !== 'all' || selectedState !== 'all' || selectedSector !== 'All') && (
          <button
            type="button"
            onClick={resetFilters}
            className="font-semibold text-primary hover:underline cursor-pointer"
          >
            {p.dirResetFilters}
          </button>
        )}
      </div>

      {/* Scheme Grid */}
      {filtered.length === 0 ? (
        <div className="bg-surface-lowest border border-outline-variant rounded-[20px] p-10 text-center flex flex-col items-center gap-3">
          <p className="font-headline text-lg font-semibold text-on-surface">
            {p.dirEmptyTitle}
          </p>
          <p className="text-sm text-on-surface-variant max-w-md">
            {formatStr(p.dirEmptySubTpl, { query: query || '...' })}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
            >
              {p.dirShowAllBtn}
            </button>
            {query.trim().length >= 3 && (
              <button
                type="button"
                onClick={() => {
                  setDiscoverInput(query.trim());
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-4 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-primary text-xs font-semibold hover:bg-surface-container cursor-pointer"
              >
                {p.dirDiscoverBtn}: &ldquo;{query.trim()}&rdquo;
              </button>
            )}
          </div>
        </div>
      ) : (
        <section
          aria-label="Scheme results"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch"
        >
          {filtered.map((scheme) => (
            <article
              key={scheme.id}
              className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 flex flex-col justify-between gap-4 h-full hover:border-outline transition-colors"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      scheme.level === 'central' ? 'text-primary' : 'text-secondary'
                    }`}
                  >
                    {scheme.stateLabel} · {sectorLabel[scheme.sector] || scheme.sector}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 bg-success-container text-on-success-container">
                    {p.dirDbBadge}
                  </span>
                </div>
                <h2 className="text-[17px] font-semibold text-on-surface leading-snug">
                  {scheme.name}
                </h2>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  {scheme.summary}
                </p>
                <p className="text-xs font-medium text-on-surface pt-1">
                  {scheme.benefitLine}
                </p>
              </div>

              <footer className="flex items-center justify-between gap-2 pt-3 border-t border-outline-variant">
                <a
                  href={scheme.portalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary text-xs font-semibold hover:underline min-w-0 truncate"
                >
                  <span className="truncate">{scheme.portalLabel}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => onSelectSchemeAndPrepare(scheme.id, 'intake')}
                  className="px-3.5 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer ks-focus"
                >
                  {p.prepareNowBtn}
                </button>
              </footer>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
