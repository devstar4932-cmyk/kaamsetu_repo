import { useState } from 'react';
import { Search, Mic, Upload, Compass, Shield, ExternalLink, X, ArrowRight } from 'lucide-react';
import { getStrings } from '../data/languages';
import type { AppView, ChecklistEvaluatedItem, SchemeDefinition, UploadedDocumentState } from '../types';
import heroBannerImg from '../assets/images/kaamsetu_kaggle_card_1797678185376.jpg';
import voiceShowcaseImg from '../assets/images/kaamsetu_gallery_voice_clean_1797678787595.jpg';
import docShowcaseImg from '../assets/images/kaamsetu_gallery_doc_clean_1797678787560.jpg';
import architectureImg from '../assets/images/kaamsetu_gallery_architecture_1797678757905.jpg';

interface HomeHubViewProps {
  language: string;
  schemes: SchemeDefinition[];
  activeScheme: SchemeDefinition;
  evaluatedChecklist: ChecklistEvaluatedItem[];
  uploadedDoc: UploadedDocumentState | null;
  onNavigate: (view: AppView) => void;
  onSelectSchemeAndPrepare: (schemeId: string, destination?: AppView) => void;
  onSearchToDirectory: (query: string) => void;
  onClearSession: () => void;
}

export function HomeHubView({
  language,
  schemes,
  activeScheme,
  evaluatedChecklist,
  uploadedDoc,
  onNavigate,
  onSelectSchemeAndPrepare,
  onSearchToDirectory,
  onClearSession,
}: HomeHubViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [previewImage, setPreviewImage] = useState<{ src: string; title: string } | null>(null);
  const t = getStrings(language);

  const featuredIds = ['pm_kisan', 'ladki_bahin', 'pm_jay', 'gruha_lakshmi'];
  const featuredSchemes = schemes.filter((s) => featuredIds.includes(s.id));
  const readyCount = evaluatedChecklist.filter((i) => i.status === 'ready').length;
  const needsCheckCount = evaluatedChecklist.filter((i) => i.status === 'needs_confirmation').length;
  const missingCount = evaluatedChecklist.filter((i) => i.status === 'missing').length;

  const filteredFeatured = searchQuery.trim()
    ? schemes.filter((s) =>
        `${s.name} ${s.shortName} ${s.stateLabel} ${s.sector} ${s.summary}`
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase())
      ).slice(0, 4)
    : featuredSchemes;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchToDirectory(searchQuery.trim());
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column (8 cols) */}
      <div className="lg:col-span-8 flex flex-col gap-6">
        {/* Hero & Search */}
        <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
          <div className="overflow-hidden rounded-[14px] border border-outline-variant bg-surface-low">
            <img
              src={heroBannerImg}
              alt="KaamSetu — Multilingual Civic AI Paperwork Guide"
              className="w-full aspect-[2/1] object-cover object-center"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <h1 className="font-headline text-[26px] sm:text-[28px] leading-[1.22] tracking-[-0.25px] font-semibold text-on-surface text-balance">
              {t.heroTitle}
            </h1>
            <p className="text-[15px] sm:text-base text-on-surface-variant leading-relaxed max-w-prose">
              {t.heroSubtitle}
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="relative flex items-center">
            <Search
              className="w-5 h-5 absolute left-3.5 text-on-surface-variant pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search Central and State schemes"
              placeholder={t.searchPlaceholder}
              className="w-full pl-11 pr-12 py-3 rounded-[12px] bg-surface-low border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:bg-surface-lowest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors"
            />
            <button
              type="button"
              onClick={() => onNavigate('voice')}
              aria-label="Search by voice"
              title="Speak scheme name"
              className="absolute right-2 w-9 h-9 rounded-[10px] bg-primary/10 text-primary flex items-center justify-center hover:bg-primary/15 transition-colors cursor-pointer ks-focus"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          {/* 3 Entry Paths */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('voice')}
              className="text-left p-4 rounded-[16px] bg-primary/10 border border-primary flex flex-col gap-1.5 hover:bg-primary/15 transition-colors cursor-pointer ks-focus"
            >
              <Mic className="w-5 h-5 text-primary" aria-hidden="true" />
              <span className="text-[15px] font-semibold text-on-surface leading-snug">
                {t.entryVoiceTitle}
              </span>
              <span className="text-xs font-medium text-on-surface-variant">
                {t.entryVoiceSub}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('document')}
              className="text-left p-4 rounded-[16px] bg-surface-low border border-outline-variant flex flex-col gap-1.5 hover:bg-surface-container transition-colors cursor-pointer ks-focus"
            >
              <Upload className="w-5 h-5 text-primary" aria-hidden="true" />
              <span className="text-[15px] font-semibold text-on-surface leading-snug">
                {t.entryUploadTitle}
              </span>
              <span className="text-xs font-medium text-on-surface-variant">
                {t.entryUploadSub}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSearchToDirectory(searchQuery.trim())}
              className="text-left p-4 rounded-[16px] bg-surface-low border border-outline-variant flex flex-col gap-1.5 hover:bg-surface-container transition-colors cursor-pointer ks-focus"
            >
              <Compass className="w-5 h-5 text-primary" aria-hidden="true" />
              <span className="text-[15px] font-semibold text-on-surface leading-snug">
                {t.entryBrowseTitle}
              </span>
              <span className="text-xs font-medium text-on-surface-variant">
                {t.entryBrowseSub}
              </span>
            </button>
          </div>
        </section>

        {/* Featured Schemes */}
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-headline text-[21px] font-semibold text-on-surface">
              {searchQuery.trim() ? 'Matching schemes' : t.featuredHeading}
            </h2>
            <button
              type="button"
              onClick={() => onSearchToDirectory(searchQuery.trim())}
              className="text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer ks-focus rounded"
            >
              {t.exploreDirectory}
            </button>
          </div>

          {filteredFeatured.length === 0 ? (
            <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-6 text-center flex flex-col items-center gap-2">
              <p className="text-sm font-medium text-on-surface">
                No scheme matches &ldquo;{searchQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              {filteredFeatured.map((scheme) => (
                <article
                  key={scheme.id}
                  className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col justify-between gap-3 hover:border-outline transition-colors"
                >
                  <div className="flex flex-col gap-1">
                    <span
                      className={`text-xs font-semibold ${
                        scheme.level === 'central' ? 'text-primary' : 'text-secondary'
                      }`}
                    >
                      {scheme.stateLabel} · {scheme.sector}
                    </span>
                    <h3 className="text-[16px] font-semibold text-on-surface leading-snug">
                      {scheme.name}
                    </h3>
                    <p className="text-sm text-on-surface-variant leading-relaxed">
                      {scheme.summary}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-outline-variant">
                    <a
                      href={scheme.portalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-on-surface-variant hover:text-primary hover:underline truncate"
                    >
                      <span className="truncate">{scheme.portalLabel}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onSelectSchemeAndPrepare(scheme.id, 'intake')}
                      className="px-3.5 py-1.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer ks-focus"
                    >
                      Prepare
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Visual Walkthrough & Architecture */}
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-headline text-[21px] font-semibold text-on-surface">
              How KaamSetu prepares your paperwork
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="bg-surface-lowest border border-outline-variant rounded-[16px] overflow-hidden flex flex-col justify-between hover:border-outline transition-colors">
              <button
                type="button"
                onClick={() => setPreviewImage({ src: voiceShowcaseImg, title: 'Live Multilingual Voice Assistant' })}
                className="block w-full overflow-hidden border-b border-outline-variant bg-surface-low cursor-pointer ks-focus"
                aria-label="Preview Live Multilingual Voice Assistant visual"
              >
                <img
                  src={voiceShowcaseImg}
                  alt="KaamSetu Live Voice Assistant in 22 Indian languages"
                  loading="lazy"
                  className="w-full aspect-video object-cover hover:scale-[1.02] transition-transform duration-300"
                />
              </button>
              <div className="p-3.5 flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-on-surface">22-Language Live Voice</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Speak naturally in your preferred Indian language and hear clear paperwork steps read aloud.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('voice')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline self-start cursor-pointer ks-focus rounded"
                >
                  <span>Try Voice Assistant</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>

            <article className="bg-surface-lowest border border-outline-variant rounded-[16px] overflow-hidden flex flex-col justify-between hover:border-outline transition-colors">
              <button
                type="button"
                onClick={() => setPreviewImage({ src: docShowcaseImg, title: 'Zero-PII Document Confirmation' })}
                className="block w-full overflow-hidden border-b border-outline-variant bg-surface-low cursor-pointer ks-focus"
                aria-label="Preview Zero-PII Document Confirmation visual"
              >
                <img
                  src={docShowcaseImg}
                  alt="KaamSetu Document Confirmation with automatic PII redaction"
                  loading="lazy"
                  className="w-full aspect-video object-cover hover:scale-[1.02] transition-transform duration-300"
                />
              </button>
              <div className="p-3.5 flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-on-surface">Zero-PII Document Scan</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Review only non-sensitive fields while Aadhaar, bank numbers, and files are automatically redacted and purged.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('document')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline self-start cursor-pointer ks-focus rounded"
                >
                  <span>Inspect a Document</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>

            <article className="bg-surface-lowest border border-outline-variant rounded-[16px] overflow-hidden flex flex-col justify-between hover:border-outline transition-colors">
              <button
                type="button"
                onClick={() => setPreviewImage({ src: architectureImg, title: 'KaamSetu End-to-End Architecture' })}
                className="block w-full overflow-hidden border-b border-outline-variant bg-surface-low cursor-pointer ks-focus"
                aria-label="Inspect KaamSetu End-to-End Architecture diagram"
              >
                <img
                  src={architectureImg}
                  alt="KaamSetu End-to-End Architecture across React 19, Spring Boot, Gemini Live, Firestore, and Cloud Run"
                  loading="lazy"
                  className="w-full aspect-video object-cover hover:scale-[1.02] transition-transform duration-300"
                />
              </button>
              <div className="p-3.5 flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-on-surface">Privacy-First Architecture</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Backend-served 43-scheme catalog, Gemini Live &amp; Search grounding, Firestore sync, and transient Cloud Storage.
                </p>
                <button
                  type="button"
                  onClick={() => setPreviewImage({ src: architectureImg, title: 'KaamSetu End-to-End Architecture' })}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline self-start cursor-pointer ks-focus rounded"
                >
                  <span>View Full Diagram</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          </div>
        </section>
      </div>

      {/* Right Sidebar (4 cols) */}
      <aside className="lg:col-span-4 flex flex-col gap-4">
        <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-[18px] font-semibold text-on-surface">
              {t.activeSession}
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container text-xs font-semibold tabular-nums whitespace-nowrap shrink-0">
              {readyCount} of {evaluatedChecklist.length} ready
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[15px] font-semibold text-on-surface">
              {activeScheme.name}
            </span>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              {uploadedDoc?.confirmed
                ? `${uploadedDoc.fileName} confirmed. `
                : 'No document uploaded yet. '}
              {needsCheckCount > 0 && `${needsCheckCount} item${needsCheckCount > 1 ? 's' : ''} need confirmation`}
              {needsCheckCount > 0 && missingCount > 0 ? ' and ' : ''}
              {missingCount > 0 ? `${missingCount} missing.` : needsCheckCount > 0 ? '.' : 'All items checked.'}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="w-full px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer ks-focus"
            >
              {t.openReport}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="w-full px-4 py-2.5 rounded-[10px] bg-surface-low text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-container transition-colors cursor-pointer ks-focus"
            >
              Open preparation workspace
            </button>
            <button
              type="button"
              onClick={onClearSession}
              className="w-full px-4 py-2 rounded-[10px] bg-surface-lowest text-on-surface-variant border border-outline-variant text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer ks-focus"
            >
              {t.clearSession}
            </button>
          </div>
        </section>

        <section className="bg-surface-low border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-3">
          <div className="flex items-center gap-2 text-primary">
            <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-on-surface">
              {t.privacyHeading}
            </h2>
          </div>
          <ul className="flex flex-col gap-2 text-sm text-on-surface-variant leading-relaxed">
            <li>Zero permanent storage of uploaded files</li>
            <li>Official .gov.in source links with verification dates</li>
            <li>Preparation aid only — never guarantees approval</li>
          </ul>
        </section>
      </aside>

      {/* Lightbox Modal for Visual Previews */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewImage.title}
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-50 bg-on-surface/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-surface-lowest border border-outline-variant rounded-[20px] max-w-4xl w-full overflow-hidden shadow-xl flex flex-col"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant">
              <span className="text-sm font-semibold text-on-surface">{previewImage.title}</span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Close preview"
                className="w-8 h-8 rounded-[10px] hover:bg-surface-low flex items-center justify-center text-on-surface-variant cursor-pointer ks-focus"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-surface-low p-3">
              <img
                src={previewImage.src}
                alt={previewImage.title}
                className="w-full h-auto max-h-[75vh] object-contain rounded-[12px]"
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
