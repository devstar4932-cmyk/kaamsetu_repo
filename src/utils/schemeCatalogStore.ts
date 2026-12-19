import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { fetchSchemesFromBackend } from '../data/schemes';
import type { GroundedSource, SchemeDefinition } from '../types';

export interface SyncMetaRecord {
  seeded: boolean;
  schemeCount: number;
  lastAddedCount: number;
  lastSyncMode: string;
  updatedAtLabel?: string;
}

const VALID_SECTORS = new Set<SchemeDefinition['sector']>([
  'Agriculture',
  'Health',
  'Welfare',
  'Housing',
  'Education',
  'Employment',
]);

function normalizeSchemeId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function buildFirestoreSchemePayload(
  scheme: SchemeDefinition,
  ownerId: string,
  includeCreatedAt: boolean
): Record<string, unknown> {
  const safeId = normalizeSchemeId(scheme.id) || `scheme_${Date.now()}`;
  const safeLevel: 'central' | 'state' = scheme.level === 'state' ? 'state' : 'central';
  const rawStateCode = (scheme.stateCode || (safeLevel === 'central' ? 'all' : 'in'))
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 16);
  const safeStateCode = rawStateCode.length >= 2 ? rawStateCode : safeLevel === 'central' ? 'all' : 'in';
  const safeSector: SchemeDefinition['sector'] = VALID_SECTORS.has(scheme.sector)
    ? scheme.sector
    : 'Welfare';
  const safeRulesStatus: 'ready' | 'check_official' =
    scheme.rulesStatus === 'check_official' ? 'check_official' : 'ready';

  const safeQuestions =
    Array.isArray(scheme.questions) && scheme.questions.length > 0
      ? scheme.questions.slice(0, 12)
      : [
          {
            id: 'eligibility',
            shortLabel: 'Eligibility',
            title: `Do you meet the official criteria for ${scheme.shortName || scheme.name}?`,
            subtitle: 'Confirm before preparing papers.',
            why: 'Helps generate an accurate checklist.',
            options: [
              { label: 'Yes', hint: 'Matches criteria', effectStatus: 'ready' },
              { label: 'Not sure', hint: 'Check official portal', effectStatus: 'needs_confirmation' },
            ],
          },
        ];

  const safeChecklist =
    Array.isArray(scheme.checklist) && scheme.checklist.length > 0
      ? scheme.checklist.slice(0, 15)
      : [
          {
            id: 'identity',
            title: 'Identity & Residence Proof',
            description: 'Official identity and state residence proof.',
            defaultStatus: 'needs_confirmation',
            nextStepHint: 'Verify originals before visiting the official portal.',
          },
        ];

  const safeSampleDoc = {
    fileName: String(scheme.sampleDoc?.fileName || `${safeId}_sample.pdf`).slice(0, 120),
    fileSize: String(scheme.sampleDoc?.fileSize || '400 KB').slice(0, 40),
    pages: String(scheme.sampleDoc?.pages || '1 page').slice(0, 40),
    excerptTitle: String(scheme.sampleDoc?.excerptTitle || `${scheme.shortName} Sample`).slice(0, 120),
    excerptLines: Array.isArray(scheme.sampleDoc?.excerptLines)
      ? scheme.sampleDoc.excerptLines.slice(0, 6).map((l) => String(l).slice(0, 160))
      : ['Non-sensitive preparation sample'],
    fields: Array.isArray(scheme.sampleDoc?.fields) ? scheme.sampleDoc.fields.slice(0, 8) : [],
  };

  const payload: Record<string, unknown> = {
    id: safeId,
    name: String(scheme.name || safeId).trim().slice(0, 160) || safeId,
    shortName: String(scheme.shortName || scheme.name || safeId).trim().slice(0, 80) || safeId,
    level: safeLevel,
    stateCode: safeStateCode,
    stateLabel: String(scheme.stateLabel || (safeLevel === 'central' ? 'Central Govt' : 'State Govt')).trim().slice(0, 80),
    sector: safeSector,
    summary: String(scheme.summary || 'Official Indian government welfare scheme.').trim().slice(0, 500),
    portalUrl: String(scheme.portalUrl || 'https://www.myscheme.gov.in').trim().slice(0, 300),
    portalLabel: String(scheme.portalLabel || 'myscheme.gov.in').trim().slice(0, 120),
    verifiedDate: String(scheme.verifiedDate || '2026').trim().slice(0, 40),
    rulesStatus: safeRulesStatus,
    benefitLine: String(scheme.benefitLine || 'See official portal for benefit details').trim().slice(0, 240),
    documentHint: String(scheme.documentHint || 'Prepare official identity and eligibility papers').trim().slice(0, 240),
    questions: safeQuestions,
    checklist: safeChecklist,
    sampleDoc: safeSampleDoc,
    isPublished: true,
    ownerId,
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    payload.createdAt = serverTimestamp();
  }

  return payload;
}

