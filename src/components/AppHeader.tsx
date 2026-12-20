import { Landmark, Languages, ArrowLeft, RotateCcw, Menu, X, LogIn, UserCircle } from 'lucide-react';
import { useState } from 'react';
import { INDIAN_LANGUAGES, getPageStrings, getStrings } from '../data/languages';
import { getPricingStrings } from '../data/pricingTranslations';
import type { AppView } from '../types';
import { ProgressRail } from './ProgressRail';

interface AppHeaderProps {
  currentView: AppView;
  language: string;
  activeSchemeShort: string;
  planLabel?: string;
  authUser: { displayName?: string | null; email?: string | null } | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onLanguageChange: (lang: string) => void;
  onNavigate: (view: AppView) => void;
  onStartNewCheck: () => void;
}

export function AppHeader({
  currentView,
  language,
  activeSchemeShort,
  planLabel,
  authUser,
  onSignIn,
  onSignOut,
  onLanguageChange,
  onNavigate,
  onStartNewCheck,
}: AppHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const t = getStrings(language);
  const p = getPageStrings(language);
  const pr = getPricingStrings(language);

  const isFlowView =
    currentView === 'intake' ||
    currentView === 'document' ||
    currentView === 'report' ||
    currentView === 'workspace';

  const navItems: Array<{ label: string; view: AppView }> = [
    { label: t.navHome, view: 'home' },
    { label: t.navDirectory, view: 'directory' },
    { label: t.navVoice, view: 'voice' },
    { label: t.navReport, view: 'report' },
    { label: planLabel || pr.navPlans, view: 'pricing' },
    { label: 'Profile', view: 'profile' },
  ];

  const flowSubtitle: Record<string, string> = {
    intake: `${activeSchemeShort} · ${p.stepByStepIntake}`,
    document: `${activeSchemeShort} · ${p.ocrReviewSub}`,
    report: `${activeSchemeShort} · ${p.verifiedLabel}`,
    workspace: t.tagline,
  };

  const flowTitle: Record<string, string> = {
    intake: p.guidedFlowTitle,
    document: t.docHeaderTitle,
    report: t.reportTitle,
    workspace: 'KaamSetu',
  };

  const stepForView: 1 | 2 | 3 | 4 =
    currentView === 'intake'
      ? 2
      : currentView === 'document'
      ? 3
      : currentView === 'report'
      ? 4
      : 3;

  return (
    <header className="sticky top-0 z-30 bg-surface-lowest border-b border-outline-variant no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        {/* Left: Brand or Contextual Back */}
        <div className="flex items-center gap-2.5 min-w-0">
          {isFlowView && currentView !== 'workspace' ? (
            <button
              type="button"
              onClick={() => onNavigate('home')}
              aria-label={p.backToHome}
              className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] bg-surface-lowest border border-outline-variant text-on-surface hover:bg-surface-low transition-colors shrink-0 cursor-pointer ks-focus"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="w-9 h-9 rounded-[10px] bg-primary text-on-primary flex items-center justify-center shrink-0 cursor-pointer ks-focus"
              aria-label="KaamSetu home"
            >
              <Landmark className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex flex-col text-left min-w-0 cursor-pointer focus-visible:outline-none ks-focus rounded"
          >
            <span className="font-headline text-[17px] font-semibold text-on-surface leading-tight truncate">
              {isFlowView ? flowTitle[currentView] : 'KaamSetu'}
            </span>
            <span className="text-[11px] font-medium text-on-surface-variant leading-tight truncate">
              {isFlowView ? flowSubtitle[currentView] : t.tagline}
            </span>
          </button>
        </div>

        {/* Center: Primary Nav (Hub/Directory/Voice) OR 4-step Progress Rail (Flow Views) */}
        {isFlowView ? (
          <ProgressRail currentStep={stepForView} language={language} onNavigate={onNavigate} />
        ) : (
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const active = currentView === item.view;
              return (
                <button
                  key={item.view}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.view)}
                  className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ks-focus ${
                    active
                      ? 'bg-primary/10 text-primary'
                      : 'text-on-surface-variant hover:bg-surface-low hover:text-on-surface'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right: Language Selector + Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 bg-surface-low border border-outline-variant rounded-full pl-2.5 pr-1.5 py-0.5">
            <Languages className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <select
              id="language-select"
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              aria-label="Select Indian language"
              className="bg-transparent border-0 py-1 pr-1 text-xs font-semibold text-on-surface focus:outline-none cursor-pointer max-w-[110px] sm:max-w-[140px] truncate"
            >
              {INDIAN_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          {authUser ? (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              title={`Open Profile — ${authUser.email || authUser.displayName || 'User'}`}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-on-surface text-xs font-semibold hover:bg-surface-container transition-colors whitespace-nowrap shrink-0 cursor-pointer ks-focus"
            >
              <UserCircle className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span className="max-w-[80px] truncate">
                {authUser.displayName?.split(' ')[0] || 'Profile'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              title="Sign in with Google to save progress in Firestore (optional)"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-primary text-xs font-semibold hover:bg-surface-container transition-colors whitespace-nowrap shrink-0 cursor-pointer ks-focus"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{p.saveBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onStartNewCheck}
            className="hidden sm:inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer ks-focus"
          >
            {isFlowView && <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>{isFlowView ? p.newCheckShort : t.startNewCheck}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-[10px] border border-outline-variant bg-surface-lowest text-on-surface cursor-pointer ks-focus"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-outline-variant bg-surface-lowest px-4 py-3 flex flex-col gap-1"
        >
          {[...navItems, { label: t.navWorkspace, view: 'workspace' as AppView }].map((item) => {
            const active = currentView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => {
                  onNavigate(item.view);
                  setMobileMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-[10px] text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-on-surface-variant hover:bg-surface-low'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              onStartNewCheck();
              setMobileMenuOpen(false);
            }}
            className="mt-1 w-full px-3 py-2.5 rounded-[10px] bg-primary text-on-primary text-sm font-semibold text-center cursor-pointer"
          >
            {t.startNewCheck}
          </button>
        </nav>
      )}
    </header>
  );
}
