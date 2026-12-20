import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { apiUrl } from './apiBase';
import { buildLocalVectorRecord } from './schemeVectorDb';
import type { GroundedSource, SchemeDefinition, SchemeSector } from '../types';

const VALID_SECTORS = new Set<SchemeSector>([
  'Agriculture',
  'Health',
  'Welfare',
  'Housing',
  'Education',
  'Employment',
]);

export function normalizeSchemeId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function buildCitizenFirestoreSchemePayload(
  scheme: SchemeDefinition,
  ownerId: string
): DocumentData {
  const safeId = normalizeSchemeId(scheme.id) || `scheme_${Date.now()}`;
  const safeLevel: 'central' | 'state' = scheme.level === 'state' ? 'state' : 'central';
  const rawStateCode = (scheme.stateCode || (safeLevel === 'central' ? 'all' : 'in'))
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 16);
  const safeStateCode =
    rawStateCode.length >= 2 ? rawStateCode : safeLevel === 'central' ? 'all' : 'in';
  const safeSector: SchemeSector = VALID_SECTORS.has(scheme.sector) ? scheme.sector : 'Welfare';
  const safeRulesStatus: 'ready' | 'check_official' =
    scheme.rulesStatus === 'check_official' ? 'check_official' : 'ready';

  const rawPortal = String(scheme.portalUrl || '').trim();
  const httpsCandidate = rawPortal.startsWith('https://')
    ? rawPortal.slice(0, 300)
    : rawPortal.startsWith('http://')
      ? `https://${rawPortal.slice(7)}`.slice(0, 300)
      : '';
  let safePortalUrl = 'https://www.myscheme.gov.in';
  if (httpsCandidate) {
    try {
      const parsed = new URL(httpsCandidate);
      if (parsed.protocol === 'https:' && /\.(gov|nic|org)\.in$/i.test(parsed.hostname)) {
        safePortalUrl = httpsCandidate;
      }
    } catch {
      // Keep safe default myscheme.gov.in
    }
  }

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

  return {
    id: safeId,
    name: String(scheme.name || safeId).trim().slice(0, 160) || safeId,
    shortName: String(scheme.shortName || scheme.name || safeId).trim().slice(0, 80) || safeId,
    level: safeLevel,
    stateCode: safeStateCode,
    stateLabel: String(
      scheme.stateLabel || (safeLevel === 'central' ? 'Central Govt' : 'State Govt')
    )
      .trim()
      .slice(0, 80),
    sector: safeSector,
    summary: String(scheme.summary || 'Official Indian government welfare scheme.').trim().slice(0, 500),
    portalUrl: safePortalUrl,
    portalLabel: String(scheme.portalLabel || 'myscheme.gov.in').trim().slice(0, 120),
    verifiedDate: String(scheme.verifiedDate || '2026').trim().slice(0, 40),
    rulesStatus: safeRulesStatus,
    benefitLine: String(scheme.benefitLine || 'See official portal for benefit details')
      .trim()
      .slice(0, 240),
    documentHint: String(scheme.documentHint || 'Prepare official identity and eligibility papers')
      .trim()
      .slice(0, 240),
    questions: safeQuestions,
    checklist: safeChecklist,
    sampleDoc: safeSampleDoc,
    isPublished: true,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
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

/**
 * Runs a live AI scheme search via backend `POST /api/schemes/discover` (Gemini + Google Search grounding)
 * when a citizen searches for a scheme not yet in the catalog, and atomically syncs the newly discovered
 * scheme + zero-token vector entry into Cloud Firestore DB when signed in.
 */
export async function discoverAndSyncSchemeFromSearch(
  schemeQuery: string,
  stateName?: string
): Promise<{
  scheme: SchemeDefinition;
  sources: GroundedSource[];
  syncedToDb: boolean;
}> {
  const cleanQuery = schemeQuery.trim().slice(0, 120);
  if (cleanQuery.length < 3) {
    throw new Error('Enter at least 3 characters to search for a government scheme.');
  }

  const res = await fetch(apiUrl('/api/schemes/discover'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: cleanQuery, stateName }),
  });

  const rawBody = await res.text();
  let data: {
    scheme?: SchemeDefinition;
    sources?: GroundedSource[];
    error?: string;
  } = {};
  try {
    data = JSON.parse(rawBody) as typeof data;
  } catch {
    throw new Error(
      rawBody.trim().slice(0, 180) || `Live scheme search failed (${res.status}).`
    );
  }
  if (!res.ok || !data.scheme) {
    throw new Error(data.error || `Live scheme search failed (${res.status}).`);
  }

  const discovered = data.scheme;
  const safeId = normalizeSchemeId(discovered.id);
  let syncedToDb = false;

  const user = auth.currentUser;
  if (user && user.emailVerified && safeId.length >= 2) {
    try {
      const schemeRef = doc(db, 'schemes', safeId);
      const existing = await getDoc(schemeRef);
      if (!existing.exists()) {
        const batch = writeBatch(db);
        const schemePayload = buildCitizenFirestoreSchemePayload(discovered, user.uid);
        batch.set(schemeRef, schemePayload);

        const vecRec = buildLocalVectorRecord({ ...discovered, id: safeId });
        batch.set(doc(db, 'scheme_vectors', safeId), {
          schemeId: safeId,
          vectorModel: vecRec.vectorModel,
          dims: vecRec.dims,
          vector: vecRec.vector,
          compactChunk: vecRec.compactChunk.slice(0, 700),
          contentHash: vecRec.contentHash.replace(/[^a-z0-9]/g, '').slice(0, 64) || 'v100',
          isPublished: true,
          ownerId: user.uid,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        syncedToDb = true;
      } else {
        syncedToDb = true;
      }
    } catch (err) {
      // Backend already cached/persisted the scheme; keep UI functional even if Firestore client sync fails
      console.warn('Firestore client sync skipped for discovered scheme:', err);
    }
  }

  return {
    scheme: { ...discovered, id: safeId || discovered.id },
    sources: (data.sources ?? []).filter((s) => /^https?:\/\//i.test(s.url)),
    syncedToDb,
  };
}
