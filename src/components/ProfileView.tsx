import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  FileText,
  Globe,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  MessageSquare,
  Phone,
  Receipt,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import type { AppView, SchemeDefinition } from '../types';
import type { PersistedSessionRecord } from '../utils/sessionStore';
import type { SavedDocumentRecord } from '../utils/documentVaultLogic';
import type { UserPrivateContact } from '../utils/contactStore';
import { normalizeMobileNumber } from '../utils/contactValidation';
import {
  getPlanPriceInr,
  getServicesForPlan,
  isPaidPlan,
  type BillingLedgerRecord,
  type MonetizationConfig,
  type PlanId,
  type UserSubscriptionState,
} from '../utils/monetization';
import { INDIAN_LANGUAGES } from '../data/languages';

interface ProfileViewProps {
  language: string;
  schemes: SchemeDefinition[];
  authUser: {
    uid: string;
    displayName?: string | null;
    email?: string | null;
    photoURL?: string | null;
    emailVerified?: boolean;
  } | null;
  subscription: UserSubscriptionState;
  config: MonetizationConfig;
  workHistory: PersistedSessionRecord[];
  historyLoading: boolean;
  billingHistory: BillingLedgerRecord[];
  billingLoading: boolean;
  savedDocs: SavedDocumentRecord[];
  vaultLoading: boolean;
  userContact: UserPrivateContact;
  onSignIn: () => void;
  onSignOut: () => void;
  onNavigate: (view: AppView) => void;
  onResumeSession: (schemeId: string, destination: AppView) => void;
  onDeleteSession: (schemeId: string) => Promise<void>;
  onLoadVaultDoc: (doc: SavedDocumentRecord) => void;
  onDeleteVaultDoc: (docId: string) => Promise<void>;
  onSaveContact: (params: {
    mobileNumber: string;
    smsOptIn: boolean;
    emailOptIn?: boolean;
  }) => Promise<UserPrivateContact>;
  onDowngradeToFree: () => Promise<void>;
  onStartNewCheck: () => void;
}

function getPlanTitle(planId: PlanId): string {
  if (planId === 'csc_partner') return 'CSC / Jan Seva Partner';
  if (planId === 'plus') return 'KaamSetu Plus';
  return 'Free Citizen';
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'CU').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatDateLabel(iso?: string): string {
  if (!iso) return 'Current session';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return 'Recently updated';
  }
}

