import React, { useEffect, useMemo, useState } from 'react';
import {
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
  getMobileDocCategoryLabel,
  getMobilePlanPriceInr,
  getMobileServicesForPlan,
  isMobilePaidPlan,
  normalizeMobilePhoneNumber,
  type MobileMonetizationConfig,
  type MobilePlanId,
  type MobileSavedDoc,
  type MobileSubscriptionState,
  type MobileUserContact,
} from '../data/monetization';
import type { MobileBillingReceipt, MobileWorkHistoryEntry } from '../data/storage';
import type { MobileLanguage } from '../data/schemes';

interface ProfileScreenProps {
  language: MobileLanguage;
  subscription: MobileSubscriptionState;
  config: MobileMonetizationConfig;
  userContact: MobileUserContact;
  workHistory: MobileWorkHistoryEntry[];
  billingHistory: MobileBillingReceipt[];
  savedDocs: MobileSavedDoc[];
  schemeCount: number;
  onResumeSession: (schemeId: string, destination: 'intake' | 'report') => void;
  onDeleteHistoryItem: (schemeId: string) => void;
  onDeleteVaultDoc: (docId: string) => void;
  onSaveUserContact: (contact: MobileUserContact) => void;
  onOpenPlans: () => void;
  onOpenDirectory: () => void;
  onOpenScanner: () => void;
}

function getPlanTitle(planId: MobilePlanId): string {
  if (planId === 'csc_partner') return 'CSC / Jan Seva Partner';
  if (planId === 'plus') return 'KaamSetu Plus';
  return 'Free Citizen';
}

function formatDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return 'Recent';
  }
}

