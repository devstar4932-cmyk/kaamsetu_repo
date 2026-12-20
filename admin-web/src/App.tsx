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
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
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
import { apiUrl, getApiBaseUrl, getCitizenAppUrl } from './api';
import { formatAdminAuthError, type AdminAuthErrorInfo } from './authErrors';
import { auth, firebaseProjectId, googleProvider } from './firebase';
import {
  adminGrantUserPlan,
  adminUpdateLedgerStatus,
  checkIsOwnerAdmin,
  loadAdminAnalyticsData,
  loadMonetizationConfig,
  saveMonetizationConfig,
} from './adminStore';
import {
  DEFAULT_MONETIZATION_CONFIG,
  OWNER_ADMIN_EMAIL,
  computeAdminMetrics,
  deriveLegacyGatesFromServices,
  normalizePlanServices,
  sanitizeServiceKey,
  type BillingLedgerRecord,
  type MonetizationConfig,
  type PlanId,
  type PlanServiceDefinition,
  type UserAnalyticsRecord,
} from './monetization';
import {
  discoverAndSyncScheme,
  loadSchemesFromFirestore,
  loadSyncMetadata,
  runDeltaMidnightSync,
  seedCatalogIntoFirestore,
  type SyncMetaRecord,
} from './schemeAdminStore';
import {
  loadSchemeVectorsFromFirestore,
  syncLocalVectorsToFirestore,
  type SchemeVectorRecord,
} from './vectorIndex';
import DbExportSection from './DbExportSection';
import { INDIAN_STATES, type GroundedSource, type SchemeDefinition } from './types';

