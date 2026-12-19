import { useMemo, useState } from 'react';
import { Search, Mic, ExternalLink, ArrowLeft } from 'lucide-react';
import { INDIAN_STATES, formatStr, getPageStrings } from '../data/languages';
import { searchSchemesByVector, type SchemeVectorRecord } from '../utils/schemeVectorDb';
import type { AppView, GovLevel, SchemeDefinition, SchemeSector } from '../types';

interface SchemeDirectoryViewProps {
  language: string;
  schemes: SchemeDefinition[];
  vectorMap: Map<string, SchemeVectorRecord>;
  initialQuery: string;
  onNavigate: (view: AppView) => void;
  onSelectSchemeAndPrepare: (schemeId: string, destination?: AppView) => void;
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
          <button
            type="button"
            onClick={resetFilters}
            className="mt-1 px-4 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
          >
            {p.dirShowAllBtn}
          </button>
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