/**
 * Fetches all published schemes strictly from Cloud Firestore (`schemes` collection).
 */
export async function loadSchemesFromFirestore(): Promise<SchemeDefinition[]> {
  const q = query(
    collection(db, 'schemes'),
    where('isPublished', '==', true),
    limit(150)
  );
  let snap;
  try {
    snap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'schemes');
  }

  const loaded: SchemeDefinition[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    if (typeof data.id === 'string' && typeof data.name === 'string') {
      loaded.push({
        id: data.id,
        name: data.name,
        shortName: String(data.shortName || data.name),
        level: data.level === 'state' ? 'state' : 'central',
        stateCode: String(data.stateCode || 'all'),
        stateLabel: String(data.stateLabel || 'Central Govt'),
        sector: VALID_SECTORS.has(data.sector) ? data.sector : 'Welfare',
        summary: String(data.summary || ''),
        portalUrl: String(data.portalUrl || 'https://www.myscheme.gov.in'),
        portalLabel: String(data.portalLabel || 'myscheme.gov.in'),
        verifiedDate: String(data.verifiedDate || 'Synced'),
        rulesStatus: data.rulesStatus === 'check_official' ? 'check_official' : 'ready',
        benefitLine: String(data.benefitLine || ''),
        documentHint: String(data.documentHint || ''),
        questions: Array.isArray(data.questions) ? data.questions : [],
        checklist: Array.isArray(data.checklist) ? data.checklist : [],
        sampleDoc: data.sampleDoc ?? {
          fileName: `${data.id}_sample.pdf`,
          fileSize: '400 KB',
          pages: '1 page',
          excerptTitle: `${data.shortName || data.name} Sample`,
          excerptLines: ['Non-sensitive preparation sample'],
          fields: [],
        },
      });
    }
  });
  return loaded;
}

export async function loadSyncMetadata(): Promise<SyncMetaRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'sync_meta', 'catalog'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
    return {
      seeded: Boolean(d.seeded),
      schemeCount: Number(d.schemeCount) || 0,
      lastAddedCount: Number(d.lastAddedCount) || 0,
      lastSyncMode: String(d.lastSyncMode || 'firestore'),
      updatedAtLabel: updatedAt
        ? updatedAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
        : undefined,
    };
  } catch {
    return null;
  }
}

async function writeSyncMeta(
  ownerId: string,
  schemeCount: number,
  lastAddedCount: number,
  lastSyncMode: string
): Promise<void> {
  const ref = doc(db, 'sync_meta', 'catalog');
  const existing = await getDoc(ref);
  const payload = {
    seeded: true,
    schemeCount: Math.max(0, Math.min(500, Math.floor(schemeCount))),
    lastAddedCount: Math.max(0, Math.min(500, Math.floor(lastAddedCount))),
    lastSyncMode: lastSyncMode.slice(0, 64),
    ownerId,
    updatedAt: serverTimestamp(),
  };
  if (existing.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, payload);
  }
}

/**
 * One-time guarded bootstrap that moves all 43 canonical schemes into Cloud Firestore DB
 * when `schemes` is empty (guarded by `sync_meta/catalog` sentinel).
 */
