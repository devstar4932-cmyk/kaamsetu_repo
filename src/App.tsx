/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { Home, LayoutGrid, Mic, ClipboardCheck, UserCircle, Loader2, Database } from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import {
  deleteUserSessionFromFirestore,
  loadUserSessionsFromFirestore,
  saveUserSessionToFirestore,
  type PersistedSessionRecord,
} from './utils/sessionStore';
import { discoverAndSyncSchemeFromSearch } from './utils/schemeCatalogStore';
import {
  buildLocalVectorRecord,
  type SchemeVectorRecord,
} from './utils/schemeVectorDb';
import {
  getInstantCachedCatalogBundle,
  invalidateLocalCatalogCache,
  loadCatalogWithPriority,
} from './utils/catalogOrchestrator';
import {
  hydrateUploadedDocFromVault,
  type DocCategory,
  type SavedDocumentRecord,
} from './utils/documentVaultLogic';
import {
  deleteDocumentFromVault,
  loadSavedDocumentsFromVault,
  saveDocumentToVault,
} from './utils/documentVaultStore';
import {
  activateSubscriptionCheckout,
  downgradeToFreePlan,
  loadGuestSubscription,
  loadUserBillingHistory,
  saveGuestSubscription,
  saveUserSubscription,
  subscribeToUserSubscription,
  upsertUserAnalyticsProfile,
} from './utils/adminStore';
import {
  EMPTY_USER_CONTACT,
  loadUserPrivateContact,
  saveUserPrivateContact,
  type UserPrivateContact,
} from './utils/contactStore';
import {
  DEFAULT_MONETIZATION_CONFIG,
  canUseFeature,
  isPaidPlan,
  normalizeSubscriptionForMonth,
  sanitizeDisplayLabel,
  type BillingCycle,
  type BillingLedgerRecord,
  type GatedFeature,
  type MonetizationConfig,
  type UserSubscriptionState,
} from './utils/monetization';
import { AppHeader } from './components/AppHeader';
import { NoticeBar } from './components/NoticeBar';
import { HomeHubView } from './components/HomeHubView';
import { SchemeDirectoryView } from './components/SchemeDirectoryView';
import { GuidedIntakeView } from './components/GuidedIntakeView';
import { DocumentConfirmationView } from './components/DocumentConfirmationView';
import { ReadinessReportView } from './components/ReadinessReportView';
import { VoiceAssistantView } from './components/VoiceAssistantView';
import { PreparationWorkspaceView } from './components/PreparationWorkspaceView';
import { PricingView } from './components/PricingView';
import { ProfileView } from './components/ProfileView';
import { evaluateChecklist } from './data/schemes';
import { formatStr, getPageStrings, getStrings, isRtlLanguage } from './data/languages';
import { getPricingStrings } from './data/pricingTranslations';
import type {
  AppView,
  ChatMessage,
  SchemeDefinition,
  UploadedDocumentState,
} from './types';

