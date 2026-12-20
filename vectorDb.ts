/**
 * Server-side Zero-Token Vector DB + Compact RAG & Semantic Deduplication Engine.
 *
 * Saves Gemini API tokens in three ways:
 * 1. Builds 256-dim L2-normalized semantic vectors locally with 0 Gemini tokens (optional 768-dim
 *    gemini-embedding-2 upgrade only for uncached content hashes).
 * 2. Answers routine English factual Q&A (documents, eligibility, benefits, official portal,
 *    and explicit topic/state scheme lookups) directly from the Vector DB with 0 Gemini tokens.
 * 3. When personalized demographic reasoning or regional-language replies are needed (e.g. age,
 *    state, degree, gender), filters out irrelevant states/demographics and triggers grounded RAG.
 */

import type { GoogleGenAI } from '@google/genai';

export interface VectorSchemeInput {
  id: string;
  name: string;
  shortName: string;
  level: string;
  stateCode: string;
  stateLabel: string;
  sector: string;
  summary: string;
  portalUrl?: string;
  portalLabel: string;
  benefitLine?: string;
  documentHint?: string;
  questions?: Array<{ shortLabel?: string; title?: string; subtitle?: string }>;
  checklist?: Array<{ title?: string; description?: string; nextStepHint?: string }>;
  [key: string]: unknown;
}

export interface ServerVectorEntry {
  schemeId: string;
  scheme: VectorSchemeInput;
  localVector: number[]; // 256-dim zero-token unit vector
  geminiVector?: number[]; // optional 768-dim gemini-embedding-2 unit vector
  compactChunk: string;
  contentHash: string;
}

export interface DirectVectorAnswer {
  answeredDirectly: boolean;
  needsGroundedSearch: boolean;
  mentionedStateCode?: string | null;
  answer?: string;
  followUps?: string[];
  matchedSchemeId?: string;
  matchedSchemeName?: string;
  similarity: number;
  compactContext: string;
  topHits: Array<{ id: string; name: string; stateLabel: string; sector: string; score: number }>;
}

const DIMS = 256;

const STATE_ALIASES: Array<[RegExp, string]> = [
  [/\b(andaman|nicobar|port blair)\b/i, 'an'],
  [/\b(andhra pradesh|vijayawada|visakhapatnam|amaravati|tirupati)\b/i, 'ap'],
  [/\b(arunachal pradesh|itanagar)\b/i, 'ar'],
  [/\b(assam|guwahati|dispur)\b/i, 'as'],
  [/\b(bihar|patna|gaya|muzaffarpur|bhagalpur)\b/i, 'br'],
  [/\b(chandigarh)\b/i, 'ch'],
  [/\b(chhattisgarh|raipur|bilaspur)\b/i, 'cg'],
  [/\b(dadra|nagar haveli|daman|diu)\b/i, 'dn'],
  [/\b(delhi|new delhi)\b/i, 'dl'],
  [/\b(goa|panaji|margao)\b/i, 'ga'],
  [/\b(gujarat|ahmedabad|surat|vadodara|rajkot|gandhinagar)\b/i, 'gj'],
  [/\b(haryana|gurugram|gurgaon|faridabad|panipat|hisar)\b/i, 'hr'],
  [/\b(himachal pradesh|shimla|kangra|mandi)\b/i, 'hp'],
  [/\b(jammu|kashmir|srinagar)\b/i, 'jk'],
  [/\b(jharkhand|ranchi|jamshedpur|dhanbad|bokaro|deoghar|hazaribagh)\b/i, 'jh'],
  [/\b(karnataka|bengaluru|bangalore|mysuru|mysore|hubballi|mangaluru)\b/i, 'ka'],
  [/\b(kerala|thiruvananthapuram|kochi|kozhikode)\b/i, 'kl'],
  [/\b(ladakh|leh|kargil)\b/i, 'la'],
  [/\b(lakshadweep|kavaratti)\b/i, 'ld'],
  [/\b(madhya pradesh|bhopal|indore|gwalior|jabalpur|ujjain)\b/i, 'mp'],
  [/\b(maharashtra|mumbai|pune|nagpur|nashik|thane|aurangabad)\b/i, 'mh'],
  [/\b(manipur|imphal)\b/i, 'mn'],
  [/\b(meghalaya|shillong)\b/i, 'ml'],
  [/\b(mizoram|aizawl)\b/i, 'mz'],
  [/\b(nagaland|kohima|dimapur)\b/i, 'nl'],
  [/\b(odisha|orissa|bhubaneswar|cuttack|rourkela)\b/i, 'od'],
  [/\b(puducherry|pondicherry|karaikal)\b/i, 'py'],
  [/\b(punjab|ludhiana|amritsar|jalandhar|patiala)\b/i, 'pb'],
  [/\b(rajasthan|jaipur|jodhpur|udaipur|kota)\b/i, 'rj'],
  [/\b(sikkim|gangtok)\b/i, 'sk'],
  [/\b(tamil nadu|chennai|coimbatore|madurai|trichy)\b/i, 'tn'],
  [/\b(telangana|hyderabad|warangal|karimnagar)\b/i, 'ts'],
  [/\b(tripura|agartala)\b/i, 'tr'],
  [/\b(uttar pradesh|lucknow|kanpur|varanasi|noida|prayagraj|agra|meerut)\b/i, 'up'],
  [/\b(uttarakhand|dehradun|haridwar|haldwani)\b/i, 'uk'],
  [/\b(west bengal|kolkata|howrah|siliguri|durgapur)\b/i, 'wb'],
];

