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
 * @param {number} target - Target/ideal value (gets highest score)
 * @param {number} range - Range of variation
 * @param {boolean} inverse - If true, lower values score higher
 */
export function normalizeToScore(value, target, range, inverse = false) {
    if (value === null || value === undefined) return 0;
    const normalized = inverse 
        ? sigmoid(target - value, 0, 1/range)
        : sigmoid(value - target, 0, 1/range);
    return normalized * 100;
}

/**
 * Format currency value
 */
export function formatCurrency(val) {
    return val ? `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '--';
}

/**
 * Format number with decimals
 */
export function formatNumber(val, decimals = 2) {
    return val != null ? val.toFixed(decimals) : '--';
}

/**
 * Format large numbers (millions)
 */
export function formatLarge(val) {
    return val ? `${(val / 1000000).toFixed(1)}M` : '--';
}

/**
 * Format thousands with 'k' suffix
 */
export function formatThousands(val) {
    return val ? `${(val / 1000).toFixed(0)}k` : '--';
}

/**
 * Conditional debug logger.
 * Enable: localStorage.setItem('btc_debug', 'true')
 * Disable: localStorage.removeItem('btc_debug')
 */
export function debug(...args) {
    if (localStorage.getItem('btc_debug') === 'true') {
        console.log('[BTC]', ...args);
    }
}