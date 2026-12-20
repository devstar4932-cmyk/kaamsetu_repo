import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from './src/theme';
import {
  FALLBACK_OFFLINE_SCHEMES,
  MOBILE_LANGUAGES,
  redactMobilePii,
  type MobileScheme,
} from './src/data/schemes';
import { getMobileStrings } from './src/data/i18n';
import {
  canUseMobileFeature,
  createDefaultMobileSubscription,
  DEFAULT_MOBILE_MONETIZATION_CONFIG,
  normalizeMobileSubscriptionForMonth,
  type MobileBillingCycle,
  type MobileGatedFeature,
  type MobileMonetizationConfig,
  type MobilePaymentMode,
  type MobilePlanId,
  type MobileSubscriptionState,
} from './src/data/monetization';
import { fetchMonetizationConfig, fetchSchemes } from './src/api/client';
import { HomeScreen, type MobileTabTarget } from './src/screens/HomeScreen';
import { DirectoryScreen } from './src/screens/DirectoryScreen';
import { VoiceScreen } from './src/screens/VoiceScreen';
import { DocumentScreen, type MobileSavedDoc } from './src/screens/DocumentScreen';
import { ReportScreen } from './src/screens/ReportScreen';
import { PlansScreen } from './src/screens/PlansScreen';