export function ProfileScreen({
  language,
  subscription,
  config,
  userContact,
  workHistory,
  billingHistory,
  savedDocs,
  schemeCount,
  onResumeSession,
  onDeleteHistoryItem,
  onDeleteVaultDoc,
  onSaveUserContact,
  onOpenPlans,
  onOpenDirectory,
  onOpenScanner,
}: ProfileScreenProps) {
  const [filter, setFilter] = useState<'all' | 'in_progress' | 'ready_to_submit'>('all');
  const [mobileDraft, setMobileDraft] = useState(userContact.mobileNumber || '');
  const [emailDraft, setEmailDraft] = useState(userContact.receiptEmail || '');
  const [smsOptIn, setSmsOptIn] = useState(userContact.smsOptIn);
  const [emailOptIn, setEmailOptIn] = useState(userContact.emailOptIn);
  const [contactMsg, setContactMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setMobileDraft(userContact.mobileNumber || '');
    setEmailDraft(userContact.receiptEmail || '');
    setSmsOptIn(userContact.smsOptIn);
    setEmailOptIn(userContact.emailOptIn);
  }, [
    userContact.mobileNumber,
    userContact.receiptEmail,
    userContact.smsOptIn,
    userContact.emailOptIn,
  ]);

  const paid = isMobilePaidPlan(subscription);
  const activeServices = useMemo(
    () => getMobileServicesForPlan(subscription.planId, config),
    [subscription.planId, config]
  );
  const filteredHistory = useMemo(() => {
    return [...workHistory]
      .filter((item) => filter === 'all' || item.status === filter)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [workHistory, filter]);

  const readyCount = workHistory.filter((i) => i.status === 'ready_to_submit').length;
  const activePrice = getMobilePlanPriceInr(subscription.planId, subscription.billingCycle, config);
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

  const handleSaveContact = () => {
    setContactMsg(null);
    const trimmedPhone = mobileDraft.trim();
    let normalizedPhone = '';
    if (trimmedPhone) {
      const check = normalizeMobilePhoneNumber(trimmedPhone);
      if (!check.valid) {
        setContactMsg({
          kind: 'err',
          text: check.error || 'Enter a valid 10-digit Indian mobile number.',
        });
        return;
      }
      normalizedPhone = check.normalized;
    }
    onSaveUserContact({
      mobileNumber: normalizedPhone,
      receiptEmail: emailDraft.trim(),
      smsOptIn,
      emailOptIn,
    });
    setMobileDraft(normalizedPhone);
    setContactMsg({ kind: 'ok', text: 'Contact preferences saved on this device.' });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Identity Card */}
      <View style={styles.identityCard}>
        <View style={styles.avatar}>
          <Ionicons name="person" size={24} color={COLORS.onPrimary} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <View style={styles.nameRow}>
            <Text style={styles.nameText}>Citizen Profile</Text>
            <View style={[styles.planBadge, paid && styles.planBadgePaid]}>
              <Text style={[styles.planBadgeText, paid && styles.planBadgeTextPaid]}>
                {getPlanTitle(subscription.planId)}
              </Text>
            </View>
          </View>
          <Text style={styles.subText}>
            {userContact.mobileNumber || userContact.receiptEmail || 'Saved locally on device (SQLite)'}
          </Text>
          <Text style={styles.metaText}>
            {language.native} · {schemeCount} schemes synced
          </Text>
        </View>
      </View>

      {/* KPI Grid */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>ACTIVE PLAN</Text>
          <Text style={[styles.kpiValue, { color: COLORS.primary }]}>
            {subscription.planId === 'csc_partner'
              ? 'CSC'
              : subscription.planId === 'plus'
                ? 'Plus'
                : 'Free'}
          </Text>
          <Text style={styles.kpiHint}>
            {paid ? `₹${subscription.amountInr || activePrice}/${subscription.billingCycle}` : 'Free basics'}
          </Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>WORK HISTORY</Text>
          <Text style={styles.kpiValue}>{workHistory.length}</Text>
          <Text style={styles.kpiHint}>{readyCount} ready to submit</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>VAULT DOCS</Text>
          <Text style={styles.kpiValue}>{savedDocs.length}</Text>
          <Text style={styles.kpiHint}>Zero-PII reusable</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>THIS MONTH</Text>
          <Text style={styles.kpiValue}>
            {subscription.docScansUsed}/{subscription.voiceQueriesUsed}
          </Text>
          <Text style={styles.kpiHint}>Scans / Voice</Text>
        </View>
      </View>

      {/* Active Plan & Quotas */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <Ionicons name="card-outline" size={18} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Active Plan &amp; Usage</Text>
          </View>
          <View style={styles.statusPillOk}>
            <Text style={styles.statusPillOkText}>
              {subscription.status === 'active' ? 'Active' : 'Cancelled'}
            </Text>
          </View>
        </View>

        <View style={styles.metaGrid}>
          <View style={styles.metaCell}>
            <Text style={styles.metaCellLabel}>Plan</Text>
            <Text style={styles.metaCellValue}>{getPlanTitle(subscription.planId)}</Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaCellLabel}>Cycle</Text>
            <Text style={styles.metaCellValue}>
              {paid ? subscription.billingCycle : 'Free'}
            </Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaCellLabel}>Payment</Text>
            <Text style={styles.metaCellValue}>
              {subscription.paymentMode === 'free' ? 'None' : subscription.paymentMode}
            </Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaCellLabel}>Period</Text>
            <Text style={styles.metaCellValue}>{subscription.usageMonth}</Text>
          </View>
        </View>

        {/* Quota Progress */}
        <View style={styles.quotaWrap}>
          <View style={styles.quotaLabelRow}>
            <Text style={styles.quotaLabel}>AI Document Scans</Text>
            <Text style={styles.quotaValue}>
              {paid
                ? `${subscription.docScansUsed} used · Unlimited`
                : `${subscription.docScansUsed} / ${config.freeDocScanLimit}`}
            </Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${docPct}%` }]} />
          </View>
        </View>

        <View style={styles.quotaWrap}>
          <View style={styles.quotaLabelRow}>
            <Text style={styles.quotaLabel}>Voice &amp; Chat Queries</Text>
            <Text style={styles.quotaValue}>
              {paid
                ? `${subscription.voiceQueriesUsed} used · Unlimited`
                : `${subscription.voiceQueriesUsed} / ${config.freeVoiceQueryLimit}`}
            </Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${voicePct}%` }]} />
          </View>
        </View>

        <View style={styles.servicesWrap}>
          <Text style={styles.servicesHeading}>
            Included Services ({activeServices.length})
          </Text>
          {activeServices.slice(0, 5).map((svc) => (
            <View key={svc.key} style={styles.serviceRow}>
              <Ionicons name="checkmark-circle" size={14} color={COLORS.primary} />
              <Text style={styles.serviceText}>{svc.name}</Text>
            </View>
          ))}
        </View>

        <TouchableOpacity style={styles.primaryBtn} onPress={onOpenPlans}>
          <Text style={styles.primaryBtnText}>
            {paid ? 'Manage or switch plan' : 'Upgrade to Plus or CSC Partner'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Work History */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <Ionicons name="time-outline" size={18} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Work History</Text>
          </View>
          <Text style={styles.countText}>{workHistory.length} saved</Text>
        </View>

        <View style={styles.filterRow}>
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'in_progress', label: 'In progress' },
              { id: 'ready_to_submit', label: 'Ready' },
            ] as const
          ).map((tab) => (
            <TouchableOpacity
              key={tab.id}
              style={[styles.filterChip, filter === tab.id && styles.filterChipActive]}
              onPress={() => setFilter(tab.id)}
            >
              <Text
                style={[styles.filterChipText, filter === tab.id && styles.filterChipTextActive]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {filteredHistory.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {workHistory.length === 0
                ? 'No scheme checks saved yet'
                : 'No checks match this filter'}
            </Text>
            <Text style={styles.emptySub}>
              Answer intake questions or scan a paper photo to track your progress here offline.
            </Text>
            <TouchableOpacity style={styles.secondaryBtn} onPress={onOpenDirectory}>
              <Text style={styles.secondaryBtnText}>Browse schemes</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filteredHistory.map((item) => {
            const pct =
              item.totalCount > 0
                ? Math.min(100, Math.round((item.readyCount / item.totalCount) * 100))
                : 0;
            const isReady = item.status === 'ready_to_submit';
            return (
              <View key={item.schemeId} style={styles.historyItem}>
                <View style={styles.historyTop}>
                  <Text style={styles.historyMeta} numberOfLines={1}>
                    {item.stateLabel} · {item.sector}
                  </Text>
                  <View style={isReady ? styles.statusPillOk : styles.statusPillWarn}>
                    <Text style={isReady ? styles.statusPillOkText : styles.statusPillWarnText}>
                      {isReady ? 'Ready' : 'In progress'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.historyTitle}>{item.schemeName}</Text>
                <Text style={styles.historyDate}>Updated {formatDate(item.updatedAtMs)}</Text>

                <View style={styles.quotaLabelRow}>
                  <Text style={styles.quotaLabel}>
                    {item.readyCount}/{item.totalCount} checklist items ready
                  </Text>
                  <Text style={styles.quotaValue}>{pct}%</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${pct}%` }]} />
                </View>

                {item.docSummary ? (
                  <Text style={styles.docSummaryText} numberOfLines={1}>
                    Verified: {item.docSummary}
                  </Text>
                ) : null}

                <View style={styles.historyActions}>
                  <TouchableOpacity
                    style={styles.resumeBtn}
                    onPress={() => onResumeSession(item.schemeId, isReady ? 'report' : 'intake')}
                  >
                    <Text style={styles.resumeBtnText}>
                      {isReady ? 'Open report' : 'Resume check'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.deleteBtn}
                    onPress={() => onDeleteHistoryItem(item.schemeId)}
                  >
                    <Ionicons name="trash-outline" size={14} color={COLORS.error} />
                    <Text style={styles.deleteText}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Billing Receipts */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <Ionicons name="receipt-outline" size={18} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Plan Receipts</Text>
          </View>
          <Text style={styles.countText}>{billingHistory.length}</Text>
        </View>
        {billingHistory.length === 0 ? (
          <Text style={styles.emptySub}>
            No plan payments yet. Activated subscriptions and receipt IDs are stored here.
          </Text>
        ) : (
          billingHistory.map((tx) => (
            <View key={tx.txId} style={styles.receiptRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.receiptTitle}>
                  {getPlanTitle(tx.planId)} · {tx.billingCycle}
                </Text>
                <Text style={styles.receiptSub} numberOfLines={1}>
                  {tx.txId} · {formatDate(tx.createdAtMs)}
                </Text>
              </View>
              <Text style={styles.receiptAmt}>₹{tx.amountInr}</Text>
            </View>
          ))
        )}
      </View>

      {/* Saved Document Vault */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <Ionicons name="folder-outline" size={18} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Document Vault</Text>
          </View>
          <TouchableOpacity onPress={onOpenScanner}>
            <Text style={styles.linkText}>Open scanner</Text>
          </TouchableOpacity>
        </View>
        {savedDocs.length === 0 ? (
          <Text style={styles.emptySub}>
            No saved document extracts yet. Verified Zero-PII extracts appear here for reuse.
          </Text>
        ) : (
          savedDocs.map((doc) => (
            <View key={doc.id} style={styles.receiptRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.receiptTitle} numberOfLines={1}>
                  {doc.label}
                </Text>
                <Text style={styles.receiptSub} numberOfLines={1}>
                  {getMobileDocCategoryLabel(doc.category, language.code)} · {doc.savedAtLabel}
                </Text>
              </View>
              <TouchableOpacity onPress={() => onDeleteVaultDoc(doc.id)}>
                <Ionicons name="trash-outline" size={16} color={COLORS.error} />
              </TouchableOpacity>
            </View>
          ))
        )}
      </View>

      {/* Contact & Alert Preferences */}
      <View style={styles.card}>
        <View style={styles.titleRow}>
          <Ionicons name="notifications-outline" size={18} color={COLORS.primary} />
          <Text style={styles.cardTitle}>Contact &amp; Alerts</Text>
        </View>

        <Text style={styles.inputLabel}>Mobile Number (+91)</Text>
        <TextInput
          style={styles.input}
          value={mobileDraft}
          onChangeText={setMobileDraft}
          keyboardType="phone-pad"
          placeholder="9876543210 or +919876543210"
          placeholderTextColor={COLORS.onSurfaceVariant}
        />

        <Text style={styles.inputLabel}>Receipt Email (optional)</Text>
        <TextInput
          style={styles.input}
          value={emailDraft}
          onChangeText={setEmailDraft}
          keyboardType="email-address"
          autoCapitalize="none"
          placeholder="you@example.com"
          placeholderTextColor={COLORS.onSurfaceVariant}
        />

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>SMS plan &amp; deadline updates</Text>
          <Switch value={smsOptIn} onValueChange={setSmsOptIn} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Email readiness receipts</Text>
          <Switch value={emailOptIn} onValueChange={setEmailOptIn} />
        </View>

        {contactMsg ? (
          <View
            style={
              contactMsg.kind === 'ok' ? styles.feedbackOk : styles.feedbackErr
            }
          >
            <Text
              style={
                contactMsg.kind === 'ok' ? styles.feedbackOkText : styles.feedbackErrText
              }
            >
              {contactMsg.text}
            </Text>
          </View>
        ) : null}

        <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveContact}>
          <Text style={styles.primaryBtnText}>Save contact preferences</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 14, gap: 12, paddingBottom: 28 },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  nameText: { fontSize: 18, fontWeight: '800', color: COLORS.onSurface },
  planBadge: {
    backgroundColor: COLORS.surfaceContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  planBadgePaid: { backgroundColor: COLORS.primary },
  planBadgeText: { fontSize: 10, fontWeight: '700', color: COLORS.onSurfaceVariant },
  planBadgeTextPaid: { color: COLORS.onPrimary },
  subText: { fontSize: 12, color: COLORS.onSurfaceVariant },
  metaText: { fontSize: 11, fontWeight: '600', color: COLORS.primary },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpiCard: {
    width: '48%',
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 12,
    gap: 2,
  },
  kpiLabel: { fontSize: 10, fontWeight: '700', color: COLORS.onSurfaceVariant, letterSpacing: 0.4 },
  kpiValue: { fontSize: 18, fontWeight: '800', color: COLORS.onSurface },
  kpiHint: { fontSize: 11, color: COLORS.onSurfaceVariant },
  card: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 15,
    gap: 10,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.onSurface },
  countText: { fontSize: 11, fontWeight: '600', color: COLORS.onSurfaceVariant },
  linkText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  statusPillOk: {
    backgroundColor: COLORS.successContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  statusPillOkText: { fontSize: 10, fontWeight: '700', color: COLORS.onSuccessContainer },
  statusPillWarn: {
    backgroundColor: COLORS.warningContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  statusPillWarnText: { fontSize: 10, fontWeight: '700', color: COLORS.onWarningContainer },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 10,
  },
  metaCell: { width: '46%', gap: 2 },
  metaCellLabel: { fontSize: 10, color: COLORS.onSurfaceVariant },
  metaCellValue: { fontSize: 12, fontWeight: '700', color: COLORS.onSurface },
  quotaWrap: { gap: 4 },
  quotaLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quotaLabel: { fontSize: 12, color: COLORS.onSurfaceVariant },
  quotaValue: { fontSize: 11, fontWeight: '700', color: COLORS.onSurface },
  track: {
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceContainer,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: COLORS.primary, borderRadius: 4 },
  servicesWrap: {
    gap: 5,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
  },
  servicesHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.onSurfaceVariant,
    textTransform: 'uppercase',
  },
  serviceRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  serviceText: { fontSize: 12, color: COLORS.onSurface, flex: 1 },
  filterRow: { flexDirection: 'row', gap: 6 },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    backgroundColor: COLORS.surfaceLow,
  },
  filterChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  filterChipText: { fontSize: 11, fontWeight: '600', color: COLORS.onSurfaceVariant },
  filterChipTextActive: { color: COLORS.onPrimary },
  emptyBox: {
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontWeight: '700', color: COLORS.onSurface },
  emptySub: { fontSize: 12, color: COLORS.onSurfaceVariant, textAlign: 'center', lineHeight: 17 },
  historyItem: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 12,
    gap: 6,
  },
  historyTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  historyMeta: { fontSize: 11, fontWeight: '700', color: COLORS.primary, flex: 1 },
  historyTitle: { fontSize: 14, fontWeight: '700', color: COLORS.onSurface },
  historyDate: { fontSize: 11, color: COLORS.onSurfaceVariant },
  docSummaryText: {
    fontSize: 11,
    color: COLORS.onSurfaceVariant,
    backgroundColor: COLORS.surfaceLowest,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  historyActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  resumeBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.sm,
  },
  resumeBtnText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
  deleteText: { fontSize: 12, fontWeight: '600', color: COLORS.error },
  receiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 10,
  },
  receiptTitle: { fontSize: 12, fontWeight: '700', color: COLORS.onSurface },
  receiptSub: { fontSize: 11, color: COLORS.onSurfaceVariant },
  receiptAmt: { fontSize: 14, fontWeight: '800', color: COLORS.primary },
  inputLabel: { fontSize: 12, fontWeight: '600', color: COLORS.onSurface },
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.onSurface,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 12, color: COLORS.onSurface, flex: 1 },
  feedbackOk: {
    backgroundColor: COLORS.successContainer,
    borderRadius: RADII.sm,
    padding: 9,
  },
  feedbackOkText: { fontSize: 12, fontWeight: '600', color: COLORS.onSuccessContainer },
  feedbackErr: {
    backgroundColor: COLORS.warningContainer,
    borderRadius: RADII.sm,
    padding: 9,
  },
  feedbackErrText: { fontSize: 12, fontWeight: '600', color: COLORS.onWarningContainer },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '700' },
  secondaryBtn: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  secondaryBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
});
