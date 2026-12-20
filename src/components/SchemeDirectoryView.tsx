import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Mic,
  ExternalLink,
  ArrowLeft,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { INDIAN_STATES, formatStr, getPageStrings } from '../data/languages';
import { searchSchemesByVector, type SchemeVectorRecord } from '../utils/schemeVectorDb';
import type { AppView, GovLevel, GroundedSource, SchemeDefinition, SchemeSector } from '../types';

interface SchemeDirectoryViewProps {
  language: string;
  schemes: SchemeDefinition[];
  vectorMap: Map<string, SchemeVectorRecord>;
  initialQuery: string;
  onNavigate: (view: AppView) => void;
  onSelectSchemeAndPrepare: (schemeId: string, destination?: AppView) => void;
  onDiscoverMissingScheme: (
    query: string,
    stateName?: string
  ) => Promise<{
    scheme: SchemeDefinition;
    sources: GroundedSource[];
    syncedToDb: boolean;
  }>;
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
  initialQuery,
  onNavigate,
  onSelectSchemeAndPrepare,
  onDiscoverMissingScheme,
}: SchemeDirectoryViewProps) {
  const isHi = language === 'hi';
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

  // Live AI missing-scheme search & DB sync state
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoveredResult, setDiscoveredResult] = useState<{
    scheme: SchemeDefinition;
    sources: GroundedSource[];
    syncedToDb: boolean;
  } | null>(null);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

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
    setDiscoverError(null);
  };

  const handleLiveAiSearch = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 3 || discovering) return;
    setDiscovering(true);
    setDiscoverError(null);
    setDiscoveredResult(null);
    try {
      const stateOpt =
        selectedState !== 'all'
          ? INDIAN_STATES.find((st) => st.code === selectedState)?.name
          : undefined;
      const result = await onDiscoverMissingScheme(trimmed, stateOpt);
      setDiscoveredResult(result);
      // Clear restrictive filters so the newly synced scheme is immediately visible
      setGovLevel('all');
      setSelectedSector('All');
    } catch (err) {
      setDiscoverError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'लाइव AI खोज अभी उपलब्ध नहीं है। कृपया दोबारा कोशिश करें।'
            : 'Unable to run live AI scheme search right now. Please try again.'
      );
    } finally {
      setDiscovering(false);
    }
  };

  const canTriggerLiveSearch = query.trim().length >= 3;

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

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (filtered.length === 0 && canTriggerLiveSearch) {
              void handleLiveAiSearch();
            }
          }}
          className="relative flex items-center w-full md:w-96 shrink-0"
        >
          <Search
            className="w-4 h-4 absolute left-3 text-on-surface-variant pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setDiscoverError(null);
            }}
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
        </form>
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
                {st.code === 'all' && isHi ? 'सभी 28 राज्य और 8 केंद्र शासित प्रदेश' : st.name}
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

      {/* Live AI Discovered Scheme Banner */}
      {discoveredResult && (
        <section className="bg-success-container/55 border border-primary/25 rounded-[16px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-1 min-w-0">
              <p className="text-sm font-semibold text-on-surface">
                {isHi
                  ? `"${discoveredResult.scheme.name}" आधिकारिक पोर्टल से मिल गई और सूची में जुड़ गई!`
                  : `Found "${discoveredResult.scheme.name}" from official portals and added to catalog!`}
              </p>
              <p className="text-xs text-on-surface-variant">
                {discoveredResult.syncedToDb
                  ? isHi
                    ? 'क्लाउड डेटाबेस में भी सिंक हो गई।'
                    : 'Synced to Cloud Firestore DB for all citizens.'
                  : isHi
                    ? 'अभी तैयारी के लिए उपलब्ध है (स्थायी सिंक के लिए साइन इन करें)।'
                    : 'Ready to prepare now (sign in to permanently sync new schemes to Firestore).'}
              </p>
              {discoveredResult.sources.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {discoveredResult.sources.slice(0, 3).map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline"
                    >
                      <span>
                        {src.title || src.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                      </span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectSchemeAndPrepare(discoveredResult.scheme.id, 'intake')}
            className="px-4 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer ks-focus"
          >
            {p.prepareNowBtn}
          </button>
        </section>
      )}

      {discoverError && (
        <div className="bg-warning-container/60 border border-outline-variant rounded-[14px] px-4 py-3 text-xs text-on-warning-container flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{discoverError}</span>
        </div>
      )}

      {/* Result count line + Optional Live AI Search prompt */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-on-surface-variant">
        <span className="tabular-nums">
          {formatStr(p.dirShowingTpl, { shown: filtered.length, total: schemes.length })}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {canTriggerLiveSearch && filtered.length > 0 && (
            <button
              type="button"
              onClick={() => void handleLiveAiSearch()}
              disabled={discovering}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-primary/10 text-primary font-semibold hover:bg-primary/15 disabled:opacity-60 transition-colors cursor-pointer ks-focus"
            >
              {discovering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {discovering
                  ? isHi
                    ? 'सरकारी पोर्टल खोजे जा रहे हैं...'
                    : 'Searching official portals...'
                  : isHi
                    ? `"${query.trim()}" नहीं मिली? लाइव AI से खोजें और जोड़ें`
                    : `Missing "${query.trim()}"? Search live with AI & add`}
              </span>
            </button>
          )}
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
      </div>

      {/* Scheme Grid */}
      {filtered.length === 0 ? (
        <div className="bg-surface-lowest border border-outline-variant rounded-[20px] p-8 sm:p-10 text-center flex flex-col items-center gap-3">
          <p className="font-headline text-lg font-semibold text-on-surface">
            {p.dirEmptyTitle}
          </p>
          <p className="text-sm text-on-surface-variant max-w-lg">
            {formatStr(p.dirEmptySubTpl, { query: query || '...' })}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
            {canTriggerLiveSearch && (
              <button
                type="button"
                onClick={() => void handleLiveAiSearch()}
                disabled={discovering}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 transition-colors cursor-pointer ks-focus"
              >
                {discovering ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {discovering
                    ? isHi
                      ? 'सरकारी पोर्टल पर लाइव खोज जारी है...'
                      : 'Searching official .gov.in portals...'
                    : isHi
                      ? `"${query.trim()}" को लाइव AI से खोजें और जोड़ें`
                      : `Search "${query.trim()}" live with AI & add to catalog`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2.5 rounded-[10px] border border-outline-variant bg-surface-low text-on-surface text-xs font-semibold hover:bg-surface-container cursor-pointer"
            >
              {p.dirShowAllBtn}
            </button>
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
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      scheme.level === 'central' ? 'text-primary' : 'text-secondary'
                    }`}
                  >
                    {scheme.stateLabel} · {sectorLabel[scheme.sector] || scheme.sector}
                  </span>
                  <span className="text-[11px] font-medium text-on-surface-variant whitespace-nowrap shrink-0">
                    {scheme.verifiedDate}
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
                {/^https?:\/\//i.test(scheme.portalUrl) ? (
                  <a
                    href={scheme.portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary text-xs font-semibold hover:underline min-w-0 truncate"
                  >
                    <span className="truncate">{scheme.portalLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-on-surface-variant text-xs font-medium truncate">
                    {scheme.portalLabel}
                  </span>
                )}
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