const DOMAIN_SYNONYMS: Record<string, string[]> = {
  farmer: ['kisan', 'krishi', 'agriculture', 'crop', 'farm', 'land', 'fasal', 'kheti'],
  kisan: ['farmer', 'agriculture', 'krishi', 'crop', 'land'],
  agriculture: ['farmer', 'kisan', 'krishi', 'crop', 'farming'],
  woman: ['women', 'mahila', 'ladki', 'ladli', 'beti', 'female', 'mother', 'sister'],
  women: ['woman', 'mahila', 'ladki', 'ladli', 'beti', 'female', 'mother', 'sister'],
  mahila: ['women', 'woman', 'ladki', 'ladli', 'female', 'mother'],
  ladki: ['women', 'mahila', 'ladli', 'girl', 'sister', 'maharashtra'],
  house: ['housing', 'awas', 'home', 'ghar', 'shelter', 'pmay'],
  housing: ['house', 'awas', 'home', 'ghar', 'pmay'],
  awas: ['housing', 'house', 'home', 'ghar', 'pmay'],
  health: ['ayushman', 'hospital', 'medical', 'doctor', 'swasthya', 'insurance', 'treatment'],
  ayushman: ['health', 'hospital', 'medical', 'insurance', 'pmjay'],
  hospital: ['health', 'ayushman', 'medical', 'treatment'],
  student: ['education', 'scholarship', 'college', 'school', 'vidya', 'study'],
  education: ['student', 'scholarship', 'college', 'school', 'vidya'],
  scholarship: ['student', 'education', 'college', 'school', 'vidya'],
  graduate: ['employment', 'skill', 'kaushal', 'internship', 'apprentice', 'startup', 'credit', 'education'],
  graduation: ['employment', 'skill', 'kaushal', 'internship', 'apprentice', 'startup', 'credit', 'education'],
  btech: ['employment', 'skill', 'kaushal', 'internship', 'apprentice', 'startup', 'engineering', 'training'],
  engineering: ['employment', 'skill', 'kaushal', 'internship', 'apprentice', 'startup', 'btech', 'training'],
  degree: ['employment', 'skill', 'internship', 'scholarship', 'education'],
  diploma: ['employment', 'skill', 'kaushal', 'apprentice', 'training', 'vishwakarma'],
  youth: ['employment', 'skill', 'internship', 'startup', 'education', 'mudra'],
  unemployed: ['employment', 'rozgar', 'skill', 'internship', 'startup', 'mudra', 'training'],
  startup: ['mudra', 'credit', 'loan', 'business', 'employment', 'entrepreneur'],
  loan: ['mudra', 'credit', 'business', 'svanidhi', 'employment'],
  business: ['mudra', 'loan', 'employment', 'rozgar', 'svanidhi', 'msme'],
  job: ['employment', 'rozgar', 'mgnrega', 'work', 'skill', 'kaushal', 'internship'],
  pension: ['vridha', 'elderly', 'senior', 'old', 'widow', 'atal', 'retirement'],
  senior: ['pension', 'elderly', 'old', 'vridha'],
  solar: ['surya', 'rooftop', 'electricity', 'bijli', 'energy'],
  gas: ['ujjwala', 'lpg', 'cylinder', 'cooking'],
  ration: ['food', 'nfsa', 'pds', 'grain', 'antyodaya'],
  document: ['documents', 'paper', 'papers', 'certificate', 'proof', 'checklist', 'kagaz'],
  documents: ['document', 'paper', 'papers', 'certificate', 'proof', 'checklist'],
  eligible: ['eligibility', 'qualify', 'criteria', 'apply', 'who'],
  eligibility: ['eligible', 'qualify', 'criteria', 'apply', 'who'],
  benefit: ['benefits', 'amount', 'money', 'rupees', 'subsidy', 'payout'],
  portal: ['website', 'link', 'online', 'apply', 'official', 'url'],
};

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'for', 'and', 'with', 'that', 'this', 'from', 'what', 'which',
  'how', 'can', 'does', 'need', 'have', 'want', 'get', 'about', 'scheme', 'schemes',
  'yojana', 'govt', 'government', 'india', 'indian', 'please', 'tell', 'give', 'show',
  'me', 'my', 'do', 'to', 'in', 'of', 'on', 'a', 'an', 'i', 'be', 'am', 'now', 'completed',
]);

