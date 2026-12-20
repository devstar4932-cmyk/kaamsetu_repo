import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  KaamSetuVectorDb,
  detectMentionedStateCode,
  isPersonalProfileQuery,
  type VectorSchemeInput,
} from './vectorDb.ts';

const SCHEMES_PATH = path.resolve(process.cwd(), 'backend-data', 'schemes.json');
const ALL_SCHEMES = JSON.parse(fs.readFileSync(SCHEMES_PATH, 'utf-8')) as VectorSchemeInput[];

test('detects Indian state codes and personal demographic profile queries accurately', () => {
  assert.equal(detectMentionedStateCode('I am 23 years old and I am from Jharkhand'), 'jh');
  assert.equal(detectMentionedStateCode('Living in Pune, Maharashtra'), 'mh');
  assert.equal(detectMentionedStateCode('From Patna Bihar looking for study support'), 'br');

  assert.equal(
    isPersonalProfileQuery(
      "Hi, can't see to my name is Abhishek Kumar. I am 23 years old and I am from Jharkhand. I have completed my graduation and BTech. Now what are the schemes for me?"
    ),
    true
  );
  assert.equal(isPersonalProfileQuery('What documents are required for PM-KISAN?'), false);
});

test('personal Jharkhand BTech graduate query filters out unrelated states & senior/childhood schemes and triggers grounded RAG instead of static direct hit', () => {
  const db = new KaamSetuVectorDb();
  db.upsertAll(ALL_SCHEMES);

  const query =
    "Hi, can't see to my name is Abhishek Kumar. I am 23 years old and I am from Jharkhand. I have completed my graduation and BTech. Now what are the schemes for me?";

  const res = db.resolveQuestion({
    question: query,
    languageName: 'English',
    activeSchemeName: 'PM-KISAN Samman Nidhi',
  });

  // MUST NOT return the naive static cosine match answer
  assert.equal(res.answeredDirectly, false);
  assert.equal(res.needsGroundedSearch, true);
  assert.equal(res.mentionedStateCode, 'jh');

  // Top hits & compact context must NEVER include out-of-state schemes like Chandigarh Pension or Punjab Ashirwad
  for (const hit of res.topHits) {
    assert.notEqual(hit.id, 'ch_social_pension');
    assert.notEqual(hit.id, 'pb_ashirwad');
    assert.notEqual(hit.id, 'ladki_bahin');
  }
  assert.equal(res.compactContext.includes('Chandigarh'), false);
  assert.equal(res.compactContext.includes('Punjab Ashirwad'), false);
});

test('explicit male age 24 query excludes women-only schemes and keeps only Central or matching state schemes', () => {
  const db = new KaamSetuVectorDb();
  db.upsertAll(ALL_SCHEMES);

  const hits = db.search('I am a 24 year old male from Jharkhand looking for skill or business schemes', 10);
  for (const h of hits) {
    assert.notEqual(h.entry.schemeId, 'jh_maiya_samman');
    assert.equal(
      h.entry.scheme.level === 'central' || h.entry.scheme.stateCode === 'jh',
      true
    );
  }
});

test('routine factual document & portal questions still answer directly from Vector DB with zero tokens', () => {
  const db = new KaamSetuVectorDb();
  db.upsertAll(ALL_SCHEMES);

  const docsRes = db.resolveQuestion({
    question: 'What documents are needed for PM-KISAN?',
    languageName: 'English',
    activeSchemeName: 'PM-KISAN Samman Nidhi',
  });
  assert.equal(docsRes.answeredDirectly, true);
  assert.match(docsRes.answer || '', /PM-KISAN/i);
  assert.match(docsRes.answer || '', /pmkisan\.gov\.in/i);

  const topicRes = db.resolveQuestion({
    question: 'Which scheme is available for farmer crop support?',
    languageName: 'English',
  });
  assert.equal(topicRes.answeredDirectly, true);
  assert.match(topicRes.answer || '', /PM-KISAN|Kisan Credit Card/i);
});
