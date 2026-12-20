import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Clock,
  Copy,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Server,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  fetchAdminApi,
  getApiBaseUrl,
  getCitizenAppUrl,
  getCustomApiBaseUrl,
  normalizeApiOrigin,
  setCustomApiBaseUrl,
} from './api';
import { formatAdminAuthError, type AdminAuthErrorInfo } from './authErrors';
import { auth, firebaseProjectId, googleProvider } from './firebase';
import {
  addCoAdmin,
  adminGrantUserPlan,
  adminUpdateLedgerStatus,
  bumpFirestoreSyncNonce,
  checkIsOwnerAdmin,
  fetchDataProviderStatus,
  fetchNotificationBackendStatus,
  generateAdminSyncNonce,
  loadAdminAnalyticsData,
  loadAdminsAllowlist,
  loadMonetizationConfig,
  loadNotificationLogs,
  loadUsersPrivateContacts,
  removeCoAdmin,
  saveMonetizationConfig,
  syncAllDataProviders,
  type NotificationBackendStatus,
} from './adminStore';
import {
  DEFAULT_MONETIZATION_CONFIG,
  OWNER_ADMIN_EMAIL,
  computeAdminMetrics,
  deriveLegacyGatesFromServices,
  normalizePlanServices,
  sanitizeServiceKey,
  type AdminTeamMember,
  type BillingLedgerRecord,
  type DataProviderMode,
  type DataProviderStatusReport,
  type MonetizationConfig,
  type NotificationLogRecord,
  type PlanId,
  type PlanServiceDefinition,
  type UserAnalyticsRecord,
  type UserContactSummary,
} from './monetization';
import {
  discoverAndSyncScheme,
  loadSchemesFromFirestore,
  loadSyncMetadata,
  runDeltaMidnightSync,
  seedCatalogIntoFirestore,
  toggleSchemePublishedStatus,
  type SyncMetaRecord,
} from './schemeAdminStore';
import {
  loadSchemeVectorsFromFirestore,
  syncLocalVectorsToFirestore,
  type SchemeVectorRecord,
} from './vectorIndex';
import DbExportSection from './DbExportSection';
import NotificationsPanel from './NotificationsPanel';
import { INDIAN_STATES, type GroundedSource, type SchemeDefinition } from './types';