export function detectMentionedStateCode(text: string): string | null {
  for (const [pattern, code] of STATE_ALIASES) {
    if (pattern.test(text)) {
      return code;
    }
  }
  return null;
}

export function extractAgeFromQuery(qLower: string): number | null {
  const m1 = qLower.match(/\b(\d{1,2})\s*(?:years?\s*old|yrs?\s*old|yr\s*old)\b/i);
  if (m1) return Number(m1[1]);
  const m2 = qLower.match(/\b(?:age\s*(?:is)?|aged)\s*(\d{1,2})\b/i);
  if (m2) return Number(m2[1]);
  return null;
}

export function isPersonalProfileQuery(qLower: string): boolean {
  if (extractAgeFromQuery(qLower) !== null) return true;
  if (
    /\b(my\s+name\s+is|i\s+am\s+from|i'?m\s+from|i\s+live\s+in|resident\s+of|belong\s+to|schemes?\s+for\s+me|eligible\s+for\s+which)\b/i.test(
      qLower
    )
  ) {
    return true;
  }
  if (
    /\b(b\.?tech|m\.?tech|b\.?e\.?|b\.?sc|b\.?com|b\.?a\.?|bca|mca|mba|graduate|graduation|post\s*graduate|diploma|iti|engineering|10th|12th|class\s*10|class\s*12|unemployed|fresher|job\s*seeker|looking\s+for\s+(?:a\s+)?job|internship|apprentice|startup|entrepreneur|self[- ]employed)\b/i.test(
      qLower
    )
  ) {
    return true;
  }
  return false;
}

function isWomenOnlyScheme(s: VectorSchemeInput): boolean {
  const text = `${s.name} ${s.shortName} ${s.summary} ${s.benefitLine || ''}`.toLowerCase();
  return /\b(women|woman|girl|girls|mahila|mother|mothers|widow|widows|daughter|daughters|ladli|ladki|maiya|magalir|behna|beti|stree|kanya|maternity|homemaker|homemakers|lakshmir|subhadra|orunodoi|aama|shagun|unemployed\s+mothers)\b/i.test(
    text
  );
}