export default function App() {
  const [route, setRoute] = useState<MobileTabTarget>('home');
  const [schemes, setSchemes] = useState<MobileScheme[]>(FALLBACK_OFFLINE_SCHEMES);
  const [catalogSource, setCatalogSource] = useState<'live' | 'offline'>('offline');
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [schemeId, setSchemeId] = useState<string>(FALLBACK_OFFLINE_SCHEMES[0].id);
  const [hasExplicitSchemeSelection, setHasExplicitSchemeSelection] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [langIndex, setLangIndex] = useState(0);

  const [monetizationConfig, setMonetizationConfig] = useState<MobileMonetizationConfig>(
    DEFAULT_MOBILE_MONETIZATION_CONFIG
  );
  const [subscription, setSubscription] = useState<MobileSubscriptionState>(() =>
    createDefaultMobileSubscription()
  );
  const [paywallReason, setPaywallReason] = useState<string | null>(null);
  const [savedDocs, setSavedDocs] = useState<MobileSavedDoc[]>([]);

  const syncFromBackend = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [schemeRes, configRes] = await Promise.all([
        fetchSchemes(),
        fetchMonetizationConfig().catch(() => DEFAULT_MOBILE_MONETIZATION_CONFIG),
      ]);
      if (schemeRes.schemes.length > 0) {
        setSchemes(schemeRes.schemes);
        setCatalogSource('live');
        setSchemeId((prev) =>
          schemeRes.schemes.some((s) => s.id === prev) ? prev : schemeRes.schemes[0].id
        );
      }
      setMonetizationConfig(configRes);
    } catch {
      setCatalogSource('offline');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void syncFromBackend();
  }, [syncFromBackend]);

  const activeScheme = useMemo(
    () => schemes.find((s) => s.id === schemeId) ?? schemes[0] ?? FALLBACK_OFFLINE_SCHEMES[0],
    [schemes, schemeId]
  );
  const activeLanguage = MOBILE_LANGUAGES[langIndex];
  const strings = useMemo(() => getMobileStrings(activeLanguage.code), [activeLanguage.code]);

  const handleSelectScheme = (id: string, destination: 'voice' | 'document' | 'report') => {
    setSchemeId(id);
    setHasExplicitSchemeSelection(true);
    setRoute(destination);
  };

  const handleClearSession = () => {
    setHasExplicitSchemeSelection(false);
    setSessionVersion((v) => v + 1);
    setSchemeId(schemes[0]?.id ?? FALLBACK_OFFLINE_SCHEMES[0].id);
  };

  const cycleLanguage = () => {
    setLangIndex((prev) => (prev + 1) % MOBILE_LANGUAGES.length);
  };

  const handleCheckFeatureAccess = (feature: MobileGatedFeature): boolean => {
    const decision = canUseMobileFeature(feature, subscription, monetizationConfig);
    if (!decision.allowed) {
      setPaywallReason(decision.reason || 'Upgrade to KaamSetu Plus to continue.');
      setRoute('plans');
      return false;
    }
    return true;
  };

  const handleRecordUsage = (feature: MobileGatedFeature) => {
    setSubscription((prev) => {
      const normalized = normalizeMobileSubscriptionForMonth(prev);
      if (feature === 'document_scan') {
        return { ...normalized, docScansUsed: normalized.docScansUsed + 1 };
      }
      if (feature === 'voice_query') {
        return { ...normalized, voiceQueriesUsed: normalized.voiceQueriesUsed + 1 };
      }
      if (feature === 'official_verify') {
        return { ...normalized, officialChecksUsed: normalized.officialChecksUsed + 1 };
      }
      return normalized;
    });
  };

  const handleSelectPlan = (
    planId: MobilePlanId,
    billingCycle: MobileBillingCycle,
    paymentMeta?: { txId?: string; amountInr?: number; paymentMode?: MobilePaymentMode }
  ) => {
    setSubscription((prev) => ({
      ...normalizeMobileSubscriptionForMonth(prev),
      planId,
      billingCycle,
      status: 'active',
      amountInr: paymentMeta?.amountInr ?? prev.amountInr,
      paymentMode: paymentMeta?.paymentMode ?? prev.paymentMode,
      lastTxId: paymentMeta?.txId ?? prev.lastTxId,
    }));
    setPaywallReason(null);
  };

  const handleSchemeDiscovered = (discovered: MobileScheme) => {
    setSchemes((prev) => {
      const exists = prev.some((s) => s.id === discovered.id);
      return exists
        ? prev.map((s) => (s.id === discovered.id ? discovered : s))
        : [discovered, ...prev];
    });
  };

  const handleSaveToVault = (doc: {
    label: string;
    schemeName: string;
    excerptLines: string[];
    fields: Array<{
      id: string;
      label: string;
      value: string;
      confidence: number;
      pageRef: string;
      needsCheck: boolean;
      helperNote?: string;
    }>;
  }) => {
    const newEntry: MobileSavedDoc = {
      id: `vault_${Date.now()}`,
      label: redactMobilePii(doc.label).slice(0, 80),
      schemeName: doc.schemeName,
      excerptLines: doc.excerptLines.slice(0, 10).map((l) => redactMobilePii(l)),
      fields: doc.fields.slice(0, 15).map((f) => ({
        ...f,
        value: redactMobilePii(f.value),
      })),
      savedAtLabel: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    };
    setSavedDocs((prev) => [newEntry, ...prev].slice(0, 30));
  };

  const handleDeleteFromVault = (id: string) => {
    setSavedDocs((prev) => prev.filter((d) => d.id !== id));
  };

  const canUseVault = canUseMobileFeature(
    'document_vault',
    subscription,
    monetizationConfig
  ).allowed;

  const canUseLiveVoice = canUseMobileFeature(
    'live_voice',
    subscription,
    monetizationConfig
  ).allowed;

  const tabs: Array<{ key: MobileTabTarget; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
    { key: 'home', label: strings.tabs.home, icon: 'home-outline' },
    { key: 'schemes', label: strings.tabs.schemes, icon: 'grid-outline' },
    { key: 'voice', label: strings.tabs.voice, icon: 'mic-outline' },
    { key: 'report', label: strings.tabs.report, icon: 'document-text-outline' },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />

      {/* Top Sticky App Bar */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.brand} onPress={() => setRoute('home')}>
          <View style={styles.logoMark}>
            <Text style={styles.logoText}>KS</Text>
          </View>
          <View>
            <Text style={styles.brandTitle}>KaamSetu</Text>
            <Text style={styles.brandSub}>{strings.brandSub}</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.planChip, subscription.planId !== 'free' && styles.planChipPaid]}
            onPress={() => {
              setPaywallReason(null);
              setRoute('plans');
            }}
          >
            <Ionicons
              name={subscription.planId !== 'free' ? 'star' : 'sparkles-outline'}
              size={13}
              color={subscription.planId !== 'free' ? COLORS.onPrimary : COLORS.primary}
            />
            <Text
              style={[
                styles.planChipText,
                subscription.planId !== 'free' && styles.planChipTextPaid,
              ]}
            >
              {subscription.planId === 'plus'
                ? 'Plus'
                : subscription.planId === 'csc_partner'
                  ? 'CSC'
                  : strings.plansButton}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.langPill} onPress={cycleLanguage}>
            <Ionicons name="language" size={15} color={COLORS.primary} />
            <Text style={styles.langText}>{activeLanguage.native}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Independent AI Assistant Notice Bar */}
      <View style={styles.noticeBar}>
        <Text style={styles.noticeText}>
          {monetizationConfig.noticeMessage && monetizationConfig.noticeMessage.trim()
            ? monetizationConfig.noticeMessage.trim()
            : strings.noticeText}
        </Text>
      </View>

      {monetizationConfig.maintenanceMode ? (
        <View style={styles.maintenanceBar}>
          <Text style={styles.maintenanceText}>
            {monetizationConfig.maintenanceMessage && monetizationConfig.maintenanceMessage.trim()
              ? monetizationConfig.maintenanceMessage.trim()
              : 'Scheduled platform maintenance is underway. Core checklists remain available.'}
          </Text>
        </View>
      ) : null}

      {/* Active Screen */}
      <View style={styles.body}>
        {route === 'home' && (
          <HomeScreen
            schemes={schemes}
            activeScheme={activeScheme}
            hasActiveSession={hasExplicitSchemeSelection}
            catalogSource={catalogSource}
            loadingCatalog={loadingCatalog}
            onRetrySync={() => void syncFromBackend()}
            onSelectScheme={handleSelectScheme}
            onClearSession={handleClearSession}
            onNavigateTab={setRoute}
            strings={strings}
          />
        )}
        {route === 'schemes' && (
          <DirectoryScreen
            schemes={schemes}
            loadingCatalog={loadingCatalog}
            onRefreshCatalog={() => void syncFromBackend()}
            onSelectScheme={handleSelectScheme}
            onSchemeDiscovered={handleSchemeDiscovered}
            onCheckFeatureAccess={handleCheckFeatureAccess}
            strings={strings}
          />
        )}
        {route === 'voice' && (
          <VoiceScreen
            schemes={schemes}
            activeScheme={activeScheme}
            hasExplicitScheme={hasExplicitSchemeSelection}
            sessionVersion={sessionVersion}
            language={activeLanguage}
            canUseLiveVoice={canUseLiveVoice}
            onSelectVoiceScheme={(id) => {
              if (id === 'general') {
                setHasExplicitSchemeSelection(false);
              } else {
                setSchemeId(id);
                setHasExplicitSchemeSelection(true);
              }
            }}
            onClearSession={handleClearSession}
            onCheckFeatureAccess={handleCheckFeatureAccess}
            onRecordUsage={handleRecordUsage}
            strings={strings}
          />
        )}
        {route === 'document' && (
          <DocumentScreen
            activeScheme={activeScheme}
            languageName={activeLanguage.label}
            onConfirmToReport={() => setRoute('report')}
            onCheckFeatureAccess={handleCheckFeatureAccess}
            onRecordUsage={handleRecordUsage}
            canUseVault={canUseVault}
            savedDocs={savedDocs}
            onSaveToVault={handleSaveToVault}
            onDeleteFromVault={handleDeleteFromVault}
            strings={strings}
          />
        )}
        {route === 'report' && (
          <ReportScreen
            activeScheme={activeScheme}
            language={activeLanguage}
            onCheckFeatureAccess={handleCheckFeatureAccess}
            onRecordUsage={handleRecordUsage}
            strings={strings}
          />
        )}
        {route === 'plans' && (
          <PlansScreen
            config={monetizationConfig}
            subscription={subscription}
            paywallReason={paywallReason}
            onSelectPlan={handleSelectPlan}
            onBackHome={() => setRoute('home')}
            strings={strings}
          />
        )}
      </View>

      {/* Fixed 4-Tab Bottom Navigation Bar */}
      <View style={styles.tabBar}>
        {tabs.map((tab) => {
          const active = route === tab.key || (tab.key === 'report' && route === 'document');
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.tabItem}
              onPress={() => setRoute(tab.key)}
            >
              <Ionicons
                name={tab.icon}
                size={21}
                color={active ? COLORS.primary : COLORS.onSurfaceVariant}
              />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.surfaceLowest },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.outlineVariant,
    gap: 8,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '800' },
  brandTitle: { fontSize: 16, fontWeight: '800', color: COLORS.primary },
  brandSub: { fontSize: 11, color: COLORS.onSurfaceVariant },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  planChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primaryTint,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  planChipPaid: { backgroundColor: COLORS.primary },
  planChipText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  planChipTextPaid: { color: COLORS.onPrimary },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  langText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  noticeBar: {
    backgroundColor: COLORS.surfaceLow,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.outlineVariant,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  noticeText: { fontSize: 11, color: COLORS.onSurfaceVariant, lineHeight: 15 },
  maintenanceBar: {
    backgroundColor: COLORS.warningContainer,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.outlineVariant,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  maintenanceText: { fontSize: 11, fontWeight: '600', color: COLORS.onWarningContainer },
  body: { flex: 1, backgroundColor: COLORS.surface },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceLowest,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
    paddingVertical: 8,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabLabel: { fontSize: 11, fontWeight: '600', color: COLORS.onSurfaceVariant },
  tabLabelActive: { color: COLORS.primary, fontWeight: '700' },
});
