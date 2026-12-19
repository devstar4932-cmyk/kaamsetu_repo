import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CreditCard,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppView } from '../types';
import {
  getPlanPriceInr,
  isPaidPlan,
  type BillingCycle,
  type MonetizationConfig,
  type PlanId,
  type UserSubscriptionState,
} from '../utils/monetization';

interface PricingViewProps {
  config: MonetizationConfig;
  subscription: UserSubscriptionState;
  isSignedIn: boolean;
  highlightFeature?: string | null;
  onSignIn: () => Promise<void>;
  onActivatePlan: (params: {
    planId: 'plus' | 'csc_partner';
    billingCycle: BillingCycle;
    paymentMode: 'test_upi' | 'test_card';
  }) => Promise<{ txId: string }>;
  onDowngradeToFree: () => Promise<void>;
  onNavigate: (view: AppView) => void;
}

export function PricingView({
  config,
  subscription,
  isSignedIn,
  highlightFeature,
  onSignIn,
  onActivatePlan,
  onDowngradeToFree,
  onNavigate,
}: PricingViewProps) {
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [checkoutPlan, setCheckoutPlan] = useState<'plus' | 'csc_partner' | null>(null);
  const [paymentMode, setPaymentMode] = useState<'test_upi' | 'test_card'>('test_upi');
  const [upiId, setUpiId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [downgrading, setDowngrading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);

  const paidActive = isPaidPlan(subscription);
  const plusPrice = getPlanPriceInr('plus', cycle, config);
  const cscPrice = getPlanPriceInr('csc_partner', cycle, config);
  const cycleLabel = cycle === 'yearly' ? '/ year' : '/ month';

  const openCheckout = (plan: 'plus' | 'csc_partner') => {
    setErrorMsg(null);
    setReceiptMsg(null);
    setCheckoutPlan(plan);
  };

  const handleConfirmCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan || submitting) return;
    if (!isSignedIn) {
      await onSignIn();
      return;
    }
    if (paymentMode === 'test_upi' && upiId.trim().length > 0 && !upiId.includes('@')) {
      setErrorMsg('Enter a valid UPI ID (for example, name@upi) or leave blank for test checkout.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await onActivatePlan({
        planId: checkoutPlan,
        billingCycle: cycle,
        paymentMode,
      });
      setCheckoutPlan(null);
      setUpiId('');
      setReceiptMsg(
        `${checkoutPlan === 'plus' ? 'KaamSetu Plus' : 'CSC / Jan Seva Partner'} is now active (Ref: ${res.txId}). All premium features are unlocked.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to activate subscription.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDowngrade = async () => {
    if (downgrading) return;
    setDowngrading(true);
    setErrorMsg(null);
    try {
      await onDowngradeToFree();
      setReceiptMsg('Switched back to the Free Citizen plan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to switch plan.');
    } finally {
      setDowngrading(false);
    }
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5 max-w-2xl">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline w-fit cursor-pointer mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to home</span>
          </button>
          <h1 className="font-headline text-[26px] sm:text-[30px] leading-[1.2] font-semibold text-on-surface text-balance">
            Simple plans for citizens and Jan Seva centers
          </h1>
          <p className="text-[15px] text-on-surface-variant leading-relaxed">
            Browsing Central and State schemes is always free. Upgrade for unlimited AI document checks, hands-free 23-language voice help, live .gov.in rule verification, and printable CSC packets.
          </p>
        </div>

        {/* Billing Cycle Toggle */}
        <div
          role="group"
          aria-label="Billing period"
          className="inline-flex items-center bg-surface-low border border-outline-variant rounded-[12px] p-1 self-start md:self-auto shrink-0"
        >
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={`px-3.5 py-1.5 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              cycle === 'monthly'
                ? 'bg-surface-lowest text-on-surface shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle('yearly')}
            className={`px-3.5 py-1.5 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              cycle === 'yearly'
                ? 'bg-surface-lowest text-on-surface shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Yearly (Save 30%)
          </button>
        </div>
      </section>

      {/* Contextual Gate Banner or Receipt */}
      {highlightFeature && !paidActive && (
        <div className="bg-warning-container/60 border border-outline-variant rounded-[14px] px-4 py-3 flex items-center gap-3 text-sm text-on-warning-container">
          <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{highlightFeature}</span>
        </div>
      )}

      {receiptMsg && (
        <div className="bg-success-container/70 border border-primary/25 rounded-[14px] px-4 py-3 flex items-center gap-3 text-sm text-on-surface">
          <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <span className="font-medium">{receiptMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-warning-container/70 border border-outline-variant rounded-[14px] px-4 py-3 text-sm text-on-warning-container">
          {errorMsg}
        </div>
      )}

      {/* Active Account Usage Bar */}
      <section className="bg-surface-lowest border border-outline-variant rounded-[16px] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div>
            <span className="text-on-surface-variant text-xs block">Current plan</span>
            <span className="font-semibold text-on-surface">
              {subscription.planId === 'csc_partner'
                ? 'CSC / Jan Seva Partner'
                : subscription.planId === 'plus'
                ? 'KaamSetu Plus'
                : 'Free Citizen'}
            </span>
          </div>
          <div className="h-7 w-px bg-outline-variant hidden sm:block" aria-hidden="true" />
          <div>
            <span className="text-on-surface-variant text-xs block">Document scans ({subscription.usageMonth})</span>
            <span className="font-mono text-xs font-semibold text-on-surface tabular-nums">
              {paidActive
                ? `${subscription.docScansUsed} used · Unlimited`
                : `${subscription.docScansUsed} / ${config.freeDocScanLimit} free`}
            </span>
          </div>
          <div className="h-7 w-px bg-outline-variant hidden sm:block" aria-hidden="true" />
          <div>
            <span className="text-on-surface-variant text-xs block">Voice &amp; AI queries ({subscription.usageMonth})</span>
            <span className="font-mono text-xs font-semibold text-on-surface tabular-nums">
              {paidActive
                ? `${subscription.voiceQueriesUsed} used · Unlimited`
                : `${subscription.voiceQueriesUsed} / ${config.freeVoiceQueryLimit} free`}
            </span>
          </div>
        </div>

        {paidActive && (
          <button
            type="button"
            onClick={() => void handleDowngrade()}
            disabled={downgrading}
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface underline cursor-pointer disabled:opacity-50"
          >
            {downgrading ? 'Updating...' : 'Switch to Free plan'}
          </button>
        )}
      </section>

      {/* 3 Plan Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* Tier 1: Free Citizen */}
        <article className="bg-surface-lowest border border-outline-variant rounded-[20px] p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-variant">For every citizen</span>
              <h2 className="font-headline text-[21px] font-semibold text-on-surface">
                Free Citizen
              </h2>
              <div className="flex items-baseline gap-1 pt-2">
                <span className="font-headline text-[34px] font-bold text-on-surface tabular-nums">
                  ₹0
                </span>
                <span className="text-xs text-on-surface-variant">/ forever</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed pt-1">
                Explore all Central &amp; State schemes and prepare your basic checklist at home.
              </p>
            </div>

            <ul className="flex flex-col gap-2.5 text-sm text-on-surface pt-2 border-t border-outline-variant">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Browse all Central &amp; State schemes with official .gov.in links</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Step-by-step eligibility intake in 23 Indian languages</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  {config.gateDocumentScan
                    ? `${config.freeDocScanLimit} free AI document scan per month`
                    : 'AI document photo/PDF scans included'}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  {config.freeVoiceQueryLimit} voice &amp; chat questions per month
                </span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            disabled={subscription.planId === 'free'}
            onClick={() => void handleDowngrade()}
            className="w-full px-4 py-2.5 rounded-[10px] border border-outline-variant bg-surface-low text-on-surface text-xs font-semibold hover:bg-surface-container disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {subscription.planId === 'free' ? 'Current Plan' : 'Use Free Plan'}
          </button>
        </article>

        {/* Tier 2: KaamSetu Plus (Primary Highlight) */}
        <article className="bg-surface-lowest border-2 border-primary rounded-[20px] p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-primary">
                Most popular · For families &amp; applicants
              </span>
              <h2 className="font-headline text-[21px] font-semibold text-on-surface">
                KaamSetu Plus
              </h2>
              <div className="flex items-baseline gap-1 pt-2">
                <span className="font-headline text-[34px] font-bold text-on-surface tabular-nums">
                  ₹{plusPrice}
                </span>
                <span className="text-xs text-on-surface-variant">{cycleLabel}</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed pt-1">
                Complete paperwork preparation without limits or repeat trips to government offices.
              </p>
            </div>

            <ul className="flex flex-col gap-2.5 text-sm text-on-surface pt-2 border-t border-outline-variant">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Unlimited AI photo &amp; PDF document verification (Zero-PII)</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Unlimited Real-Time Live Voice Assistant in 23 Indian languages</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Live .gov.in official rules check before submission</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Printable &amp; shareable CSC-ready readiness checklist packet</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Cloud sync for all family scheme applications</span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            disabled={subscription.planId === 'plus' && paidActive}
            onClick={() => openCheckout('plus')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap ks-focus"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {subscription.planId === 'plus' && paidActive
                ? 'Active Plan'
                : `Upgrade to Plus · ₹${plusPrice}`}
            </span>
          </button>
        </article>

        {/* Tier 3: CSC / Jan Seva Partner */}
        <article className="bg-surface-lowest border border-outline-variant rounded-[20px] p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-secondary">
                For CSC, VLE &amp; Jan Seva Kendras
              </span>
              <h2 className="font-headline text-[21px] font-semibold text-on-surface">
                CSC / Jan Seva Partner
              </h2>
              <div className="flex items-baseline gap-1 pt-2">
                <span className="font-headline text-[34px] font-bold text-on-surface tabular-nums">
                  ₹{cscPrice}
                </span>
                <span className="text-xs text-on-surface-variant">{cycleLabel}</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed pt-1">
                Built for village-level operators preparing scheme documents for dozens of citizens daily.
              </p>
            </div>

            <ul className="flex flex-col gap-2.5 text-sm text-on-surface pt-2 border-t border-outline-variant">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Everything included in KaamSetu Plus</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Commercial desk license for multi-citizen document screening</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Unlimited print/export checklists for walk-in applicants</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>Priority official rule updates across all 28 States &amp; 8 UTs</span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            disabled={subscription.planId === 'csc_partner' && paidActive}
            onClick={() => openCheckout('csc_partner')}
            className="w-full px-4 py-2.5 rounded-[10px] bg-on-surface text-surface-lowest text-xs font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap ks-focus"
          >
            {subscription.planId === 'csc_partner' && paidActive
              ? 'Active Partner Plan'
              : `Activate CSC Partner · ₹${cscPrice}`}
          </button>
        </article>
      </section>

      {/* Checkout Modal */}
      {checkoutPlan && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-heading"
          className="fixed inset-0 z-50 bg-on-surface/45 flex items-center justify-center p-4"
        >
          <div className="bg-surface-lowest border border-outline-variant rounded-[20px] max-w-md w-full p-6 flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="checkout-heading" className="font-headline text-lg font-semibold text-on-surface">
                  Activate {checkoutPlan === 'plus' ? 'KaamSetu Plus' : 'CSC / Jan Seva Partner'}
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                  ₹{getPlanPriceInr(checkoutPlan, cycle, config)} billed {cycle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                aria-label="Close checkout"
                className="w-8 h-8 rounded-[8px] border border-outline-variant flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {!isSignedIn ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Sign in with Google first so your subscription and unlocked features stay linked to your account across devices.
                </p>
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="w-full px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
                >
                  Sign in with Google to continue
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmCheckout} className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('test_upi')}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-[10px] border text-xs font-semibold cursor-pointer ${
                      paymentMode === 'test_upi'
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-outline-variant bg-surface-low text-on-surface-variant'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" aria-hidden="true" />
                    <span>UPI (GPay / PhonePe)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('test_card')}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-[10px] border text-xs font-semibold cursor-pointer ${
                      paymentMode === 'test_card'
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-outline-variant bg-surface-low text-on-surface-variant'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" aria-hidden="true" />
                    <span>Card / NetBanking</span>
                  </button>
                </div>

                {paymentMode === 'test_upi' && (
                  <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                    <span>UPI ID (optional in sandbox mode)</span>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="yourname@upi"
                      className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-sm text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </label>
                )}

                <p className="text-[11px] text-on-surface-variant bg-surface-low border border-outline-variant rounded-[10px] px-3 py-2 leading-relaxed">
                  Sandbox test mode is active — no real money is charged. Connect Razorpay or Stripe API keys on the backend to enable live payments.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  <span>
                    {submitting
                      ? 'Activating subscription...'
                      : `Confirm & Unlock · ₹${getPlanPriceInr(checkoutPlan, cycle, config)}`}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