export function ProfileView({
  language,
  schemes,
  authUser,
  subscription,
  config,
  workHistory,
  historyLoading,
  billingHistory,
  billingLoading,
  savedDocs,
  vaultLoading,
  userContact,
  onSignIn,
  onSignOut,
  onNavigate,
  onResumeSession,
  onDeleteSession,
  onLoadVaultDoc,
  onDeleteVaultDoc,
  onSaveContact,
  onDowngradeToFree,
  onStartNewCheck,
}: ProfileViewProps) {
  const [historyFilter, setHistoryFilter] = useState<'all' | 'in_progress' | 'ready_to_submit'>('all');
  const [deletingSchemeId, setDeletingSchemeId] = useState<string | null>(null);
  const [confirmDeleteSchemeId, setConfirmDeleteSchemeId] = useState<string | null>(null);
  const [deletingVaultId, setDeletingVaultId] = useState<string | null>(null);
  const [downgrading, setDowngrading] = useState(false);

  const [mobileDraft, setMobileDraft] = useState(userContact.mobileNumber || '');
  const [smsOptInDraft, setSmsOptInDraft] = useState(userContact.smsOptIn);
  const [emailOptInDraft, setEmailOptInDraft] = useState(userContact.emailOptIn);
  const [savingContact, setSavingContact] = useState(false);
  const [contactFeedback, setContactFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setMobileDraft(userContact.mobileNumber || '');
    setSmsOptInDraft(userContact.smsOptIn);
    setEmailOptInDraft(userContact.emailOptIn);
  }, [userContact.mobileNumber, userContact.smsOptIn, userContact.emailOptIn]);

  const isSignedIn = Boolean(authUser?.emailVerified);
  const paid = isPaidPlan(subscription);
  const activeServices = useMemo(
    () => getServicesForPlan(subscription.planId, config),
    [subscription.planId, config]
  );
  const activeLangLabel =
    INDIAN_LANGUAGES.find((l) => l.code === language)?.nativeLabel || language.toUpperCase();

  const sortedHistory = useMemo(() => {
    return [...workHistory]
      .filter((item) => historyFilter === 'all' || item.status === historyFilter)
      .sort((a, b) => (b.updatedAtIso || '').localeCompare(a.updatedAtIso || ''));
  }, [workHistory, historyFilter]);

  const readyHistoryCount = workHistory.filter((i) => i.status === 'ready_to_submit').length;
  const schemeMetaById = useMemo(() => {
    const map = new Map<string, SchemeDefinition>();
    for (const s of schemes) map.set(s.id, s);
    return map;
  }, [schemes]);

  const activePlanPrice = getPlanPriceInr(subscription.planId, subscription.billingCycle, config);
  const docPct = paid
    ? 100
    : config.freeDocScanLimit > 0
      ? Math.min(100, Math.round((subscription.docScansUsed / config.freeDocScanLimit) * 100))
      : 0;
  const voicePct = paid
    ? 100
    : config.freeVoiceQueryLimit > 0
      ? Math.min(100, Math.round((subscription.voiceQueriesUsed / config.freeVoiceQueryLimit) * 100))
      : 0;

  const handleConfirmDeleteSession = async (schemeId: string) => {
    setDeletingSchemeId(schemeId);
    try {
      await onDeleteSession(schemeId);
      setConfirmDeleteSchemeId(null);
    } finally {
      setDeletingSchemeId(null);
    }
  };

  const handleSaveContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactFeedback(null);
    const trimmed = mobileDraft.trim();
    if (trimmed) {
      const check = normalizeMobileNumber(trimmed);
      if (!check.valid) {
        setContactFeedback({ kind: 'err', text: check.error || 'Enter a valid +91 mobile number.' });
        return;
      }
    }
    setSavingContact(true);
    try {
      const saved = await onSaveContact({
        mobileNumber: trimmed,
        smsOptIn: smsOptInDraft,
        emailOptIn: emailOptInDraft,
      });
      setMobileDraft(saved.mobileNumber);
      setSmsOptInDraft(saved.smsOptIn);
      setEmailOptInDraft(saved.emailOptIn);
      setContactFeedback({ kind: 'ok', text: 'Contact preferences saved securely.' });
    } catch (err) {
      setContactFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save contact details.',
      });
    } finally {
      setSavingContact(false);
    }
  };

  const handleDowngradeClick = async () => {
    setDowngrading(true);
    try {
      await onDowngradeToFree();
    } finally {
      setDowngrading(false);
    }
  };

  return (
    <main className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 flex flex-col gap-6">
      {/* Top breadcrumb */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to home
        </button>
        <button
          type="button"
          onClick={onStartNewCheck}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer"
        >
          Start new check
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Identity Header Card */}
      <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-primary text-on-primary flex items-center justify-center font-headline text-xl font-semibold shrink-0 overflow-hidden">
            {authUser?.photoURL ? (
              <img
                src={authUser.photoURL}
                alt={authUser.displayName || 'User avatar'}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span>{getInitials(authUser?.displayName, authUser?.email)}</span>
            )}
          </div>
          <div className="min-w-0 flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-headline text-xl sm:text-2xl font-semibold text-on-surface truncate">
                {isSignedIn
                  ? authUser?.displayName || 'KaamSetu Citizen'
                  : 'Guest Citizen Profile'}
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  paid
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container text-on-surface-variant'
                }`}
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                {getPlanTitle(subscription.planId)}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
              {isSignedIn
                ? authUser?.email || 'Verified Google Account'
                : 'Sign in with Google to sync your work history, active plan, receipts, and Document Vault across devices.'}
            </p>
            <div className="flex items-center gap-3 text-[11px] font-medium text-on-surface-variant flex-wrap">
              <span className="inline-flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                {activeLangLabel}
              </span>
              {userContact.mobileNumber && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  {userContact.mobileNumber}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                {isSignedIn ? 'Cloud synced' : 'Session-only mode'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {isSignedIn ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-outline-variant bg-surface-low text-on-surface text-xs font-semibold hover:bg-surface-container transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              Sign in with Google
            </button>
          )}
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
            Active Plan
          </span>
          <span className="font-headline text-lg font-semibold text-primary">
            {subscription.planId === 'csc_partner'
              ? 'CSC Partner'
              : subscription.planId === 'plus'
                ? 'Plus'
                : 'Free'}
          </span>
          <span className="text-[11px] text-on-surface-variant">
            {paid
              ? `₹${subscription.amountInr || activePlanPrice} / ${subscription.billingCycle}`
              : 'Free forever basics'}
          </span>
        </div>

        <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
            Work History
          </span>
          <span className="font-headline text-lg font-semibold text-on-surface">
            {workHistory.length} {workHistory.length === 1 ? 'check' : 'checks'}
          </span>
          <span className="text-[11px] text-on-surface-variant">
            {readyHistoryCount} ready to submit
          </span>
        </div>

        <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
            Document Vault
          </span>
          <span className="font-headline text-lg font-semibold text-on-surface">
            {savedDocs.length} saved
          </span>
          <span className="text-[11px] text-on-surface-variant">
            Zero-PII reusable extracts
          </span>
        </div>

        <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
            Monthly Usage
          </span>
          <span className="font-headline text-base sm:text-lg font-semibold text-on-surface leading-tight">
            <span className="whitespace-nowrap">{subscription.docScansUsed} scans</span>{' '}
            <span className="text-on-surface-variant">·</span>{' '}
            <span className="whitespace-nowrap">{subscription.voiceQueriesUsed} voice</span>
          </span>
          <span className="text-[11px] text-on-surface-variant font-mono">
            {subscription.usageMonth}
          </span>
        </div>
      </section>

      {/* Main 2-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left column (Work History + Receipts + Vault) */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Work History */}
          <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h2 className="font-headline text-lg font-semibold text-on-surface">
                  Work History
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Saved scheme eligibility checks and readiness progress.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'in_progress', label: 'In progress' },
                    { id: 'ready_to_submit', label: 'Ready' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHistoryFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                      historyFilter === tab.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-low text-on-surface-variant border-outline-variant hover:text-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {historyLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-on-surface-variant">
                <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden="true" />
                Loading saved work history...
              </div>
            ) : sortedHistory.length === 0 ? (
              <div className="py-8 px-4 rounded-[14px] bg-surface-low border border-dashed border-outline-variant text-center flex flex-col items-center gap-2.5">
                <Clock className="w-6 h-6 text-on-surface-variant" aria-hidden="true" />
                <p className="text-sm font-medium text-on-surface">
                  {workHistory.length === 0
                    ? 'No scheme checks saved yet'
                    : 'No checks match this filter'}
                </p>
                <p className="text-xs text-on-surface-variant max-w-sm">
                  Answer intake questions or scan a paper photo for any scheme to track progress here.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('directory')}
                  className="mt-1 px-4 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
                >
                  Browse schemes
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {sortedHistory.map((item) => {
                  const meta = schemeMetaById.get(item.schemeId);
                  const pct =
                    item.totalCount > 0
                      ? Math.min(100, Math.round((item.readyCount / item.totalCount) * 100))
                      : 0;
                  const isReady = item.status === 'ready_to_submit';
                  const confirming = confirmDeleteSchemeId === item.schemeId;
                  return (
                    <article
                      key={item.schemeId}
                      className="rounded-[14px] border border-outline-variant bg-surface p-4 flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            {meta && (
                              <span className="text-[11px] font-semibold text-primary">
                                {meta.stateLabel} · {meta.sector}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                isReady
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-warning-container text-on-warning-container'
                              }`}
                            >
                              {isReady ? (
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <Clock className="w-3 h-3" aria-hidden="true" />
                              )}
                              {isReady ? 'Ready to submit' : 'In progress'}
                            </span>
                          </div>
                          <h3 className="text-sm font-semibold text-on-surface truncate">
                            {item.schemeName}
                          </h3>
                        </div>
                        <span className="text-[11px] font-mono text-on-surface-variant shrink-0">
                          {formatDateLabel(item.updatedAtIso)}
                        </span>
                      </div>

                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                          <span>
                            Checklist readiness: {item.readyCount}/{item.totalCount} ready
                          </span>
                          <span className="font-semibold text-on-surface">{pct}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-surface-container overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isReady ? 'bg-primary' : 'bg-primary/70'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {item.docSummary && (
                        <p className="text-[11px] text-on-surface-variant bg-surface-lowest border border-outline-variant rounded-[8px] px-2.5 py-1.5 truncate">
                          Verified paper: {item.docSummary}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onResumeSession(item.schemeId, isReady ? 'report' : 'intake')
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
                          >
                            {isReady ? 'Open report' : 'Resume check'}
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onResumeSession(item.schemeId, 'report')}
                            className="px-2.5 py-1.5 rounded-[8px] border border-outline-variant bg-surface-lowest text-on-surface text-xs font-semibold hover:bg-surface-low cursor-pointer"
                          >
                            Checklist
                          </button>
                        </div>

                        {confirming ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingSchemeId === item.schemeId}
                              onClick={() => void handleConfirmDeleteSession(item.schemeId)}
                              className="px-2.5 py-1 rounded-[8px] bg-error text-on-error text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                            >
                              {deletingSchemeId === item.schemeId ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSchemeId(null)}
                              className="px-2 py-1 rounded-[8px] border border-outline-variant text-[11px] font-semibold text-on-surface-variant cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSchemeId(item.schemeId)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-on-surface-variant hover:text-error cursor-pointer"
                            aria-label={`Delete ${item.schemeName} history`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Delete
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Saved Billing Receipts */}
          <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-primary" aria-hidden="true" />
                <h2 className="font-headline text-lg font-semibold text-on-surface">
                  Billing &amp; Plan Receipts
                </h2>
              </div>
              <span className="text-[11px] font-mono text-on-surface-variant">
                {billingHistory.length} receipts
              </span>
            </div>

            {!isSignedIn ? (
              <p className="text-xs text-on-surface-variant">
                Sign in with Google to view your subscription payment receipts.
              </p>
            ) : billingLoading ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-on-surface-variant">
                <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden="true" />
                Loading receipts...
              </div>
            ) : billingHistory.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-3">
                No paid plan transactions yet. Upgrades activated on KaamSetu appear here with their receipt ID.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {billingHistory.map((tx) => (
                  <div
                    key={tx.txId}
                    className="rounded-[12px] border border-outline-variant bg-surface p-3 flex items-center justify-between gap-3 flex-wrap"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-on-surface">
                        {getPlanTitle(tx.planId)} · {tx.billingCycle}
                      </p>
                      <p className="text-[11px] font-mono text-on-surface-variant truncate">
                        {tx.txId} · {tx.paymentMode}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-sm font-semibold text-on-surface">
                        ₹{tx.amountInr}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          tx.status === 'succeeded'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {tx.status}
                      </span>
                      <span className="text-[11px] text-on-surface-variant">
                        {formatDateLabel(tx.createdAtIso)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Document Vault */}
          <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-primary" aria-hidden="true" />
                <h2 className="font-headline text-lg font-semibold text-on-surface">
                  Saved Document Vault
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('document')}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                Open scanner
              </button>
            </div>

            {vaultLoading ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-on-surface-variant">
                <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden="true" />
                Loading Document Vault...
              </div>
            ) : savedDocs.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-2">
                No verified document extracts saved yet. Verified Zero-PII extracts from Plus or CSC Partner plans appear here for one-tap reuse.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {savedDocs.map((docItem) => (
                  <div
                    key={docItem.id}
                    className="rounded-[12px] border border-outline-variant bg-surface p-3 flex items-center justify-between gap-3 flex-wrap"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-on-surface truncate">
                          {docItem.docLabel}
                        </p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {docItem.schemeName}
                          {docItem.savedAtLabel ? ` · ${docItem.savedAtLabel}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadVaultDoc(docItem);
                          onNavigate('document');
                        }}
                        className="px-2.5 py-1 rounded-[8px] border border-outline-variant bg-surface-lowest text-primary text-[11px] font-semibold hover:bg-surface-low cursor-pointer"
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        disabled={deletingVaultId === docItem.id}
                        onClick={() => {
                          setDeletingVaultId(docItem.id);
                          void onDeleteVaultDoc(docItem.id).finally(() => setDeletingVaultId(null));
                        }}
                        className="text-on-surface-variant hover:text-error cursor-pointer disabled:opacity-50"
                        aria-label={`Delete ${docItem.docLabel}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right column (Active Plan + Contact Preferences) */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Active Plan & Quotas */}
          <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
                  <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                  Active Plan
                </div>
                <h2 className="font-headline text-xl font-semibold text-on-surface mt-0.5">
                  {getPlanTitle(subscription.planId)}
                </h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  subscription.status === 'active'
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-warning-container text-on-warning-container'
                }`}
              >
                {subscription.status === 'active' ? 'Active' : 'Cancelled'}
              </span>
            </div>

            <div className="rounded-[12px] bg-surface-low border border-outline-variant p-3.5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-on-surface-variant block">Billing Cycle</span>
                <span className="font-semibold text-on-surface capitalize">
                  {paid ? subscription.billingCycle : 'Free'}
                </span>
              </div>
              <div>
                <span className="text-on-surface-variant block">Amount</span>
                <span className="font-semibold text-on-surface">
                  {paid ? `₹${subscription.amountInr || activePlanPrice}` : '₹0'}
                </span>
              </div>
              <div>
                <span className="text-on-surface-variant block">Payment Mode</span>
                <span className="font-semibold text-on-surface">
                  {subscription.paymentMode === 'free' ? 'No payment' : subscription.paymentMode}
                </span>
              </div>
              <div>
                <span className="text-on-surface-variant block">Usage Period</span>
                <span className="font-mono font-semibold text-on-surface">
                  {subscription.usageMonth}
                </span>
              </div>
            </div>

            {/* Quota bars */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-on-surface">AI Document Scans</span>
                  <span className="font-semibold text-on-surface-variant">
                    {paid
                      ? `${subscription.docScansUsed} used · Unlimited`
                      : `${subscription.docScansUsed} / ${config.freeDocScanLimit}`}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-surface-container overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${docPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-on-surface">Voice &amp; Chat Queries</span>
                  <span className="font-semibold text-on-surface-variant">
                    {paid
                      ? `${subscription.voiceQueriesUsed} used · Unlimited`
                      : `${subscription.voiceQueriesUsed} / ${config.freeVoiceQueryLimit}`}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-surface-container overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${voicePct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Included services */}
            <div className="flex flex-col gap-2 pt-1 border-t border-outline-variant">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
                Included in your plan ({activeServices.length})
              </span>
              <ul className="flex flex-col gap-1.5">
                {activeServices.slice(0, 6).map((svc) => (
                  <li key={svc.key} className="flex items-start gap-2 text-xs text-on-surface">
                    <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{svc.name}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="w-full py-2.5 px-4 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer"
              >
                {paid ? 'Manage or switch plan' : 'Upgrade to Plus or CSC Partner'}
              </button>
              {paid && isSignedIn && (
                <button
                  type="button"
                  disabled={downgrading}
                  onClick={() => void handleDowngradeClick()}
                  className="w-full py-2 px-4 rounded-[10px] border border-outline-variant bg-surface-low text-on-surface-variant text-xs font-semibold hover:bg-surface-container cursor-pointer disabled:opacity-60"
                >
                  {downgrading ? 'Switching...' : 'Switch back to Free plan'}
                </button>
              )}
            </div>
          </section>

          {/* Contact & Alerts */}
          <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 flex flex-col gap-3.5">
            <div className="flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 className="font-headline text-lg font-semibold text-on-surface">
                Contact &amp; Alerts
              </h2>
            </div>

            {!isSignedIn ? (
              <p className="text-xs text-on-surface-variant">
                Sign in with Google to save your +91 mobile number and SMS/Email receipt alert preferences.
              </p>
            ) : (
              <form onSubmit={(e) => void handleSaveContactSubmit(e)} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                  <span>Registered Email</span>
                  <div className="flex items-center gap-2 px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-on-surface-variant">
                    <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{userContact.email || authUser?.email || '—'}</span>
                  </div>
                </label>

                <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                  <span>Mobile Number (India +91)</span>
                  <input
                    type="tel"
                    value={mobileDraft}
                    onChange={(e) => setMobileDraft(e.target.value)}
                    placeholder="9876543210 or +919876543210"
                    className="px-3 py-2 rounded-[10px] bg-surface border border-outline-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 text-xs text-on-surface cursor-pointer">
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    SMS plan &amp; alert updates
                  </span>
                  <input
                    type="checkbox"
                    checked={smsOptInDraft}
                    onChange={(e) => setSmsOptInDraft(e.target.checked)}
                    className="accent-primary w-4 h-4 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 text-xs text-on-surface cursor-pointer">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    Email readiness receipts
                  </span>
                  <input
                    type="checkbox"
                    checked={emailOptInDraft}
                    onChange={(e) => setEmailOptInDraft(e.target.checked)}
                    className="accent-primary w-4 h-4 cursor-pointer"
                  />
                </label>

                {contactFeedback && (
                  <p
                    className={`text-xs font-medium px-3 py-2 rounded-[10px] ${
                      contactFeedback.kind === 'ok'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {contactFeedback.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={savingContact}
                  className="w-full py-2.5 px-4 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
                >
                  {savingContact ? 'Saving...' : 'Save contact preferences'}
                </button>
              </form>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
