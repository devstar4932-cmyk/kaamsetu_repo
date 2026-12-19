import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { SchemeDefinition } from '../types';

const VALID_SECTORS = new Set<SchemeDefinition['sector']>([
  'Agriculture',
  'Health',
  'Welfare',
  'Housing',
  'Education',
  'Employment',
]);

/**
 * Fetches all published schemes strictly from Cloud Firestore (`schemes` collection).
 * Admin catalog sync, discovery, and seeding live exclusively in the standalone Owner Admin app (`admin-web/`).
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

