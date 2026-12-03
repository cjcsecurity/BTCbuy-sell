// Bitcoin Smart HODL Buy Signal - Technical Indicators

import { debug } from './utils.js';

/**
 * Accept either a plain array of closing prices or an array of OHLC rows
 * ([timestamp, open, high, low, close]) and return the closing prices.
 */
function toCloses(series) {
    if (!series || series.length === 0) return [];
    return typeof series[0] === 'number' ? series : series.map(row => row[4]);
}

/**
 * Aggregate intraday OHLC rows ([timestamp, open, high, low, close]) into
 * UTC daily candles. CoinGecko's free OHLC endpoint only returns daily-ish
 * candles for 31+ days as 4-DAY bars, so we request 4-hour bars (days=30)
 * and roll them up here to get true daily candles for ATR.
 *
 * @param {Array<Array<number>>} ohlc - Intraday rows, any order
 * @returns {Array<Array<number>>} Daily rows [dayStartMs, open, high, low, close], ascending
 */
export function aggregateDailyCandles(ohlc) {
    if (!Array.isArray(ohlc) || ohlc.length === 0) return [];

    const DAY_MS = 24 * 60 * 60 * 1000;
    const sorted = [...ohlc].sort((a, b) => a[0] - b[0]);
    const days = new Map();

    for (const [ts, open, high, low, close] of sorted) {
        // CoinGecko timestamps mark the candle CLOSE, so shift back 1ms to put
        // a candle closing exactly at midnight into the day it belongs to.
        const day = Math.floor((ts - 1) / DAY_MS) * DAY_MS;
        const candle = days.get(day);
        if (!candle) {
            days.set(day, [day, open, high, low, close]);
        } else {
            candle[2] = Math.max(candle[2], high);
            candle[3] = Math.min(candle[3], low);
            candle[4] = close;
        }
    }

    return [...days.values()];
}

/**
 * Calculate RSI (Relative Strength Index) with Wilder's smoothing.
 * @param {Array<number>|Array<Array<number>>} series - Closing prices or OHLC rows
 */
export function calculateRSI(series, period = 14) {
    if (!series || series.length <= period) {
        debug(`Not enough data to calculate RSI. Need more than ${period} data points, got ${series?.length}`);
        return null;
    }

    const closes = toCloses(series);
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
    // Flat prices give zero-width bands; call that the middle instead of NaN.
    const position = bandWidth > 0 ? ((currentPrice - lower) / bandWidth) * 100 : 50;
    
    return { upper, middle, lower, position };
}

/**
 * Calculate RSI array using Wilder's smoothing.
 * Returns series.length - period values; the first value lines up with
 * input index `period`.
 * @param {Array<number>|Array<Array<number>>} series - Closing prices or OHLC rows
 */
export function calculateRSIArray(series, period = 14) {
    if (!series || series.length <= period) return [];

    const closes = toCloses(series);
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

/**
 * Calculate ADX (Average Directional Index) for trend strength
 * Returns ADX value (0-100) or null if insufficient data
 * Requires at least period * 2 + 1 bars of OHLC data
 */
export function calculateADX(ohlc, period = 14) {
    const minBars = period * 2 + 1;
    if (!ohlc || ohlc.length < minBars) {
        debug(`Not enough OHLC data to calculate ADX. Need at least ${minBars} data points, got ${ohlc?.length}`);
        return null;
    }

    const highs = ohlc.map(data => data[2]);
    const lows = ohlc.map(data => data[3]);
    const closes = ohlc.map(data => data[4]);

    // Calculate +DM, -DM, and True Range for each bar
    const plusDM = [];
    const minusDM = [];
    const trueRange = [];

    for (let i = 1; i < ohlc.length; i++) {
        const upMove = highs[i] - highs[i - 1];
        const downMove = lows[i - 1] - lows[i];

        plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
        minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);

        const tr = Math.max(
            highs[i] - lows[i],
            Math.abs(highs[i] - closes[i - 1]),
            Math.abs(lows[i] - closes[i - 1])
        );
        trueRange.push(tr);
    }

    // Wilder's smoothing for +DM, -DM, and TR (seed with simple sum of first period)
    let smoothPlusDM = plusDM.slice(0, period).reduce((sum, val) => sum + val, 0);
    let smoothMinusDM = minusDM.slice(0, period).reduce((sum, val) => sum + val, 0);
    let smoothTR = trueRange.slice(0, period).reduce((sum, val) => sum + val, 0);

    const dxValues = [];

    // First DI values
    const plusDI = (smoothPlusDM / smoothTR) * 100;
    const minusDI = (smoothMinusDM / smoothTR) * 100;
    const diSum = plusDI + minusDI;
    dxValues.push(diSum === 0 ? 0 : (Math.abs(plusDI - minusDI) / diSum) * 100);

    // Continue Wilder's smoothing for remaining bars
    for (let i = period; i < plusDM.length; i++) {
        smoothPlusDM = smoothPlusDM - (smoothPlusDM / period) + plusDM[i];
        smoothMinusDM = smoothMinusDM - (smoothMinusDM / period) + minusDM[i];
        smoothTR = smoothTR - (smoothTR / period) + trueRange[i];

        const pDI = (smoothPlusDM / smoothTR) * 100;
        const mDI = (smoothMinusDM / smoothTR) * 100;
        const sum = pDI + mDI;
        dxValues.push(sum === 0 ? 0 : (Math.abs(pDI - mDI) / sum) * 100);
    }

    if (dxValues.length < period) return null;

    // First ADX is simple average of first period DX values
    let adx = dxValues.slice(0, period).reduce((sum, val) => sum + val, 0) / period;

    // Wilder's smoothing for ADX
    for (let i = period; i < dxValues.length; i++) {
        adx = (adx * (period - 1) + dxValues[i]) / period;
    }

    return adx;
}

