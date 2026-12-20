import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from './src/theme';
import {
  evaluateMobileChecklist,
  FALLBACK_OFFLINE_SCHEMES,
  MOBILE_LANGUAGES,
  type MobileScheme,
  type MobileUploadedDoc,
} from './src/data/schemes';
import { getMobileStrings } from './src/data/i18n';
import {
  buildMobileSavedDocRecord,
  canUseMobileFeature,
  createDefaultMobileSubscription,
  DEFAULT_MOBILE_MONETIZATION_CONFIG,
  isMobileCatalogCacheFresh,
  normalizeMobileSubscriptionForMonth,
  type MobileBillingCycle,
  type MobileDataProviderSource,
  type MobileDocCategory,
  type MobileGatedFeature,
  type MobileMonetizationConfig,
  type MobilePaymentMode,
  type MobilePlanId,
  type MobileSavedDoc,
  type MobileSubscriptionState,
  type MobileUserContact,
} from './src/data/monetization';
import {
  loadCachedCatalogSnapshot,
  loadPersistedAnswers,
  loadPersistedApiBaseUrl,
  loadPersistedBillingHistory,
  loadPersistedContact,
  loadPersistedSubscription,
  loadPersistedVaultDocs,
  loadPersistedWorkHistory,
  saveCachedCatalogSnapshot,
  savePersistedAnswers,
  savePersistedApiBaseUrl,
  savePersistedBillingHistory,
  savePersistedContact,
  savePersistedSubscription,
  savePersistedVaultDocs,
  savePersistedWorkHistory,
  type MobileBillingReceipt,
  type MobileWorkHistoryEntry,
} from './src/data/storage';
import { SQLITE_MAX_VAULT_DOCS } from './src/data/sqliteSchema';
import {
  fetchCatalogBundle,
  getMobileApiBaseUrl,
  setMobileApiBaseUrl,
} from './src/api/client';
import { HomeScreen, type MobileTabTarget } from './src/screens/HomeScreen';
import { DirectoryScreen } from './src/screens/DirectoryScreen';
import { IntakeScreen } from './src/screens/IntakeScreen';
import { VoiceScreen } from './src/screens/VoiceScreen';
import { DocumentScreen } from './src/screens/DocumentScreen';
import { ReportScreen } from './src/screens/ReportScreen';
import { PlansScreen } from './src/screens/PlansScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';

const DEFAULT_USER_CONTACT: MobileUserContact = {
  mobileNumber: '',
  smsOptIn: true,
  emailOptIn: true,
  receiptEmail: '',
};