type AdminTab = 'overview' | 'users' | 'notifications' | 'catalog' | 'monetization' | 'export';

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminCheckLoading, setAdminCheckLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<AdminAuthErrorInfo | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [schemes, setSchemes] = useState<SchemeDefinition[]>([]);
  const [vectorMap, setVectorMap] = useState<Map<string, SchemeVectorRecord>>(() => new Map());
  const [syncMeta, setSyncMeta] = useState<SyncMetaRecord | null>(null);
  const [monetizationConfig, setMonetizationConfig] = useState<MonetizationConfig>(
    DEFAULT_MONETIZATION_CONFIG
  );
  const [users, setUsers] = useState<UserAnalyticsRecord[]>([]);
  const [contactsMap, setContactsMap] = useState<Map<string, UserContactSummary>>(() => new Map());
  const [notificationLogs, setNotificationLogs] = useState<NotificationLogRecord[]>([]);
  const [notificationStatus, setNotificationStatus] = useState<NotificationBackendStatus | null>(null);
  const [selectedUserUids, setSelectedUserUids] = useState<string[]>([]);
  const [adminTeam, setAdminTeam] = useState<AdminTeamMember[]>([]);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [savingAdminTeam, setSavingAdminTeam] = useState(false);
  const [ledger, setLedger] = useState<BillingLedgerRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // User search/filter
  const [userSearch, setUserSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | PlanId>('all');
  const [updatingUserUid, setUpdatingUserUid] = useState<string | null>(null);
  const [updatingTxId, setUpdatingTxId] = useState<string | null>(null);
  const [togglingSchemeId, setTogglingSchemeId] = useState<string | null>(null);

  // Catalog sync/discover state
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverState, setDiscoverState] = useState('all');
  const [discovering, setDiscovering] = useState(false);
  const [runningSync, setRunningSync] = useState(false);
  const [rebuildingVectors, setRebuildingVectors] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFeedback, setCatalogFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    sources?: GroundedSource[];
  } | null>(null);

  // Monetization & Service-to-Plan matrix editor
  const [draftConfig, setDraftConfig] = useState<MonetizationConfig>(DEFAULT_MONETIZATION_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSavedMsg, setConfigSavedMsg] = useState<string | null>(null);
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDesc, setNewServiceDesc] = useState('');
  const [newServiceKey, setNewServiceKey] = useState('');
  const [newServicePlans, setNewServicePlans] = useState<PlanId[]>(['plus', 'csc_partner']);
  const [serviceMatrixError, setServiceMatrixError] = useState<string | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<{
    provider: string;
    liveMode: boolean;
    webhookConfigured: boolean;
    emailMicroservice: string;
    smsProvider: string;
    smsConfigured: boolean;
    maxPerRecipientPerDay: number;
    maxGlobalPerDay: number;
    globalSentToday: number;
    backendReachable: boolean;
  }>({
    provider: 'razorpay',
    liveMode: false,
    webhookConfigured: false,
    emailMicroservice: 'not-configured',
    smsProvider: 'log-only',
    smsConfigured: false,
    maxPerRecipientPerDay: 5,
    maxGlobalPerDay: 500,
    globalSentToday: 0,
    backendReachable: false,
  });
  const [dataProviderStatus, setDataProviderStatus] = useState<DataProviderStatusReport | null>(null);
  const [probingDataProviders, setProbingDataProviders] = useState(false);
  const [syncingDataProviders, setSyncingDataProviders] = useState(false);
  const [dataProviderFeedback, setDataProviderFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [customApiDraft, setCustomApiDraft] = useState<string>(() => getCustomApiBaseUrl());
  const [editingApiBase, setEditingApiBase] = useState(false);
  const [apiBaseFeedback, setApiBaseFeedback] = useState<string | null>(null);

  const activeCustomApi = getCustomApiBaseUrl();
  const apiBaseLabel =
    activeCustomApi ||
    getApiBaseUrl() ||
    (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
      ? 'Same Origin (/api)'
      : 'Same Origin / Auto');
  const citizenAppUrl = getCitizenAppUrl();

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      setAuthError(formatAdminAuthError(err, window.location.hostname));
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user) {
        setAuthError(null);
      }
      if (!user) {
        setIsAdmin(false);
        setAdminCheckLoading(false);
        return;
      }
      setAdminCheckLoading(true);
      void checkIsOwnerAdmin(user)
        .then((ok) => setIsAdmin(ok))
        .catch(() => setIsAdmin(false))
        .finally(() => setAdminCheckLoading(false));
    });
    return unsubscribe;
  }, []);

  const refreshAllAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const [
        analyticsRes,
        loadedSchemes,
        loadedVectors,
        loadedMeta,
        loadedConfig,
        paymentCfg,
        loadedLogs,
        loadedNotifStatus,
        loadedTeam,
        loadedDataProviderStatus,
      ] = await Promise.all([
        loadAdminAnalyticsData(),
        loadSchemesFromFirestore(),
        loadSchemeVectorsFromFirestore().catch(() => new Map<string, SchemeVectorRecord>()),
        loadSyncMetadata(),
        loadMonetizationConfig(),
        fetchAdminApi('/api/payments/config')
          .then(async (res) => (res.ok ? ((await res.json()) as Record<string, unknown>) : null))
          .catch(() => null),
        loadNotificationLogs(),
        fetchNotificationBackendStatus(),
        loadAdminsAllowlist(),
        fetchDataProviderStatus(false),
      ]);
      setUsers(analyticsRes.users);
      setLedger(analyticsRes.ledger);
      setSchemes(loadedSchemes);
      setVectorMap(loadedVectors);
      setSyncMeta(loadedMeta);
      setNotificationLogs(loadedLogs);
      setNotificationStatus(loadedNotifStatus);
      setAdminTeam(loadedTeam);
      setDataProviderStatus(loadedDataProviderStatus);
      void loadUsersPrivateContacts(analyticsRes.users.map((u) => u.ownerId))
        .then((cMap) => setContactsMap(cMap))
        .catch(() => {});
      const normalizedConfig: MonetizationConfig = {
        ...loadedConfig,
        planServices: normalizePlanServices(loadedConfig.planServices, loadedConfig),
      };
      setMonetizationConfig(normalizedConfig);
      setDraftConfig(normalizedConfig);
      if (paymentCfg) {
        const limits =
          paymentCfg.notificationLimits && typeof paymentCfg.notificationLimits === 'object'
            ? (paymentCfg.notificationLimits as Record<string, unknown>)
            : {};
        setGatewayStatus({
          provider: String(paymentCfg.gateway || 'razorpay'),
          liveMode: Boolean(paymentCfg.liveMode),
          webhookConfigured: Boolean(paymentCfg.webhookConfigured),
          emailMicroservice: String(paymentCfg.emailMicroservice || 'not-configured'),
          smsProvider: String(paymentCfg.smsProvider || loadedNotifStatus?.smsProvider || 'log-only'),
          smsConfigured: Boolean(paymentCfg.smsConfigured ?? loadedNotifStatus?.smsConfigured),
          maxPerRecipientPerDay: Number(limits.maxPerRecipientPerDay) || 5,
          maxGlobalPerDay: Number(limits.maxGlobalPerDay) || 500,
          globalSentToday: Number(limits.globalSentToday) || 0,
          backendReachable: true,
        });
      } else {
        setGatewayStatus((prev) => ({ ...prev, backendReachable: false }));
      }
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : 'Unable to load admin data from Cloud Firestore.'
      );
    } finally {
      setLoadingData(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      void refreshAllAdminData();
    }
  }, [isAdmin, refreshAllAdminData]);

  const handleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Owner sign-in failed:', err);
      setAuthError(formatAdminAuthError(err, window.location.hostname));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      console.error('Owner redirect sign-in failed:', err);
      setAuthError(formatAdminAuthError(err, window.location.hostname));
      setSigningIn(false);
    }
  };

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setAuthError(null);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const metrics = useMemo(
    () => computeAdminMetrics(users, ledger, monetizationConfig, schemes.length),
    [users, ledger, monetizationConfig, schemes.length]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (planFilter !== 'all' && u.planId !== planFilter) return false;
      if (!q) return true;
      return (
        u.displayLabel.toLowerCase().includes(q) ||
        u.ownerId.toLowerCase().includes(q) ||
        u.lastSchemeName.toLowerCase().includes(q) ||
        u.language.toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, planFilter]);

  const filteredSchemes = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return schemes;
    return schemes.filter((s) =>
      `${s.name} ${s.shortName} ${s.stateLabel} ${s.sector} ${s.portalLabel}`
        .toLowerCase()
        .includes(q)
    );
  }, [schemes, catalogSearch]);

  const handleGrantPlan = async (userRec: UserAnalyticsRecord, nextPlan: PlanId) => {
    setUpdatingUserUid(userRec.ownerId);
    setDataError(null);
    try {
      await adminGrantUserPlan({
        targetUser: userRec,
        planId: nextPlan,
        config: monetizationConfig,
      });
      await refreshAllAdminData();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to update user plan.');
    } finally {
      setUpdatingUserUid(null);
    }
  };

  const handleToggleLedgerRefund = async (entry: BillingLedgerRecord) => {
    setUpdatingTxId(entry.txId);
    setDataError(null);
    try {
      const nextStatus = entry.status === 'refunded' ? 'succeeded' : 'refunded';
      await adminUpdateLedgerStatus(entry.txId, nextStatus);
      await refreshAllAdminData();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to update ledger status.');
    } finally {
      setUpdatingTxId(null);
    }
  };

  const pushCatalogToBackendEngines = useCallback(
    async (params: {
      nextSchemes: SchemeDefinition[];
      nextVectors: Map<string, SchemeVectorRecord>;
      nextConfig?: MonetizationConfig;
    }) => {
      try {
        const cfg = params.nextConfig ?? monetizationConfig;
        const nextNonce = generateAdminSyncNonce();
        await bumpFirestoreSyncNonce(nextNonce);
        const syncRes = await syncAllDataProviders({
          mode: cfg.dataProviderMode ?? 'auto',
          cacheTtlMinutes: cfg.dataCacheTtlMinutes ?? 360,
          syncNonce: nextNonce,
          schemes: params.nextSchemes,
          vectors: Array.from(params.nextVectors.values()),
          config: { ...cfg, dataSyncNonce: nextNonce },
          pullFromFirestoreIfEmpty: false,
        });
        setDataProviderStatus(syncRes.status);
        setMonetizationConfig((prev) => ({ ...prev, dataSyncNonce: syncRes.syncNonce }));
        setDraftConfig((prev) => ({ ...prev, dataSyncNonce: syncRes.syncNonce }));
        return syncRes;
      } catch {
        return null;
      }
    },
    [monetizationConfig]
  );

  const handleRunSync = async () => {
    setRunningSync(true);
    setCatalogFeedback(null);
    try {
      const res = await runDeltaMidnightSync(schemes);
      let nextSchemes = schemes;
      let nextVectors = vectorMap;
      if (res.addedSchemes.length > 0) {
        nextSchemes = [
          ...res.addedSchemes,
          ...schemes.filter((s) => !res.addedSchemes.some((a) => a.id === s.id)),
        ];
        setSchemes(nextSchemes);
        const { vectors } = await syncLocalVectorsToFirestore(res.addedSchemes, vectorMap);
        nextVectors = vectors;
        setVectorMap(vectors);
      }
      await pushCatalogToBackendEngines({ nextSchemes, nextVectors });
      setSyncMeta(await loadSyncMetadata());
      setCatalogFeedback({
        type: 'success',
        message:
          res.addedSchemes.length > 0
            ? `Delta sync added ${res.addedSchemes.length} new scheme(s) to Firestore (${res.addedSchemes
                .map((s) => s.shortName)
                .join(', ')}), synced RAM & PostgreSQL. Sent ${res.promptSlugsSent} compact IDs.`
            : `Checked official portals via compact ID-only delta prompt (${res.promptSlugsSent} slugs). All active stores synced.`,
        sources: res.sources,
      });
    } catch (err) {
      setCatalogFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to execute delta sync.',
      });
    } finally {
      setRunningSync(false);
    }
  };

  const handleDiscover = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = discoverQuery.trim();
    if (cleaned.length < 3 || discovering) return;
    setDiscovering(true);
    setCatalogFeedback(null);
    try {
      const stateName =
        discoverState !== 'all'
          ? INDIAN_STATES.find((st) => st.code === discoverState)?.name
          : undefined;
      const res = await discoverAndSyncScheme(cleaned, stateName);
      const nextSchemes = [res.scheme, ...schemes.filter((s) => s.id !== res.scheme.id)];
      setSchemes(nextSchemes);
      const { vectors } = await syncLocalVectorsToFirestore([res.scheme], vectorMap);
      setVectorMap(vectors);
      await pushCatalogToBackendEngines({ nextSchemes, nextVectors: vectors });
      setSyncMeta(await loadSyncMetadata());
      setDiscoverQuery('');
      setCatalogFeedback({
        type: 'success',
        message: `Added "${res.scheme.name}" (${res.scheme.stateLabel}) to Cloud Firestore and synced In-Memory RAM, PostgreSQL, and vector index.`,
        sources: res.sources,
      });
    } catch (err) {
      setCatalogFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not discover scheme.',
      });
    } finally {
      setDiscovering(false);
    }
  };

  const handleRebuildVectorsClick = async () => {
    setRebuildingVectors(true);
    setCatalogFeedback(null);
    try {
      const { written, vectors } = await syncLocalVectorsToFirestore(schemes, vectorMap);
      setVectorMap(vectors);
      await pushCatalogToBackendEngines({ nextSchemes: schemes, nextVectors: vectors });
      setCatalogFeedback({
        type: 'success',
        message: `Zero-token vector index verified: ${written} updated, ${vectors.size} total vectors synced across Firestore, RAM, and PostgreSQL.`,
      });
    } catch (err) {
      setCatalogFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to rebuild vectors.',
      });
    } finally {
      setRebuildingVectors(false);
    }
  };

  const handleSeedClick = async () => {
    setSeeding(true);
    setCatalogFeedback(null);
    try {
      const { seededCount, schemes: seeded } = await seedCatalogIntoFirestore();
      setSchemes(seeded);
      const { vectors } = await syncLocalVectorsToFirestore(seeded, vectorMap);
      setVectorMap(vectors);
      await pushCatalogToBackendEngines({ nextSchemes: seeded, nextVectors: vectors });
      setSyncMeta(await loadSyncMetadata());
      setCatalogFeedback({
        type: 'success',
        message: `Seeded ${seededCount} baseline scheme(s) into Cloud Firestore (${seeded.length} total) and synced ${vectors.size} vectors across all active stores.`,
      });
    } catch (err) {
      setCatalogFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to seed schemes.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const activePlanServices = useMemo(
    () => normalizePlanServices(draftConfig.planServices, draftConfig),
    [draftConfig]
  );

  const updateDraftServices = (nextServices: PlanServiceDefinition[]) => {
    const legacy = deriveLegacyGatesFromServices(nextServices);
    setDraftConfig((prev) => ({
      ...prev,
      ...legacy,
      planServices: nextServices,
    }));
    setConfigSavedMsg(null);
  };

  const handleToggleServicePlan = (serviceKey: string, planId: PlanId) => {
    const planOrder: PlanId[] = ['free', 'plus', 'csc_partner'];
    const nextServices = activePlanServices.map((svc) => {
      if (svc.key !== serviceKey) return svc;
      const hasPlan = svc.plans.includes(planId);
      const nextPlans = hasPlan
        ? svc.plans.filter((p) => p !== planId)
        : planOrder.filter((p) => p === planId || svc.plans.includes(p));
      return { ...svc, plans: nextPlans };
    });
    updateDraftServices(nextServices);
  };

  const handleDisableServiceEverywhere = (serviceKey: string) => {
    const nextServices = activePlanServices.map((svc) =>
      svc.key === serviceKey ? { ...svc, plans: [] } : svc
    );
    updateDraftServices(nextServices);
  };

  const handleRemoveCustomService = (serviceKey: string) => {
    const nextServices = activePlanServices.filter(
      (svc) => svc.builtIn || svc.key !== serviceKey
    );
    updateDraftServices(nextServices);
  };

  const handleToggleNewServicePlan = (planId: PlanId) => {
    const planOrder: PlanId[] = ['free', 'plus', 'csc_partner'];
    setNewServicePlans((prev) =>
      prev.includes(planId)
        ? prev.filter((p) => p !== planId)
        : planOrder.filter((p) => p === planId || prev.includes(p))
    );
  };

  const handleAddCustomService = () => {
    setServiceMatrixError(null);
    const cleanName = newServiceName.trim();
    if (cleanName.length < 2) {
      setServiceMatrixError('Enter a service name (at least 2 characters).');
      return;
    }
    const derivedKey = sanitizeServiceKey(newServiceKey.trim() || cleanName);
    if (!derivedKey || derivedKey.length < 2) {
      setServiceMatrixError('Enter a valid service key using letters, numbers, or underscores.');
      return;
    }
    if (activePlanServices.length >= 30) {
      setServiceMatrixError('Maximum of 30 configured services reached.');
      return;
    }
    if (activePlanServices.some((s) => s.key === derivedKey)) {
      setServiceMatrixError(`Service key "${derivedKey}" already exists in the matrix.`);
      return;
    }
    const nextService: PlanServiceDefinition = {
      key: derivedKey,
      name: cleanName.slice(0, 80),
      description: newServiceDesc.trim().slice(0, 180) || 'Admin-configured plan service.',
      plans: [...newServicePlans],
      builtIn: false,
    };
    updateDraftServices([...activePlanServices, nextService]);
    setNewServiceName('');
    setNewServiceDesc('');
    setNewServiceKey('');
    setNewServicePlans(['plus', 'csc_partner']);
  };

  const handleSaveMonetization = async (e: FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigSavedMsg(null);
    setDataError(null);
    try {
      const normalizedServices = normalizePlanServices(draftConfig.planServices, draftConfig);
      const nextNonce = generateAdminSyncNonce();
      const nextPayload: MonetizationConfig = {
        ...draftConfig,
        ...deriveLegacyGatesFromServices(normalizedServices),
        planServices: normalizedServices,
        dataSyncNonce: nextNonce,
      };
      await saveMonetizationConfig(nextPayload);
      const syncRes = await syncAllDataProviders({
        mode: nextPayload.dataProviderMode ?? 'auto',
        cacheTtlMinutes: nextPayload.dataCacheTtlMinutes ?? 360,
        syncNonce: nextNonce,
        schemes,
        vectors: Array.from(vectorMap.values()),
        config: nextPayload as unknown as Record<string, unknown>,
      }).catch(() => null);
      if (syncRes?.status) {
        setDataProviderStatus(syncRes.status);
      }
      setDraftConfig(nextPayload);
      setMonetizationConfig(nextPayload);
      setConfigSavedMsg(
        syncRes
          ? `Saved to Firestore & synced ${syncRes.schemeCount} schemes across active engines (active: ${syncRes.status.activeSource}).`
          : 'Pricing, service gates, data engine settings, and citizen controls saved to Firestore and applied live.'
      );
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to save monetization settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleProbeDataProviders = async () => {
    setProbingDataProviders(true);
    setDataProviderFeedback(null);
    try {
      const report = await fetchDataProviderStatus(true);
      if (!report) {
        throw new Error('Backend data orchestrator is unreachable.');
      }
      setDataProviderStatus(report);
      setDataProviderFeedback({
        type: 'success',
        message: `Live availability probed: ${report.reason}`,
      });
    } catch (err) {
      setDataProviderFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to probe data providers.',
      });
    } finally {
      setProbingDataProviders(false);
    }
  };

  const handleSyncAllDataEngines = async () => {
    setSyncingDataProviders(true);
    setDataProviderFeedback(null);
    let firestoreSaved = false;
    try {
      const nextNonce = generateAdminSyncNonce();
      const normalizedServices = normalizePlanServices(draftConfig.planServices, draftConfig);
      const nextPayload: MonetizationConfig = {
        ...draftConfig,
        ...deriveLegacyGatesFromServices(normalizedServices),
        planServices: normalizedServices,
        dataSyncNonce: nextNonce,
      };
      await saveMonetizationConfig(nextPayload);
      firestoreSaved = true;
      setDraftConfig(nextPayload);
      setMonetizationConfig(nextPayload);
      const syncRes = await syncAllDataProviders({
        mode: nextPayload.dataProviderMode ?? 'auto',
        cacheTtlMinutes: nextPayload.dataCacheTtlMinutes ?? 360,
        syncNonce: nextNonce,
        schemes,
        vectors: Array.from(vectorMap.values()),
        config: nextPayload as unknown as Record<string, unknown>,
      });
      setDataProviderStatus(syncRes.status);
      setDataProviderFeedback({
        type: 'success',
        message: `Synced ${syncRes.schemeCount} schemes & ${syncRes.vectorCount} vectors across In-Memory RAM${syncRes.postgresSynced ? ', PostgreSQL + pgvector' : ''}, and Firestore (${syncRes.status.activeSource} active · nonce ${syncRes.syncNonce}).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sync data engines.';
      setDataProviderFeedback({
        type: 'error',
        message: firestoreSaved
          ? `Settings saved to Cloud Firestore, but backend RAM/PostgreSQL sync failed: ${msg}`
          : msg,
      });
    } finally {
      setSyncingDataProviders(false);
    }
  };

  const handleSaveCustomApiUrl = (rawInput?: string) => {
    const raw = (rawInput ?? customApiDraft).trim();
    if (!raw) {
      setCustomApiBaseUrl('');
      setCustomApiDraft('');
      setApiBaseFeedback(null);
      setEditingApiBase(false);
      setDataProviderFeedback(null);
      void refreshAllAdminData();
      return;
    }
    const normalized = normalizeApiOrigin(raw);
    if (!normalized) {
      setApiBaseFeedback('Enter an http:// or https:// origin without a path (e.g. http://localhost:3000).');
      return;
    }
    setCustomApiBaseUrl(normalized);
    setCustomApiDraft(normalized);
    setApiBaseFeedback(null);
    setEditingApiBase(false);
    setDataProviderFeedback(null);
    void refreshAllAdminData();
  };

  const handleResetCustomApiUrl = () => {
    setCustomApiBaseUrl('');
    setCustomApiDraft('');
    setApiBaseFeedback(null);
    setEditingApiBase(false);
    setDataProviderFeedback(null);
    setCatalogFeedback(null);
    void refreshAllAdminData();
  };

  const handleToggleSchemeVisibility = async (scheme: SchemeDefinition) => {
    const nextPublished = scheme.isPublished === false;
    setTogglingSchemeId(scheme.id);
    setCatalogFeedback(null);
    try {
      await toggleSchemePublishedStatus(scheme.id, nextPublished);
      const nextSchemes = schemes.map((item) =>
        item.id === scheme.id ? { ...item, isPublished: nextPublished } : item
      );
      setSchemes(nextSchemes);
      await pushCatalogToBackendEngines({ nextSchemes, nextVectors: vectorMap });
      setCatalogFeedback({
        type: 'success',
        message: `${scheme.shortName || scheme.name} is now ${nextPublished ? 'Published to Citizen App' : 'Hidden from Citizen App'} across all synced stores.`,
      });
    } catch (err) {
      setCatalogFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update scheme visibility.',
      });
    } finally {
      setTogglingSchemeId(null);
    }
  };

  const handleAddCoAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (savingAdminTeam) return;
    setSavingAdminTeam(true);
    setDataError(null);
    try {
      const added = await addCoAdmin({
        uid: newAdminUid,
        email: newAdminEmail,
        role: 'admin',
      });
      setAdminTeam((prev) => [added, ...prev.filter((m) => m.uid !== added.uid)]);
      setNewAdminUid('');
      setNewAdminEmail('');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to add co-admin.');
    } finally {
      setSavingAdminTeam(false);
    }
  };

  const handleRemoveCoAdmin = async (uid: string) => {
    setDataError(null);
    try {
      await removeCoAdmin(uid);
      setAdminTeam((prev) => prev.filter((m) => m.uid !== uid));
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to remove co-admin.');
    }
  };

  // Auth / RBAC Gate Views
  if (!authReady || adminCheckLoading) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-on-surface-variant">Verifying Owner Admin credentials...</p>
      </div>
    );
  }

  if (!authUser) {
    const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`;
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface-lowest border border-outline-variant rounded-[20px] p-7 flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[12px] bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-headline text-lg font-semibold text-on-surface">
                KaamSetu Owner Admin
              </h1>
              <p className="text-xs text-on-surface-variant">
                Standalone Operations &amp; Revenue Console
              </p>
            </div>
          </div>

          <p className="text-sm text-on-surface-variant leading-relaxed">
            Sign in with the registered application owner Google account (
            <span className="font-mono text-xs text-on-surface">{OWNER_ADMIN_EMAIL}</span>) to
            monitor citizen analytics, manage subscription revenue, configure chargeable feature
            gates, and trigger backend scheme catalog syncs.
          </p>

          {authError && (
            <div
              role="alert"
              className="rounded-[12px] border border-outline-variant bg-warning-container/70 p-3.5 flex flex-col gap-2.5 text-xs text-on-warning-container"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 flex flex-col gap-1">
                  <div className="font-semibold">{authError.title}</div>
                  <p className="leading-relaxed">{authError.message}</p>
                </div>
              </div>

              {authError.domainToAuthorize && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyDomain(authError.domainToAuthorize!)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] bg-surface-lowest border border-outline-variant text-on-surface font-mono text-[11px] font-semibold hover:bg-surface-low cursor-pointer"
                  >
                    {copiedDomain ? (
                      <Check className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {copiedDomain ? 'Copied!' : `Copy "${authError.domainToAuthorize}"`}
                    </span>
                  </button>
                  <a
                    href={firebaseAuthSettingsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] bg-primary text-on-primary text-[11px] font-semibold hover:bg-primary-container"
                  >
                    <span>Open Firebase Authorized Domains</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              )}

              {authError.canTryRedirect && (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleSignInRedirect()}
                  className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-surface-lowest border border-outline-variant text-on-surface text-[11px] font-semibold hover:bg-surface-low cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Try full-page redirect sign-in instead</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleSignIn()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60 ks-focus"
          >
            {signingIn ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogIn className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {signingIn ? 'Opening Google Sign-In...' : 'Sign in with Owner Google Account'}
            </span>
          </button>

          {citizenAppUrl && (
            <a
              href={citizenAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] border border-outline-variant bg-surface-low text-on-surface text-xs font-semibold hover:bg-surface-container transition-colors"
            >
              <span>Open Citizen Web App</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface-lowest border border-outline-variant rounded-[20px] p-7 flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[12px] bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-headline text-lg font-semibold text-on-surface">
                Owner Access Required
              </h1>
              <p className="text-xs text-on-surface-variant">
                Signed in as {authUser.email || 'Unknown user'}
              </p>
            </div>
          </div>

          <p className="text-sm text-on-surface-variant leading-relaxed">
            This standalone admin web app is restricted to the application owner ({OWNER_ADMIN_EMAIL}) and authorized administrators. Regular citizen accounts are denied by Firestore security rules.
          </p>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign out &amp; switch account</span>
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; Icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Analytics & Revenue', Icon: BarChart3 },
    { id: 'users', label: 'Users & Plans', Icon: Users },
    { id: 'notifications', label: 'Notifications & SMS', Icon: Send },
    { id: 'catalog', label: 'Scheme Catalog & Sync', Icon: Database },
    { id: 'monetization', label: 'Pricing & App Controls', Icon: Sliders },
    { id: 'export', label: 'DB Export & Migration', Icon: Download },
  ];

  const activeTabLabel = navItems.find((n) => n.id === activeTab)?.label || 'Overview';
  const centralCount = schemes.filter((s) => s.level === 'central').length;
  const stateCount = schemes.length - centralCount;

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col lg:flex-row">
      {/* Left Sidebar */}
      <aside className="lg:w-64 lg:shrink-0 bg-surface-lowest border-b lg:border-b-0 lg:border-r border-outline-variant flex flex-col justify-between">
        <div className="p-4 flex flex-col gap-5">
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-8 h-8 rounded-[9px] bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-headline text-[15px] font-semibold text-on-surface truncate">
                KaamSetu Admin
              </div>
              <div className="text-[11px] text-on-surface-variant truncate">
                Standalone Owner Console
              </div>
            </div>
          </div>

          <nav aria-label="Admin sections" className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ks-focus ${
                    active
                      ? 'bg-primary/10 text-primary'
                      : 'text-on-surface-variant hover:bg-surface-low hover:text-on-surface'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-outline-variant flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="text-[11px] text-on-surface-variant flex items-center gap-1.5 min-w-0">
              <Server className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="font-mono truncate" title={`Backend API: ${apiBaseLabel}`}>
                {apiBaseLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCustomApiDraft(getCustomApiBaseUrl());
                setApiBaseFeedback(null);
                setEditingApiBase((prev) => !prev);
              }}
              className="text-[11px] font-semibold text-primary hover:underline shrink-0 cursor-pointer"
            >
              {editingApiBase ? 'Close' : activeCustomApi ? 'Edit URL' : 'Set URL'}
            </button>
          </div>

          {editingApiBase && (
            <div className="rounded-[10px] border border-outline-variant bg-surface-low p-2.5 flex flex-col gap-2">
              <input
                type="url"
                value={customApiDraft}
                onChange={(e) => {
                  setCustomApiDraft(e.target.value);
                  setApiBaseFeedback(null);
                }}
                placeholder="https://your-backend.run.app"
                aria-label="Backend API Base URL"
                className="w-full px-2.5 py-1.5 rounded-[8px] bg-surface-lowest border border-outline-variant text-[11px] font-mono text-on-surface focus:border-primary focus:outline-none"
              />
              {apiBaseFeedback && (
                <p className="text-[10px] text-on-warning-container leading-snug">{apiBaseFeedback}</p>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSaveCustomApiUrl()}
                  className="flex-1 px-2.5 py-1 rounded-[7px] bg-primary text-on-primary text-[11px] font-semibold hover:bg-primary-container cursor-pointer"
                >
                  Apply URL
                </button>
                <button
                  type="button"
                  onClick={handleResetCustomApiUrl}
                  className="px-2.5 py-1 rounded-[7px] border border-outline-variant bg-surface-lowest text-[11px] font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  Auto
                </button>
              </div>
            </div>
          )}

          <div className="text-[11px] text-on-surface-variant truncate px-1">{authUser.email}</div>
          <div className="flex items-center gap-2">
            {citizenAppUrl && (
              <a
                href={citizenAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[9px] border border-outline-variant bg-surface-low text-xs font-semibold text-on-surface hover:bg-surface-container whitespace-nowrap"
              >
                <span>Citizen App</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title="Sign out"
              aria-label="Sign out"
              className={`inline-flex items-center justify-center gap-1.5 px-3 h-9 rounded-[9px] border border-outline-variant bg-surface-lowest text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer ${
                citizenAppUrl ? 'shrink-0' : 'flex-1'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              {!citizenAppUrl && <span>Sign out</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-surface-lowest border-b border-outline-variant px-5 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-on-surface-variant min-w-0">
            <span className="font-medium">KaamSetu Admin</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-on-surface truncate">{activeTabLabel}</span>
          </div>

          <button
            type="button"
            onClick={() => void refreshAllAdminData()}
            disabled={loadingData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] border border-outline-variant bg-surface-low text-xs font-semibold text-on-surface hover:bg-surface-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh data</span>
          </button>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-6xl w-full flex flex-col gap-6">
          {dataError && (
            <div className="bg-warning-container/70 border border-outline-variant rounded-[12px] px-4 py-3 text-xs text-on-warning-container">
              {dataError}
            </div>
          )}

          {/* TAB 1: ANALYTICS & REVENUE */}
          {activeTab === 'overview' && (
            <>
              <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-surface-lowest border border-outline-variant rounded-[16px] divide-y sm:divide-y-0 sm:divide-x divide-outline-variant">
                <div className="p-5 flex flex-col gap-1">
                  <span className="text-xs text-on-surface-variant">Registered Users</span>
                  <span className="font-headline text-[28px] font-bold text-on-surface tabular-nums">
                    {metrics.totalUsers}
                  </span>
                  <span className="text-xs text-on-surface-variant tabular-nums">
                    {metrics.freeUsers} Free · {metrics.paidSubscribers} Paid
                  </span>
                </div>
                <div className="p-5 flex flex-col gap-1">
                  <span className="text-xs text-on-surface-variant">Estimated MRR</span>
                  <span className="font-headline text-[28px] font-bold text-primary tabular-nums">
                    ₹{metrics.mrrInr.toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs text-on-surface-variant tabular-nums">
                    {metrics.conversionRatePct}% paid conversion
                  </span>
                </div>
                <div className="p-5 flex flex-col gap-1">
                  <span className="text-xs text-on-surface-variant">Collected Revenue</span>
                  <span className="font-headline text-[28px] font-bold text-on-surface tabular-nums">
                    ₹{metrics.totalRevenueInr.toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs text-on-surface-variant tabular-nums">
                    {ledger.filter((l) => l.status === 'succeeded').length} succeeded payments
                  </span>
                </div>
                <div className="p-5 flex flex-col gap-1">
                  <span className="text-xs text-on-surface-variant">Total AI Actions</span>
                  <span className="font-headline text-[28px] font-bold text-on-surface tabular-nums">
                    {metrics.totalAiActions}
                  </span>
                  <span className="text-xs text-on-surface-variant tabular-nums">
                    {metrics.totalDocScans} docs · {metrics.totalVoiceQueries} voice
                  </span>
                </div>
              </section>

              <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 flex flex-col gap-4">
                  <h2 className="font-headline text-[16px] font-semibold text-on-surface">
                    Subscription Mix &amp; Feature Usage
                  </h2>

                  <div className="flex flex-col gap-3 text-xs">
                    {[
                      {
                        label: 'Free Citizen',
                        count: metrics.freeUsers,
                        total: Math.max(1, metrics.totalUsers),
                        color: 'bg-outline',
                      },
                      {
                        label: `KaamSetu Plus (₹${monetizationConfig.plusPriceInr}/mo)`,
                        count: metrics.plusUsers,
                        total: Math.max(1, metrics.totalUsers),
                        color: 'bg-primary',
                      },
                      {
                        label: `CSC Partner (₹${monetizationConfig.cscPriceInr}/mo)`,
                        count: metrics.cscUsers,
                        total: Math.max(1, metrics.totalUsers),
                        color: 'bg-secondary',
                      },
                    ].map((row) => {
                      const pct = Math.round((row.count / row.total) * 100);
                      return (
                        <div key={row.label} className="flex flex-col gap-1">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-on-surface">{row.label}</span>
                            <span className="font-mono text-on-surface-variant tabular-nums">
                              {row.count} ({metrics.totalUsers > 0 ? pct : 0}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-surface-low overflow-hidden">
                            <div
                              className={`h-full rounded-full ${row.color}`}
                              style={{ width: `${metrics.totalUsers > 0 ? pct : 0}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-outline-variant grid grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-on-surface-variant block">Doc Scans</span>
                      <span className="font-mono text-base font-semibold text-on-surface tabular-nums">
                        {metrics.totalDocScans}
                      </span>
                    </div>
                    <div>
                      <span className="text-on-surface-variant block">Voice Queries</span>
                      <span className="font-mono text-base font-semibold text-on-surface tabular-nums">
                        {metrics.totalVoiceQueries}
                      </span>
                    </div>
                    <div>
                      <span className="text-on-surface-variant block">Official Checks</span>
                      <span className="font-mono text-base font-semibold text-on-surface tabular-nums">
                        {metrics.totalOfficialChecks}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 flex flex-col gap-4">
                  <h2 className="font-headline text-[16px] font-semibold text-on-surface">
                    Top Active Schemes &amp; Languages
                  </h2>

                  {metrics.topSchemes.length === 0 ? (
                    <p className="text-sm text-on-surface-variant">
                      No signed-in citizen activity recorded yet. Activity appears automatically as citizens use the Citizen Web App.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-outline-variant text-on-surface-variant text-left">
                            <th className="py-2 font-medium">Scheme</th>
                            <th className="py-2 font-medium text-right">Users</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant">
                          {metrics.topSchemes.map((item) => (
                            <tr key={item.schemeId}>
                              <td className="py-2 font-medium text-on-surface">{item.schemeName}</td>
                              <td className="py-2 text-right font-mono tabular-nums text-on-surface-variant">
                                {item.users}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <div className="pt-2 border-t border-outline-variant flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-on-surface-variant">
                        <span className="font-semibold text-on-surface">Languages:</span>
                        {metrics.topLanguages.map((l) => (
                          <span key={l.language} className="font-mono tabular-nums">
                            {l.language.toUpperCase()} ({l.users})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section className="bg-surface-lowest border border-outline-variant rounded-[16px] overflow-hidden">
                <div className="px-5 py-4 border-b border-outline-variant flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-primary" aria-hidden="true" />
                    <h2 className="font-headline text-[16px] font-semibold text-on-surface">
                      Subscription &amp; Revenue Ledger
                    </h2>
                  </div>
                  <span className="text-xs text-on-surface-variant font-mono tabular-nums">
                    {ledger.length} entries
                  </span>
                </div>

                {ledger.length === 0 ? (
                  <div className="p-8 text-center text-sm text-on-surface-variant">
                    No subscription transactions yet. Payments activated in the Citizen App or plans granted in Users appear here.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-outline-variant bg-surface-low text-on-surface-variant text-left">
                          <th className="px-4 py-2.5 font-medium">Reference</th>
                          <th className="px-4 py-2.5 font-medium">Customer</th>
                          <th className="px-4 py-2.5 font-medium">Plan</th>
                          <th className="px-4 py-2.5 font-medium">Method</th>
                          <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {ledger.slice(0, 20).map((tx) => (
                          <tr key={tx.txId} className="hover:bg-surface-low/60">
                            <td className="px-4 py-2.5 font-mono text-on-surface-variant whitespace-nowrap">
                              {tx.txId.slice(0, 16)}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-on-surface">
                              {tx.customerLabel}
                            </td>
                            <td className="px-4 py-2.5 text-on-surface whitespace-nowrap">
                              {tx.planId === 'csc_partner' ? 'CSC Partner' : 'Plus'} · {tx.billingCycle}
                            </td>
                            <td className="px-4 py-2.5 text-on-surface-variant whitespace-nowrap">
                              {tx.paymentMode === 'razorpay'
                                ? 'Razorpay (Live)'
                                : tx.paymentMode.replace('_', ' ')}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-on-surface">
                              ₹{tx.amountInr}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <span
                                className={`font-semibold ${
                                  tx.status === 'succeeded' ? 'text-primary' : 'text-on-warning-container'
                                }`}
                              >
                                {tx.status === 'succeeded' ? 'Succeeded' : 'Refunded'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={updatingTxId === tx.txId}
                                onClick={() => void handleToggleLedgerRefund(tx)}
                                className="text-primary font-semibold hover:underline disabled:opacity-50 cursor-pointer"
                              >
                                {tx.status === 'succeeded' ? 'Mark refunded' : 'Restore'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {/* TAB 2: USERS & SUBSCRIPTIONS */}
          {activeTab === 'users' && (
            <section className="bg-surface-lowest border border-outline-variant rounded-[16px] overflow-hidden flex flex-col">
              <div className="p-4 sm:p-5 border-b border-outline-variant flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex items-center w-full sm:w-72">
                    <Search className="w-4 h-4 absolute left-3 text-on-surface-variant" aria-hidden="true" />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Filter by user, scheme, language..."
                      aria-label="Filter users"
                      className="w-full pl-9 pr-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </div>

                  {selectedUserUids.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('notifications')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Notify Selected ({selectedUserUids.length})</span>
                    </button>
                  )}
                </div>

                <div className="inline-flex items-center gap-1 bg-surface-low p-1 rounded-[10px] border border-outline-variant self-start lg:self-auto">
                  {(
                    [
                      ['all', 'All'],
                      ['free', 'Free'],
                      ['plus', 'Plus'],
                      ['csc_partner', 'CSC Partner'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setPlanFilter(val)}
                      className={`px-2.5 py-1 rounded-[7px] text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        planFilter === val
                          ? 'bg-surface-lowest text-on-surface shadow-xs'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="p-8 text-center text-sm text-on-surface-variant">
                  No matching user records found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-outline-variant bg-surface-low text-on-surface-variant text-left">
                        <th className="px-3 py-2.5 w-8">
                          <input
                            type="checkbox"
                            aria-label="Select all visible users"
                            checked={
                              filteredUsers.length > 0 &&
                              filteredUsers.every((u) => selectedUserUids.includes(u.ownerId))
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                const merged = new Set([
                                  ...selectedUserUids,
                                  ...filteredUsers.map((u) => u.ownerId),
                                ]);
                                setSelectedUserUids(Array.from(merged));
                              } else {
                                const visibleSet = new Set(filteredUsers.map((u) => u.ownerId));
                                setSelectedUserUids((prev) => prev.filter((id) => !visibleSet.has(id)));
                              }
                            }}
                            className="w-4 h-4 accent-primary cursor-pointer"
                          />
                        </th>
                        <th className="px-4 py-2.5 font-medium">User</th>
                        <th className="px-4 py-2.5 font-medium">Contact &amp; SMS</th>
                        <th className="px-4 py-2.5 font-medium">Language</th>
                        <th className="px-4 py-2.5 font-medium">Last Scheme</th>
                        <th className="px-4 py-2.5 font-medium text-right">Docs</th>
                        <th className="px-4 py-2.5 font-medium text-right">Voice</th>
                        <th className="px-4 py-2.5 font-medium text-right">Subscription Plan</th>
                        <th className="px-3 py-2.5 font-medium text-right">Alert</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {filteredUsers.map((u) => {
                        const contact = contactsMap.get(u.ownerId);
                        const isSelected = selectedUserUids.includes(u.ownerId);
                        const phoneDisplay =
                          u.mobileMasked ||
                          (contact?.mobileNumber ? contact.mobileNumber : u.hasMobile ? 'Registered' : '—');
                        return (
                          <tr key={u.ownerId} className="hover:bg-surface-low/60">
                            <td className="px-3 py-2.5">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                aria-label={`Select ${u.displayLabel}`}
                                onChange={() => {
                                  setSelectedUserUids((prev) =>
                                    prev.includes(u.ownerId)
                                      ? prev.filter((id) => id !== u.ownerId)
                                      : [...prev, u.ownerId]
                                  );
                                }}
                                className="w-4 h-4 accent-primary cursor-pointer"
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-on-surface">{u.displayLabel}</div>
                              <div className="font-mono text-[11px] text-on-surface-variant">
                                {u.ownerId.slice(0, 12)}
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="font-mono text-[11px] text-on-surface">
                                {phoneDisplay}
                              </div>
                              <div className="text-[11px] text-on-surface-variant truncate max-w-[160px]">
                                {contact?.email || 'Email via Google auth'}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 font-mono uppercase text-on-surface-variant">
                              {u.language}
                            </td>
                            <td className="px-4 py-2.5 text-on-surface max-w-[180px] truncate">
                              {u.lastSchemeName}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {u.docScansCount}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {u.voiceQueriesCount}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <select
                                aria-label={`Change plan for ${u.displayLabel}`}
                                value={u.planId}
                                disabled={updatingUserUid === u.ownerId}
                                onChange={(e) => void handleGrantPlan(u, e.target.value as PlanId)}
                                className="px-2.5 py-1.5 rounded-[8px] border border-outline-variant bg-surface-low text-xs font-semibold text-on-surface cursor-pointer disabled:opacity-50"
                              >
                                <option value="free">Free Citizen</option>
                                <option value="plus">KaamSetu Plus</option>
                                <option value="csc_partner">CSC Partner</option>
                              </select>
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedUserUids([u.ownerId]);
                                  setActiveTab('notifications');
                                }}
                                className="px-2.5 py-1 rounded-[7px] border border-outline-variant bg-surface-low text-[11px] font-semibold text-primary hover:bg-surface-container cursor-pointer"
                              >
                                Notify
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 2B: NOTIFICATIONS & SMS */}
          {activeTab === 'notifications' && (
            <NotificationsPanel
              users={users}
              contactsMap={contactsMap}
              logs={notificationLogs}
              monetizationConfig={monetizationConfig}
              backendStatus={notificationStatus}
              selectedUserUids={selectedUserUids}
              onChangeSelectedUserUids={setSelectedUserUids}
              onLogAppended={(newLog) => setNotificationLogs((prev) => [newLog, ...prev])}
            />
          )}

          {/* TAB 3: SCHEME CATALOG & MIDNIGHT SYNC */}
          {activeTab === 'catalog' && (
            <>
              <section className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 flex flex-col gap-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <h2 className="font-headline text-[17px] font-semibold text-on-surface">
                      Scheme Catalog &amp; Automated Midnight Sync
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-on-surface-variant tabular-nums">
                      <span className="font-semibold text-on-surface">
                        {schemes.length} schemes in Firestore
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {centralCount} Central / {stateCount} State
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{vectorMap.size} Vector embeddings</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-primary font-semibold">
                        Active Engine:{' '}
                        {dataProviderStatus?.activeSource === 'postgres_pgvector'
                          ? 'PostgreSQL + pgvector'
                          : dataProviderStatus?.activeSource === 'firestore'
                            ? 'Cloud Firestore'
                            : 'Path A In-Memory RAM'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span>
                          Daily 00:00 IST
                          {syncMeta?.updatedAtLabel ? ` (Last: ${syncMeta.updatedAtLabel})` : ''}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleSyncAllDataEngines()}
                      disabled={syncingDataProviders}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-primary/40 bg-surface-low text-xs font-semibold text-primary hover:bg-surface-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {syncingDataProviders ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Server className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{syncingDataProviders ? 'Syncing Stores...' : 'Sync RAM, PG & Firestore'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRunSync()}
                      disabled={runningSync}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {runningSync ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{runningSync ? 'Syncing with Gemini...' : 'Sync New Schemes Now'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRebuildVectorsClick()}
                      disabled={rebuildingVectors}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-outline-variant bg-surface-low text-xs font-semibold text-on-surface hover:bg-surface-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {rebuildingVectors ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Sync Vector DB (0 tokens)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSeedClick()}
                      disabled={seeding}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-outline-variant bg-surface-low text-xs font-semibold text-primary hover:bg-surface-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      <span>{seeding ? 'Seeding...' : 'Seed Missing Baseline'}</span>
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={handleDiscover}
                  className="pt-4 border-t border-outline-variant flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="text"
                    value={discoverQuery}
                    onChange={(e) => setDiscoverQuery(e.target.value)}
                    aria-label="Discover a new Central or State scheme"
                    placeholder="Discover & add scheme via official .gov.in search (e.g. PM Surya Ghar, Subhadra Yojana)..."
                    className="flex-1 px-3.5 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs sm:text-sm text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none"
                  />
                  <select
                    value={discoverState}
                    onChange={(e) => setDiscoverState(e.target.value)}
                    aria-label="Optional state focus"
                    className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs font-semibold text-on-surface cursor-pointer"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={discovering || discoverQuery.trim().length < 3}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] bg-on-surface text-surface-lowest text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {discovering ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{discovering ? 'Discovering...' : 'Discover & Save'}</span>
                  </button>
                </form>

                {catalogFeedback && (
                  <div
                    className={`rounded-[12px] px-4 py-3 text-xs border flex flex-col gap-1.5 ${
                      catalogFeedback.type === 'success'
                        ? 'bg-success-container/60 border-primary/25 text-on-surface'
                        : 'bg-warning-container/60 border-outline-variant text-on-warning-container'
                    }`}
                  >
                    <span className="font-medium">{catalogFeedback.message}</span>
                    {catalogFeedback.type === 'error' &&
                      /unreachable|failed to fetch/i.test(catalogFeedback.message) && (
                        <div className="flex flex-col gap-1.5 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="url"
                              value={customApiDraft}
                              onChange={(e) => {
                                setCustomApiDraft(e.target.value);
                                setApiBaseFeedback(null);
                              }}
                              placeholder="Leave blank for Auto or enter https://your-backend.run.app"
                              aria-label="Override Backend API URL"
                              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs font-mono text-on-surface focus:border-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveCustomApiUrl()}
                              className="px-3 py-1.5 rounded-[8px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer whitespace-nowrap"
                            >
                              Connect &amp; Retry
                            </button>
                            <button
                              type="button"
                              onClick={handleResetCustomApiUrl}
                              className="px-3 py-1.5 rounded-[8px] border border-outline-variant bg-surface-lowest text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer whitespace-nowrap"
                            >
                              Use Auto
                            </button>
                          </div>
                          {apiBaseFeedback && (
                            <p className="text-[11px] text-on-warning-container">{apiBaseFeedback}</p>
                          )}
                        </div>
                      )}
                    {catalogFeedback.sources && catalogFeedback.sources.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="text-on-surface-variant">Sources:</span>
                        {catalogFeedback.sources
                          .filter((src) => /^https?:\/\//i.test(src.url))
                          .map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-primary hover:underline"
                            >
                              <span>
                                {src.title || src.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                              </span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </section>

              <section className="bg-surface-lowest border border-outline-variant rounded-[16px] overflow-hidden">
                <div className="p-4 border-b border-outline-variant flex items-center justify-between gap-3">
                  <div className="relative flex items-center w-full sm:w-80">
                    <Search className="w-4 h-4 absolute left-3 text-on-surface-variant" aria-hidden="true" />
                    <input
                      type="search"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Filter stored Firestore schemes..."
                      aria-label="Filter stored schemes"
                      className="w-full pl-9 pr-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs text-on-surface focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </div>
                  <span className="text-xs font-mono text-on-surface-variant tabular-nums">
                    {filteredSchemes.length} / {schemes.length}
                  </span>
                </div>

                <div className="overflow-x-auto max-h-[460px]">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-surface-low border-b border-outline-variant">
                      <tr className="text-left text-on-surface-variant">
                        <th className="px-4 py-2.5 font-medium">Scheme</th>
                        <th className="px-4 py-2.5 font-medium">Jurisdiction</th>
                        <th className="px-4 py-2.5 font-medium">Sector</th>
                        <th className="px-4 py-2.5 font-medium">Official Portal</th>
                        <th className="px-4 py-2.5 font-medium text-right">Verified</th>
                        <th className="px-4 py-2.5 font-medium text-right">Citizen Visibility</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {filteredSchemes.map((s) => {
                        const published = s.isPublished !== false;
                        return (
                          <tr key={s.id} className="hover:bg-surface-low/60">
                            <td className="px-4 py-2.5 font-semibold text-on-surface">{s.name}</td>
                            <td className="px-4 py-2.5 text-on-surface-variant whitespace-nowrap">
                              {s.stateLabel}
                            </td>
                            <td className="px-4 py-2.5 text-on-surface-variant whitespace-nowrap">
                              {s.sector}
                            </td>
                            <td className="px-4 py-2.5">
                              {/^https?:\/\//i.test(s.portalUrl) ? (
                                <a
                                  href={s.portalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-primary hover:underline"
                                >
                                  <span>{s.portalLabel}</span>
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              ) : (
                                <span className="font-mono text-on-surface-variant">{s.portalLabel}</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right text-on-surface-variant whitespace-nowrap">
                              {s.verifiedDate}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={togglingSchemeId === s.id}
                                onClick={() => void handleToggleSchemeVisibility(s)}
                                className={`px-2.5 py-1 rounded-[7px] border text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                                  published
                                    ? 'border-primary/30 bg-success-container/60 text-primary'
                                    : 'border-outline-variant bg-surface-low text-on-surface-variant'
                                }`}
                              >
                                {published ? 'Published' : 'Hidden'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 4: MONETIZATION & FEATURE GATES */}
          {activeTab === 'monetization' && (
            <div className="flex flex-col gap-6">
              <form
                onSubmit={handleSaveMonetization}
                className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 sm:p-6 flex flex-col gap-6"
              >
                <div>
                  <h2 className="font-headline text-[17px] font-semibold text-on-surface">
                    Subscription Pricing &amp; Chargeable Feature Gates
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Stored in Cloud Firestore (<code className="font-mono">app_config/monetization</code>) and immediately enforced by the separately deployed Citizen Web App.
                  </p>
                </div>

                {configSavedMsg && (
                  <div className="bg-success-container/70 border border-primary/25 rounded-[12px] px-4 py-2.5 text-xs font-medium text-on-surface flex items-center gap-2">
                    <Check className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                    <span>{configSavedMsg}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                    <span>KaamSetu Plus — Monthly (₹ INR)</span>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={draftConfig.plusPriceInr}
                      onChange={(e) =>
                        setDraftConfig((c) => ({ ...c, plusPriceInr: Number(e.target.value) || 0 }))
                      }
                      className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant font-mono text-sm tabular-nums focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                    <span>KaamSetu Plus — Yearly (₹ INR)</span>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={draftConfig.plusYearlyInr}
                      onChange={(e) =>
                        setDraftConfig((c) => ({ ...c, plusYearlyInr: Number(e.target.value) || 0 }))
                      }
                      className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant font-mono text-sm tabular-nums focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                    <span>CSC / Jan Seva Partner — Monthly (₹ INR)</span>
                    <input
                      type="number"
                      min={0}
                      max={50000}
                      value={draftConfig.cscPriceInr}
                      onChange={(e) =>
                        setDraftConfig((c) => ({ ...c, cscPriceInr: Number(e.target.value) || 0 }))
                      }
                      className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant font-mono text-sm tabular-nums focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                    <span>CSC / Jan Seva Partner — Yearly (₹ INR)</span>
                    <input
                      type="number"
                      min={0}
                      max={500000}
                      value={draftConfig.cscYearlyInr}
                      onChange={(e) =>
                        setDraftConfig((c) => ({ ...c, cscYearlyInr: Number(e.target.value) || 0 }))
                      }
                      className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant font-mono text-sm tabular-nums focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                    <span>Free Monthly AI Document Scans</span>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={draftConfig.freeDocScanLimit}
                      onChange={(e) =>
                        setDraftConfig((c) => ({
                          ...c,
                          freeDocScanLimit: Number(e.target.value) || 0,
                        }))
                      }
                      className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant font-mono text-sm tabular-nums focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-medium text-on-surface">
                    <span>Free Monthly Voice / AI Queries</span>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={draftConfig.freeVoiceQueryLimit}
                      onChange={(e) =>
                        setDraftConfig((c) => ({
                          ...c,
                          freeVoiceQueryLimit: Number(e.target.value) || 0,
                        }))
                      }
                      className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant font-mono text-sm tabular-nums focus:bg-surface-lowest focus:border-primary focus:outline-none"
                    />
                  </label>
                </div>

                <div className="pt-4 border-t border-outline-variant flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-on-surface">
                        Service &amp; Plan Entitlement Matrix
                      </h3>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        Enable, disable, or move any service between Free Citizen, KaamSetu Plus, and CSC Partner plans, or add new future features ({activePlanServices.length}/30).
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-outline-variant rounded-[12px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-surface-low border-b border-outline-variant text-on-surface-variant">
                          <th className="px-4 py-2.5 font-semibold">Service / Feature</th>
                          <th className="px-3 py-2.5 font-semibold text-center whitespace-nowrap">
                            Free Citizen
                          </th>
                          <th className="px-3 py-2.5 font-semibold text-center whitespace-nowrap">
                            KaamSetu Plus
                          </th>
                          <th className="px-3 py-2.5 font-semibold text-center whitespace-nowrap">
                            CSC Partner
                          </th>
                          <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                            Controls
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant bg-surface-lowest">
                        {activePlanServices.map((svc) => {
                          const isDisabledEverywhere = svc.plans.length === 0;
                          return (
                            <tr key={svc.key} className={isDisabledEverywhere ? 'opacity-65' : ''}>
                              <td className="px-4 py-3 align-top min-w-[260px]">
                                <div className="font-semibold text-on-surface">{svc.name}</div>
                                <div className="text-[11px] text-on-surface-variant mt-0.5 leading-relaxed">
                                  {svc.description}
                                </div>
                                <div className="font-mono text-[10px] text-on-surface-variant mt-1">
                                  key: {svc.key}
                                  {svc.key === 'document_scan' && !svc.plans.includes('free')
                                    ? ` · Free users still get ${draftConfig.freeDocScanLimit}/mo trial`
                                    : svc.key === 'voice_query' && !svc.plans.includes('free')
                                      ? ` · Free users still get ${draftConfig.freeVoiceQueryLimit}/mo trial`
                                      : ''}
                                  {isDisabledEverywhere ? ' · Disabled on all plans' : ''}
                                </div>
                              </td>
                              {(['free', 'plus', 'csc_partner'] as const).map((planId) => {
                                const checked = svc.plans.includes(planId);
                                const planLabel =
                                  planId === 'free'
                                    ? 'Free Citizen'
                                    : planId === 'plus'
                                      ? 'KaamSetu Plus'
                                      : 'CSC Partner';
                                return (
                                  <td key={planId} className="px-3 py-3 text-center align-middle">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => handleToggleServicePlan(svc.key, planId)}
                                      aria-label={`${svc.name} in ${planLabel}`}
                                      className="w-4 h-4 accent-primary cursor-pointer"
                                    />
                                  </td>
                                );
                              })}
                              <td className="px-3 py-3 text-right align-middle whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  {!isDisabledEverywhere ? (
                                    <button
                                      type="button"
                                      onClick={() => handleDisableServiceEverywhere(svc.key)}
                                      className="px-2.5 py-1 rounded-[8px] border border-outline-variant bg-surface-low text-[11px] font-medium text-on-surface-variant hover:text-on-surface cursor-pointer"
                                    >
                                      Disable
                                    </button>
                                  ) : (
                                    <span className="text-[11px] text-on-surface-variant font-medium">
                                      Off
                                    </span>
                                  )}
                                  {!svc.builtIn && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveCustomService(svc.key)}
                                      aria-label={`Remove custom service ${svc.name}`}
                                      className="w-7 h-7 rounded-[8px] border border-outline-variant bg-surface-low text-on-surface-variant hover:text-error inline-flex items-center justify-center cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Add Future Service / Feature */}
                  <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                        <Plus className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Add New Future Service / Feature</span>
                      </div>
                      <span className="text-[11px] text-on-surface-variant">
                        {30 - activePlanServices.length} slot(s) remaining
                      </span>
                    </div>

                    {serviceMatrixError && (
                      <p className="text-xs text-on-warning-container bg-warning-container/60 border border-outline-variant rounded-[8px] px-3 py-2">
                        {serviceMatrixError}
                      </p>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <label className="flex flex-col gap-1 text-[11px] font-medium text-on-surface">
                        <span>Service Name</span>
                        <input
                          type="text"
                          value={newServiceName}
                          onChange={(e) => setNewServiceName(e.target.value)}
                          placeholder="e.g. WhatsApp Application Alerts"
                          maxLength={80}
                          className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs focus:border-primary focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] font-medium text-on-surface">
                        <span>Feature Key (auto or custom)</span>
                        <input
                          type="text"
                          value={newServiceKey}
                          onChange={(e) => setNewServiceKey(e.target.value)}
                          placeholder={
                            sanitizeServiceKey(newServiceName) || 'e.g. whatsapp_alerts'
                          }
                          maxLength={48}
                          className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant font-mono text-xs focus:border-primary focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] font-medium text-on-surface">
                        <span>Short Citizen Description</span>
                        <input
                          type="text"
                          value={newServiceDesc}
                          onChange={(e) => setNewServiceDesc(e.target.value)}
                          placeholder="What citizens get when enabled"
                          maxLength={180}
                          className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs focus:border-primary focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-on-surface">
                        <span className="text-[11px] font-semibold text-on-surface-variant">
                          Assign to plans:
                        </span>
                        {(['free', 'plus', 'csc_partner'] as const).map((planId) => (
                          <label key={planId} className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newServicePlans.includes(planId)}
                              onChange={() => handleToggleNewServicePlan(planId)}
                              className="w-4 h-4 accent-primary cursor-pointer"
                            />
                            <span>
                              {planId === 'free'
                                ? 'Free Citizen'
                                : planId === 'plus'
                                  ? 'KaamSetu Plus'
                                  : 'CSC Partner'}
                            </span>
                          </label>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={handleAddCustomService}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-primary/40 bg-surface-lowest text-primary text-xs font-semibold hover:bg-primary/5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add to Matrix</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Communication, Mobile Registration & Citizen App Controls */}
                <div className="pt-4 border-t border-outline-variant flex flex-col gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-on-surface">
                      Email, Mobile SMS &amp; Citizen App Customization Controls
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Control SMS &amp; mobile registration rules, global notice banner text, maintenance alerts, and support helpline details shown across Citizen Web &amp; Mobile apps.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="flex items-start gap-2.5 p-3 rounded-[10px] border border-outline-variant bg-surface-low cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.emailNotificationsEnabled !== false}
                        onChange={(e) =>
                          setDraftConfig((c) => ({ ...c, emailNotificationsEnabled: e.target.checked }))
                        }
                        className="w-4 h-4 mt-0.5 accent-primary cursor-pointer"
                      />
                      <span>
                        <strong className="block text-on-surface">Enable Email Notifications</strong>
                        <span className="text-[11px] text-on-surface-variant">
                          Send subscription receipts, readiness reports, and broadcasts via email.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 p-3 rounded-[10px] border border-outline-variant bg-surface-low cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.smsNotificationsEnabled !== false}
                        onChange={(e) =>
                          setDraftConfig((c) => ({ ...c, smsNotificationsEnabled: e.target.checked }))
                        }
                        className="w-4 h-4 mt-0.5 accent-primary cursor-pointer"
                      />
                      <span>
                        <strong className="block text-on-surface">Enable Mobile SMS Facility</strong>
                        <span className="text-[11px] text-on-surface-variant">
                          Allow citizen SMS alerts &amp; admin SMS broadcasts (Twilio / MSG91).
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 p-3 rounded-[10px] border border-outline-variant bg-surface-low cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.smsOnPlanPurchase !== false}
                        onChange={(e) =>
                          setDraftConfig((c) => ({ ...c, smsOnPlanPurchase: e.target.checked }))
                        }
                        className="w-4 h-4 mt-0.5 accent-primary cursor-pointer"
                      />
                      <span>
                        <strong className="block text-on-surface">Auto-SMS on Plan Purchase</strong>
                        <span className="text-[11px] text-on-surface-variant">
                          Automatically queue confirmation SMS when paid plan activates.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 p-3 rounded-[10px] border border-outline-variant bg-surface-low cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(draftConfig.requireMobileForPlan)}
                        onChange={(e) =>
                          setDraftConfig((c) => ({ ...c, requireMobileForPlan: e.target.checked }))
                        }
                        className="w-4 h-4 mt-0.5 accent-primary cursor-pointer"
                      />
                      <span>
                        <strong className="block text-on-surface">Require Mobile Number for Plans</strong>
                        <span className="text-[11px] text-on-surface-variant">
                          Require citizens to register +91 mobile number before paid plan checkout.
                        </span>
                      </span>
                    </label>
                  </div>

                  <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-3">
                    <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(draftConfig.maintenanceMode)}
                        onChange={(e) =>
                          setDraftConfig((c) => ({ ...c, maintenanceMode: e.target.checked }))
                        }
                        className="w-4 h-4 accent-primary cursor-pointer"
                      />
                      <span>Show Maintenance / Service Notice Banner across Citizen Apps</span>
                    </label>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <label className="flex flex-col gap-1 font-medium text-on-surface">
                        <span>Maintenance Banner Text (optional)</span>
                        <input
                          type="text"
                          maxLength={240}
                          value={draftConfig.maintenanceMessage || ''}
                          onChange={(e) =>
                            setDraftConfig((c) => ({ ...c, maintenanceMessage: e.target.value }))
                          }
                          placeholder="Scheduled maintenance 11 PM - 11:30 PM IST..."
                          className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs focus:border-primary focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1 font-medium text-on-surface">
                        <span>Custom Top Notice Banner Text (overrides default)</span>
                        <input
                          type="text"
                          maxLength={240}
                          value={draftConfig.noticeMessage || ''}
                          onChange={(e) =>
                            setDraftConfig((c) => ({ ...c, noticeMessage: e.target.value }))
                          }
                          placeholder="Leave empty to use localized default disclaimer"
                          className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs focus:border-primary focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1 font-medium text-on-surface">
                        <span>Custom Top Notice Right Badge (optional)</span>
                        <input
                          type="text"
                          maxLength={64}
                          value={draftConfig.noticeBadgeText || ''}
                          onChange={(e) =>
                            setDraftConfig((c) => ({ ...c, noticeBadgeText: e.target.value }))
                          }
                          placeholder="e.g. Zero-PII Verified"
                          className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs focus:border-primary focus:outline-none"
                        />
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1 font-medium text-on-surface">
                          <span>Support Email</span>
                          <input
                            type="email"
                            maxLength={160}
                            value={draftConfig.supportEmail || ''}
                            onChange={(e) =>
                              setDraftConfig((c) => ({ ...c, supportEmail: e.target.value }))
                            }
                            placeholder="support@kaamsetu.in"
                            className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs focus:border-primary focus:outline-none"
                          />
                        </label>
                        <label className="flex flex-col gap-1 font-medium text-on-surface">
                          <span>Support Helpline</span>
                          <input
                            type="tel"
                            maxLength={32}
                            value={draftConfig.supportPhone || ''}
                            onChange={(e) =>
                              setDraftConfig((c) => ({ ...c, supportPhone: e.target.value }))
                            }
                            placeholder="+91 1800-XXX-XXXX"
                            className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs font-mono focus:border-primary focus:outline-none"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                  {/* Data Engine Routing & Client Cache Policy (saved inside app_config/monetization) */}
                  <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-3">
                    <div>
                      <h4 className="text-xs font-semibold text-on-surface">
                        Data Engine Routing &amp; Cache Policy (Zero-Latency Free-Tier Control)
                      </h4>
                      <p className="text-[11px] text-on-surface-variant mt-0.5">
                        Auto Priority probes all 3 engines and selects Path A (In-Memory RAM + Client Cache) first whenever multiple stores are online, keeping Firestore &amp; PostgreSQL synced.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <label className="flex flex-col gap-1 font-medium text-on-surface">
                        <span>Active Data Provider Mode</span>
                        <select
                          aria-label="Active Data Provider Mode"
                          value={draftConfig.dataProviderMode || 'auto'}
                          onChange={(e) =>
                            setDraftConfig((c) => ({
                              ...c,
                              dataProviderMode: e.target.value as DataProviderMode,
                            }))
                          }
                          className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs font-semibold text-on-surface cursor-pointer focus:border-primary focus:outline-none"
                        >
                          <option value="auto">
                            Auto Priority (Path A In-Memory → PostgreSQL → Firestore)
                          </option>
                          <option value="in_memory">
                            Force Path A (Server RAM + Client Cache)
                          </option>
                          <option value="postgres_pgvector">
                            Prefer PostgreSQL + pgvector
                          </option>
                          <option value="firestore">
                            Prefer Cloud Firestore Direct
                          </option>
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 font-medium text-on-surface">
                        <span>Citizen Browser Cache TTL (Minutes, 1–1440)</span>
                        <input
                          type="number"
                          min={1}
                          max={1440}
                          aria-label="Citizen Browser Cache TTL Minutes"
                          value={draftConfig.dataCacheTtlMinutes ?? 360}
                          onChange={(e) =>
                            setDraftConfig((c) => ({
                              ...c,
                              dataCacheTtlMinutes: Math.max(
                                1,
                                Math.min(1440, Math.round(Number(e.target.value) || 360))
                              ),
                            }))
                          }
                          className="px-3 py-2 rounded-[8px] bg-surface-lowest border border-outline-variant font-mono text-xs tabular-nums focus:border-primary focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 pt-2">
                  <span className="text-[11px] text-on-surface-variant">
                    {monetizationConfig.updatedAtLabel
                      ? `Last saved: ${monetizationConfig.updatedAtLabel}`
                      : 'Using default launch pricing'}
                  </span>
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 cursor-pointer"
                  >
                    {savingConfig && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                    <span>{savingConfig ? 'Saving...' : 'Save Pricing & App Controls'}</span>
                  </button>
                </div>
              </form>

              <section className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 sm:p-6 flex flex-col gap-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-[17px] font-semibold text-on-surface">
                      Multi-Store Data Orchestrator (Path A In-Memory · PostgreSQL + pgvector · Cloud Firestore)
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-1">
                      {dataProviderStatus?.reason
                        ? dataProviderStatus.reason
                        : 'Probe backend health across In-Memory RAM, PostgreSQL + pgvector, and Cloud Firestore, and push latest schemes/config to all stores.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleProbeDataProviders()}
                      disabled={probingDataProviders}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-outline-variant bg-surface-low text-xs font-semibold text-on-surface hover:bg-surface-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {probingDataProviders ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{probingDataProviders ? 'Probing...' : 'Probe Availability'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSyncAllDataEngines()}
                      disabled={syncingDataProviders}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {syncingDataProviders ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Database className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{syncingDataProviders ? 'Syncing All...' : 'Sync All Active Stores'}</span>
                    </button>
                  </div>
                </div>

                {dataProviderFeedback && (
                  <div
                    className={`rounded-[12px] px-4 py-3 text-xs border flex flex-col gap-2 ${
                      dataProviderFeedback.type === 'success'
                        ? 'bg-success-container/60 border-primary/25 text-on-surface'
                        : 'bg-warning-container/60 border-outline-variant text-on-warning-container'
                    }`}
                  >
                    <span>{dataProviderFeedback.message}</span>
                    {dataProviderFeedback.type === 'error' &&
                      /unreachable|failed to fetch/i.test(dataProviderFeedback.message) && (
                        <div className="flex flex-col gap-1.5 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="url"
                              value={customApiDraft}
                              onChange={(e) => {
                                setCustomApiDraft(e.target.value);
                                setApiBaseFeedback(null);
                              }}
                              placeholder="Leave blank for Auto or enter https://your-backend.run.app"
                              aria-label="Override Backend API URL"
                              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-[8px] bg-surface-lowest border border-outline-variant text-xs font-mono text-on-surface focus:border-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveCustomApiUrl()}
                              className="px-3 py-1.5 rounded-[8px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer whitespace-nowrap"
                            >
                              Connect &amp; Retry
                            </button>
                            <button
                              type="button"
                              onClick={handleResetCustomApiUrl}
                              className="px-3 py-1.5 rounded-[8px] border border-outline-variant bg-surface-lowest text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer whitespace-nowrap"
                            >
                              Use Auto
                            </button>
                          </div>
                          {apiBaseFeedback && (
                            <p className="text-[11px] text-on-warning-container">{apiBaseFeedback}</p>
                          )}
                        </div>
                      )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {(
                    [
                      {
                        source: 'in_memory',
                        fallbackTitle: 'Path A: In-Memory RAM',
                        hint: 'Zero DB read latency (<5ms) + Client localStorage cache.',
                      },
                      {
                        source: 'postgres_pgvector',
                        fallbackTitle: 'PostgreSQL + pgvector',
                        hint: 'Set DATABASE_URL (+ PG_SSL=true) on backend for HNSW vector search.',
                      },
                      {
                        source: 'firestore',
                        fallbackTitle: 'Cloud Firestore',
                        hint: 'Serverless persistence & fallback catalog source of truth.',
                      },
                    ] as const
                  ).map(({ source, fallbackTitle, hint }) => {
                    const entry = Array.isArray(dataProviderStatus?.providers)
                      ? dataProviderStatus.providers.find((p) => p.source === source)
                      : undefined;
                    const isWinner = dataProviderStatus?.activeSource === source;
                    return (
                      <div
                        key={source}
                        className={`rounded-[12px] border p-4 flex flex-col gap-2.5 ${
                          isWinner
                            ? 'border-primary/40 bg-success-container/35'
                            : 'border-outline-variant bg-surface-low'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-on-surface">
                            {entry?.label || fallbackTitle}
                          </div>
                          <span
                            className={`text-[11px] font-mono font-semibold ${
                              isWinner
                                ? 'text-primary'
                                : entry?.available
                                  ? 'text-on-surface'
                                  : 'text-on-surface-variant'
                            }`}
                          >
                            {!dataProviderStatus
                              ? 'Unknown'
                              : isWinner
                                ? 'Active Priority'
                                : entry?.available
                                  ? 'Standby'
                                  : 'Offline'}
                          </span>
                        </div>

                        <p className="text-[11px] text-on-surface-variant leading-relaxed">
                          {entry?.reason || hint}
                        </p>

                        <div className="text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant pt-2 font-mono tabular-nums">
                          <span>
                            {entry ? `${entry.schemeCount} schemes · ${entry.vectorCount} vec` : 'Not probed'}
                          </span>
                          <span>
                            {typeof entry?.latencyMs === 'number'
                              ? `${entry.latencyMs}ms`
                              : source === 'postgres_pgvector' && entry?.pgVectorEnabled
                                ? 'pgvector ON'
                                : '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {dataProviderStatus && (
                  <div className="text-[11px] font-mono text-on-surface-variant flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span>
                      Sync Nonce: <strong className="text-on-surface">{dataProviderStatus.syncNonce}</strong> · TTL:{' '}
                      <strong className="text-on-surface">{dataProviderStatus.cacheTtlMinutes}m</strong>
                    </span>
                    <span>
                      Priority Order:{' '}
                      {(Array.isArray(dataProviderStatus.priorityOrder) &&
                      dataProviderStatus.priorityOrder.length > 0
                        ? dataProviderStatus.priorityOrder
                        : ['in_memory', 'postgres_pgvector', 'firestore']
                      ).join(' → ')}
                    </span>
                  </div>
                )}
              </section>

              <section className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 sm:p-6 flex flex-col gap-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline text-[17px] font-semibold text-on-surface">
                      Payment Settlement, Email &amp; Mobile SMS Gateways
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-1">
                      Live status from your backend (<code className="font-mono">GET /api/payments/config</code> &amp; <code className="font-mono">GET /api/admin/notifications/status</code>).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                        <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Razorpay Gateway</span>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          gatewayStatus.liveMode ? 'text-primary' : 'text-on-warning-container'
                        }`}
                      >
                        {!gatewayStatus.backendReachable
                          ? 'Offline'
                          : gatewayStatus.liveMode
                            ? 'Live'
                            : 'Sandbox'}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      Set <code className="font-mono text-on-surface">RAZORPAY_KEY_ID</code> and{' '}
                      <code className="font-mono text-on-surface">RAZORPAY_KEY_SECRET</code> on the backend for INR settlements.
                    </p>
                    <div className="text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant pt-2">
                      <span>Webhook check</span>
                      <span className="font-mono font-semibold text-on-surface">
                        {gatewayStatus.webhookConfigured ? 'Configured' : 'Not set'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                        <Mail className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Email Microservice</span>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          gatewayStatus.emailMicroservice === 'connected' || notificationStatus?.emailConfigured
                            ? 'text-primary'
                            : 'text-on-surface-variant'
                        }`}
                      >
                        {!gatewayStatus.backendReachable
                          ? 'Offline'
                          : gatewayStatus.emailMicroservice === 'connected' || notificationStatus?.emailConfigured
                            ? 'Connected'
                            : gatewayStatus.emailMicroservice}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      Provider: <code className="font-mono">{notificationStatus?.emailProvider || gatewayStatus.emailMicroservice}</code>. Sends receipts, reports, and Admin broadcasts.
                    </p>
                    <div className="text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant pt-2">
                      <span>Daily safety caps</span>
                      <span className="font-mono font-semibold text-on-surface tabular-nums">
                        {gatewayStatus.maxPerRecipientPerDay}/user · {gatewayStatus.globalSentToday}/{gatewayStatus.maxGlobalPerDay}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                        <MessageSquare className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Mobile SMS Gateway</span>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          gatewayStatus.smsConfigured ? 'text-primary' : 'text-on-surface-variant'
                        }`}
                      >
                        {!gatewayStatus.backendReachable
                          ? 'Offline'
                          : gatewayStatus.smsProvider || 'log-only'}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      Configure <code className="font-mono text-on-surface">TWILIO_*</code> or{' '}
                      <code className="font-mono text-on-surface">MSG91_*</code> env vars on backend for live carrier SMS; defaults to safe sandbox logging.
                    </p>
                    <div className="text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant pt-2">
                      <span>Citizen policy</span>
                      <span className="font-mono font-semibold text-on-surface">
                        {draftConfig.smsNotificationsEnabled !== false ? 'Enabled' : 'Paused'}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Co-Admin Access Control */}
              <section className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 sm:p-6 flex flex-col gap-4">
                <div>
                  <h2 className="font-headline text-[17px] font-semibold text-on-surface">
                    Co-Admin Team Access (<code className="font-mono text-xs">/admins</code>)
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Primary owner (<code className="font-mono">{OWNER_ADMIN_EMAIL}</code>) always has full access. Grant additional team UIDs/emails admin console access here.
                  </p>
                </div>

                <form onSubmit={handleAddCoAdmin} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={newAdminUid}
                    onChange={(e) => setNewAdminUid(e.target.value)}
                    placeholder="Firebase User UID"
                    aria-label="Co-admin Firebase UID"
                    className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs font-mono"
                  />
                  <input
                    type="email"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="co-admin@example.com"
                    aria-label="Co-admin email"
                    className="px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs"
                  />
                  <button
                    type="submit"
                    disabled={savingAdminTeam || !newAdminUid.trim() || !newAdminEmail.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] border border-outline-variant bg-surface-low hover:bg-surface-container text-xs font-semibold text-on-surface disabled:opacity-50 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    <span>Add Co-Admin</span>
                  </button>
                </form>

                {adminTeam.length > 0 && (
                  <div className="divide-y divide-outline-variant border border-outline-variant rounded-[12px] overflow-hidden">
                    {adminTeam.map((member) => (
                      <div
                        key={member.uid}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs bg-surface-lowest"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-on-surface">{member.email}</span>
                          <span className="font-mono text-[11px] text-on-surface-variant ml-2">
                            ({member.uid})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveCoAdmin(member.uid)}
                          className="text-on-surface-variant hover:text-error text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 5: DB EXPORT & POSTGRESQL / PGVECTOR MIGRATION */}
          {activeTab === 'export' && (
            <DbExportSection
              schemes={schemes}
              vectors={[...vectorMap.values()]}
              users={users}
              ledger={ledger}
              monetizationConfig={monetizationConfig}
              syncMeta={syncMeta}
            />
          )}
        </main>
      </div>
    </div>
  );
}
