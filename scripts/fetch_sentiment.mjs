#!/usr/bin/env node
// Fetch Reddit sentiment for /r/bitcoin and /r/cryptocurrency via Camoufox.
//
// Usage:
//   node scripts/fetch_sentiment.mjs            # writes js/data/sentiment.json
//   node scripts/fetch_sentiment.mjs --dry-run  # prints output, writes nothing
//
// Requirements:
//   - Camoufox server running (default http://localhost:9377; override with CAMOFOX_BASE)
//   - Node 18+ (uses global fetch)
//   - No npm dependencies

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const OUTPUT_PATH = resolve(PROJECT_ROOT, 'js/data/sentiment.json');

// SECURITY FIX (MEDIUM): validate CAMOFOX_BASE to localhost/127.0.0.1 only,
// preventing SSRF if the env var is set to an attacker-controlled origin.
const _rawCamofoxBase = (process.env.CAMOFOX_BASE || 'http://localhost:9377').replace(/\/$/, '');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(_rawCamofoxBase)) {
  console.error(`[fetch_sentiment] CAMOFOX_BASE must be http://localhost or http://127.0.0.1 (with optional port). Got: ${_rawCamofoxBase}`);
  process.exit(1);
}
const CAMOFOX_BASE = _rawCamofoxBase;
const USER_ID = process.env.CAMOFOX_USER || 'btc-sentiment';
const SESSION_KEY = 'default';

const SUBREDDITS = ['bitcoin', 'cryptocurrency'];

// Keyword-weighted lexicon. Match on word boundaries; weight is multiplied by log(upvotes + 1).
const BULLISH_WORDS = ['moon', 'bull', 'accumulate', 'hodl', 'long', 'breakout'];
const BEARISH_WORDS = ['crash', 'dump', 'bear', 'short', 'collapse', 'rekt'];

const ARGS = new Set(process.argv.slice(2));
const DRY_RUN = ARGS.has('--dry-run');

// ---- Camoufox REST helpers --------------------------------------------------

class CamofoxError extends Error {}