/**
 * Calculate Stochastic RSI
 * Uses existing calculateRSIArray for RSI values, then applies stochastic formula
 * Returns { k, d } values (0-100) or { k: null, d: null }
 */
export function calculateStochRSI(ohlc, rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3) {
    const rsiValues = calculateRSIArray(ohlc, rsiPeriod);

    if (!rsiValues || rsiValues.length < stochPeriod + kSmooth + dSmooth - 2) {
        debug(`Not enough RSI data to calculate StochRSI. Got ${rsiValues?.length} RSI values`);
        return { k: null, d: null };
    }

    // Apply stochastic formula to RSI values
    const stochRSI = [];
    for (let i = stochPeriod - 1; i < rsiValues.length; i++) {
        const slice = rsiValues.slice(i - stochPeriod + 1, i + 1);
        const lowest = Math.min(...slice);
        const highest = Math.max(...slice);
        const range = highest - lowest;
        stochRSI.push(range === 0 ? 50 : ((rsiValues[i] - lowest) / range) * 100);
    }

    if (stochRSI.length < kSmooth) return { k: null, d: null };

    // Smooth %K with SMA
    const smoothedK = [];
    for (let i = kSmooth - 1; i < stochRSI.length; i++) {
        const slice = stochRSI.slice(i - kSmooth + 1, i + 1);
        smoothedK.push(slice.reduce((a, b) => a + b, 0) / kSmooth);
    }

    if (smoothedK.length < dSmooth) return { k: null, d: null };

    // Calculate %D as SMA of smoothed %K
    const dSlice = smoothedK.slice(-dSmooth);
    const d = dSlice.reduce((a, b) => a + b, 0) / dSmooth;
    const k = smoothedK[smoothedK.length - 1];

    return { k, d };
}

/**
 * Calculate VWAP (Volume Weighted Average Price)
 * Returns VWAP value or null if insufficient data
 */
export function calculateVWAP(ohlc, volumes, period = 20) {
    if (!ohlc || !volumes || ohlc.length < period || volumes.length < period) {
        debug(`Not enough data to calculate VWAP. Need at least ${period} data points`);
        return null;
    }

    const recentOHLC = ohlc.slice(-period);
    const recentVolumes = volumes.slice(-period);

    let cumulativeTPV = 0;
    let cumulativeVolume = 0;

    for (let i = 0; i < period; i++) {
        const high = recentOHLC[i][2];
        const low = recentOHLC[i][3];
        const close = recentOHLC[i][4];
        const typicalPrice = (high + low + close) / 3;
        const volume = recentVolumes[i];

        cumulativeTPV += typicalPrice * volume;
        cumulativeVolume += volume;
    }

    if (cumulativeVolume === 0) return null;

    return cumulativeTPV / cumulativeVolume;
}

/**
 * Calculate OBV (On-Balance Volume) with trend detection
 * Returns { obv, obvTrend } where obvTrend is 'rising', 'falling', or 'flat'
 */
export function calculateOBV(closes, volumes) {
    if (!closes || !volumes || closes.length < 2 || volumes.length < 2) {
        debug(`Not enough data to calculate OBV. Need at least 2 data points`);
        return { obv: 0, obvTrend: 'flat' };
    }

    const len = Math.min(closes.length, volumes.length);
    const obvArray = [0];

    for (let i = 1; i < len; i++) {
        if (closes[i] > closes[i - 1]) {
            obvArray.push(obvArray[i - 1] + volumes[i]);
        } else if (closes[i] < closes[i - 1]) {
            obvArray.push(obvArray[i - 1] - volumes[i]);
        } else {
            obvArray.push(obvArray[i - 1]);
        }
    }

    const obv = obvArray[obvArray.length - 1];

    // Determine trend from last 10 OBV values
    let obvTrend = 'flat';
    const trendLen = Math.min(10, obvArray.length);
    if (trendLen >= 2) {
        const recentOBV = obvArray.slice(-trendLen);
        const half = Math.floor(recentOBV.length / 2);
        const firstHalf = recentOBV.slice(0, half);
        const secondHalf = recentOBV.slice(half);

        const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
        const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;

        const diff = secondAvg - firstAvg;
        const threshold = Math.abs(firstAvg) * 0.01 || 1;

        if (diff > threshold) {
            obvTrend = 'rising';
        } else if (diff < -threshold) {
            obvTrend = 'falling';
        }
    }

    return { obv, obvTrend };
}

/**
 * Calculate volume relative to its moving average
 * Returns ratio of current volume to MA(volumes, period), or null
 * Ratio > 1 means above-average volume
 */
export function calculateVolumeRelativeToMA(volumes, period = 20) {
    if (!volumes || volumes.length < period) {
        debug(`Not enough volume data. Need at least ${period} data points, got ${volumes?.length}`);
        return null;
    }

    const recentVolumes = volumes.slice(-period);
    const ma = recentVolumes.reduce((a, b) => a + b, 0) / period;

    if (ma === 0) return null;

    return volumes[volumes.length - 1] / ma;
}