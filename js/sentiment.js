// Bitcoin Smart HODL Buy Signal - Reddit Sentiment Source
//
// Loads the static `js/data/sentiment.json` produced offline by
// `scripts/fetch_sentiment.mjs` (Camoufox-powered Reddit scrape) and exposes
// helpers for the ensemble scorer. The file is intentionally treated as
// optional: if it is missing or malformed, helpers return null/neutral so
// the dashboard keeps working.

import { debug } from './utils.js';

const SENTIMENT_URL = 'js/data/sentiment.json';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** @type {{ data: any, fetchedAt: number, error: string|null } | null} */
let cache = null;
/** @type {Promise<any>|null} */
let inFlight = null;

/**
 * Fetch the latest sentiment.json with a 10 minute in-memory cache.
 * Concurrent calls share a single inflight request.
 * Returns the parsed payload, or null if the file is unavailable.
 */
export async function loadSentiment(options = {}) {
    const { force = false } = options;
    const now = Date.now();

    if (!force && cache && (now - cache.fetchedAt) < CACHE_TTL_MS) {
        return cache.data;
    }

    if (inFlight) return inFlight;

    inFlight = (async () => {
        try {
            const res = await fetch(SENTIMENT_URL, { cache: 'no-cache' });
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            const data = await res.json();
            cache = { data, fetchedAt: Date.now(), error: null };
            debug('sentiment.json loaded', {
                generatedAt: data.generatedAt,
                netScore: data?.reddit?.netScore,
                sample: data?.reddit?.sampleSize,
            });
            return data;
        } catch (err) {
            // Persist a short negative cache so we don't hammer a missing file.
            cache = { data: null, fetchedAt: Date.now(), error: err.message };
            debug('sentiment.json unavailable', err.message);
            return null;
        } finally {
            inFlight = null;
        }
    })();

    return inFlight;
}

/**
 * Returns the signed Reddit netScore (-50..+50) when available, or null when
 * sentiment data has not yet loaded / failed to load. Callers that need a
 * non-null value should map null to a neutral baseline (typically 0 net or
 * 50 on a 0-100 scale) — never block the rest of the dashboard on it.
 */
export function getRedditSentimentScore() {
    if (!cache || !cache.data) return null;
    const score = cache.data?.reddit?.netScore;
    return typeof score === 'number' ? score : null;
}

/**
 * Returns the full Reddit summary block (or null), useful for UI panels.
 */
export function getRedditSentimentSummary() {
    if (!cache || !cache.data) return null;
    return cache.data.reddit ?? null;
}

/**
 * Returns true when the cached sentiment data is older than the TTL or
 * missing entirely. Useful before hitting `loadSentiment({ force: true })`.
 */
export function isSentimentStale() {
    if (!cache) return true;
    return (Date.now() - cache.fetchedAt) >= CACHE_TTL_MS;
}

/**
 * Map the signed netScore (-50..+50) to the same 0..25 scale the existing
 * ensemble sub-scores live on. Neutral (no data, or net=0) returns 12.5,
 * matching the "neutral 50" convention elsewhere in the scorer.
 */
export function netScoreToSubScore(net) {
    if (typeof net !== 'number' || !Number.isFinite(net)) return 12.5;
    const clamped = Math.max(-50, Math.min(50, net));
    // -50 → 0, 0 → 12.5, +50 → 25
    return ((clamped + 50) / 100) * 25;
}
