// Average True Range (ATR) Calculation Module
// Foundation for dynamic risk management

import { debug } from '../utils.js';

/**
 * Calculate True Range for a single period
 * TR = max(high - low, |high - previous_close|, |low - previous_close|)
 * 
 * @param {Object} current - Current OHLC data {open, high, low, close}
 * @param {Object} previous - Previous OHLC data {open, high, low, close}
 * @returns {number} True Range value
 */
export function calculateTrueRange(current, previous) {
    if (!current || !previous) return 0;
    
    const highLow = current.high - current.low;
    const highClose = Math.abs(current.high - previous.close);
    const lowClose = Math.abs(current.low - previous.close);
    
    return Math.max(highLow, highClose, lowClose);
}

/**
 * Calculate ATR (Average True Range) using Wilder's smoothing method
 * 
 * @param {Array} ohlc - Array of OHLC data points [timestamp, open, high, low, close]
 * @param {number} period - ATR period (default: 14)
 * @returns {number|null} ATR value or null if insufficient data
 */
export function calculateATR(ohlc, period = 14) {
    if (!ohlc || ohlc.length < period + 1) {
        debug(`Insufficient data for ATR calculation. Need ${period + 1} periods, got ${ohlc?.length}`);
        return null;
    }
    
    // Convert OHLC array format to objects
    const data = ohlc.map(candle => ({
        timestamp: candle[0],
        open: candle[1],
        high: candle[2],
        low: candle[3],
        close: candle[4]
    }));
    
    // Calculate initial ATR (simple average of first 'period' TRs)
    let atr = 0;
    for (let i = 1; i <= period; i++) {
        const tr = calculateTrueRange(data[i], data[i - 1]);
        atr += tr;
    }
    atr = atr / period;
    
    // Apply Wilder's smoothing for remaining periods
    for (let i = period + 1; i < data.length; i++) {
        const tr = calculateTrueRange(data[i], data[i - 1]);
        atr = ((atr * (period - 1)) + tr) / period;
    }
    
    return atr;
}

/**
 * Calculate ATR array for all data points (for charting)
 * 
 * @param {Array} ohlc - Array of OHLC data points
 * @param {number} period - ATR period (default: 14)
 * @returns {Array} Array of ATR values
 */
export function calculateATRArray(ohlc, period = 14) {
    if (!ohlc || ohlc.length < period + 1) {
        return [];
    }
    
    const data = ohlc.map(candle => ({
        timestamp: candle[0],
        open: candle[1],
        high: candle[2],
        low: candle[3],
        close: candle[4]
    }));
    
    const atrArray = [];
    
    // Calculate initial ATR
    let atr = 0;
    for (let i = 1; i <= period; i++) {
        const tr = calculateTrueRange(data[i], data[i - 1]);
        atr += tr;
    }
    atr = atr / period;
    atrArray.push(atr);
    
    // Calculate remaining ATRs with Wilder's smoothing
    for (let i = period + 1; i < data.length; i++) {
        const tr = calculateTrueRange(data[i], data[i - 1]);
        atr = ((atr * (period - 1)) + tr) / period;
        atrArray.push(atr);
    }
    
    return atrArray;
}

/**
 * Calculate multi-timeframe ATR values
 * This provides ATR for different timeframes for comprehensive volatility analysis
 * 
 * @param {Object} ohlcData - Object containing OHLC data for multiple timeframes
 *                            { '1h': [...], '4h': [...], '1d': [...] }
 * @param {number} period - ATR period (default: 14)
 * @returns {Object} ATR values for each timeframe
 */
export function calculateMultiTimeframeATR(ohlcData, period = 14) {
    const result = {};
    
    for (const [timeframe, ohlc] of Object.entries(ohlcData)) {
        result[timeframe] = calculateATR(ohlc, period);
    }
    
    return result;
}

/**
 * Calculate ATR percentage (ATR as a percentage of current price)
 * Useful for comparing volatility across different price levels
 * 
 * @param {Array} ohlc - Array of OHLC data points
 * @param {number} period - ATR period (default: 14)
 * @returns {number|null} ATR percentage or null
 */
export function calculateATRPercentage(ohlc, period = 14) {
    const atr = calculateATR(ohlc, period);
    if (atr === null || !ohlc || ohlc.length === 0) return null;
    
    const currentPrice = ohlc[ohlc.length - 1][4]; // Close price
    return (atr / currentPrice) * 100;
}

