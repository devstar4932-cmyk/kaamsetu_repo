import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CreditCard,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppView } from '../types';
import { formatStr, getPricingStrings } from '../data/pricingTranslations';
import { normalizeMobileNumber } from '../utils/contactValidation';
import type { UserPrivateContact } from '../utils/contactStore';
import {
  getPlanPriceInr,
  getServicesForPlan,
  isPaidPlan,
  type BillingCycle,
  type MonetizationConfig,
  type UserSubscriptionState,
} from '../utils/monetization';
import {
  DEFAULT_PAYMENT_GATEWAY_CONFIG,
  createPaymentOrder,
  fetchPaymentGatewayConfig,
  openRazorpayCheckout,
  verifyPaymentOrder,
  type PaymentGatewayConfig,
} from '../utils/payments';

interface PricingViewProps {
  language: string;
  config: MonetizationConfig;
  subscription: UserSubscriptionState;
  isSignedIn: boolean;
  userId?: string;
  userEmail?: string;
  userName?: string;
  userContact: UserPrivateContact;
  highlightFeature?: string | null;
  onSignIn: () => Promise<void>;
  onSaveContact: (params: {
    mobileNumber: string;
    smsOptIn: boolean;
    emailOptIn?: boolean;
  }) => Promise<UserPrivateContact>;
  onActivatePlan: (params: {
    planId: 'plus' | 'csc_partner';
    billingCycle: BillingCycle;
    paymentMode: 'razorpay' | 'test_upi' | 'test_card';
    verifiedTxId?: string;
    verifiedAmountInr?: number;
  }) => Promise<{ txId: string }>;
  onDowngradeToFree: () => Promise<void>;
  onNavigate: (view: AppView) => void;
}

