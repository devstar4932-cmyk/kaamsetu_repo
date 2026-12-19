#!/usr/bin/env node
/**
 * Token-optimized Midnight IST Scheme Sync runner.
 * Invoked daily at 00:00 IST (18:30 UTC) by .github/workflows/nightly-scheme-sync.yml
 * or Cloud Scheduler. Calls POST $KAAMSETU_API_URL/api/jobs/sync-schemes using only
 * compact scheme IDs (saving ~99% input tokens vs sending full JSON).
 */

const baseUrl = (process.env.KAAMSETU_API_URL || '').trim().replace(/\/+$/, '');
const syncSecret = (process.env.SYNC_JOB_SECRET || '').trim();
const maxNew = Math.max(1, Math.min(3, Number(process.env.MAX_NEW_SCHEMES || 3)));

if (!baseUrl) {
  console.error('Missing KAAMSETU_API_URL secret/environment variable (e.g. https://kaamsetu-backend-xxxx.run.app).');
  process.exit(1);
}

async function run() {
  const endpoint = `${baseUrl}/api/jobs/sync-schemes`;
  const headers = {
    'Content-Type': 'application/json',
  };
  if (syncSecret) {
    headers['X-Sync-Secret'] = syncSecret;
  }

  console.log(`[KaamSetu Nightly Sync] Triggering ${endpoint} (maxNew=${maxNew}, trigger=cron)...`);

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      maxNew,
      trigger: 'cron',
    }),
  });

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    console.error(`[KaamSetu Nightly Sync] Failed (${response.status}):`, JSON.stringify(data));
    process.exit(1);
  }

  const added = Number(data.addedCount ?? (Array.isArray(data.newSchemes) ? data.newSchemes.length : 0));
  const slugsSent = Number(data.promptSlugsSent ?? 0);
  const newNames = Array.isArray(data.newSchemes)
    ? data.newSchemes.map((s) => `${s.id} (${s.shortName || s.name})`).join(', ')
    : '';

  const totalTokens = Number(data.tokenUsage?.combinedTotalTokens ?? 0);
  console.log(
    `[KaamSetu Nightly Sync] Success: added=${added}, promptSlugsSent=${slugsSent}, totalTokens=${totalTokens}, optimization=${data.tokenOptimization || 'id-only-delta+minimal-verifier'}`
  );
  if (newNames) {
    console.log(`[KaamSetu Nightly Sync] New schemes persisted to Firestore DB: ${newNames}`);
  }
}

run().catch((err) => {
  console.error('[KaamSetu Nightly Sync] Unexpected error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
