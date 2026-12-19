import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type { SchemeDefinition } from './types';

export const LOCAL_VECTOR_MODEL = 'local-tfidf-256' as const;
export const LOCAL_VECTOR_DIMS = 256;

export interface SchemeVectorRecord {
  schemeId: string;
  vectorModel: 'local-tfidf-256' | 'gemini-embedding-2-768';
  dims: number;
  vector: number[];
  compactChunk: string;
  contentHash: string;
}

const DOMAIN_SYNONYMS: Record<string, string[]> = {
  farmer: ['kisan', 'krishi', 'agriculture', 'crop', 'farm', 'land', 'fasal', 'kheti'],
  kisan: ['farmer', 'agriculture', 'krishi', 'crop', 'land'],
  agriculture: ['farmer', 'kisan', 'krishi', 'crop', 'farming'],
  woman: ['women', 'mahila', 'ladki', 'ladli', 'beti', 'female', 'mother', 'sister', 'stree'],
  women: ['woman', 'mahila', 'ladki', 'ladli', 'beti', 'female', 'mother', 'sister'],
  mahila: ['women', 'woman', 'ladki', 'ladli', 'female', 'mother'],
  house: ['housing', 'awas', 'home', 'ghar', 'shelter', 'pmay'],
  housing: ['house', 'awas', 'home', 'ghar', 'pmay'],
  health: ['ayushman', 'hospital', 'medical', 'doctor', 'swasthya', 'insurance', 'treatment'],
  student: ['education', 'scholarship', 'college', 'school', 'vidya', 'study'],
  loan: ['mudra', 'credit', 'business', 'svanidhi', 'vendor', 'enterprise', 'employment'],
  pension: ['vridha', 'elderly', 'senior', 'old', 'widow', 'atal', 'retirement'],
  solar: ['surya', 'rooftop', 'electricity', 'bijli', 'energy'],
  gas: ['ujjwala', 'lpg', 'cylinder', 'cooking'],
  ration: ['food', 'nfsa', 'pds', 'grain', 'antyodaya'],
};

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'for', 'and', 'with', 'that', 'this', 'from', 'what', 'which',
  'how', 'can', 'does', 'need', 'have', 'want', 'get', 'about', 'scheme', 'schemes',
  'yojana', 'govt', 'government', 'india', 'indian', 'please', 'tell', 'give', 'show',
]);

function fnv1a32(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function computeContentHash(text: string): string {
  const h1 = fnv1a32(text).toString(36);
  const h2 = fnv1a32(`${text.length}:${text.slice(0, 120)}`).toString(36);
  return `${h1}${h2}`.replace(/[^a-z0-9]/g, '').slice(0, 24) || 'v0001';
}

function buildCompactChunk(scheme: SchemeDefinition): string {
  const docs = (scheme.checklist ?? [])
    .slice(0, 4)
    .map((c) => c.title)
    .join(', ');
  return [
    `${scheme.name} (${scheme.shortName})`,
    `${scheme.stateLabel} | ${scheme.sector}`,
    `Benefit: ${scheme.benefitLine}`,
    `Docs: ${docs || scheme.documentHint}`,
    `Portal: ${scheme.portalLabel}`,
    scheme.summary,
  ]
    .join(' | ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 680);
}

function computeLocalVector(text: string): number[] {
  const vec = new Float64Array(LOCAL_VECTOR_DIMS);
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const words: string[] = [];
  for (const w of raw) {
    words.push(w);
    const syns = DOMAIN_SYNONYMS[w];
    if (syns) {
      for (const s of syns) words.push(s);
    }
  }

  const addFeature = (feat: string, weight: number) => {
    const h = fnv1a32(feat);
    const idx = h % LOCAL_VECTOR_DIMS;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    addFeature(`w:${w}`, 1.0);
    if (i + 1 < words.length) {
      addFeature(`b:${w}_${words[i + 1]}`, 1.25);
    }
    if (w.length >= 4 && w.length <= 16) {
      for (let c = 0; c <= w.length - 3; c++) {
        addFeature(`c:${w.slice(c, c + 3)}`, 0.25);
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < LOCAL_VECTOR_DIMS; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  const out = new Array<number>(LOCAL_VECTOR_DIMS);
  for (let i = 0; i < LOCAL_VECTOR_DIMS; i++) {
    out[i] = Math.round((vec[i] / norm) * 10000) / 10000;
  }
  return out;
}

function buildLocalVectorRecord(scheme: SchemeDefinition): SchemeVectorRecord {
  const compactChunk = buildCompactChunk(scheme);
  const indexText = [
    scheme.name,
    scheme.shortName,
    scheme.stateLabel,
    scheme.stateCode,
    scheme.sector,
    scheme.benefitLine,
    scheme.documentHint,
    scheme.summary,
    ...(scheme.checklist ?? []).map((c) => `${c.title} ${c.description}`),
  ].join(' ');

  return {
    schemeId: scheme.id,
    vectorModel: LOCAL_VECTOR_MODEL,
    dims: LOCAL_VECTOR_DIMS,
    vector: computeLocalVector(indexText),
    compactChunk,
    contentHash: computeContentHash(indexText),
  };
}

export async function loadSchemeVectorsFromFirestore(): Promise<Map<string, SchemeVectorRecord>> {
  const map = new Map<string, SchemeVectorRecord>();
  const q = query(
    collection(db, 'scheme_vectors'),
    where('isPublished', '==', true),
    limit(200)
  );
  try {
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.schemeId === 'string' && Array.isArray(d.vector) && d.vector.length >= 64) {
        map.set(d.schemeId, {
          schemeId: d.schemeId,
          vectorModel:
            d.vectorModel === 'gemini-embedding-2-768'
              ? 'gemini-embedding-2-768'
              : LOCAL_VECTOR_MODEL,
          dims: Number(d.dims) || d.vector.length,
          vector: d.vector as number[],
          compactChunk: String(d.compactChunk || ''),
          contentHash: String(d.contentHash || ''),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'scheme_vectors');
  }
  return map;
}

export async function syncLocalVectorsToFirestore(
  schemes: SchemeDefinition[],
  existingVectors: Map<string, SchemeVectorRecord>
): Promise<{ written: number; vectors: Map<string, SchemeVectorRecord> }> {
  const user = auth.currentUser;
  const nextMap = new Map(existingVectors);
  const toWrite: SchemeVectorRecord[] = [];

  for (const scheme of schemes) {
    const built = buildLocalVectorRecord(scheme);
    const prev = existingVectors.get(scheme.id);
    if (!prev || prev.contentHash !== built.contentHash) {
      nextMap.set(scheme.id, built);
      toWrite.push(built);
    }
  }

  if (!user || !user.emailVerified || toWrite.length === 0) {
    return { written: 0, vectors: nextMap };
  }

  let written = 0;
  const CHUNK = 20;
  for (let i = 0; i < toWrite.length; i += CHUNK) {
    const slice = toWrite.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const rec of slice) {
      batch.set(doc(db, 'scheme_vectors', rec.schemeId), {
        schemeId: rec.schemeId,
        vectorModel: rec.vectorModel,
        dims: rec.dims,
        vector: rec.vector,
        compactChunk: rec.compactChunk,
        contentHash: rec.contentHash,
        isPublished: true,
        ownerId: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      written += slice.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'scheme_vectors');
    }
  }

  return { written, vectors: nextMap };
}
