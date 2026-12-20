import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import {
  getMobilePlanPriceInr,
  getMobileServicesForPlan,
  normalizeMobilePhoneNumber,
  type MobileBillingCycle,
  type MobileMonetizationConfig,
  type MobilePaymentMode,
  type MobilePlanId,
  type MobileSubscriptionState,
  type MobileUserContact,
} from '../data/monetization';
import {
  createPaymentOrder,
  fetchPaymentGatewayConfig,
  sendPlanSmsNotification,
  verifyPaymentOrder,
  type MobilePaymentGatewayConfig,
} from '../api/client';
import type { MobileStrings } from '../data/i18n';

interface PlansScreenProps {
  config: MobileMonetizationConfig;
  subscription: MobileSubscriptionState;
  userContact: MobileUserContact;
  paywallReason: string | null;
  onSaveUserContact: (contact: MobileUserContact) => void;
  onSelectPlan: (
    planId: MobilePlanId,
    cycle: MobileBillingCycle,
    paymentMeta?: { txId?: string; amountInr?: number; paymentMode?: MobilePaymentMode }
  ) => void;
  onBackHome: () => void;
  strings: MobileStrings;
}

export function PlansScreen({
  config,
  subscription,
  userContact,
  paywallReason,
  onSaveUserContact,
  onSelectPlan,
  onBackHome,
  strings,
}: PlansScreenProps) {
  const scrollRef = useRef<ScrollView | null>(null);
  const [cycle, setCycle] = useState<MobileBillingCycle>(subscription.billingCycle);
  const [gatewayCfg, setGatewayCfg] = useState<MobilePaymentGatewayConfig | null>(null);
  const [receiptEmail, setReceiptEmail] = useState(userContact.receiptEmail || '');
  const [mobilePhone, setMobilePhone] = useState(userContact.mobileNumber || '');
  const [smsOptIn, setSmsOptIn] = useState(userContact.smsOptIn);
  const [sandboxMethod, setSandboxMethod] = useState<'test_upi' | 'test_card'>('test_upi');
  const [processingPlan, setProcessingPlan] = useState<MobilePlanId | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [contactNotice, setContactNotice] = useState<string | null>(null);

  useEffect(() => {
    setCycle(subscription.billingCycle);
  }, [subscription.billingCycle]);

  useEffect(() => {
    let cancelled = false;
    void fetchPaymentGatewayConfig().then((cfg) => {
      if (!cancelled) setGatewayCfg(cfg);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const freeServices = getMobileServicesForPlan('free', config);
  const plusServices = getMobileServicesForPlan('plus', config);
  const cscServices = getMobileServicesForPlan('csc_partner', config);

  const plans: Array<{
    id: MobilePlanId;
    title: string;
    price: number;
    perks: string[];
  }> = [
    {
      id: 'free',
      title: strings.plans.freeTitle,
      price: 0,
      perks: [
        'Browse all Central & State schemes (Vector DB)',
        `${config.freeDocScanLimit} AI document scan / month`,
        `${config.freeVoiceQueryLimit} voice questions / month`,
        ...freeServices.map((s) => s.name),
      ],
    },
    {
      id: 'plus',
      title: strings.plans.plusTitle,
      price: getMobilePlanPriceInr('plus', cycle, config),
      perks:
        plusServices.length > 0
          ? plusServices.map((s) => s.name)
          : [
              'Unlimited AI Document Scan (Zero-PII)',
              'Unlimited Voice & Chat AI Queries',
              'Live .gov.in Official Rules Verification',
            ],
    },
    {
      id: 'csc_partner',
      title: strings.plans.cscTitle,
      price: getMobilePlanPriceInr('csc_partner', cycle, config),
      perks:
        cscServices.length > 0
          ? cscServices.map((s) => s.name)
          : [
              'Everything in KaamSetu Plus',
              'CSC / Jan Seva Multi-Citizen Operator Desk',
            ],
    },
  ];

  const handleSaveContact = () => {
    setPaymentError(null);
    setContactNotice(null);
    let normalized = '';
    if (mobilePhone.trim()) {
      const check = normalizeMobilePhoneNumber(mobilePhone.trim());
      if (!check.valid) {
        setPaymentError(check.error || 'Enter a valid 10-digit Indian mobile number (+91).');
        return;
      }
      normalized = check.normalized;
      setMobilePhone(normalized);
    }
    onSaveUserContact({
      mobileNumber: normalized,
      smsOptIn,
      emailOptIn: userContact.emailOptIn,
      receiptEmail: receiptEmail.trim(),
    });
    setContactNotice(strings.plans.contactSaved);
  };

  const scrollTop = () => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleActivate = async (planId: MobilePlanId) => {
    setPaymentError(null);
    setPaymentNotice(null);

    if (planId === 'free') {
      onSelectPlan('free', cycle, { amountInr: 0, paymentMode: 'free' });
      setPaymentNotice('Switched back to Free Citizen plan.');
      scrollTop();
      return;
    }

    const rawPhone = mobilePhone.trim();
    let normalizedPhone = '';
    if (rawPhone.length > 0) {
      const check = normalizeMobilePhoneNumber(rawPhone);
      if (!check.valid) {
        setPaymentError(check.error || 'Enter a valid 10-digit Indian mobile number (+91).');
        scrollTop();
        return;
      }
      normalizedPhone = check.normalized;
      setMobilePhone(normalizedPhone);
    } else if (config.requireMobileForPlan) {
      setPaymentError('Mobile number (+91 / 10-digit) is required to activate a paid plan.');
      scrollTop();
      return;
    }

    const cleanEmail = receiptEmail.trim();
    onSaveUserContact({
      mobileNumber: normalizedPhone,
      smsOptIn,
      emailOptIn: userContact.emailOptIn,
      receiptEmail: cleanEmail,
    });

    setProcessingPlan(planId);
    try {
      const sendSmsWithOrder =
        Boolean(normalizedPhone) &&
        smsOptIn &&
        config.smsNotificationsEnabled !== false &&
        config.smsOnPlanPurchase !== false;

      const order = await createPaymentOrder({
        planId,
        billingCycle: cycle,
        userEmail: cleanEmail || undefined,
      });

      const methodToUse: 'razorpay' | 'test_upi' | 'test_card' =
        order.mode === 'razorpay' ? 'razorpay' : sandboxMethod;

      if (order.mode === 'razorpay') {
        throw new Error(
          `Razorpay Live order created (${order.orderId}). Complete Razorpay web checkout on the web app or enable sandbox test mode.`
        );
      }

      const verified = await verifyPaymentOrder({
        mode: 'sandbox',
        orderId: order.orderId,
        planId,
        billingCycle: cycle,
        paymentMode: methodToUse,
        userEmail: cleanEmail || undefined,
        userPhone: normalizedPhone || undefined,
        smsOptIn: sendSmsWithOrder,
      });

      if (!verified.verified) {
        throw new Error('Payment could not be verified by backend.');
      }

      let smsSent = Boolean(verified.smsQueued);
      if (!smsSent && sendSmsWithOrder && normalizedPhone) {
        const planTitle = planId === 'plus' ? 'KaamSetu Plus' : 'CSC / Jan Seva Partner';
        const smsRes = await sendPlanSmsNotification({
          mobileNumber: normalizedPhone,
          message: `KaamSetu: ${planTitle} (${cycle}) is now active (Ref: ${verified.txId}).`,
          txId: verified.txId,
          orderId: verified.orderId,
        });
        smsSent = smsRes.queued;
      }

      onSelectPlan(planId, cycle, {
        txId: verified.txId,
        amountInr: verified.amountInr,
        paymentMode: verified.paymentMode,
      });

      const notes: string[] = [];
      if (verified.emailQueued) notes.push('Email receipt queued');
      if (smsSent && normalizedPhone) notes.push(`SMS sent to ${normalizedPhone}`);
      setPaymentNotice(
        `${planId === 'plus' ? 'KaamSetu Plus' : 'CSC / Jan Seva Partner'} is now active (₹${
          verified.amountInr
        } · Ref ${verified.txId})${notes.length > 0 ? ` · ${notes.join(' · ')}.` : '.'}`
      );
      scrollTop();
    } catch (err) {
      setPaymentError(
        err instanceof Error ? err.message : 'Unable to complete subscription checkout right now.'
      );
      scrollTop();
    } finally {
      setProcessingPlan(null);
    }
  };

  return (
    <ScrollView ref={scrollRef} style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>{strings.plans.heading}</Text>
      <Text style={styles.sub}>{strings.plans.sub}</Text>

      {paywallReason ? (
        <View style={styles.paywallAlert}>
          <Ionicons name="lock-closed-outline" size={16} color={COLORS.onWarningContainer} />
          <Text style={styles.paywallText}>{paywallReason}</Text>
        </View>
      ) : null}

      {paymentNotice ? (
        <View style={styles.successBanner}>
          <Ionicons name="checkmark-circle-outline" size={16} color={COLORS.onSuccessContainer} />
          <Text style={styles.successText}>{paymentNotice}</Text>
        </View>
      ) : null}

      {paymentError ? <Text style={styles.errorText}>{paymentError}</Text> : null}

      {/* Monthly / Yearly Toggle */}
      <View style={styles.cycleRow}>
        {(['monthly', 'yearly'] as const).map((c) => (
          <TouchableOpacity
            key={c}
            style={[styles.cycleBtn, cycle === c && styles.cycleBtnActive]}
            onPress={() => setCycle(c)}
          >
            <Text style={[styles.cycleText, cycle === c && styles.cycleTextActive]}>
              {c === 'monthly' ? strings.plans.monthly : strings.plans.yearly}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Checkout Details synced with Express / Spring Boot Payments + Email + SMS Microservice */}
      <View style={styles.usageCard}>
        <Text style={styles.usageTitle}>
          Payment, Mobile &amp; Receipt ({gatewayCfg?.liveMode ? 'Razorpay Live' : 'Sandbox Checkout'})
        </Text>
        <TextInput
          style={styles.emailInput}
          value={mobilePhone}
          onChangeText={setMobilePhone}
          keyboardType="phone-pad"
          placeholder={
            config.requireMobileForPlan
              ? 'Mobile Number (+91 / 10 digits) — Required for plans'
              : 'Optional Mobile Number (+91) for SMS plan alerts'
          }
          placeholderTextColor={COLORS.onSurfaceVariant}
        />
        {config.smsNotificationsEnabled !== false && (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Send plan activation &amp; renewal SMS</Text>
            <Switch value={smsOptIn} onValueChange={setSmsOptIn} />
          </View>
        )}
        <TextInput
          style={styles.emailInput}
          value={receiptEmail}
          onChangeText={setReceiptEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          placeholder="Optional email for activation receipt"
          placeholderTextColor={COLORS.onSurfaceVariant}
        />
        <TouchableOpacity style={styles.saveContactBtn} onPress={handleSaveContact}>
          <Text style={styles.saveContactText}>{strings.plans.saveContactBtn}</Text>
        </TouchableOpacity>
        {contactNotice ? <Text style={styles.contactNotice}>{contactNotice}</Text> : null}

        {!gatewayCfg?.liveMode && (
          <View style={styles.methodRow}>
            {(['test_upi', 'test_card'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                style={[styles.methodChip, sandboxMethod === m && styles.methodChipActive]}
                onPress={() => setSandboxMethod(m)}
              >
                <Text
                  style={[
                    styles.methodChipText,
                    sandboxMethod === m && styles.methodChipTextActive,
                  ]}
                >
                  {m === 'test_upi' ? 'Test UPI (₹ Instant)' : 'Test Card (Demo)'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Usage Summary */}
      <View style={styles.usageCard}>
        <Text style={styles.usageTitle}>{strings.plans.usageTitle}</Text>
        <View style={styles.usageRow}>
          <Text style={styles.usageItem}>
            {strings.plans.docScans}: {subscription.docScansUsed}
            {subscription.planId === 'free' ? ` / ${config.freeDocScanLimit}` : ' (∞)'}
          </Text>
          <Text style={styles.usageItem}>
            {strings.plans.voiceQuestions}: {subscription.voiceQueriesUsed}
            {subscription.planId === 'free' ? ` / ${config.freeVoiceQueryLimit}` : ' (∞)'}
          </Text>
        </View>
      </View>

      {/* Plan Cards rendered dynamically from Admin planServices matrix */}
      {plans.map((plan) => {
        const isCurrent = subscription.planId === plan.id && subscription.status === 'active';
        const isBusy = processingPlan === plan.id;
        return (
          <View
            key={plan.id}
            style={[styles.planCard, isCurrent && styles.planCardHighlight]}
          >
            <View style={styles.planHeader}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.planTitle}>{plan.title}</Text>
                {isCurrent ? (
                  <View style={styles.activePill}>
                    <Text style={styles.activePillText}>{strings.plans.currentPlan}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.planPrice}>
                {plan.price === 0
                  ? '₹0'
                  : `₹${plan.price}/${cycle === 'yearly' ? 'yr' : 'mo'}`}
              </Text>
            </View>
            <View style={styles.perkList}>
              {plan.perks.map((perk) => (
                <View key={perk} style={styles.perkRow}>
                  <Ionicons name="checkmark-circle" size={15} color={COLORS.primary} />
                  <Text style={styles.perkText}>{perk}</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity
              style={[
                styles.planBtn,
                isCurrent ? styles.planBtnActive : plan.id === 'free' ? styles.planBtnOutline : null,
              ]}
              disabled={isCurrent || processingPlan !== null}
              onPress={() => void handleActivate(plan.id)}
            >
              {isBusy ? (
                <ActivityIndicator size="small" color={COLORS.onPrimary} />
              ) : (
                <Text
                  style={[
                    styles.planBtnText,
                    isCurrent || plan.id === 'free' ? styles.planBtnTextDark : null,
                  ]}
                >
                  {isCurrent
                    ? strings.plans.currentPlan
                    : plan.id === 'free'
                      ? strings.plans.switchFree
                      : `${strings.plans.activatePlan} (₹${plan.price})`}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        );
      })}

      {config.supportEmail || config.supportPhone ? (
        <View style={styles.usageCard}>
          <Text style={styles.usageTitle}>Billing &amp; Helpline Support</Text>
          {config.supportEmail ? <Text style={styles.perkText}>Email: {config.supportEmail}</Text> : null}
          {config.supportPhone ? <Text style={styles.perkText}>Helpline: {config.supportPhone}</Text> : null}
        </View>
      ) : null}

      <TouchableOpacity style={styles.backBtn} onPress={onBackHome}>
        <Text style={styles.backBtnText}>{strings.plans.backHome}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 12, paddingBottom: 28 },
  heading: { fontSize: 22, fontWeight: '700', color: COLORS.onSurface },
  sub: { fontSize: 13, lineHeight: 19, color: COLORS.onSurfaceVariant },
  paywallAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.warningContainer,
    borderRadius: RADII.md,
    padding: 12,
  },
  paywallText: { flex: 1, fontSize: 12, fontWeight: '600', color: COLORS.onWarningContainer },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successContainer,
    borderRadius: RADII.md,
    padding: 12,
  },
  successText: { flex: 1, fontSize: 12, fontWeight: '600', color: COLORS.onSuccessContainer },
  errorText: { fontSize: 12, fontWeight: '600', color: COLORS.error },
  cycleRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  cycleBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  cycleBtnActive: { backgroundColor: COLORS.primary },
  cycleText: { fontSize: 12, fontWeight: '700', color: COLORS.onSurfaceVariant },
  cycleTextActive: { color: COLORS.onPrimary },
  usageCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 12,
    gap: 8,
  },
  usageTitle: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  usageRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  usageItem: { fontSize: 12, color: COLORS.onSurface, fontWeight: '600' },
  emailInput: {
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.onSurface,
    backgroundColor: COLORS.surfaceLow,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  switchLabel: { flex: 1, fontSize: 12, color: COLORS.onSurfaceVariant, fontWeight: '600' },
  saveContactBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryTint,
  },
  saveContactText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  contactNotice: { fontSize: 11, fontWeight: '600', color: COLORS.onSuccessContainer },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodChip: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    backgroundColor: COLORS.surfaceLow,
    alignItems: 'center',
  },
  methodChipActive: { backgroundColor: COLORS.primaryTint, borderColor: COLORS.primary },
  methodChipText: { fontSize: 11, fontWeight: '600', color: COLORS.onSurfaceVariant },
  methodChipTextActive: { color: COLORS.primary, fontWeight: '700' },
  planCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    gap: 10,
  },
  planCardHighlight: {
    borderColor: COLORS.primary,
    borderWidth: 2,
  },
  planHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  planTitle: { fontSize: 16, fontWeight: '700', color: COLORS.onSurface },
  activePill: {
    backgroundColor: COLORS.successContainer,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  activePillText: { fontSize: 10, fontWeight: '700', color: COLORS.onSuccessContainer },
  planPrice: { fontSize: 18, fontWeight: '800', color: COLORS.primary },
  perkList: { gap: 6 },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  perkText: { fontSize: 12, color: COLORS.onSurfaceVariant, flex: 1 },
  planBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 11,
    borderRadius: RADII.sm,
    alignItems: 'center',
    marginTop: 4,
  },
  planBtnActive: {
    backgroundColor: COLORS.successContainer,
  },
  planBtnOutline: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  planBtnText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '700' },
  planBtnTextDark: { color: COLORS.onSurface },
  backBtn: { alignItems: 'center', paddingVertical: 10 },
  backBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
});