export async function seedCatalogIntoFirestore(): Promise<{
  seededCount: number;
  schemes: SchemeDefinition[];
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to initialize the Cloud Firestore scheme database.');
  }

  const existingInDb = await loadSchemesFromFirestore();
  const existingIds = new Set(existingInDb.map((s) => normalizeSchemeId(s.id)));

  const seedTemplates = await fetchSchemesFromBackend();
  const missing = seedTemplates.filter((s) => !existingIds.has(normalizeSchemeId(s.id)));

  let written = 0;
  const CHUNK_SIZE = 20;
  for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
    const chunk = missing.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const scheme of chunk) {
      const safeId = normalizeSchemeId(scheme.id);
      batch.set(doc(db, 'schemes', safeId), buildFirestoreSchemePayload(scheme, user.uid, true));
    }
    try {
      await batch.commit();
      written += chunk.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'schemes');
    }
  }

  const freshFromDb = await loadSchemesFromFirestore();
  await writeSyncMeta(user.uid, freshFromDb.length, written, 'initial-seed');
  return { seededCount: written, schemes: freshFromDb };
}

/**
 * Saves a single scheme (new or updated) into Cloud Firestore `schemes/{id}`.
 */
export async function saveSchemeToFirestore(scheme: SchemeDefinition): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to save schemes into Cloud Firestore DB.');
  }
  const safeId = normalizeSchemeId(scheme.id);
  const docPath = `schemes/${safeId}`;
  const ref = doc(db, 'schemes', safeId);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (existingSnap.exists()) {
    if (existingSnap.data()?.ownerId !== user.uid) {
      return;
    }
    const updateData = buildFirestoreSchemePayload(scheme, user.uid, false);
    delete updateData.id;
    delete updateData.ownerId;
    delete updateData.isPublished;
    try {
      await updateDoc(ref, updateData);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    const createData = buildFirestoreSchemePayload(scheme, user.uid, true);
    try {
      await setDoc(ref, createData);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }
}

/**
 * Discovers a specific Central or State scheme via Gemini + Google Search grounding
 * and saves it into Cloud Firestore DB.
 */
export async function discoverAndSyncScheme(
  schemeQuery: string,
  stateName?: string
): Promise<{
  scheme: SchemeDefinition;
  sources: GroundedSource[];
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google first so discovered schemes can be saved to Cloud Firestore DB.');
  }
  const res = await fetch('/api/schemes/discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: schemeQuery, stateName }),
  });
  const data = (await res.json()) as {
    scheme?: SchemeDefinition;
    sources?: GroundedSource[];
    error?: string;
  };
  if (!res.ok || !data.scheme) {
    throw new Error(data.error || `Scheme discovery failed (${res.status})`);
  }

  await saveSchemeToFirestore(data.scheme);
  const currentCount = (await loadSchemesFromFirestore()).length;
  await writeSyncMeta(user.uid, currentCount, 1, 'manual-discover');

  return {
    scheme: data.scheme,
    sources: data.sources ?? [],
  };
}

/**
 * Runs the token-optimized Midnight Delta Sync job on demand:
 * Sends ONLY compact existing scheme slugs (99% token reduction) to Gemini,
 * discovers up to 3 new/missed official Indian schemes, and persists them to Firestore DB.
 */
export async function runDeltaMidnightSync(existingSchemes: SchemeDefinition[]): Promise<{
  addedSchemes: SchemeDefinition[];
  sources: GroundedSource[];
  promptSlugsSent: number;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to run the Gemini delta sync and persist new schemes to Firestore DB.');
  }

  const existingIds = existingSchemes.map((s) => normalizeSchemeId(s.id));
  const res = await fetch('/api/jobs/sync-schemes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ existingIds, maxNew: 3 }),
  });
  const data = (await res.json()) as {
    newSchemes?: SchemeDefinition[];
    sources?: GroundedSource[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Nightly delta sync failed (${res.status})`);
  }

  const existingSet = new Set(existingIds);
  const freshOnly = (data.newSchemes ?? []).filter(
    (s) => s && typeof s.id === 'string' && !existingSet.has(normalizeSchemeId(s.id))
  );

  if (freshOnly.length > 0) {
    const batch = writeBatch(db);
    for (const scheme of freshOnly) {
      const safeId = normalizeSchemeId(scheme.id);
      batch.set(doc(db, 'schemes', safeId), buildFirestoreSchemePayload(scheme, user.uid, true));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'schemes');
    }
  }

  await writeSyncMeta(
    user.uid,
    existingSchemes.length + freshOnly.length,
    freshOnly.length,
    'delta-gemini-sync'
  );

  return {
    addedSchemes: freshOnly,
    sources: data.sources ?? [],
    promptSlugsSent: existingIds.length,
  };
}