export function PricingView({
  language,
  config,
  subscription,
  isSignedIn,
  userId,
  userEmail,
  userName,
  userContact,
  highlightFeature,
  onSignIn,
  onSaveContact,
  onActivatePlan,
  onDowngradeToFree,
  onNavigate,
}: PricingViewProps) {
  const s = getPricingStrings(language);
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [checkoutPlan, setCheckoutPlan] = useState<'plus' | 'csc_partner' | null>(null);
  const [paymentMode, setPaymentMode] = useState<'test_upi' | 'test_card'>('test_upi');
  const [upiId, setUpiId] = useState('');
  const [mobileDraft, setMobileDraft] = useState(userContact.mobileNumber);
  const [smsOptInDraft, setSmsOptInDraft] = useState(userContact.smsOptIn);
  const [emailOptInDraft, setEmailOptInDraft] = useState(userContact.emailOptIn);
  const [savingContact, setSavingContact] = useState(false);
  const [contactSavedMsg, setContactSavedMsg] = useState<string | null>(null);
  const [checkoutPhone, setCheckoutPhone] = useState(userContact.mobileNumber);
  const [checkoutSmsOptIn, setCheckoutSmsOptIn] = useState(userContact.smsOptIn);
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig>(
    DEFAULT_PAYMENT_GATEWAY_CONFIG
  );
  const [submitting, setSubmitting] = useState(false);
  const [downgrading, setDowngrading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);

  useEffect(() => {
    setMobileDraft(userContact.mobileNumber);
    setSmsOptInDraft(userContact.smsOptIn);
    setEmailOptInDraft(userContact.emailOptIn);
    setCheckoutPhone((prev) => prev || userContact.mobileNumber);
    setCheckoutSmsOptIn(userContact.smsOptIn);
  }, [userContact.mobileNumber, userContact.smsOptIn, userContact.emailOptIn]);

  useEffect(() => {
    let active = true;
    void fetchPaymentGatewayConfig().then((cfg) => {
      if (active) setGatewayConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const paidActive = isPaidPlan(subscription);
  const isPlusActive = subscription.planId === 'plus' && paidActive;
  const isCscActive = subscription.planId === 'csc_partner' && paidActive;
  const isFreeActive = !paidActive || subscription.planId === 'free';
  const plusPrice = getPlanPriceInr('plus', cycle, config);
  const cscPrice = getPlanPriceInr('csc_partner', cycle, config);
  const cycleLabel = cycle === 'yearly' ? s.perYear : s.perMonth;
  const freeServices = getServicesForPlan('free', config);
  const plusServices = getServicesForPlan('plus', config);
  const cscServices = getServicesForPlan('csc_partner', config);
  const hasUnlimitedVoiceOnFree = freeServices.some((svc) => svc.key === 'voice_query');
  const hasUnlimitedScanOnFree = freeServices.some((svc) => svc.key === 'document_scan');

  const openCheckout = (plan: 'plus' | 'csc_partner') => {
    setErrorMsg(null);
    setReceiptMsg(null);
    setCheckoutPhone(mobileDraft || userContact.mobileNumber);
    setCheckoutSmsOptIn(smsOptInDraft);
    setCheckoutPlan(plan);
  };

  const handleSaveMobileCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingContact) return;
    if (!isSignedIn) {
      await onSignIn();
      return;
    }
    setErrorMsg(null);
    setContactSavedMsg(null);
    const trimmed = mobileDraft.trim();
    if (trimmed.length > 0) {
      const check = normalizeMobileNumber(trimmed);
      if (!check.valid) {
        setErrorMsg(check.error || 'Enter a valid 10-digit mobile number.');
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
      setCheckoutPhone(saved.mobileNumber);
      setContactSavedMsg(
        saved.mobileNumber
          ? `Mobile number ${saved.mobileNumber} saved for SMS plan & scheme alerts.`
          : 'Mobile registration preferences updated.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save mobile preferences.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleConfirmCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    const activatedPlan = checkoutPlan;
    if (!activatedPlan || submitting) return;
    if (!isSignedIn) {
      await onSignIn();
      return;
    }
    if (!gatewayConfig.liveMode && paymentMode === 'test_upi' && upiId.trim().length > 0 && !upiId.includes('@')) {
      setErrorMsg(s.invalidUpiMsg);
      return;
    }

    const rawPhone = checkoutPhone.trim();
    let normalizedPhone = '';
    if (rawPhone.length > 0) {
      const check = normalizeMobileNumber(rawPhone);
      if (!check.valid) {
        setErrorMsg(check.error || 'Enter a valid 10-digit mobile number (+91).');
        return;
      }
      normalizedPhone = check.normalized;
    } else if (config.requireMobileForPlan) {
      setErrorMsg('Please register your 10-digit mobile number (+91) to subscribe to a paid plan.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (normalizedPhone !== userContact.mobileNumber || checkoutSmsOptIn !== userContact.smsOptIn) {
        await onSaveContact({
          mobileNumber: normalizedPhone,
          smsOptIn: checkoutSmsOptIn,
          emailOptIn: emailOptInDraft,
        });
      }

      const sendSmsWithOrder =
        Boolean(normalizedPhone) &&
        checkoutSmsOptIn &&
        config.smsNotificationsEnabled !== false &&
        config.smsOnPlanPurchase !== false;

      let resolvedMode: 'razorpay' | 'test_upi' | 'test_card' = paymentMode;
      let verifiedTxId: string | undefined;
      let verifiedAmountInr: number | undefined;
      let emailQueued = false;
      let smsQueued = false;

      if (gatewayConfig.liveMode) {
        // Production Razorpay flow: server-authoritative order -> Razorpay Checkout -> server HMAC verify -> async email + SMS
        const order = await createPaymentOrder({
          planId: activatedPlan,
          billingCycle: cycle,
          userId,
          userEmail,
          userName,
        });
        if (order.mode !== 'razorpay' || !order.keyId) {
          throw new Error('Razorpay checkout is not configured on the server.');
        }
        const rzpRes = await openRazorpayCheckout({
          keyId: order.keyId,
          orderId: order.orderId,
          amountPaise: order.amountPaise,
          currency: order.currency,
          merchantName: order.merchantName,
          description: `${activatedPlan === 'plus' ? s.plusTitle : s.cscTitle} (${cycle})`,
          userName,
          userEmail,
        });
        const verified = await verifyPaymentOrder({
          mode: 'razorpay',
          orderId: rzpRes.razorpay_order_id,
          paymentId: rzpRes.razorpay_payment_id,
          signature: rzpRes.razorpay_signature,
          planId: activatedPlan,
          billingCycle: cycle,
          paymentMode: 'razorpay',
          userEmail,
          userName,
          userPhone: normalizedPhone || undefined,
          smsOptIn: sendSmsWithOrder,
        });
        resolvedMode = 'razorpay';
        verifiedTxId = verified.txId;
        verifiedAmountInr = verified.amountInr;
        emailQueued = verified.emailQueued;
        smsQueued = Boolean(verified.smsQueued);
      } else {
        // Sandbox preview flow: still calls order + verify to trigger the async email + SMS dispatchers
        try {
          const order = await createPaymentOrder({
            planId: activatedPlan,
            billingCycle: cycle,
            userId,
            userEmail,
            userName,
          });
          const verified = await verifyPaymentOrder({
            mode: 'sandbox',
            orderId: order.orderId,
            planId: activatedPlan,
            billingCycle: cycle,
            paymentMode,
            userEmail,
            userName,
            userPhone: normalizedPhone || undefined,
            smsOptIn: sendSmsWithOrder,
          });
          verifiedTxId = verified.txId;
          verifiedAmountInr = verified.amountInr;
          emailQueued = verified.emailQueued;
          smsQueued = Boolean(verified.smsQueued);
        } catch {
          // Allow Firestore sandbox activation even when running frontend-only preview
        }
      }

      const res = await onActivatePlan({
        planId: activatedPlan,
        billingCycle: cycle,
        paymentMode: resolvedMode,
        verifiedTxId,
        verifiedAmountInr,
      });
      setCheckoutPlan(null);
      setUpiId('');
      const baseReceipt = formatStr(s.activatedReceiptTpl, {
        plan: activatedPlan === 'plus' ? s.plusTitle : s.cscTitle,
        txId: res.txId,
      });
      const channels: string[] = [];
      if (emailQueued && userEmail && config.emailNotificationsEnabled !== false) {
        channels.push(`email receipt sent to ${userEmail}`);
      }
      if (smsQueued && normalizedPhone) {
        channels.push(`SMS alert queued for ${normalizedPhone}`);
      }
      setReceiptMsg(
        channels.length > 0 ? `${baseReceipt} (${channels.join(' · ')})` : baseReceipt
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
      setReceiptMsg(s.switchedToFreeMsg);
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
            <span>{s.backToHome}</span>
          </button>
          <h1 className="font-headline text-[26px] sm:text-[30px] leading-[1.2] font-semibold text-on-surface text-balance">
            {s.pageTitle}
          </h1>
          <p className="text-[15px] text-on-surface-variant leading-relaxed">
            {s.pageSubtitle}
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
            {s.monthly}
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
            {s.yearlySave}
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
            <span className="text-on-surface-variant text-xs block">{s.currentPlanLabel}</span>
            <span className="font-semibold text-on-surface">
              {subscription.planId === 'csc_partner'
                ? s.cscTitle
                : subscription.planId === 'plus'
                ? s.plusTitle
                : s.freeTitle}
            </span>
          </div>
          <div className="h-7 w-px bg-outline-variant hidden sm:block" aria-hidden="true" />
          <div>
            <span className="text-on-surface-variant text-xs block">
              {s.docScansLabel} ({subscription.usageMonth})
            </span>
            <span className="font-mono text-xs font-semibold text-on-surface tabular-nums">
              {paidActive
                ? formatStr(s.usedUnlimitedTpl, { used: subscription.docScansUsed })
                : formatStr(s.usedOfFreeTpl, {
                    used: subscription.docScansUsed,
                    limit: config.freeDocScanLimit,
                  })}
            </span>
          </div>
          <div className="h-7 w-px bg-outline-variant hidden sm:block" aria-hidden="true" />
          <div>
            <span className="text-on-surface-variant text-xs block">
              {s.voiceQueriesLabel} ({subscription.usageMonth})
            </span>
            <span className="font-mono text-xs font-semibold text-on-surface tabular-nums">
              {paidActive
                ? formatStr(s.usedUnlimitedTpl, { used: subscription.voiceQueriesUsed })
                : formatStr(s.usedOfFreeTpl, {
                    used: subscription.voiceQueriesUsed,
                    limit: config.freeVoiceQueryLimit,
                  })}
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
            {downgrading ? s.updatingBtn : s.switchToFreeBtn}
          </button>
        )}
      </section>

      {/* Mobile Number Registration & SMS Alert Preferences */}
      <section className="bg-surface-lowest border border-outline-variant rounded-[16px] px-5 py-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-on-surface">
              Mobile Registration &amp; SMS Plan Alerts
            </h2>
            {config.requireMobileForPlan && (
              <span className="text-[11px] font-semibold text-on-warning-container bg-warning-container/60 px-2 py-0.5 rounded-[6px]">
                Required for paid plans
              </span>
            )}
          </div>
          {userContact.mobileNumber && (
            <span className="font-mono text-xs text-primary font-semibold">
              Registered: {userContact.mobileNumber}
            </span>
          )}
        </div>

        <form onSubmit={handleSaveMobileCard} className="flex flex-col sm:flex-row sm:items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-on-surface sm:w-64">
            <span>Mobile Number (+91 or 10 digits)</span>
            <input
              type="tel"
              value={mobileDraft}
              onChange={(e) => {
                setMobileDraft(e.target.value);
                setContactSavedMsg(null);
              }}
              placeholder="+91 9876543210"
              className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-sm text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none font-mono"
            />
          </label>

          <div className="flex flex-wrap items-center gap-4 pb-1.5 text-xs text-on-surface-variant">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={smsOptInDraft}
                onChange={(e) => {
                  setSmsOptInDraft(e.target.checked);
                  setContactSavedMsg(null);
                }}
                className="w-4 h-4 accent-primary cursor-pointer"
              />
              <span>SMS plan &amp; scheme alerts</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={emailOptInDraft}
                onChange={(e) => {
                  setEmailOptInDraft(e.target.checked);
                  setContactSavedMsg(null);
                }}
                className="w-4 h-4 accent-primary cursor-pointer"
              />
              <span>Email receipts &amp; broadcasts</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={savingContact}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] border border-outline-variant bg-surface-low hover:bg-surface-container text-xs font-semibold text-on-surface cursor-pointer disabled:opacity-60 sm:ml-auto whitespace-nowrap"
          >
            {savingContact && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
            <span>{isSignedIn ? 'Save Mobile Preferences' : 'Sign in to Register Mobile'}</span>
          </button>
        </form>

        {contactSavedMsg && (
          <p className="text-xs text-primary font-medium flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{contactSavedMsg}</span>
          </p>
        )}
      </section>

      {/* 3 Plan Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* Tier 1: Free Citizen */}
        <article
          className={`bg-surface-lowest rounded-[20px] p-6 flex flex-col justify-between gap-6 ${
            isFreeActive ? 'border border-outline-variant' : 'border border-outline-variant'
          }`}
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-on-surface-variant">{s.freeTag}</span>
                {isFreeActive && (
                  <span className="text-[11px] font-mono font-semibold text-on-surface-variant">
                    {s.currentPlanBtn}
                  </span>
                )}
              </div>
              <h2 className="font-headline text-[21px] font-semibold text-on-surface">
                {s.freeTitle}
              </h2>
              <div className="flex items-baseline gap-1 pt-2">
                <span className="font-headline text-[34px] font-bold text-on-surface tabular-nums">
                  ₹0
                </span>
                <span className="text-xs text-on-surface-variant">{s.perForever}</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed pt-1">
                {s.freeDesc}
              </p>
            </div>

            <ul className="flex flex-col gap-2.5 text-sm text-on-surface pt-2 border-t border-outline-variant">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>{s.freeFeat1}</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>{s.freeFeat2}</span>
              </li>
              {!hasUnlimitedScanOnFree && config.freeDocScanLimit > 0 && (
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    {formatStr(s.freeFeat3GatedTpl, { limit: config.freeDocScanLimit })}
                  </span>
                </li>
              )}
              {!hasUnlimitedVoiceOnFree && config.freeVoiceQueryLimit > 0 && (
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    {formatStr(s.freeFeat4Tpl, { limit: config.freeVoiceQueryLimit })}
                  </span>
                </li>
              )}
              {freeServices.map((svc) => (
                <li key={svc.key} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{svc.name}</span>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            disabled={isFreeActive}
            onClick={() => void handleDowngrade()}
            className="w-full px-4 py-2.5 rounded-[10px] border border-outline-variant bg-surface-low text-on-surface text-xs font-semibold hover:bg-surface-container disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isFreeActive ? s.currentPlanBtn : s.useFreePlanBtn}
          </button>
        </article>

        {/* Tier 2: KaamSetu Plus */}
        <article
          className={`bg-surface-lowest rounded-[20px] p-6 flex flex-col justify-between gap-6 ${
            isPlusActive || isFreeActive
              ? 'border-2 border-primary'
              : 'border border-outline-variant'
          }`}
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-primary">
                  {s.plusTag}
                </span>
                {isPlusActive && (
                  <span className="text-[11px] font-mono font-semibold text-primary">
                    {s.activePlanBtn}
                  </span>
                )}
              </div>
              <h2 className="font-headline text-[21px] font-semibold text-on-surface">
                {s.plusTitle}
              </h2>
              <div className="flex items-baseline gap-1 pt-2">
                <span className="font-headline text-[34px] font-bold text-on-surface tabular-nums">
                  ₹{plusPrice}
                </span>
                <span className="text-xs text-on-surface-variant">{cycleLabel}</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed pt-1">
                {s.plusDesc}
              </p>
            </div>

            <ul className="flex flex-col gap-2.5 text-sm text-on-surface pt-2 border-t border-outline-variant">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>{s.freeFeat1}</span>
              </li>
              {plusServices.map((svc) => (
                <li key={svc.key} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{svc.name}</span>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            disabled={isPlusActive}
            onClick={() => openCheckout('plus')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap ks-focus"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {isPlusActive
                ? s.activePlanBtn
                : formatStr(s.upgradePlusBtnTpl, { price: plusPrice })}
            </span>
          </button>
        </article>

        {/* Tier 3: CSC / Jan Seva Partner */}
        <article
          className={`bg-surface-lowest rounded-[20px] p-6 flex flex-col justify-between gap-6 ${
            isCscActive ? 'border-2 border-primary' : 'border border-outline-variant'
          }`}
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-secondary">
                  {s.cscTag}
                </span>
                {isCscActive && (
                  <span className="text-[11px] font-mono font-semibold text-primary">
                    {s.activePartnerBtn}
                  </span>
                )}
              </div>
              <h2 className="font-headline text-[21px] font-semibold text-on-surface">
                {s.cscTitle}
              </h2>
              <div className="flex items-baseline gap-1 pt-2">
                <span className="font-headline text-[34px] font-bold text-on-surface tabular-nums">
                  ₹{cscPrice}
                </span>
                <span className="text-xs text-on-surface-variant">{cycleLabel}</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed pt-1">
                {s.cscDesc}
              </p>
            </div>

            <ul className="flex flex-col gap-2.5 text-sm text-on-surface pt-2 border-t border-outline-variant">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>{s.freeFeat1}</span>
              </li>
              {cscServices.map((svc) => (
                <li key={svc.key} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{svc.name}</span>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            disabled={isCscActive}
            onClick={() => openCheckout('csc_partner')}
            className="w-full px-4 py-2.5 rounded-[10px] bg-on-surface text-surface-lowest text-xs font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap ks-focus"
          >
            {isCscActive
              ? s.activePartnerBtn
              : formatStr(s.activateCscBtnTpl, { price: cscPrice })}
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
                  {formatStr(s.activateModalTitleTpl, {
                    plan: checkoutPlan === 'plus' ? s.plusTitle : s.cscTitle,
                  })}
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                  {formatStr(s.billedCycleTpl, {
                    price: getPlanPriceInr(checkoutPlan, cycle, config),
                    cycle: cycle === 'yearly' ? s.yearlySave : s.monthly,
                  })}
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
                  {s.signInPrompt}
                </p>
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="w-full px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
                >
                  {s.signInContinueBtn}
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmCheckout} className="flex flex-col gap-4">
                {gatewayConfig.liveMode ? (
                  <div className="rounded-[12px] border border-primary/30 bg-success-container/40 p-3.5 flex flex-col gap-1.5 text-xs text-on-surface">
                    <div className="flex items-center gap-2 font-semibold text-primary">
                      <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Razorpay Secure Checkout (UPI · Cards · Netbanking)</span>
                    </div>
                    <p className="text-on-surface-variant leading-relaxed">
                      You will pay securely via Razorpay in INR. Your plan activates instantly after server-side signature verification.
                    </p>
                  </div>
                ) : (
                  <>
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
                        <span>{s.upiOption}</span>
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
                        <span>{s.cardOption}</span>
                      </button>
                    </div>

                    {paymentMode === 'test_upi' && (
                      <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                        <span>{s.upiLabel}</span>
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
                      {s.sandboxNotice}
                    </p>
                  </>
                )}

                <div className="flex flex-col gap-2.5">
                  <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                    <span>
                      Mobile Number for SMS Plan Alerts{' '}
                      {config.requireMobileForPlan ? '(Required)' : '(Optional)'}
                    </span>
                    <input
                      type="tel"
                      required={Boolean(config.requireMobileForPlan)}
                      value={checkoutPhone}
                      onChange={(e) => setCheckoutPhone(e.target.value)}
                      placeholder="+91 9876543210"
                      className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-sm text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none font-mono"
                    />
                  </label>

                  {config.smsNotificationsEnabled !== false && (
                    <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checkoutSmsOptIn}
                        onChange={(e) => setCheckoutSmsOptIn(e.target.checked)}
                        className="w-4 h-4 accent-primary cursor-pointer"
                      />
                      <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                      <span>Send plan activation &amp; renewal alerts via Mobile SMS</span>
                    </label>
                  )}
                </div>

                {userEmail && config.emailNotificationsEnabled !== false && (
                  <div className="flex items-center gap-2 text-[11px] text-on-surface-variant">
                    <Mail className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                    <span>Receipt &amp; activation email will be sent to {userEmail}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  <span>
                    {submitting
                      ? s.activatingBtn
                      : gatewayConfig.liveMode
                      ? `Pay ₹${getPlanPriceInr(checkoutPlan, cycle, config)} via Razorpay`
                      : formatStr(s.confirmUnlockBtnTpl, {
                          price: getPlanPriceInr(checkoutPlan, cycle, config),
                        })}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {(config.supportEmail || config.supportPhone) && (
        <section className="bg-surface-low border border-outline-variant rounded-[14px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
          <span className="font-semibold text-on-surface">Need help with billing or plan alerts?</span>
          <div className="flex flex-wrap items-center gap-4 font-mono">
            {config.supportEmail && <span>Email: {config.supportEmail}</span>}
            {config.supportPhone && <span>Helpline: {config.supportPhone}</span>}
          </div>
        </section>
      )}
    </main>
  );
}