export default function App() {
  const [schemes, setSchemes] = useState<SchemeDefinition[]>([]);
  const [vectorMap, setVectorMap] = useState<Map<string, SchemeVectorRecord>>(() => new Map());
  const [schemesLoading, setSchemesLoading] = useState(true);
  const [schemesError, setSchemesError] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [monetizationConfig, setMonetizationConfig] = useState<MonetizationConfig>(
    DEFAULT_MONETIZATION_CONFIG
  );
  const [subscription, setSubscription] = useState<UserSubscriptionState>(() =>
    loadGuestSubscription()
  );
  const [paywallReason, setPaywallReason] = useState<string | null>(null);
  const [savedDocs, setSavedDocs] = useState<SavedDocumentRecord[]>([]);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [savedSessionsMap, setSavedSessionsMap] = useState<Record<string, PersistedSessionRecord>>({});
  const [historyLoading, setHistoryLoading] = useState(false);
  const [billingHistory, setBillingHistory] = useState<BillingLedgerRecord[]>([]);
  const [billingLoading, setBillingLoading] = useState(false);
  const [userContact, setUserContact] = useState<UserPrivateContact>(EMPTY_USER_CONTACT);

  const [currentView, setCurrentView] = useState<AppView>(() => {
    try {
      const path = window.location.pathname.replace(/\/+$/, '');
      const params = new URLSearchParams(window.location.search);
      if (path === '/pricing' || params.get('view') === 'pricing') return 'pricing';
      if (path === '/profile' || params.get('view') === 'profile') return 'profile';
    } catch {
      // Ignore location read errors
    }
    return 'home';
  });
  const [language, setLanguage] = useState(() => {
    try {
      const saved = window.localStorage.getItem('kaamsetu_lang');
      return saved && /^[a-z]{2,4}$/.test(saved) ? saved : 'en';
    } catch {
      return 'en';
    }
  });
  const [activeSchemeId, setActiveSchemeId] = useState('pm_kisan');
  const [hasExplicitSchemeSelection, setHasExplicitSchemeSelection] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [directoryInitialQuery, setDirectoryInitialQuery] = useState('');
  const [answersByScheme, setAnswersByScheme] = useState<Record<string, Record<string, number>>>({});
  const [docByScheme, setDocByScheme] = useState<Record<string, UploadedDocumentState | null>>({});
  const [chatByScheme, setChatByScheme] = useState<Record<string, ChatMessage[]>>({});

  const saveTimerRef = useRef<number | null>(null);
  const persistedSessionIdsRef = useRef<Set<string>>(new Set());
  const subscriptionRef = useRef<UserSubscriptionState>(subscription);
  subscriptionRef.current = subscription;

  const hydrateSchemeSelection = useCallback((loaded: SchemeDefinition[]) => {
    setSchemes(loaded);
    if (loaded.length === 0) return;
    const pmKisan = loaded.find((s) => s.id === 'pm_kisan') ?? loaded[0];
    setActiveSchemeId((prev) => (loaded.some((s) => s.id === prev) ? prev : pmKisan.id));
  }, []);

  // 1. Load public schemes, compact vectors, and monetization pricing config via Path A fast cache -> PostgreSQL -> Firestore
  const loadSchemesCatalog = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        invalidateLocalCatalogCache();
      }
      const instant = forceRefresh ? null : getInstantCachedCatalogBundle();
      if (instant && instant.schemes.length > 0) {
        setVectorMap(instant.vectors);
        setMonetizationConfig(instant.config);
        hydrateSchemeSelection(instant.schemes);
        setSchemesLoading(false);
        setSchemesError(null);
      } else {
        setSchemesLoading(true);
        setSchemesError(null);
      }

      try {
        const bundle = await loadCatalogWithPriority();
        setVectorMap(bundle.vectors);
        setMonetizationConfig(bundle.config);
        hydrateSchemeSelection(bundle.schemes);
        setSchemesError(null);
      } catch (err) {
        if (!instant || instant.schemes.length === 0) {
          setSchemesError(
            err instanceof Error ? err.message : 'Unable to fetch scheme catalog.'
          );
        }
      } finally {
        setSchemesLoading(false);
      }
    },
    [hydrateSchemeSelection]
  );

  useEffect(() => {
    void loadSchemesCatalog();
  }, [loadSchemesCatalog]);

  // Keep browser Back/Forward synced with /pricing and /profile routes
  useEffect(() => {
    const onPopState = () => {
      const path = window.location.pathname.replace(/\/+$/, '');
      if (path === '/pricing') setCurrentView('pricing');
      else if (path === '/profile') setCurrentView('profile');
      else setCurrentView('home');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // 2. Firebase Auth listener + User Contact & Vault hydration
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setSubscription(loadGuestSubscription());
        setSavedDocs([]);
        setBillingHistory([]);
        setSavedSessionsMap({});
        setUserContact(EMPTY_USER_CONTACT);
        return;
      }

      if (user.emailVerified) {
        void loadUserPrivateContact(user.uid)
          .then((c) => setUserContact(c))
          .catch(() =>
            setUserContact({
              ...EMPTY_USER_CONTACT,
              email: user.email ? String(user.email) : '',
            })
          );
        setVaultLoading(true);
        void loadSavedDocumentsFromVault(user.uid)
          .then((docs) => setSavedDocs(docs))
          .catch(() => setSavedDocs([]))
          .finally(() => setVaultLoading(false));
        setBillingLoading(true);
        void loadUserBillingHistory(user.uid)
          .then((rows) => setBillingHistory(rows))
          .catch(() => setBillingHistory([]))
          .finally(() => setBillingLoading(false));
      }
    });
    return unsubscribe;
  }, []);

  // 2b. Live Firestore subscription listener so upgrades/downgrades & Admin plan grants apply immediately in-window
  useEffect(() => {
    if (!authReady || !authUser?.uid || !authUser.emailVerified) return;
    return subscribeToUserSubscription(authUser.uid, (sub) => {
      subscriptionRef.current = sub;
      setSubscription(sub);
    });
  }, [authReady, authUser?.uid, authUser?.emailVerified]);

  useEffect(() => {
    if (!authReady || !authUser || !authUser.emailVerified) {
      persistedSessionIdsRef.current.clear();
      setHistoryLoading(false);
      return;
    }
    let cancelled = false;
    setHistoryLoading(true);
    void loadUserSessionsFromFirestore()
      .then((saved) => {
        if (cancelled) return;
        setSavedSessionsMap(saved);
        const nextAnswers: Record<string, Record<string, number>> = {};
        for (const [schemeId, rec] of Object.entries(saved)) {
          persistedSessionIdsRef.current.add(schemeId);
          if (Object.keys(rec.answers || {}).length > 0) {
            nextAnswers[schemeId] = rec.answers;
          }
        }
        if (Object.keys(nextAnswers).length > 0) {
          setAnswersByScheme((prev) => ({ ...prev, ...nextAnswers }));
        }
      })
      .catch((err) => {
        console.error('Firestore session hydrate failed, staying in session-only memory mode:', err);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, authUser]);

  const activeScheme = useMemo(
    () => schemes.find((s) => s.id === activeSchemeId) ?? schemes[0] ?? null,
    [schemes, activeSchemeId]
  );

  const activeAnswers = useMemo(
    () => (activeScheme ? answersByScheme[activeScheme.id] || {} : {}),
    [activeScheme, answersByScheme]
  );
  const activeDoc = activeScheme ? docByScheme[activeScheme.id] ?? null : null;
  const activeChat = activeScheme ? chatByScheme[activeScheme.id] || [] : [];

  const evaluatedChecklist = useMemo(
    () => (activeScheme ? evaluateChecklist(activeScheme, activeAnswers, activeDoc) : []),
    [activeScheme, activeAnswers, activeDoc]
  );

  // Debounced non-sensitive Firestore sync when signed in & a real scheme session is active
  useEffect(() => {
    if (!authReady || !authUser || !authUser.emailVerified || !activeScheme) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const hasSessionPayload =
      hasExplicitSchemeSelection &&
      (Object.keys(activeAnswers).length > 0 || Boolean(activeDoc));
    if (!hasSessionPayload) {
      return;
    }

    const readyCount = evaluatedChecklist.filter((i) => i.status === 'ready').length;
    const totalCount = evaluatedChecklist.length;
    const docSummary = activeDoc?.confirmed
      ? `${activeDoc.fileName}: ${activeDoc.fields
          .slice(0, 2)
          .map((f) => `${f.label}=${f.value}`)
          .join(', ')}`
      : undefined;

    const nextRecord: PersistedSessionRecord = {
      schemeId: activeScheme.id,
      schemeName: activeScheme.name,
      language,
      answers: activeAnswers,
      docConfirmed: Boolean(activeDoc?.confirmed),
      docSummary,
      readyCount,
      totalCount,
      status:
        totalCount > 0 && readyCount >= totalCount && Boolean(activeDoc?.confirmed)
          ? 'ready_to_submit'
          : 'in_progress',
      updatedAtIso: new Date().toISOString(),
    };

    saveTimerRef.current = window.setTimeout(() => {
      persistedSessionIdsRef.current.add(activeScheme.id);
      setSavedSessionsMap((prev) => ({ ...prev, [activeScheme.id]: nextRecord }));
      void saveUserSessionToFirestore(nextRecord).catch((err) => {
        console.error('Firestore sync skipped (memory fallback active):', err);
      });

      void upsertUserAnalyticsProfile({
        uid: authUser.uid,
        displayLabel: sanitizeDisplayLabel(authUser.displayName, authUser.email),
        planId: subscription.planId,
        language,
        lastSchemeId: activeScheme.id,
        lastSchemeName: activeScheme.name,
        docScansCount: subscription.docScansUsed,
        voiceQueriesCount: subscription.voiceQueriesUsed,
        officialChecksCount: subscription.officialChecksUsed,
        sessionsCount: Math.max(1, Object.keys(answersByScheme).length),
      }).catch(() => {});
    }, 1500);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [
    authReady,
    authUser,
    activeScheme,
    hasExplicitSchemeSelection,
    language,
    activeAnswers,
    activeDoc,
    evaluatedChecklist,
    subscription,
    answersByScheme,
  ]);

  const t = getStrings(language);
  const p = getPageStrings(language);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isRtlLanguage(language) ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem('kaamsetu_lang', language);
    } catch {
      // Ignore storage quota errors
    }
  }, [language]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [currentView]);

  const handleSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google sign-in dismissed or failed:', err);
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      if (code === 'auth/unauthorized-domain') {
        const domain = host.endsWith('.cloudshell.dev') ? 'cloudshell.dev' : host || 'this domain';
        setAuthError(
          `Sign-in blocked on "${host}": add "${domain}" in Firebase Console → Authentication → Settings → Authorized domains, then retry.`
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Sign-in popup was blocked by your browser. Please allow popups and try again.');
      } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError(err instanceof Error ? err.message : 'Unable to complete Google sign-in.');
      }
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  }, []);

  const navigate = useCallback((view: AppView) => {
    setCurrentView(view);
    if (view !== 'pricing') {
      setPaywallReason(null);
    }
    try {
      const targetPath =
        view === 'pricing' ? '/pricing' : view === 'profile' ? '/profile' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    } catch {
      // Ignore history errors in restricted iframes
    }
  }, []);

  const handleCheckFeatureAccess = useCallback(
    (feature: GatedFeature): boolean => {
      const decision = canUseFeature(feature, subscription, monetizationConfig);
      if (decision.allowed) return true;
      setPaywallReason(decision.reason || 'Upgrade to KaamSetu Plus to unlock this feature.');
      navigate('pricing');
      return false;
    },
    [subscription, monetizationConfig, navigate]
  );

  const handleRecordUsage = useCallback(
    (feature: 'document_scan' | 'voice_query' | 'official_verify') => {
      setSubscription((prev) => {
        const base = normalizeSubscriptionForMonth(prev);
        const next: UserSubscriptionState = {
          ...base,
          docScansUsed: base.docScansUsed + (feature === 'document_scan' ? 1 : 0),
          voiceQueriesUsed: base.voiceQueriesUsed + (feature === 'voice_query' ? 1 : 0),
          officialChecksUsed: base.officialChecksUsed + (feature === 'official_verify' ? 1 : 0),
        };
        if (authUser?.emailVerified) {
          void saveUserSubscription(authUser.uid, next).catch(() => {});
          if (activeScheme) {
            void upsertUserAnalyticsProfile({
              uid: authUser.uid,
              displayLabel: sanitizeDisplayLabel(authUser.displayName, authUser.email),
              planId: next.planId,
              language,
              lastSchemeId: activeScheme.id,
              lastSchemeName: activeScheme.name,
              docScansCount: next.docScansUsed,
              voiceQueriesCount: next.voiceQueriesUsed,
              officialChecksCount: next.officialChecksUsed,
              sessionsCount: Math.max(1, Object.keys(answersByScheme).length),
            }).catch(() => {});
          }
        } else {
          saveGuestSubscription(next);
        }
        return next;
      });
    },
    [authUser, activeScheme, language, answersByScheme]
  );

  const handleActivatePlan = useCallback(
    async (params: {
      planId: 'plus' | 'csc_partner';
      billingCycle: BillingCycle;
      paymentMode: 'razorpay' | 'test_upi' | 'test_card';
      verifiedTxId?: string;
      verifiedAmountInr?: number;
    }) => {
      const res = await activateSubscriptionCheckout({
        planId: params.planId,
        billingCycle: params.billingCycle,
        paymentMode: params.paymentMode,
        verifiedTxId: params.verifiedTxId,
        verifiedAmountInr: params.verifiedAmountInr,
        config: monetizationConfig,
        currentSub: subscriptionRef.current,
        language,
        lastSchemeId: activeScheme?.id || 'pm_kisan',
        lastSchemeName: activeScheme?.name || 'PM-KISAN Samman Nidhi',
      });
      const nextSub = { ...res.subscription };
      subscriptionRef.current = nextSub;
      setSubscription(nextSub);
      setPaywallReason(null);
      if (authUser?.emailVerified) {
        setBillingHistory((prev) => [
          {
            txId: res.txId,
            ownerId: authUser.uid,
            customerLabel: sanitizeDisplayLabel(authUser.displayName, authUser.email),
            planId: params.planId,
            billingCycle: params.billingCycle,
            amountInr: nextSub.amountInr,
            paymentMode: params.paymentMode,
            status: 'succeeded',
            createdAtIso: new Date().toISOString(),
          },
          ...prev.filter((row) => row.txId !== res.txId),
        ]);
      }
      return { txId: res.txId };
    },
    [monetizationConfig, language, activeScheme, authUser]
  );

  const handleDowngradeToFree = useCallback(async () => {
    if (!authUser?.emailVerified) return;
    const next = await downgradeToFreePlan({
      currentSub: subscriptionRef.current,
      language,
      lastSchemeId: activeScheme?.id || 'pm_kisan',
      lastSchemeName: activeScheme?.name || 'PM-KISAN Samman Nidhi',
    });
    const nextSub = { ...next };
    subscriptionRef.current = nextSub;
    setSubscription(nextSub);
  }, [authUser, language, activeScheme]);

  const handleSaveContact = useCallback(
    async (params: { mobileNumber: string; smsOptIn: boolean; emailOptIn?: boolean }) => {
      if (!authUser?.emailVerified) {
        throw new Error('Please sign in with Google first.');
      }
      const currentSub = subscriptionRef.current;
      const saved = await saveUserPrivateContact({
        uid: authUser.uid,
        email: authUser.email || undefined,
        mobileNumber: params.mobileNumber,
        smsOptIn: params.smsOptIn,
        emailOptIn: params.emailOptIn,
        analyticsContext: {
          planId: currentSub.planId,
          language,
          lastSchemeId: activeScheme?.id || 'pm_kisan',
          lastSchemeName: activeScheme?.name || 'PM-KISAN Samman Nidhi',
          docScansCount: currentSub.docScansUsed,
          voiceQueriesCount: currentSub.voiceQueriesUsed,
          officialChecksCount: currentSub.officialChecksUsed,
          sessionsCount: Math.max(1, Object.keys(answersByScheme).length),
        },
      });
      setUserContact(saved);
      return saved;
    },
    [authUser, language, activeScheme, answersByScheme]
  );

  const handleSelectScheme = useCallback((schemeId: string) => {
    setActiveSchemeId(schemeId);
    setHasExplicitSchemeSelection(true);
  }, []);

  const handleSelectSchemeAndPrepare = useCallback(
    (schemeId: string, destination: AppView = 'intake') => {
      setActiveSchemeId(schemeId);
      setHasExplicitSchemeSelection(true);
      setCurrentView(destination);
    },
    []
  );

  const handleSearchToDirectory = useCallback((query: string) => {
    setDirectoryInitialQuery(query);
    setCurrentView('directory');
  }, []);

  const handleAnswerChange = useCallback(
    (questionId: string, optionIndex: number) => {
      if (!activeScheme) return;
      setHasExplicitSchemeSelection(true);
      setAnswersByScheme((prev) => ({
        ...prev,
        [activeScheme.id]: {
          ...(prev[activeScheme.id] || {}),
          [questionId]: optionIndex,
        },
      }));
    },
    [activeScheme]
  );

  const handleSetDoc = useCallback(
    (doc: UploadedDocumentState | null) => {
      if (!activeScheme) return;
      if (doc) setHasExplicitSchemeSelection(true);
      setDocByScheme((prev) => ({ ...prev, [activeScheme.id]: doc }));
    },
    [activeScheme]
  );

  const handleSaveDocToVault = useCallback(
    async (docLabel: string, docCategory: DocCategory) => {
      if (!activeScheme || !activeDoc) return;
      if (!authUser?.emailVerified) {
        await handleSignIn();
        return;
      }
      const saved = await saveDocumentToVault({
        docLabel,
        docCategory,
        uploadedDoc: activeDoc,
        scheme: activeScheme,
      });
      setSavedDocs((prev) => [saved, ...prev.filter((d) => d.id !== saved.id)]);
    },
    [activeScheme, activeDoc, authUser, handleSignIn]
  );

  const handleLoadDocFromVault = useCallback(
    (saved: SavedDocumentRecord) => {
      if (!activeScheme) return;
      setHasExplicitSchemeSelection(true);
      setDocByScheme((prev) => ({
        ...prev,
        [activeScheme.id]: hydrateUploadedDocFromVault(saved),
      }));
    },
    [activeScheme]
  );

  const handleDeleteVaultDoc = useCallback(
    async (docId: string) => {
      if (!authUser?.emailVerified) return;
      await deleteDocumentFromVault(authUser.uid, docId);
      setSavedDocs((prev) => prev.filter((d) => d.id !== docId));
    },
    [authUser]
  );

  const handleDiscoverMissingScheme = useCallback(
    async (queryText: string, stateName?: string) => {
      if (!handleCheckFeatureAccess('scheme_discovery')) {
        const decision = canUseFeature('scheme_discovery', subscription, monetizationConfig);
        throw new Error(
          decision.reason || 'Live AI scheme search is not enabled on your current plan.'
        );
      }
      const result = await discoverAndSyncSchemeFromSearch(queryText, stateName);
      const discovered = result.scheme;
      setSchemes((prev) => [discovered, ...prev.filter((s) => s.id !== discovered.id)]);
      setVectorMap((prev) => {
        const next = new Map(prev);
        next.set(discovered.id, buildLocalVectorRecord(discovered));
        return next;
      });
      invalidateLocalCatalogCache();
      return result;
    },
    [handleCheckFeatureAccess, subscription, monetizationConfig]
  );

  const handleUpdateFieldValue = useCallback(
    (fieldId: string, value: string) => {
      if (!activeScheme) return;
      setDocByScheme((prev) => {
        const current = prev[activeScheme.id];
        if (!current) return prev;
        return {
          ...prev,
          [activeScheme.id]: {
            ...current,
            fields: current.fields.map((f) =>
              f.id === fieldId ? { ...f, value, needsCheck: false } : f
            ),
          },
        };
      });
    },
    [activeScheme]
  );

  const handleToggleConfirmed = useCallback(
    (confirmed: boolean) => {
      if (!activeScheme) return;
      setDocByScheme((prev) => {
        const current = prev[activeScheme.id];
        if (!current) return prev;
        return {
          ...prev,
          [activeScheme.id]: { ...current, confirmed },
        };
      });
    },
    [activeScheme]
  );

  const handleAddChatMessage = useCallback(
    (msg: ChatMessage) => {
      if (!activeScheme) return;
      setChatByScheme((prev) => ({
        ...prev,
        [activeScheme.id]: [...(prev[activeScheme.id] || []), msg],
      }));
    },
    [activeScheme]
  );

  const clearAllFirestoreSessions = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!authUser?.emailVerified) return;
    const idsToDelete = new Set<string>([
      ...persistedSessionIdsRef.current,
      ...Object.keys(answersByScheme),
      ...Object.keys(docByScheme),
      ...(activeScheme ? [activeScheme.id] : []),
    ]);
    persistedSessionIdsRef.current.clear();
    idsToDelete.forEach((id) => {
      void deleteUserSessionFromFirestore(id).catch(() => {});
    });
  }, [activeScheme, answersByScheme, docByScheme, authUser]);

  const handleDeleteSingleSession = useCallback(
    async (schemeId: string) => {
      persistedSessionIdsRef.current.delete(schemeId);
      setSavedSessionsMap((prev) => {
        const next = { ...prev };
        delete next[schemeId];
        return next;
      });
      setAnswersByScheme((prev) => {
        const next = { ...prev };
        delete next[schemeId];
        return next;
      });
      setDocByScheme((prev) => {
        const next = { ...prev };
        delete next[schemeId];
        return next;
      });
      if (authUser?.emailVerified) {
        await deleteUserSessionFromFirestore(schemeId).catch(() => {});
      }
    },
    [authUser]
  );

  const handleClearSession = useCallback(() => {
    clearAllFirestoreSessions();
    setSavedSessionsMap({});
    setAnswersByScheme({});
    setDocByScheme({});
    setChatByScheme({});
    setHasExplicitSchemeSelection(false);
    setSessionVersion((v) => v + 1);
    const defaultScheme = schemes.find((s) => s.id === 'pm_kisan') ?? schemes[0];
    if (defaultScheme) {
      setActiveSchemeId(defaultScheme.id);
    }
  }, [clearAllFirestoreSessions, schemes]);

  const handleStartNewCheck = useCallback(() => {
    // Preserve saved Firestore work history; only reset active draft view so users can resume past checks in Profile.
    setHasExplicitSchemeSelection(false);
    setSessionVersion((v) => v + 1);
    setCurrentView('intake');
  }, []);

  const workHistoryList = useMemo<PersistedSessionRecord[]>(() => {
    const merged = new Map<string, PersistedSessionRecord>();
    for (const rec of Object.values(savedSessionsMap)) {
      merged.set(rec.schemeId, rec);
    }
    for (const [id, ans] of Object.entries(answersByScheme)) {
      if (Object.keys(ans || {}).length === 0 && !docByScheme[id]) continue;
      if (merged.has(id)) continue;
      const scheme = schemes.find((s) => s.id === id);
      if (!scheme) continue;
      const evaluated = evaluateChecklist(scheme, ans, docByScheme[id] ?? null);
      const readyCount = evaluated.filter((item) => item.status === 'ready').length;
      const totalCount = evaluated.length;
      const docConfirmed = Boolean(docByScheme[id]?.confirmed);
      merged.set(id, {
        schemeId: id,
        schemeName: scheme.name,
        language,
        answers: ans,
        docConfirmed,
        readyCount,
        totalCount,
        status: totalCount > 0 && readyCount >= totalCount && docConfirmed ? 'ready_to_submit' : 'in_progress',
      });
    }
    return Array.from(merged.values()).sort((a, b) =>
      (b.updatedAtIso || '').localeCompare(a.updatedAtIso || '')
    );
  }, [savedSessionsMap, answersByScheme, docByScheme, schemes, language]);

  if (schemesLoading || !activeScheme) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-surface text-on-surface p-6 gap-3">
        {schemesError ? (
          <div className="max-w-md w-full bg-surface-lowest border border-outline-variant rounded-[20px] p-6 text-center flex flex-col items-center gap-3">
            <h1 className="font-headline text-lg font-semibold text-on-surface">
              Could not load scheme catalog
            </h1>
            <p className="text-sm text-on-surface-variant">{schemesError}</p>
            <button
              type="button"
              onClick={() => void loadSchemesCatalog(true)}
              className="px-4 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
            >
              Retry Catalog Load
            </button>
          </div>
        ) : schemesLoading ? (
          <>
            <Loader2 className="w-7 h-7 animate-spin text-primary" aria-hidden="true" />
            <p className="text-sm font-medium text-on-surface-variant">
              Loading Central &amp; State schemes...
            </p>
          </>
        ) : (
          <div className="max-w-lg w-full bg-surface-lowest border border-outline-variant rounded-[20px] p-6 sm:p-7 text-center flex flex-col items-center gap-4">
            <div className="w-11 h-11 rounded-[14px] bg-primary/10 text-primary flex items-center justify-center">
              <Database className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h1 className="font-headline text-xl font-semibold text-on-surface">
                Scheme Catalog Being Prepared
              </h1>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                No published schemes are available in the catalog right now. Please try again in a moment, or ask the site administrator to initialize the catalog from the separate Owner Admin app.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSchemesCatalog(true)}
              className="px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
            >
              Retry Loading Schemes
            </button>
          </div>
        )}
      </div>
    );
  }

  const noticeCopy: { message: string; badge: string } = (() => {
    switch (currentView) {
      case 'directory':
        return {
          message: p.noticeDirectory,
          badge: formatStr(p.badgeDbSchemesTpl, { count: schemes.length }),
        };
      case 'intake':
        return {
          message: p.noticeIntake,
          badge: p.noticeIntakeBadge,
        };
      case 'document':
        return {
          message: p.noticeDocument,
          badge: p.noticeDocumentBadge,
        };
      case 'report':
        return {
          message: p.noticeReport,
          badge: p.verifiedLabel,
        };
      case 'voice':
        return {
          message: p.noticeVoice,
          badge: p.noticeVoiceBadge,
        };
      case 'workspace':
        return {
          message: t.disclaimer,
          badge: authUser ? p.badgeFirestoreSynced : p.badgeSessionMemory,
        };
      case 'profile':
        return {
          message: 'Your saved scheme work history, active plan, receipts, and Document Vault.',
          badge: authUser ? p.badgeFirestoreSynced : p.badgeSessionMemory,
        };
      default:
        return {
          message: t.disclaimer,
          badge: authUser ? p.badgeFirestoreSynced : t.disclaimerBadge,
        };
    }
  })();

  const pr = getPricingStrings(language);
  const planLabel = isPaidPlan(subscription)
    ? subscription.planId === 'csc_partner'
      ? pr.navCscActive
      : pr.navPlusActive
    : pr.navPlans;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-16 md:pb-0">
      <AppHeader
        currentView={currentView}
        language={language}
        activeSchemeShort={activeScheme.shortName}
        planLabel={planLabel}
        authUser={authUser}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        onLanguageChange={setLanguage}
        onNavigate={navigate}
        onStartNewCheck={handleStartNewCheck}
      />

      <NoticeBar
        message={
          monetizationConfig.noticeMessage && monetizationConfig.noticeMessage.trim()
            ? monetizationConfig.noticeMessage.trim()
            : noticeCopy.message
        }
        badgeText={
          monetizationConfig.noticeBadgeText && monetizationConfig.noticeBadgeText.trim()
            ? monetizationConfig.noticeBadgeText.trim()
            : noticeCopy.badge
        }
      />

      {monetizationConfig.maintenanceMode && (
        <div
          role="status"
          className="bg-warning-container/85 border-b border-outline-variant px-4 py-2 text-xs font-medium text-on-warning-container text-center no-print"
        >
          {monetizationConfig.maintenanceMessage && monetizationConfig.maintenanceMessage.trim()
            ? monetizationConfig.maintenanceMessage.trim()
            : 'Scheduled platform maintenance is currently underway. Core scheme checklists remain available.'}
        </div>
      )}

      {authError && (
        <div
          role="alert"
          className="bg-warning-container/80 border-b border-outline-variant px-4 py-2.5 text-xs text-on-warning-container flex items-center justify-between gap-3"
        >
          <span>{authError}</span>
          <button
            type="button"
            onClick={() => setAuthError(null)}
            className="font-semibold underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {currentView === 'home' && (
        <HomeHubView
          language={language}
          schemes={schemes}
          activeScheme={activeScheme}
          hasActiveSession={hasExplicitSchemeSelection}
          evaluatedChecklist={evaluatedChecklist}
          uploadedDoc={activeDoc}
          onNavigate={navigate}
          onSelectSchemeAndPrepare={handleSelectSchemeAndPrepare}
          onSearchToDirectory={handleSearchToDirectory}
          onClearSession={handleClearSession}
        />
      )}

      {currentView === 'directory' && (
        <SchemeDirectoryView
          language={language}
          schemes={schemes}
          vectorMap={vectorMap}
          initialQuery={directoryInitialQuery}
          onNavigate={navigate}
          onSelectSchemeAndPrepare={handleSelectSchemeAndPrepare}
          onDiscoverMissingScheme={handleDiscoverMissingScheme}
        />
      )}

      {currentView === 'intake' && (
        <GuidedIntakeView
          language={language}
          activeScheme={activeScheme}
          answers={activeAnswers}
          onAnswerChange={handleAnswerChange}
          onNavigate={navigate}
        />
      )}

      {currentView === 'document' && (() => {
        const vaultDecision = canUseFeature('document_vault', subscription, monetizationConfig);
        return (
          <DocumentConfirmationView
            language={language}
            activeScheme={activeScheme}
            uploadedDoc={activeDoc}
            savedDocs={savedDocs}
            vaultLoading={vaultLoading}
            isPaidSubscriber={isPaidPlan(subscription)}
            canUseVault={vaultDecision.allowed}
            vaultRequiredPlan={vaultDecision.requiredPlan}
            isSignedIn={Boolean(authUser?.emailVerified)}
            onSetDoc={handleSetDoc}
            onUpdateFieldValue={handleUpdateFieldValue}
            onToggleConfirmed={handleToggleConfirmed}
            onSaveDocToVault={handleSaveDocToVault}
            onLoadDocFromVault={handleLoadDocFromVault}
            onDeleteVaultDoc={handleDeleteVaultDoc}
            onNavigate={navigate}
            onCheckFeatureAccess={handleCheckFeatureAccess}
            onRecordUsage={handleRecordUsage}
          />
        );
      })()}

      {currentView === 'report' && (
        <ReadinessReportView
          language={language}
          activeScheme={activeScheme}
          evaluatedChecklist={evaluatedChecklist}
          uploadedDoc={activeDoc}
          onNavigate={navigate}
          onClearSession={handleClearSession}
          onCheckFeatureAccess={handleCheckFeatureAccess}
          onRecordUsage={handleRecordUsage}
        />
      )}

      {currentView === 'voice' && (() => {
        const liveDecision = canUseFeature('live_voice', subscription, monetizationConfig);
        const voiceDecision = canUseFeature('voice_query', subscription, monetizationConfig);
        return (
          <VoiceAssistantView
            language={language}
            schemes={schemes}
            activeScheme={activeScheme}
            hasExplicitScheme={hasExplicitSchemeSelection}
            sessionVersion={sessionVersion}
            evaluatedChecklist={evaluatedChecklist}
            voiceQueriesUsed={subscription.voiceQueriesUsed}
            freeVoiceQueryLimit={monetizationConfig.freeVoiceQueryLimit}
            isPaidSubscriber={isPaidPlan(subscription)}
            gateLiveVoice={monetizationConfig.gateLiveVoice}
            canUseLiveVoice={liveDecision.allowed}
            canUseUnlimitedVoice={voiceDecision.allowed && voiceDecision.remaining === null}
            liveVoiceRequiredPlan={liveDecision.requiredPlan}
            onSelectVoiceScheme={(id) => {
              if (id === 'general') {
                setHasExplicitSchemeSelection(false);
              } else {
                setActiveSchemeId(id);
                setHasExplicitSchemeSelection(true);
              }
            }}
            onClearVoiceSession={handleClearSession}
            onNavigate={navigate}
            onCheckFeatureAccess={handleCheckFeatureAccess}
            onRecordUsage={handleRecordUsage}
          />
        );
      })()}

      {currentView === 'workspace' && (
        <PreparationWorkspaceView
          language={language}
          schemes={schemes}
          activeScheme={activeScheme}
          evaluatedChecklist={evaluatedChecklist}
          uploadedDoc={activeDoc}
          chatMessages={activeChat}
          onSelectScheme={handleSelectScheme}
          onAddChatMessage={handleAddChatMessage}
          onNavigate={navigate}
          onUpdateFieldValue={handleUpdateFieldValue}
          onDiscardDoc={() => handleSetDoc(null)}
        />
      )}

      {currentView === 'pricing' && (
        <PricingView
          language={language}
          config={monetizationConfig}
          subscription={subscription}
          isSignedIn={Boolean(authUser?.emailVerified)}
          userId={authUser?.uid}
          userEmail={authUser?.email || undefined}
          userName={authUser?.displayName || undefined}
          userContact={userContact}
          highlightFeature={paywallReason}
          onSignIn={handleSignIn}
          onSaveContact={handleSaveContact}
          onActivatePlan={handleActivatePlan}
          onDowngradeToFree={handleDowngradeToFree}
          onNavigate={navigate}
        />
      )}

      {currentView === 'profile' && (
        <ProfileView
          language={language}
          schemes={schemes}
          authUser={
            authUser
              ? {
                  uid: authUser.uid,
                  displayName: authUser.displayName,
                  email: authUser.email,
                  photoURL: authUser.photoURL,
                  emailVerified: authUser.emailVerified,
                }
              : null
          }
          subscription={subscription}
          config={monetizationConfig}
          workHistory={workHistoryList}
          historyLoading={historyLoading}
          billingHistory={billingHistory}
          billingLoading={billingLoading}
          savedDocs={savedDocs}
          vaultLoading={vaultLoading}
          userContact={userContact}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onNavigate={navigate}
          onResumeSession={handleSelectSchemeAndPrepare}
          onDeleteSession={handleDeleteSingleSession}
          onLoadVaultDoc={handleLoadDocFromVault}
          onDeleteVaultDoc={handleDeleteVaultDoc}
          onSaveContact={handleSaveContact}
          onDowngradeToFree={handleDowngradeToFree}
          onStartNewCheck={handleStartNewCheck}
        />
      )}

      <footer className="border-t border-outline-variant bg-surface-lowest mt-8 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-on-surface-variant">
          <div className="flex flex-col gap-0.5">
            <span>{p.footerText}</span>
            {(monetizationConfig.supportEmail || monetizationConfig.supportPhone) && (
              <span className="font-mono text-[11px] text-on-surface-variant">
                Support: {[monetizationConfig.supportEmail, monetizationConfig.supportPhone].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('directory')}
              className="hover:text-primary font-medium cursor-pointer"
            >
              {p.footerDirectory}
            </button>
            <button
              type="button"
              onClick={() => navigate('workspace')}
              className="hover:text-primary font-medium cursor-pointer"
            >
              {p.footerWorkspace}
            </button>
            <button
              type="button"
              onClick={() => navigate('voice')}
              className="hover:text-primary font-medium cursor-pointer"
            >
              {p.footerVoice}
            </button>
            <button
              type="button"
              onClick={() => navigate('report')}
              className="hover:text-primary font-medium cursor-pointer"
            >
              {p.footerReport}
            </button>
            <button
              type="button"
              onClick={() => navigate('pricing')}
              className="hover:text-primary font-medium cursor-pointer"
            >
              {pr.footerPlans}
            </button>
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="hover:text-primary font-medium cursor-pointer"
            >
              Profile
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile-only 5-tab bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-surface-lowest border-t border-outline-variant grid grid-cols-5 no-print"
      >
        {(
          [
            { view: 'home', label: t.navHome, Icon: Home },
            { view: 'directory', label: t.navDirectory, Icon: LayoutGrid },
            { view: 'voice', label: t.navVoice, Icon: Mic },
            { view: 'report', label: t.navReport, Icon: ClipboardCheck },
            { view: 'profile', label: 'Profile', Icon: UserCircle },
          ] as const
        ).map(({ view, label, Icon }) => {
          const isActive =
            currentView === view || (view === 'report' && (currentView === 'document' || currentView === 'intake'));
          return (
            <button
              key={view}
              type="button"
              onClick={() => navigate(view)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                isActive ? 'text-primary' : 'text-on-surface-variant'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="truncate max-w-[68px]">{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
