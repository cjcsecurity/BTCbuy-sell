// Bitcoin Smart HODL Buy Signal - Technical Indicators

import { debug } from './utils.js';

/**
 * Calculate RSI (Relative Strength Index)
 */
export function calculateRSI(ohlc, period = 14) {
    if (!ohlc || ohlc.length <= period) {
        debug(`Not enough OHLC data to calculate RSI. Need more than ${period} data points, got ${ohlc?.length}`);
        return null;
    }
    
    const closes = ohlc.map(data => data[4]);
    const changes = [];
    for (let i = 1; i < closes.length; i++) {
        changes.push(closes[i] - closes[i - 1]);
    }

    const gains = changes.map(chg => (chg > 0 ? chg : 0));
    const losses = changes.map(chg => (chg < 0 ? -chg : 0));

    let avgGain = gains.slice(0, period).reduce((sum, val) => sum + val, 0) / period;
    let avgLoss = losses.slice(0, period).reduce((sum, val) => sum + val, 0) / period;

    for (let i = period; i < gains.length; i++) {
        avgGain = (avgGain * (period - 1) + gains[i]) / period;
        avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    }

    if (avgLoss === 0) return 100;

    const rs = avgGain / avgLoss;
    const rsi = 100 - (100 / (1 + rs));

    return rsi;
}

/**
 * Calculate EMA (Exponential Moving Average)
 */
export function calculateEMA(prices, period) {
    const k = 2 / (period + 1);
    const emaArray = [prices[0]];
    
    for (let i = 1; i < prices.length; i++) {
        emaArray.push(prices[i] * k + emaArray[i - 1] * (1 - k));
    }
    
    return emaArray;
}

/**
 * Calculate MACD (Moving Average Convergence Divergence)
 * Returns {macd, signal, histogram}
 */
export function calculateMACD(prices, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
    if (!prices || prices.length < slowPeriod + signalPeriod) {
        return { macd: null, signal: null, histogram: null };
    }

    const emaFast = calculateEMA(prices, fastPeriod);
    const emaSlow = calculateEMA(prices, slowPeriod);
    
    const macdLine = emaFast.map((fast, i) => fast - emaSlow[i]);
    const signalLine = calculateEMA(macdLine, signalPeriod);
    const histogram = macdLine[macdLine.length - 1] - signalLine[signalLine.length - 1];
    
    return {
        macd: macdLine[macdLine.length - 1],
        signal: signalLine[signalLine.length - 1],
        histogram: histogram
    };
}

/**
 * Calculate Bollinger Bands
 * Returns {upper, middle, lower, position}
 */
export function calculateBollingerBands(prices, period = 20, stdDev = 2) {
    if (!prices || prices.length < period) {
        return { upper: null, middle: null, lower: null, position: null };
    }

    const recentPrices = prices.slice(-period);
    const middle = recentPrices.reduce((a, b) => a + b, 0) / period;
    
    const variance = recentPrices.reduce((sum, price) => sum + Math.pow(price - middle, 2), 0) / period;
    const stdDeviation = Math.sqrt(variance);
    
    const upper = middle + (stdDev * stdDeviation);
    const lower = middle - (stdDev * stdDeviation);
    
    const currentPrice = prices[prices.length - 1];
    const bandWidth = upper - lower;
    const position = ((currentPrice - lower) / bandWidth) * 100;
    
    return { upper, middle, lower, position };
}

/**
 * Calculate RSI array for all data points using Wilder's smoothing
 */
export function calculateRSIArray(ohlc, period = 14) {
    if (!ohlc || ohlc.length <= period) return [];

    const closes = ohlc.map(data => data[4]);
    const rsiArray = [];

    // Calculate price changes
    const changes = [];
    for (let i = 1; i < closes.length; i++) {
        changes.push(closes[i] - closes[i - 1]);
    }

    const gains = changes.map(chg => (chg > 0 ? chg : 0));
    const losses = changes.map(chg => (chg < 0 ? -chg : 0));

    // Seed with simple average of first 'period' values
    let avgGain = gains.slice(0, period).reduce((sum, val) => sum + val, 0) / period;
    let avgLoss = losses.slice(0, period).reduce((sum, val) => sum + val, 0) / period;

    // First RSI value
    if (avgLoss === 0) {
        rsiArray.push(100);
    } else {
        const rs = avgGain / avgLoss;
        rsiArray.push(100 - (100 / (1 + rs)));
    }

    // Apply Wilder's smoothing for remaining values
    for (let i = period; i < changes.length; i++) {
        avgGain = (avgGain * (period - 1) + gains[i]) / period;
        avgLoss = (avgLoss * (period - 1) + losses[i]) / period;

        if (avgLoss === 0) {
            rsiArray.push(100);
        } else {
            const rs = avgGain / avgLoss;
            rsiArray.push(100 - (100 / (1 + rs)));
        }
    }

    return rsiArray;
}

/**
 * Calculate MACD histogram array for all data points
 */
export function calculateMACDArray(prices, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
    if (!prices || prices.length < slowPeriod + signalPeriod) return [];
    
    const emaFast = calculateEMA(prices, fastPeriod);
    const emaSlow = calculateEMA(prices, slowPeriod);
    const macdLine = emaFast.map((fast, i) => fast - emaSlow[i]);
    const signalLine = calculateEMA(macdLine, signalPeriod);
    
    return macdLine.map((macd, i) => macd - signalLine[i]);
}

/**
 * Calculate Bollinger Bands array for all data points
 */
export function calculateBollingerBandsArray(prices, period = 20, stdDev = 2) {
    if (!prices || prices.length < period) return { upper: [], middle: [], lower: [] };
    
    const upper = [];
    const middle = [];
    const lower = [];
    
    for (let i = period - 1; i < prices.length; i++) {
        const slice = prices.slice(i - period + 1, i + 1);
        const sma = slice.reduce((a, b) => a + b, 0) / period;
        const variance = slice.reduce((sum, price) => sum + Math.pow(price - sma, 2), 0) / period;
        const std = Math.sqrt(variance);
        
        upper.push(sma + (stdDev * std));
        middle.push(sma);
        lower.push(sma - (stdDev * std));
    }
    
    return { upper, middle, lower };
}

/**
 * Calculate 50-day SMA array for all data points
 */
export function calculateSMAArray(prices, period = 50) {
    if (!prices || prices.length < period) return [];
    
    const smaArray = [];
    for (let i = period - 1; i < prices.length; i++) {
        const slice = prices.slice(i - period + 1, i + 1);
        smaArray.push(slice.reduce((a, b) => a + b, 0) / period);
    }
    return smaArray;
}