async function req(method, path, body) {
  const url = CAMOFOX_BASE + path;
  const init = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, init);
  } catch (e) {
    throw new CamofoxError(`${method} ${path} -> network error: ${e.message}`);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new CamofoxError(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  return res.text();
}

async function createTab(initialUrl) {
  const r = await req('POST', '/tabs', { userId: USER_ID, sessionKey: SESSION_KEY, url: initialUrl });
  return r.tabId;
}

async function navigateMacro(tabId, macro, query) {
  return req('POST', `/tabs/${tabId}/navigate`, { userId: USER_ID, macro, query });
}

async function snapshotChunk(tabId, offset = 0) {
  const qs = new URLSearchParams({ userId: USER_ID, includeScreenshot: 'false', offset: String(offset) });
  return req('GET', `/tabs/${tabId}/snapshot?${qs}`);
}

/**
 * Stitch a possibly-paginated snapshot into a single string.
 *
 * The server's windowSnapshot helper returns each chunk as
 *   <window-content> + (<truncation-marker>|"\n") + <constant-tail>
 * where <constant-tail> is always the last ~5000 chars of the full document
 * (appended to every chunk so nav refs stay reachable). The truncation
 * marker is present iff there is more content; otherwise it is just "\n".
 *
 * To reconstruct the original document we (a) take only the
 * pre-marker portion of each intermediate chunk and (b) for the final
 * chunk, slice to exactly the length needed to fill out totalChars.
 */
async function snapshotFull(tabId) {
  const TRUNC_RE = /\n\[\.\.\. truncated at char \d+ of \d+\. Call snapshot with offset=\d+ to see more\. Pagination links below\. \.\.\.\]\n/;
  let combined = '';
  let offset = 0;
  let safety = 32;
  while (safety-- > 0) {
    const chunk = await snapshotChunk(tabId, offset);
    const text = String(chunk.snapshot || '');
    const totalChars = typeof chunk.totalChars === 'number' ? chunk.totalChars : null;
    const hasMore = chunk.hasMore && typeof chunk.nextOffset === 'number' && chunk.nextOffset > offset;

    if (!chunk.truncated || totalChars === null) {
      // Untruncated single-page snapshot: nothing was appended.
      combined = text;
      break;
    }

    if (hasMore) {
      const m = text.match(TRUNC_RE);
      if (m && typeof m.index === 'number') {
        combined += text.slice(0, m.index);
      } else {
        // Defensive: no marker found despite hasMore. Take everything.
        combined += text;
      }
      offset = chunk.nextOffset;
    } else {
      // Final chunk: <window> + "\n" + <constant-tail>. The window covers
      // bytes [offset..totalChars] of the original document, so its length
      // is totalChars - offset. Anything after that is duplicated tail.
      const wantLen = totalChars - offset;
      combined += text.slice(0, wantLen);
      break;
    }
  }
  return combined;
}

async function closeTab(tabId) {
  const qs = new URLSearchParams({ userId: USER_ID });
  return req('DELETE', `/tabs/${tabId}?${qs}`);
}

async function closeSession() {
  try {
    await req('DELETE', `/sessions/${encodeURIComponent(USER_ID)}`);
  } catch {
    // best-effort
  }
}

// ---- Reddit JSON extraction -------------------------------------------------

/**
 * The /snapshot endpoint returns the Reddit JSON wrapped in a single aria
 * "text" node using YAML-style scalar escaping, e.g.
 *   - text: "{\"kind\": \"Listing\", ...}"
 * The body is everything between the outer quotes; backslash-quote should be
 * unescaped to a bare quote, and double-backslash to a single backslash.
 */
function extractRedditJson(snapshotText) {
  if (!snapshotText) throw new Error('empty snapshot');

  // Locate the wrapped Listing payload.
  const startMarker = '"{\\"kind\\":';
  const startWrapped = snapshotText.indexOf(startMarker);
  if (startWrapped !== -1) {
    const endWrapped = snapshotText.lastIndexOf('}"');
    if (endWrapped > startWrapped) {
      // Inner body excludes the surrounding double quotes.
      const escaped = snapshotText.slice(startWrapped + 1, endWrapped + 1);
      // YAML scalar -> raw: \" -> "  and  \\ -> \
      const unescaped = escaped.replace(/\\(["\\])/g, '$1');
      return JSON.parse(unescaped);
    }
  }

  // Fallback: maybe the snapshot is already raw JSON.
  const firstBrace = snapshotText.indexOf('{');
  const lastBrace = snapshotText.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = snapshotText.slice(firstBrace, lastBrace + 1);
    return JSON.parse(candidate);
  }
  throw new Error('could not locate Reddit JSON in snapshot');
}

function postsFromListing(listing) {
  if (!listing || !listing.data || !Array.isArray(listing.data.children)) return [];
  return listing.data.children
    .filter((c) => c && c.kind === 't3' && c.data)
    .map((c) => ({
      title: String(c.data.title || ''),
      ups: Number(c.data.ups || c.data.score || 0),
      numComments: Number(c.data.num_comments || 0),
      subreddit: String(c.data.subreddit || ''),
      permalink: String(c.data.permalink || ''),
    }));
}

// ---- Sentiment scoring ------------------------------------------------------

function buildWordRegex(words) {
  // Match each keyword on a word boundary, allowing common inflectional
  // suffixes (s, es, ed, ing) so e.g. "bear" matches "bears" and "bearish".
  // "ish" is also accepted (bullish, bearish).
  const stems = words.map((w) => `${w}(?:ish|s|es|ed|ing)?`);
  return new RegExp(`\\b(?:${stems.join('|')})\\b`, 'gi');
}

const BULLISH_RE = buildWordRegex(BULLISH_WORDS);
const BEARISH_RE = buildWordRegex(BEARISH_WORDS);

function countMatches(text, regex) {
  const m = text.match(regex);
  return m ? m.length : 0;
}

function scorePost(post) {
  const text = post.title;
  const bull = countMatches(text, BULLISH_RE);
  const bear = countMatches(text, BEARISH_RE);
  const weight = Math.log(Math.max(0, post.ups) + 1);
  return {
    ...post,
    bull,
    bear,
    weight,
    bullScore: bull * weight,
    bearScore: bear * weight,
  };
}

function summarize(posts) {
  if (posts.length === 0) {
    return {
      bullishScore: 50,
      bearishScore: 50,
      netScore: 0,
      sampleSize: 0,
      topBullishTitles: [],
      topBearishTitles: [],
    };
  }

  const scored = posts.map(scorePost);
  const totalBull = scored.reduce((s, p) => s + p.bullScore, 0);
  const totalBear = scored.reduce((s, p) => s + p.bearScore, 0);
  const totalWeight = scored.reduce((s, p) => s + p.weight, 0) || 1;

  // Map the weighted bullish / bearish "energy" onto a 0..100 scale.
  // A post with a single bullish keyword and median upvotes contributes ~1
  // unit; we cap normalization so a few highly-upvoted posts don't peg the
  // gauge.
  const bullishNorm = Math.min(1, totalBull / (totalWeight * 0.5));
  const bearishNorm = Math.min(1, totalBear / (totalWeight * 0.5));

  // Convert to 0..100 with a neutral 50 baseline so an empty signal stays
  // mid-scale rather than reading as "no bullishness = 0".
  const bullishScore = Math.round(50 + bullishNorm * 50);
  const bearishScore = Math.round(50 + bearishNorm * 50);

  // Net is signed, range -50..+50.
  const netScore = Math.round((bullishNorm - bearishNorm) * 50);

  const topBullish = [...scored]
    .filter((p) => p.bullScore > 0)
    .sort((a, b) => b.bullScore - a.bullScore)
    .slice(0, 5)
    .map((p) => ({ title: p.title, ups: p.ups, subreddit: p.subreddit }));

  const topBearish = [...scored]
    .filter((p) => p.bearScore > 0)
    .sort((a, b) => b.bearScore - a.bearScore)
    .slice(0, 5)
    .map((p) => ({ title: p.title, ups: p.ups, subreddit: p.subreddit }));

  return {
    bullishScore,
    bearishScore,
    netScore,
    sampleSize: posts.length,
    topBullishTitles: topBullish,
    topBearishTitles: topBearish,
  };
}

// ---- Per-subreddit fetch ----------------------------------------------------

async function fetchSubredditPosts(subreddit) {
  // Initial URL must be http(s); navigate then swaps to the macro URL.
  const tabId = await createTab('https://www.reddit.com/');
  try {
    await navigateMacro(tabId, '@reddit_subreddit', subreddit);
    const fullText = await snapshotFull(tabId);
    const listing = extractRedditJson(fullText);
    return postsFromListing(listing);
  } finally {
    try { await closeTab(tabId); } catch { /* best-effort */ }
  }
}

// ---- Entry point ------------------------------------------------------------

async function main() {
  // Health check up front so failures surface early.
  try {
    const health = await req('GET', '/health');
    if (!health.ok) throw new CamofoxError(`unhealthy: ${JSON.stringify(health)}`);
  } catch (e) {
    console.error(`[fetch_sentiment] Camoufox health check failed at ${CAMOFOX_BASE}: ${e.message}`);
    process.exit(1);
  }

  const allPosts = [];
  const errors = [];
  for (const sub of SUBREDDITS) {
    try {
      const posts = await fetchSubredditPosts(sub);
      console.error(`[fetch_sentiment] /r/${sub}: ${posts.length} posts`);
      allPosts.push(...posts);
    } catch (e) {
      console.error(`[fetch_sentiment] /r/${sub} failed: ${e.message}`);
      errors.push({ subreddit: sub, error: e.message });
    }
  }

  await closeSession();

  const reddit = summarize(allPosts);
  const output = {
    generatedAt: new Date().toISOString(),
    reddit,
    ...(errors.length ? { errors } : {}),
  };

  const json = JSON.stringify(output, null, 2);

  if (DRY_RUN) {
    process.stdout.write(json + '\n');
    return;
  }

  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, json + '\n', 'utf8');
  console.error(`[fetch_sentiment] wrote ${OUTPUT_PATH} (sample=${reddit.sampleSize}, net=${reddit.netScore})`);
}

main().catch((e) => {
  console.error(`[fetch_sentiment] fatal: ${e.stack || e.message}`);
  process.exit(1);
});
