import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import {
  getMobilePlanPriceInr,
  type MobileBillingCycle,
  type MobileMonetizationConfig,
  type MobilePlanId,
  type MobileSubscriptionState,
} from '../data/monetization';
import type { MobileStrings } from '../data/i18n';

interface PlansScreenProps {
  config: MobileMonetizationConfig;
  subscription: MobileSubscriptionState;
  paywallReason: string | null;
  onSelectPlan: (planId: MobilePlanId, cycle: MobileBillingCycle) => void;
  onBackHome: () => void;
  strings: MobileStrings;
}

export function PlansScreen({
  config,
  subscription,
  paywallReason,
  onSelectPlan,
  onBackHome,
  strings,
}: PlansScreenProps) {
  const [cycle, setCycle] = useState<MobileBillingCycle>(subscription.billingCycle);

  const plans: Array<{
    id: MobilePlanId;
    title: string;
    price: number;
    perks: string[];
    highlight?: boolean;
  }> = [
    {
      id: 'free',
      title: strings.plans.freeTitle,
      price: 0,
      perks: [
        'Browse all Central & State schemes (Vector DB)',
        `${config.freeDocScanLimit} AI document scan / month`,
        `${config.freeVoiceQueryLimit} voice questions / month`,
      ],
    },
    {
      id: 'plus',
      title: strings.plans.plusTitle,
      price: getMobilePlanPriceInr('plus', cycle, config),
      highlight: true,
      perks: [
        'Unlimited camera & gallery document scans',
        'Unlimited multilingual voice guidance',
        'Live .gov.in official rules verification',
        'Private Document Vault (save & reuse verified papers)',
      ],
    },
    {
      id: 'csc_partner',
      title: strings.plans.cscTitle,
      price: getMobilePlanPriceInr('csc_partner', cycle, config),
      perks: [
        'Everything in KaamSetu Plus',
        'Multi-applicant CSC / Jan Seva workflow',
        'Priority official portal checks',
      ],
    },
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>{strings.plans.heading}</Text>
      <Text style={styles.sub}>{strings.plans.sub}</Text>

      {paywallReason ? (
        <View style={styles.paywallAlert}>
          <Ionicons name="lock-closed-outline" size={16} color={COLORS.onWarningContainer} />
          <Text style={styles.paywallText}>{paywallReason}</Text>
        </View>
      ) : null}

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

      {/* Plan Cards */}
      {plans.map((plan) => {
        const isCurrent = subscription.planId === plan.id;
        return (
          <View
            key={plan.id}
            style={[styles.planCard, plan.highlight && styles.planCardHighlight]}
          >
            <View style={styles.planHeader}>
              <Text style={styles.planTitle}>{plan.title}</Text>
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
              disabled={isCurrent}
              onPress={() => onSelectPlan(plan.id, cycle)}
            >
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
                    : strings.plans.activatePlan}
              </Text>
            </TouchableOpacity>
          </View>
        );
      })}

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
    gap: 6,
  },
  usageTitle: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  usageRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  usageItem: { fontSize: 12, color: COLORS.onSurface, fontWeight: '600' },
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
  planHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planTitle: { fontSize: 16, fontWeight: '700', color: COLORS.onSurface },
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