type AdminTab = 'overview' | 'users' | 'catalog' | 'monetization' | 'export';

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
  const [ledger, setLedger] = useState<BillingLedgerRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // User search/filter
  const [userSearch, setUserSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | PlanId>('all');
  const [updatingUserUid, setUpdatingUserUid] = useState<string | null>(null);
  const [updatingTxId, setUpdatingTxId] = useState<string | null>(null);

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
    maxPerRecipientPerDay: number;
    maxGlobalPerDay: number;
    globalSentToday: number;
    backendReachable: boolean;
  }>({
    provider: 'razorpay',
    liveMode: false,
    webhookConfigured: false,
    emailMicroservice: 'not-configured',
    maxPerRecipientPerDay: 5,
    maxGlobalPerDay: 500,
    globalSentToday: 0,
    backendReachable: false,
  });

  const apiBaseLabel = getApiBaseUrl() || 'Same Origin';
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
      const [analyticsRes, loadedSchemes, loadedVectors, loadedMeta, loadedConfig, paymentCfg] =
        await Promise.all([
          loadAdminAnalyticsData(),
          loadSchemesFromFirestore(),
          loadSchemeVectorsFromFirestore().catch(() => new Map<string, SchemeVectorRecord>()),
          loadSyncMetadata(),
          loadMonetizationConfig(),
          fetch(apiUrl('/api/payments/config'))
            .then(async (res) => (res.ok ? ((await res.json()) as Record<string, unknown>) : null))
            .catch(() => null),
        ]);
      setUsers(analyticsRes.users);
      setLedger(analyticsRes.ledger);
      setSchemes(loadedSchemes);
      setVectorMap(loadedVectors);
      setSyncMeta(loadedMeta);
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

  const handleRunSync = async () => {
    setRunningSync(true);
    setCatalogFeedback(null);
    try {
      const res = await runDeltaMidnightSync(schemes);
      if (res.addedSchemes.length > 0) {
        const nextSchemes = [
          ...res.addedSchemes,
          ...schemes.filter((s) => !res.addedSchemes.some((a) => a.id === s.id)),
        ];
        setSchemes(nextSchemes);
        const { vectors } = await syncLocalVectorsToFirestore(res.addedSchemes, vectorMap);
        setVectorMap(vectors);
      }
      setSyncMeta(await loadSyncMetadata());
      setCatalogFeedback({
        type: 'success',
        message:
          res.addedSchemes.length > 0
            ? `Delta sync added ${res.addedSchemes.length} new scheme(s) to Firestore (${res.addedSchemes
                .map((s) => s.shortName)
                .join(', ')}). Sent ${res.promptSlugsSent} compact IDs.`
            : `Checked official portals via compact ID-only delta prompt (${res.promptSlugsSent} slugs). Catalog is up to date.`,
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
      setSchemes((prev) => [res.scheme, ...prev.filter((s) => s.id !== res.scheme.id)]);
      const { vectors } = await syncLocalVectorsToFirestore([res.scheme], vectorMap);
      setVectorMap(vectors);
      setSyncMeta(await loadSyncMetadata());
      setDiscoverQuery('');
      setCatalogFeedback({
        type: 'success',
        message: `Added "${res.scheme.name}" (${res.scheme.stateLabel}) to Cloud Firestore and synced its vector index.`,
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
      setCatalogFeedback({
        type: 'success',
        message: `Zero-token vector index verified: ${written} updated, ${vectors.size} total vectors stored in Firestore.`,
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
      setSyncMeta(await loadSyncMetadata());
      setCatalogFeedback({
        type: 'success',
        message: `Seeded ${seededCount} baseline scheme(s) into Cloud Firestore (${seeded.length} total) and synced ${vectors.size} vectors.`,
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
      const nextPayload: MonetizationConfig = {
        ...draftConfig,
        ...deriveLegacyGatesFromServices(normalizedServices),
        planServices: normalizedServices,
      };
      await saveMonetizationConfig(nextPayload);
      setDraftConfig(nextPayload);
      setMonetizationConfig(nextPayload);
      setConfigSavedMsg(
        'Pricing and service-to-plan entitlements saved to Firestore and applied live across the Citizen App.'
      );
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to save monetization settings.');
    } finally {
      setSavingConfig(false);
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
    { id: 'catalog', label: 'Scheme Catalog & Sync', Icon: Database },
    { id: 'monetization', label: 'Pricing & Feature Gates', Icon: Sliders },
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
          <div className="text-[11px] text-on-surface-variant flex items-center gap-1.5 px-1 truncate">
            <Server className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="font-mono truncate" title={`Backend API: ${apiBaseLabel}`}>
              {apiBaseLabel}
            </span>
          </div>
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
              <div className="p-4 sm:p-5 border-b border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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

                <div className="inline-flex items-center gap-1 bg-surface-low p-1 rounded-[10px] border border-outline-variant self-start sm:self-auto">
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
                        <th className="px-4 py-2.5 font-medium">User</th>
                        <th className="px-4 py-2.5 font-medium">Language</th>
                        <th className="px-4 py-2.5 font-medium">Last Scheme</th>
                        <th className="px-4 py-2.5 font-medium text-right">Docs</th>
                        <th className="px-4 py-2.5 font-medium text-right">Voice</th>
                        <th className="px-4 py-2.5 font-medium text-right">Checks</th>
                        <th className="px-4 py-2.5 font-medium text-right">Subscription Plan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {filteredUsers.map((u) => (
                        <tr key={u.ownerId} className="hover:bg-surface-low/60">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-on-surface">{u.displayLabel}</div>
                            <div className="font-mono text-[11px] text-on-surface-variant">
                              {u.ownerId.slice(0, 12)}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono uppercase text-on-surface-variant">
                            {u.language}
                          </td>
                          <td className="px-4 py-2.5 text-on-surface max-w-[200px] truncate">
                            {u.lastSchemeName}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {u.docScansCount}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {u.voiceQueriesCount}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {u.officialChecksCount}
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
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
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
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {filteredSchemes.map((s) => (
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
                        </tr>
                      ))}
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
                    <span>{savingConfig ? 'Saving...' : 'Save Monetization Settings'}</span>
                  </button>
                </div>
              </form>

              <section className="bg-surface-lowest border border-outline-variant rounded-[16px] p-5 sm:p-6 flex flex-col gap-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline text-[17px] font-semibold text-on-surface">
                      Payment Settlement (Bank Payouts) &amp; Email Microservice
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-1">
                      Live status from your Spring Boot backend (<code className="font-mono">GET /api/payments/config</code>). Subscription payments settle directly into your linked Razorpay bank account (T+2 days).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                        <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Razorpay Payment Gateway (INR)</span>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          gatewayStatus.liveMode ? 'text-primary' : 'text-on-warning-container'
                        }`}
                      >
                        {!gatewayStatus.backendReachable
                          ? 'Backend offline'
                          : gatewayStatus.liveMode
                            ? 'Live Mode'
                            : 'Sandbox Mode'}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      Link your Indian bank account &amp; complete KYC in the Razorpay Dashboard, then set{' '}
                      <code className="font-mono text-on-surface">RAZORPAY_KEY_ID</code>,{' '}
                      <code className="font-mono text-on-surface">RAZORPAY_KEY_SECRET</code>, and{' '}
                      <code className="font-mono text-on-surface">RAZORPAY_WEBHOOK_SECRET</code> on the Spring Boot backend.
                    </p>
                    <div className="text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant pt-2">
                      <span>Webhook signature check</span>
                      <span className="font-mono font-semibold text-on-surface">
                        {gatewayStatus.webhookConfigured ? 'Configured' : 'Not set'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-outline-variant bg-surface-low p-4 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                        <Mail className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Async Email Notification Microservice</span>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          gatewayStatus.emailMicroservice === 'connected'
                            ? 'text-primary'
                            : 'text-on-surface-variant'
                        }`}
                      >
                        {!gatewayStatus.backendReachable
                          ? 'Backend offline'
                          : gatewayStatus.emailMicroservice === 'connected'
                            ? 'Connected'
                            : gatewayStatus.emailMicroservice === 'unreachable'
                              ? 'Unreachable'
                              : 'Not linked'}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      Separate Spring Boot microservice (<code className="font-mono">:8081</code>) delivers rate-limited emails for plan activations, payment failures, refunds, quota alerts (max 1/month), readiness reports (max 3/day), admin grants, and midnight scheme sync digests.
                    </p>
                    <div className="text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant pt-2">
                      <span>Daily safety caps</span>
                      <span className="font-mono font-semibold text-on-surface tabular-nums">
                        {gatewayStatus.maxPerRecipientPerDay}/user · {gatewayStatus.globalSentToday}/{gatewayStatus.maxGlobalPerDay} global
                      </span>
                    </div>
                    <div className="text-[11px] text-on-surface-variant flex items-center justify-between">
                      <span>Endpoint</span>
                      <span className="font-mono font-semibold text-on-surface">
                        POST /internal/notifications/send
                      </span>
                    </div>
                  </div>
                </div>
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
