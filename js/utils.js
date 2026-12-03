// Bitcoin Smart HODL Buy Signal - Utility Functions

/**
 * Sigmoid function for smooth normalization (0-1 range)
 * @param {number} x - Input value
 * @param {number} midpoint - Value at which sigmoid = 0.5
 * @param {number} steepness - Controls curve steepness (higher = steeper)
 */
export function sigmoid(x, midpoint = 0, steepness = 1) {
    return 1 / (1 + Math.exp(-steepness * (x - midpoint)));
}

/**
 * Hyperbolic tangent for bipolar normalization (-1 to 1 range)
 * Useful for signals that can be both positive and negative
 */
export function tanh(x) {
    return Math.tanh(x);
}

/**
 * Normalize value to 0-100 scale using sigmoid
 * @param {number} value - Raw value to normalize
 * @param {number} target - Midpoint: this value scores exactly 50
 * @param {number} range - Spread of the curve (must be > 0)
 * @param {boolean} inverse - If true, lower values score higher
 */
export function normalizeToScore(value, target, range, inverse = false) {
    if (value === null || value === undefined || !Number.isFinite(value)) return 0;
    if (!(range > 0)) return 50;
    const normalized = inverse
        ? sigmoid(target - value, 0, 1/range)
        : sigmoid(value - target, 0, 1/range);
    return normalized * 100;
}

/**
 * Format currency value
 */
export function formatCurrency(val) {
    return Number.isFinite(val) ? `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '--';
}

/**
 * Format number with decimals
 */
export function formatNumber(val, decimals = 2) {
    return Number.isFinite(val) ? val.toFixed(decimals) : '--';
}

/**
 * Format large numbers (millions, or billions when large enough)
 */
export function formatLarge(val) {
    if (!Number.isFinite(val)) return '--';
    if (Math.abs(val) >= 1e9) return `${(val / 1e9).toFixed(1)}B`;
    return `${(val / 1e6).toFixed(1)}M`;
}

/**
 * Format thousands with 'k' suffix
 */
export function formatThousands(val) {
    return Number.isFinite(val) ? `${(val / 1000).toFixed(0)}k` : '--';
}

/**
 * Read and JSON-parse a localStorage entry. Returns `fallback` when the key
 * is missing, storage is unavailable, or the stored value is corrupt.
 */
export function readJSON(key, fallback = null) {
    try {
        const raw = localStorage.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
    } catch {
        return fallback;
    }
}

/**
 * fetch() with a timeout, so a stalled upstream API cannot hang the dashboard.
 */
export async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s (${new URL(url).host})`);
        }
        throw error;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Conditional debug logger.
 * Enable: localStorage.setItem('btc_debug', 'true')
 * Disable: localStorage.removeItem('btc_debug')
 */
export function debug(...args) {
    let enabled = false;
    try {
        enabled = typeof localStorage !== 'undefined' && localStorage.getItem('btc_debug') === 'true';
    } catch { /* storage unavailable (private mode, Node tests) */ }
    if (enabled) {
        console.log('[BTC]', ...args);
    }
}