export default function App() {
  const [route, setRoute] = useState<MobileTabTarget>('home');
  const [schemes, setSchemes] = useState<MobileScheme[]>(FALLBACK_OFFLINE_SCHEMES);
  const [catalogSource, setCatalogSource] = useState<'live' | 'offline'>('offline');
  const [activeDataProviderSource, setActiveDataProviderSource] =
    useState<MobileDataProviderSource>('in_memory');
  const [backendBaseUrl, setBackendBaseUrl] = useState<string>(() => getMobileApiBaseUrl());
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [schemeId, setSchemeId] = useState<string>(FALLBACK_OFFLINE_SCHEMES[0].id);
  const [hasExplicitSchemeSelection, setHasExplicitSchemeSelection] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [langIndex, setLangIndex] = useState(0);
  const [quickSearchQuery, setQuickSearchQuery] = useState('');

  const [answersByScheme, setAnswersByScheme] = useState<Record<string, Record<string, number>>>({});
  const [docByScheme, setDocByScheme] = useState<Record<string, MobileUploadedDoc | null>>({});

  const [monetizationConfig, setMonetizationConfig] = useState<MobileMonetizationConfig>(
    DEFAULT_MOBILE_MONETIZATION_CONFIG
  );
  const [subscription, setSubscription] = useState<MobileSubscriptionState>(() =>
    createDefaultMobileSubscription()
  );
  const [userContact, setUserContact] = useState<MobileUserContact>(DEFAULT_USER_CONTACT);
  const [paywallReason, setPaywallReason] = useState<string | null>(null);
  const [savedDocs, setSavedDocs] = useState<MobileSavedDoc[]>([]);
  const [workHistory, setWorkHistory] = useState<MobileWorkHistoryEntry[]>([]);
  const [billingHistory, setBillingHistory] = useState<MobileBillingReceipt[]>([]);

  const syncFromBackend = useCallback(async (forceRefresh = false) => {
    setLoadingCatalog(true);
    try {
      const cached = await loadCachedCatalogSnapshot();
      const cachedNonce = !forceRefresh && cached ? cached.syncNonce : undefined;

      const bundle = await fetchCatalogBundle({ clientNonce: cachedNonce });
      setBackendBaseUrl(bundle.baseUrlUsed);
      setActiveDataProviderSource(bundle.activeSource);

      if (bundle.unchanged && cached && cached.schemes.length > 0) {
        const fresh = isMobileCatalogCacheFresh({
          cachedAtMs: cached.cachedAtMs,
          ttlMinutes: bundle.cacheTtlMinutes || cached.ttlMinutes,
          cachedNonce: cached.syncNonce,
          serverNonce: bundle.syncNonce,
        });
        if (fresh) {
          setSchemes(cached.schemes);
          setMonetizationConfig(cached.config);
          setCatalogSource('live');
          setSchemeId((prev) =>
            cached.schemes.some((s) => s.id === prev) ? prev : cached.schemes[0].id
          );
          return;
        }
      }

      if (bundle.schemes && bundle.schemes.length > 0) {
        setSchemes(bundle.schemes);
        setCatalogSource('live');
        setSchemeId((prev) =>
          bundle.schemes!.some((s) => s.id === prev) ? prev : bundle.schemes![0].id
        );
      }
      if (bundle.config) {
        setMonetizationConfig(bundle.config);
      }

      if (bundle.schemes && bundle.schemes.length > 0) {
        await saveCachedCatalogSnapshot({
          cachedAtMs: Date.now(),
          syncNonce: bundle.syncNonce,
          ttlMinutes: bundle.cacheTtlMinutes,
          activeSource: bundle.activeSource,
          schemes: bundle.schemes,
          config: bundle.config || monetizationConfig,
        });
      }
    } catch {
      const cached = await loadCachedCatalogSnapshot();
      if (cached && cached.schemes.length > 0) {
        setSchemes(cached.schemes);
        setMonetizationConfig(cached.config);
        setActiveDataProviderSource(cached.activeSource);
      }
      setCatalogSource('offline');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  // Hydrate offline storage immediately -> then sync live Path A / pgvector / Firestore bundle
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [
        storedUrl,
        storedSub,
        storedVault,
        storedAnswers,
        storedContact,
        storedCache,
        storedHistory,
        storedBilling,
      ] = await Promise.all([
        loadPersistedApiBaseUrl(),
        loadPersistedSubscription(),
        loadPersistedVaultDocs(),
        loadPersistedAnswers(),
        loadPersistedContact(),
        loadCachedCatalogSnapshot(),
        loadPersistedWorkHistory(),
        loadPersistedBillingHistory(),
      ]);

      if (!mounted) return;
      if (storedUrl) {
        const applied = setMobileApiBaseUrl(storedUrl);
        setBackendBaseUrl(applied);
      }
      if (storedSub) {
        setSubscription(normalizeMobileSubscriptionForMonth(storedSub));
      }
      if (storedVault) {
        setSavedDocs(storedVault);
      }
      if (storedAnswers) {
        setAnswersByScheme(storedAnswers);
      }
      if (storedContact) {
        setUserContact(storedContact);
      }
      if (storedHistory) {
        setWorkHistory(storedHistory);
      }
      if (storedBilling) {
        setBillingHistory(storedBilling);
      }
      if (storedCache && storedCache.schemes.length > 0) {
        setSchemes(storedCache.schemes);
        setMonetizationConfig(storedCache.config);
        setActiveDataProviderSource(storedCache.activeSource);
        setSchemeId((prev) =>
          storedCache.schemes.some((s) => s.id === prev) ? prev : storedCache.schemes[0].id
        );
      }
      await syncFromBackend(false);
    })();
    return () => {
      mounted = false;
    };
  }, [syncFromBackend]);

  const activeScheme = useMemo(
    () => schemes.find((s) => s.id === schemeId) ?? schemes[0] ?? FALLBACK_OFFLINE_SCHEMES[0],
    [schemes, schemeId]
  );
  const activeAnswers = useMemo(
    () => answersByScheme[activeScheme.id] || {},
    [answersByScheme, activeScheme.id]
  );
  const activeUploadedDoc = docByScheme[activeScheme.id] ?? null;

  const evaluatedChecklist = useMemo(
    () => evaluateMobileChecklist(activeScheme, activeAnswers, activeUploadedDoc),
    [activeScheme, activeAnswers, activeUploadedDoc]
  );

  const activeLanguage = MOBILE_LANGUAGES[langIndex];
  const strings = useMemo(() => getMobileStrings(activeLanguage.code), [activeLanguage.code]);

  const handleSelectScheme = (
    id: string,
    destination: 'intake' | 'voice' | 'document' | 'report'
  ) => {
    setSchemeId(id);
    setHasExplicitSchemeSelection(true);
    setRoute(destination);
  };

  const recordHistorySnapshot = useCallback(
    (
      scheme: MobileScheme,
      answers: Record<string, number>,
      doc: MobileUploadedDoc | null
    ) => {
      if (Object.keys(answers).length === 0 && !doc) return;
      const evaluated = evaluateMobileChecklist(scheme, answers, doc);
      const readyCount = evaluated.filter((item) => item.status === 'ready').length;
      const totalCount = evaluated.length;
      const docConfirmed = Boolean(doc?.confirmed);
      const docSummary = docConfirmed && doc
        ? `${doc.fileName}: ${doc.fields
            .slice(0, 2)
            .map((f) => `${f.label}=${f.value}`)
            .join(', ')}`
        : undefined;
      const entry: MobileWorkHistoryEntry = {
        schemeId: scheme.id,
        schemeName: scheme.name,
        stateLabel: scheme.stateLabel,
        sector: scheme.sector,
        readyCount,
        totalCount,
        docConfirmed,
        docSummary,
        status: totalCount > 0 && readyCount >= totalCount && docConfirmed ? 'ready_to_submit' : 'in_progress',
        languageCode: activeLanguage.code,
        updatedAtMs: Date.now(),
      };
      setWorkHistory((prev) => {
        const next = [entry, ...prev.filter((item) => item.schemeId !== scheme.id)].slice(0, 100);
        void savePersistedWorkHistory(next);
        return next;
      });
    },
    [activeLanguage.code]
  );

  const handleAnswerChange = (questionId: string, optionIndex: number) => {
    setAnswersByScheme((prev) => {
      const updatedMap = {
        ...(prev[activeScheme.id] || {}),
        [questionId]: optionIndex,
      };
      const next = {
        ...prev,
        [activeScheme.id]: updatedMap,
      };
      void savePersistedAnswers(next);
      recordHistorySnapshot(activeScheme, updatedMap, activeUploadedDoc);
      return next;
    });
  };

  const handleUploadedDocChange = (doc: MobileUploadedDoc | null) => {
    setDocByScheme((prev) => ({
      ...prev,
      [activeScheme.id]: doc,
    }));
    if (doc) {
      recordHistorySnapshot(activeScheme, activeAnswers, doc);
    }
  };

  const handleDeleteHistoryItem = (targetSchemeId: string) => {
    setWorkHistory((prev) => {
      const next = prev.filter((item) => item.schemeId !== targetSchemeId);
      void savePersistedWorkHistory(next);
      return next;
    });
    setAnswersByScheme((prev) => {
      const next = { ...prev };
      delete next[targetSchemeId];
      void savePersistedAnswers(next);
      return next;
    });
    setDocByScheme((prev) => {
      const next = { ...prev };
      delete next[targetSchemeId];
      return next;
    });
  };

  const handleClearSession = () => {
    setHasExplicitSchemeSelection(false);
    setSessionVersion((v) => v + 1);
    setSchemeId(schemes[0]?.id ?? FALLBACK_OFFLINE_SCHEMES[0].id);
  };

  const handleStartNewCheck = () => {
    setHasExplicitSchemeSelection(false);
    setSessionVersion((v) => v + 1);
    setRoute('home');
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
      let next = normalized;
      if (feature === 'document_scan') {
        next = { ...normalized, docScansUsed: normalized.docScansUsed + 1 };
      } else if (feature === 'voice_query') {
        next = { ...normalized, voiceQueriesUsed: normalized.voiceQueriesUsed + 1 };
      } else if (feature === 'official_verify') {
        next = { ...normalized, officialChecksUsed: normalized.officialChecksUsed + 1 };
      }
      void savePersistedSubscription(next);
      return next;
    });
  };

  const handleSelectPlan = (
    planId: MobilePlanId,
    billingCycle: MobileBillingCycle,
    paymentMeta?: { txId?: string; amountInr?: number; paymentMode?: MobilePaymentMode }
  ) => {
    setSubscription((prev) => {
      const next: MobileSubscriptionState = {
        ...normalizeMobileSubscriptionForMonth(prev),
        planId,
        billingCycle,
        status: 'active',
        amountInr: paymentMeta?.amountInr ?? prev.amountInr,
        paymentMode: paymentMeta?.paymentMode ?? prev.paymentMode,
        lastTxId: paymentMeta?.txId ?? prev.lastTxId,
      };
      void savePersistedSubscription(next);
      return next;
    });
    if (planId === 'plus' || planId === 'csc_partner') {
      const receipt: MobileBillingReceipt = {
        txId: paymentMeta?.txId || `mob_${Date.now()}`,
        planId,
        billingCycle,
        amountInr: paymentMeta?.amountInr ?? 0,
        paymentMode:
          paymentMeta?.paymentMode === 'razorpay' ||
          paymentMeta?.paymentMode === 'test_upi' ||
          paymentMeta?.paymentMode === 'test_card' ||
          paymentMeta?.paymentMode === 'admin_grant'
            ? paymentMeta.paymentMode
            : 'test_upi',
        status: 'succeeded',
        createdAtMs: Date.now(),
      };
      setBillingHistory((prev) => {
        const next = [receipt, ...prev.filter((r) => r.txId !== receipt.txId)].slice(0, 100);
        void savePersistedBillingHistory(next);
        return next;
      });
    }
    setPaywallReason(null);
  };

  const handleSaveUserContact = (contact: MobileUserContact) => {
    setUserContact(contact);
    void savePersistedContact(contact);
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
    category: MobileDocCategory;
    uploadedDoc: MobileUploadedDoc;
    scheme: Pick<MobileScheme, 'id' | 'name' | 'shortName'>;
  }) => {
    const newEntry = buildMobileSavedDocRecord(doc);
    setSavedDocs((prev) => {
      const next = [newEntry, ...prev].slice(0, SQLITE_MAX_VAULT_DOCS);
      void savePersistedVaultDocs(next);
      return next;
    });
  };

  const handleDeleteFromVault = (id: string) => {
    setSavedDocs((prev) => {
      const next = prev.filter((d) => d.id !== id);
      void savePersistedVaultDocs(next);
      return next;
    });
  };

  const handleSaveBackendUrl = (rawUrl: string) => {
    const applied = setMobileApiBaseUrl(rawUrl);
    setBackendBaseUrl(applied);
    void savePersistedApiBaseUrl(applied);
    void syncFromBackend(true);
  };

  const handleResetBackendUrl = () => {
    const applied = setMobileApiBaseUrl('');
    setBackendBaseUrl(applied);
    void savePersistedApiBaseUrl('');
    void syncFromBackend(true);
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

  const isFlowRoute = route === 'intake' || route === 'document' || route === 'report';
  const currentStep: 1 | 2 | 3 | 4 =
    route === 'intake' ? 2 : route === 'document' ? 3 : route === 'report' ? 4 : 1;

  const tabs: Array<{ key: MobileTabTarget; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
    { key: 'home', label: strings.tabs.home, icon: 'home-outline' },
    { key: 'schemes', label: strings.tabs.schemes, icon: 'grid-outline' },
    { key: 'voice', label: strings.tabs.voice, icon: 'mic-outline' },
    { key: 'report', label: strings.tabs.report, icon: 'document-text-outline' },
    { key: 'profile', label: strings.tabs.profile, icon: 'person-circle-outline' },
  ];

  const flowSteps: Array<{ num: 1 | 2 | 3 | 4; label: string; target: MobileTabTarget }> = [
    { num: 1, label: strings.stepHeader.step1, target: 'home' },
    { num: 2, label: strings.stepHeader.step2, target: 'intake' },
    { num: 3, label: strings.stepHeader.step3, target: 'document' },
    { num: 4, label: strings.stepHeader.step4, target: 'report' },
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
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.brandTitle}>KaamSetu</Text>
            <Text style={styles.brandSub} numberOfLines={1}>
              {isFlowRoute ? activeScheme.shortName : strings.brandSub}
            </Text>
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

      {/* 4-Step Progress Rail when inside Preparation Flow */}
      {isFlowRoute && (
        <View style={styles.progressBarWrap}>
          {flowSteps.map((step) => {
            const done = step.num < currentStep;
            const active = step.num === currentStep;
            return (
              <TouchableOpacity
                key={step.num}
                style={styles.progressStepItem}
                onPress={() => setRoute(step.target)}
              >
                <View
                  style={[
                    styles.stepDot,
                    done ? styles.stepDotDone : active ? styles.stepDotActive : null,
                  ]}
                >
                  {done ? (
                    <Ionicons name="checkmark" size={11} color={COLORS.onSuccessContainer} />
                  ) : (
                    <Text
                      style={[
                        styles.stepDotText,
                        active && { color: COLORS.onPrimary },
                      ]}
                    >
                      {step.num}
                    </Text>
                  )}
                </View>
                <Text
                  style={[styles.stepLabel, active && styles.stepLabelActive]}
                  numberOfLines={1}
                >
                  {step.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Independent AI Assistant Notice Bar (+ Optional Admin Notice Badge) */}
      <View style={styles.noticeBar}>
        {monetizationConfig.noticeBadgeText ? (
          <View style={styles.noticeBadge}>
            <Text style={styles.noticeBadgeText}>{monetizationConfig.noticeBadgeText}</Text>
          </View>
        ) : null}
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
            evaluatedChecklist={evaluatedChecklist}
            uploadedDoc={activeUploadedDoc}
            hasActiveSession={hasExplicitSchemeSelection}
            catalogSource={catalogSource}
            activeDataProviderSource={activeDataProviderSource}
            backendBaseUrl={backendBaseUrl}
            loadingCatalog={loadingCatalog}
            onRetrySync={() => void syncFromBackend(true)}
            onSaveBackendUrl={handleSaveBackendUrl}
            onResetBackendUrl={handleResetBackendUrl}
            onSelectScheme={handleSelectScheme}
            onQuickSearch={(q) => {
              setQuickSearchQuery(q);
              setRoute('schemes');
            }}
            onClearSession={handleClearSession}
            onNavigateTab={setRoute}
            strings={strings}
          />
        )}
        {route === 'schemes' && (
          <DirectoryScreen
            schemes={schemes}
            loadingCatalog={loadingCatalog}
            initialQuery={quickSearchQuery}
            onRefreshCatalog={() => void syncFromBackend(true)}
            onSelectScheme={handleSelectScheme}
            onSchemeDiscovered={handleSchemeDiscovered}
            onCheckFeatureAccess={handleCheckFeatureAccess}
            strings={strings}
          />
        )}
        {route === 'intake' && (
          <IntakeScreen
            activeScheme={activeScheme}
            answers={activeAnswers}
            onAnswerChange={handleAnswerChange}
            onNavigateTab={setRoute}
            strings={strings}
          />
        )}
        {route === 'voice' && (
          <VoiceScreen
            schemes={schemes}
            activeScheme={activeScheme}
            evaluatedChecklist={evaluatedChecklist}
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
            uploadedDoc={activeUploadedDoc}
            onUploadedDocChange={handleUploadedDocChange}
            language={activeLanguage}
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
            evaluatedChecklist={evaluatedChecklist}
            uploadedDoc={activeUploadedDoc}
            language={activeLanguage}
            onNavigateTab={setRoute}
            onStartNewCheck={handleStartNewCheck}
            onCheckFeatureAccess={handleCheckFeatureAccess}
            onRecordUsage={handleRecordUsage}
            strings={strings}
          />
        )}
        {route === 'plans' && (
          <PlansScreen
            config={monetizationConfig}
            subscription={subscription}
            userContact={userContact}
            paywallReason={paywallReason}
            onSaveUserContact={handleSaveUserContact}
            onSelectPlan={handleSelectPlan}
            onBackHome={() => setRoute('home')}
            strings={strings}
          />
        )}
        {route === 'profile' && (
          <ProfileScreen
            language={activeLanguage}
            subscription={subscription}
            config={monetizationConfig}
            userContact={userContact}
            workHistory={workHistory}
            billingHistory={billingHistory}
            savedDocs={savedDocs}
            schemeCount={schemes.length}
            onResumeSession={(id, dest) => handleSelectScheme(id, dest)}
            onDeleteHistoryItem={handleDeleteHistoryItem}
            onDeleteVaultDoc={handleDeleteFromVault}
            onSaveUserContact={handleSaveUserContact}
            onOpenPlans={() => {
              setPaywallReason(null);
              setRoute('plans');
            }}
            onOpenDirectory={() => setRoute('schemes')}
            onOpenScanner={() => setRoute('document')}
          />
        )}
      </View>

      {/* Fixed 4-Tab Bottom Navigation Bar */}
      <View style={styles.tabBar}>
        {tabs.map((tab) => {
          const active =
            route === tab.key ||
            (tab.key === 'report' && (route === 'document' || route === 'intake'));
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
  progressBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.outlineVariant,
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 6,
  },
  progressStepItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stepDot: {
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotActive: { backgroundColor: COLORS.primary },
  stepDotDone: { backgroundColor: COLORS.successContainer },
  stepDotText: { fontSize: 10, fontWeight: '800', color: COLORS.onSurfaceVariant },
  stepLabel: { flex: 1, fontSize: 10, fontWeight: '600', color: COLORS.onSurfaceVariant },
  stepLabelActive: { color: COLORS.primary, fontWeight: '800' },
  noticeBar: {
    backgroundColor: COLORS.surfaceLow,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.outlineVariant,
    paddingHorizontal: 14,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'wrap',
  },
  noticeBadge: {
    backgroundColor: COLORS.primaryTint,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  noticeBadgeText: { fontSize: 10, fontWeight: '800', color: COLORS.primary },
  noticeText: { flex: 1, fontSize: 11, color: COLORS.onSurfaceVariant, lineHeight: 15 },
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