/**
 * Get ATR-based stop loss level
 * 
 * @param {number} entryPrice - Entry price for the position
 * @param {number} atr - Current ATR value
 * @param {number} multiplier - ATR multiplier (default: 2.0)
 * @param {string} direction - 'long' or 'short'
 * @returns {number} Stop loss price level
 */
export function getATRStopLoss(entryPrice, atr, multiplier = 2.0, direction = 'long') {
    if (direction === 'long') {
        return entryPrice - (atr * multiplier);
    } else {
        return entryPrice + (atr * multiplier);
    }
}

/**
 * Get ATR-based take profit level
 * 
 * @param {number} entryPrice - Entry price for the position
 * @param {number} atr - Current ATR value
 * @param {number} multiplier - ATR multiplier (default: 3.0 for 1.5:1 RR)
 * @param {string} direction - 'long' or 'short'
 * @returns {number} Take profit price level
 */
export function getATRTakeProfit(entryPrice, atr, multiplier = 3.0, direction = 'long') {
    if (direction === 'long') {
        return entryPrice + (atr * multiplier);
    } else {
        return entryPrice - (atr * multiplier);
    }
}

/**
 * Cache ATR calculations in localStorage with timestamp
 * 
 * @param {string} symbol - Trading symbol (e.g., 'BTC')
 * @param {string} timeframe - Timeframe (e.g., '1d')
 * @param {number} atr - ATR value to cache
 * @param {number} ttl - Time to live in milliseconds (default: 1 hour)
 */
export function cacheATR(symbol, timeframe, atr, ttl = 3600000) {
    const key = `atr_${symbol}_${timeframe}`;
    const data = {
        value: atr,
        timestamp: Date.now(),
        ttl: ttl
    };
    
    try {
        localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
        console.warn('Failed to cache ATR:', e);
    }
}

/**
 * Get cached ATR value if still valid
 * 
 * @param {string} symbol - Trading symbol
 * @param {string} timeframe - Timeframe
 * @returns {number|null} Cached ATR value or null if expired/not found
 */
export function getCachedATR(symbol, timeframe) {
    const key = `atr_${symbol}_${timeframe}`;
    
    try {
        const cached = localStorage.getItem(key);
        if (!cached) return null;
        
        const data = JSON.parse(cached);
        const age = Date.now() - data.timestamp;
        
        if (age < data.ttl) {
            return data.value;
        } else {
            // Expired - remove it
            localStorage.removeItem(key);
            return null;
        }
    } catch (e) {
        console.warn('Failed to retrieve cached ATR:', e);
        return null;
    }
}

/**
 * Get volatility regime based on ATR
 * Compares current ATR to historical average
 * 
 * @param {Array} atrArray - Array of historical ATR values
 * @param {number} currentATR - Current ATR value
 * @returns {Object} Volatility regime info {regime, multiplier, description}
 */
export function getVolatilityRegime(atrArray, currentATR) {
    if (!atrArray || atrArray.length === 0 || currentATR === null) {
        return { regime: 'UNKNOWN', multiplier: 1.0, description: 'Insufficient data' };
    }
    
    // Calculate historical average and standard deviation
    const avg = atrArray.reduce((a, b) => a + b, 0) / atrArray.length;
    const variance = atrArray.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / atrArray.length;
    const stdDev = Math.sqrt(variance);
    
    // Determine regime
    const ratio = currentATR / avg;
    
    if (ratio > 1.5) {
        return {
            regime: 'EXTREME_VOLATILITY',
            multiplier: 0.5,  // Reduce position size significantly
            description: 'Extreme volatility - use caution'
        };
    } else if (ratio > 1.2) {
        return {
            regime: 'HIGH_VOLATILITY',
            multiplier: 0.7,  // Reduce position size
            description: 'High volatility - reduce exposure'
        };
    } else if (ratio > 0.8) {
        return {
            regime: 'NORMAL_VOLATILITY',
            multiplier: 1.0,  // Normal position sizing
            description: 'Normal volatility conditions'
        };
    } else {
        return {
            regime: 'LOW_VOLATILITY',
            multiplier: 1.2,  // Can increase position size slightly
            description: 'Low volatility - potential for expansion'
        };
    }
}