function isSeniorOnlyScheme(s: VectorSchemeInput): boolean {
  const text = `${s.name} ${s.shortName} ${s.summary} ${s.benefitLine || ''}`.toLowerCase();
  return /\b(senior\s+citizen|senior\s+citizens|elderly|old\s+age|vridha|retired)\b/i.test(text);
}

function isChildhoodOnlyScheme(s: VectorSchemeInput): boolean {
  const text = `${s.name} ${s.shortName} ${s.summary} ${s.benefitLine || ''}`.toLowerCase();
  return /\b(newborn|at\s+birth|institutional\s+girl\s+child|class\s+1\s*,?\s*class\s+9|girl\s+children\s+born)\b/i.test(
    text
  );
}

function isCentralScheme(s: VectorSchemeInput): boolean {
  return s.level === 'central' || s.stateCode === 'all';
}

function fnv1a32(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function computeHash(text: string): string {
  const h1 = fnv1a32(text).toString(36);
  const h2 = fnv1a32(`${text.length}:${text.slice(0, 120)}`).toString(36);
  return `${h1}${h2}`.replace(/[^a-z0-9]/g, '').slice(0, 24) || 'v0001';
}

function tokenize(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const out: string[] = [];
  for (const w of raw) {
    out.push(w);
    const syns = DOMAIN_SYNONYMS[w];
    if (syns) {
      for (const s of syns) out.push(s);
    }
  }
  return out;
}

export function embedLocal256(text: string): number[] {
  const vec = new Float64Array(DIMS);
  const words = tokenize(text);

  const add = (feat: string, weight: number) => {
    const h = fnv1a32(feat);
    const idx = h % DIMS;
    vec[idx] += ((h & 1) == 0 ? 1 : -1) * weight;
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    add(`w:${w}`, 1.0);
    if (i + 1 < words.length) {
      add(`b:${w}_${words[i + 1]}`, 1.25);
    }
    if (w.length >= 4 && w.length <= 16) {
      for (let c = 0; c <= w.length - 3; c++) {
        add(`c:${w.slice(c, c + 3)}`, 0.25);
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < DIMS; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  const out = new Array<number>(DIMS);
  for (let i = 0; i < DIMS; i++) {
    out[i] = Math.round((vec[i] / norm) * 10000) / 10000;
  }
  return out;
}

export function dotCosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function formatCompactChunk(s: VectorSchemeInput): string {
  const docs = (s.checklist ?? [])
    .slice(0, 4)
    .map((c) => c.title)
    .filter(Boolean)
    .join(', ');
  return [
    `${s.name} (${s.shortName})`,
    `${s.stateLabel} | ${s.sector}`,
    `Benefit: ${s.benefitLine || 'See official portal'}`,
    `Docs: ${docs || s.documentHint || 'Identity & eligibility proof'}`,
    `Portal: ${s.portalLabel}`,
    s.summary,
  ]
    .join(' | ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 680);
}

export class KaamSetuVectorDb {
  private readonly entries = new Map<string, ServerVectorEntry>();
  private totalDirectHits = 0;
  private estimatedTokensSaved = 0;

  upsertAll(schemes: VectorSchemeInput[]): number {
    let updated = 0;
    for (const s of schemes) {
      if (this.upsert(s)) updated++;
    }
    return updated;
  }

  upsert(scheme: VectorSchemeInput): boolean {
    if (!scheme?.id) return false;
    const text = [
      scheme.name,
      scheme.shortName,
      scheme.stateLabel,
      scheme.stateCode,
      scheme.sector,
      scheme.benefitLine || '',
      scheme.documentHint || '',
      scheme.summary,
      ...(scheme.checklist ?? []).map((c) => `${c.title || ''} ${c.description || ''}`),
      ...(scheme.questions ?? []).map((q) => `${q.shortLabel || ''} ${q.title || ''}`),
    ].join(' ');

    const contentHash = computeHash(text);
    const existing = this.entries.get(scheme.id);
    if (existing && existing.contentHash === contentHash) {
      return false;
    }

    this.entries.set(scheme.id, {
      schemeId: scheme.id,
      scheme,
      localVector: embedLocal256(text),
      geminiVector: existing?.geminiVector,
      compactChunk: formatCompactChunk(scheme),
      contentHash,
    });
    return true;
  }

  /**
   * Optional 768-dim Matryoshka neural embedding upgrade via gemini-embedding-2.
   * Strictly skips already-embedded schemes to save Gemini tokens.
   */
  async upgradeGeminiEmbeddings(ai: GoogleGenAI, maxEmbeds = 10): Promise<number> {
    let embedded = 0;
    for (const entry of this.entries.values()) {
      if (entry.geminiVector || embedded >= maxEmbeds) continue;
      const res = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: `title: ${entry.scheme.name} | text: ${entry.compactChunk}`,
        config: { outputDimensionality: 768 },
      });
      const vals = res.embeddings?.[0]?.values;
      if (Array.isArray(vals) && vals.length === 768) {
        entry.geminiVector = vals.map((v) => Math.round(v * 10000) / 10000);
        embedded++;
      }
    }
    return embedded;
  }

  /**
   * Zero-token semantic duplicate check before adding newly discovered schemes.
   */
  findNearDuplicate(candidate: VectorSchemeInput, threshold = 0.86): { duplicateId: string; score: number } | null {
    const candidateText = `${candidate.name} ${candidate.shortName} ${candidate.stateLabel} ${candidate.sector} ${candidate.summary}`;
    const qVec = embedLocal256(candidateText);
    let bestId = '';
    let bestScore = 0;
    for (const entry of this.entries.values()) {
      if (entry.schemeId === candidate.id) {
        return { duplicateId: entry.schemeId, score: 1.0 };
      }
      const score = dotCosine(qVec, entry.localVector);
      if (score > bestScore) {
        bestScore = score;
        bestId = entry.schemeId;
      }
    }
    return bestScore >= threshold ? { duplicateId: bestId, score: bestScore } : null;
  }

  search(queryText: string, topK = 5): Array<{ entry: ServerVectorEntry; score: number }> {
    const qLower = queryText.toLowerCase();
    const mentionedState = detectMentionedStateCode(qLower);
    const mentionedAge = extractAgeFromQuery(qLower);
    const asksSenior = /\b(senior|elderly|old\s+age|vridha|retired|pension)\b/i.test(qLower);
    const asksFemale = /\b(woman|women|female|girl|lady|ladies|mahila|widow|mother|daughter|wife|pregnant|maternity|sister)\b/i.test(
      qLower
    );
    const asksMale = /\b(male|man|boy|son|husband|mr\.?)\b/i.test(qLower);
    const personalProfile = isPersonalProfileQuery(qLower);

    const qVec = embedLocal256(queryText);
    const scored: Array<{ entry: ServerVectorEntry; score: number }> = [];

    for (const entry of this.entries.values()) {
      const s = entry.scheme;
      const isCentral = isCentralScheme(s);

      // Strict state/UT filter: never surface other states' state-only schemes when a state is specified
      if (mentionedState && !isCentral && s.stateCode !== mentionedState) {
        continue;
      }
      // Demographic sanity filters when age/gender hints exist
      if (mentionedAge !== null) {
        if (mentionedAge < 50 && !asksSenior && isSeniorOnlyScheme(s)) continue;
        if (mentionedAge >= 14 && isChildhoodOnlyScheme(s)) continue;
      }
      if (asksMale && !asksFemale && isWomenOnlyScheme(s)) {
        continue;
      }

      let score = dotCosine(qVec, entry.localVector);
      if (mentionedState && s.stateCode === mentionedState) {
        score += 0.12;
      } else if (!mentionedState && isCentral) {
        score += 0.1;
      }

      const qNorm = qLower.replace(/[-_]+/g, ' ');
      const shortNorm = s.shortName.toLowerCase().replace(/[-_]+/g, ' ');
      const nameNorm = s.name.toLowerCase().replace(/[-_]+/g, ' ');
      if (
        (shortNorm.length >= 4 && qNorm.includes(shortNorm)) ||
        (nameNorm.length >= 4 && qNorm.includes(nameNorm))
      ) {
        score += 0.45;
      }

      // If user asks a personal graduate/youth query without female terms, down-rank women-only grants
      if (personalProfile && !asksFemale && isWomenOnlyScheme(s)) {
        score -= 0.25;
      }

      if (score > 0.05) {
        scored.push({ entry, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK);
  }

  /**
   * Attempts to answer a citizen's factual question directly from the local Vector DB (0 Gemini tokens).
   * Always returns state- and demographic-filtered compact RAG context for Gemini when reasoning is needed.
   */
  resolveQuestion(params: {
    question: string;
    languageName?: string;
    activeSchemeName?: string;
    checklistSummary?: string;
  }): DirectVectorAnswer {
    const q = params.question.trim();
    const qLower = q.toLowerCase();
    const isEnglish = !params.languageName || params.languageName.toLowerCase().startsWith('en');
    const mentionedStateCode = detectMentionedStateCode(qLower);
    const personalProfile = isPersonalProfileQuery(qLower);
    const hits = this.search(q, personalProfile ? 4 : 3);

    // Find active scheme entry if provided
    let activeEntry: ServerVectorEntry | undefined;
    if (params.activeSchemeName) {
      const target = params.activeSchemeName.toLowerCase();
      for (const e of this.entries.values()) {
        if (
          e.scheme.name.toLowerCase() === target ||
          e.scheme.shortName.toLowerCase() === target ||
          target.includes(e.scheme.shortName.toLowerCase())
        ) {
          activeEntry = e;
          break;
        }
      }
    }

    const topHit = hits[0];
    const qNorm = qLower.replace(/[-_]+/g, ' ');
    const activeMentioned =
      activeEntry &&
      (qNorm.includes(activeEntry.scheme.shortName.toLowerCase().replace(/[-_]+/g, ' ')) ||
        qNorm.includes(activeEntry.scheme.name.toLowerCase().replace(/[-_]+/g, ' ')));
    const targetEntry = activeMentioned
      ? activeEntry
      : topHit && topHit.score >= 0.38
      ? topHit.entry
      : activeEntry ?? topHit?.entry;
    const bestScore = topHit?.score ?? (activeEntry ? 0.5 : 0);

    const compactContext = hits
      .slice(0, personalProfile ? 4 : 2)
      .map((h) => h.entry.compactChunk)
      .join('\n')
      || (activeEntry ? activeEntry.compactChunk : '');

    const topHits = hits.map((h) => ({
      id: h.entry.schemeId,
      name: h.entry.scheme.name,
      stateLabel: h.entry.scheme.stateLabel,
      sector: h.entry.scheme.sector,
      score: Math.round(h.score * 1000) / 1000,
    }));

    // Only bypass Gemini for clear, non-personalized English factual queries
    const asksDocs = /\b(document|documents|paper|papers|checklist|proof|certificate|need to carry|required|bring)\b/i.test(qLower);
    const asksEligibility = /\b(eligib|who can apply|qualify|criteria|income limit|age limit)\b/i.test(qLower);
    const asksBenefit = /\b(benefit|amount|money|rupee|rs|₹|subsidy|how much|payout|assistance)\b/i.test(qLower);
    const asksPortal = /\b(portal|website|link|where to apply|how to apply|official site|url|register)\b/i.test(qLower);
    const asksDiscovery = /\b(which scheme|what scheme|schemes for|recommend|find scheme|available for|list schemes)\b/i.test(qLower);
    const isComplexPersonal =
      personalProfile ||
      /\b(rejected|pending|installment stopped|joint khata|dispute|spelling mistake|died|deceased|transfer|complaint|helpline|status stuck)\b/i.test(
        qLower
      );

    if (isEnglish && !isComplexPersonal) {
      if (asksDiscovery && hits.length > 0 && hits[0].score >= 0.22) {
        const lines = hits.slice(0, 3).map(
          (h) => `${h.entry.scheme.shortName} (${h.entry.scheme.stateLabel}): ${h.entry.scheme.benefitLine || h.entry.scheme.summary} — official portal: ${h.entry.scheme.portalLabel}`
        );
        this.totalDirectHits++;
        this.estimatedTokensSaved += 450;
        return {
          answeredDirectly: true,
          needsGroundedSearch: false,
          mentionedStateCode,
          answer: `Based on our Firestore Vector DB, top matching schemes are: ${lines.join(' | ')}. Remember KaamSetu is an independent preparation aid; confirm final eligibility directly on the official .gov.in portal.`,
          followUps: [
            `What documents are required for ${hits[0].entry.scheme.shortName}?`,
            `How do I check eligibility for ${hits[0].entry.scheme.shortName}?`,
          ],
          matchedSchemeId: hits[0].entry.schemeId,
          matchedSchemeName: hits[0].entry.scheme.name,
          similarity: bestScore,
          compactContext,
          topHits,
        };
      }

      if (targetEntry && (asksDocs || asksEligibility || asksBenefit || asksPortal)) {
        const s = targetEntry.scheme;
        const docsList = (s.checklist ?? [])
          .map((c) => c.title)
          .filter(Boolean)
          .slice(0, 4)
          .join(', ');
        const checksList = (s.questions ?? [])
          .map((x) => x.shortLabel || x.title)
          .filter(Boolean)
          .slice(0, 3)
          .join(', ');

        let answer = '';
        if (asksDocs) {
          answer = `For ${s.name} (${s.stateLabel}), keep these preparation documents ready: ${docsList || s.documentHint}. ${s.documentHint ? `${s.documentHint}. ` : ''}Never share Aadhaar numbers or OTPs here — submit originals only on ${s.portalLabel}.`;
        } else if (asksEligibility) {
          answer = `For ${s.name} (${s.stateLabel}), the key official eligibility checks cover: ${checksList || s.summary}. Benefit overview: ${s.benefitLine || s.summary}. Please verify final eligibility directly on ${s.portalLabel}.`;
        } else if (asksBenefit) {
          answer = `${s.name} (${s.stateLabel}) provides: ${s.benefitLine || s.summary}. You can review full guidelines and apply directly on the official portal ${s.portalLabel}.`;
        } else if (asksPortal) {
          answer = `The official government portal for ${s.name} is ${s.portalUrl || s.portalLabel} (${s.portalLabel}). KaamSetu is an independent preparation assistant — finish your checklist here, then submit directly on ${s.portalLabel} or a nearby CSC.`;
        }

        if (answer) {
          this.totalDirectHits++;
          this.estimatedTokensSaved += 420;
          return {
            answeredDirectly: true,
            needsGroundedSearch: false,
            mentionedStateCode,
            answer,
            followUps: [
              asksDocs ? `Who is eligible for ${s.shortName}?` : `What documents do I need for ${s.shortName}?`,
              asksPortal ? `What is the benefit amount for ${s.shortName}?` : `Where is the official portal for ${s.shortName}?`,
            ],
            matchedSchemeId: s.id,
            matchedSchemeName: s.name,
            similarity: bestScore,
            compactContext,
            topHits,
          };
        }
      }
    }

    return {
      answeredDirectly: false,
      needsGroundedSearch: personalProfile || (asksDiscovery && bestScore < 0.35),
      mentionedStateCode,
      similarity: bestScore,
      compactContext,
      topHits,
    };
  }

  exportEntries(): ServerVectorEntry[] {
    return Array.from(this.entries.values());
  }

  stats() {
    let geminiEmbeddedCount = 0;
    for (const e of this.entries.values()) {
      if (e.geminiVector) geminiEmbeddedCount++;
    }
    return {
      indexedSchemes: this.entries.size,
      localVectorDims: DIMS,
      localVectorModel: 'local-tfidf-256',
      geminiEmbeddedCount,
      zeroTokenDirectHits: this.totalDirectHits,
      estimatedTokensSaved: this.estimatedTokensSaved,
    };
  }
}
