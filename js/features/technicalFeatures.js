/**
 * Technical Features Module
 * 
 * Enhanced technical analysis with:
 * - Multi-timeframe trend alignment
 * - Volume-weighted indicators (VWAP, OBV)
 * - Advanced momentum (Stochastic, CCI, Williams %R)
 * - Volatility indicators (ATR, Bollinger Band width)
 * - Divergence detection (price vs indicators)
 * 
 * @module features/technicalFeatures
 */

/**
 * Calculate VWAP (Volume Weighted Average Price)
 * 
 * @param {Array} ohlcv - OHLCV data
 * @returns {number} VWAP value
 */
export function calculateVWAP(ohlcv) {
    if (!ohlcv || ohlcv.length === 0) return null;

    let cumulativeTPV = 0; // Typical Price * Volume
    let cumulativeVolume = 0;

    for (const candle of ohlcv) {
        const typicalPrice = (candle.high + candle.low + candle.close) / 3;
        const volume = candle.volume || 0;
        
        cumulativeTPV += typicalPrice * volume;
        cumulativeVolume += volume;
    }

    return cumulativeVolume > 0 ? cumulativeTPV / cumulativeVolume : null;
}

/**
 * Calculate OBV (On Balance Volume)
 * 
 * @param {Array} ohlcv - OHLCV data
 * @returns {Array} OBV values
 */
export function calculateOBV(ohlcv) {
    if (!ohlcv || ohlcv.length < 2) return [];

    const obv = [0];
    
    for (let i = 1; i < ohlcv.length; i++) {
        const volume = ohlcv[i].volume || 0;
        
        if (ohlcv[i].close > ohlcv[i - 1].close) {
            obv.push(obv[i - 1] + volume);
        } else if (ohlcv[i].close < ohlcv[i - 1].close) {
            obv.push(obv[i - 1] - volume);
        } else {
            obv.push(obv[i - 1]);
        }
    }

    return obv;
}

/**
 * Calculate Stochastic Oscillator
 * 
 * @param {Array} ohlc - OHLC data
 * @param {number} period - K period
 * @param {number} smoothK - K smoothing
 * @param {number} smoothD - D smoothing
 * @returns {Object} Stochastic K and D values
 */
export function calculateStochastic(ohlc, period = 14, smoothK = 3, smoothD = 3) {
    if (!ohlc || ohlc.length < period) return { k: null, d: null };

    const k = [];
    
    // Calculate %K
    for (let i = period - 1; i < ohlc.length; i++) {
        const slice = ohlc.slice(i - period + 1, i + 1);
        const high = Math.max(...slice.map(c => c.high));
        const low = Math.min(...slice.map(c => c.low));
        const close = ohlc[i].close;
        
        const kValue = high !== low ? ((close - low) / (high - low)) * 100 : 50;
        k.push(kValue);
    }

    // Smooth %K
    const smoothedK = simpleMA(k, smoothK);
    
    // Calculate %D (SMA of %K)
    const d = simpleMA(smoothedK, smoothD);

    return {
        k: smoothedK[smoothedK.length - 1],
        d: d[d.length - 1]
    };
}

/**
 * Calculate CCI (Commodity Channel Index)
 * 
 * @param {Array} ohlc - OHLC data
 * @param {number} period - Period
 * @returns {number} CCI value
 */
export function calculateCCI(ohlc, period = 20) {
    if (!ohlc || ohlc.length < period) return null;

    const typicalPrices = ohlc.map(c => (c.high + c.low + c.close) / 3);
    const recentTP = typicalPrices.slice(-period);
    
    const sma = recentTP.reduce((a, b) => a + b, 0) / period;
    const meanDeviation = recentTP.reduce((sum, tp) => sum + Math.abs(tp - sma), 0) / period;
    
    const currentTP = typicalPrices[typicalPrices.length - 1];
    const cci = meanDeviation !== 0 ? (currentTP - sma) / (0.015 * meanDeviation) : 0;

    return cci;
}

/**
 * Calculate Williams %R
 * 
 * @param {Array} ohlc - OHLC data
 * @param {number} period - Period
 * @returns {number} Williams %R value
 */
export function calculateWilliamsR(ohlc, period = 14) {
    if (!ohlc || ohlc.length < period) return null;

    const slice = ohlc.slice(-period);
    const high = Math.max(...slice.map(c => c.high));
    const low = Math.min(...slice.map(c => c.low));
    const close = ohlc[ohlc.length - 1].close;

    const williamsR = high !== low ? ((high - close) / (high - low)) * -100 : -50;
    return williamsR;
}

/**
 * Calculate Bollinger Band Width
 * 
 * @param {Array} closes - Close prices
 * @param {number} period - Period
 * @param {number} stdDev - Standard deviation multiplier
 * @returns {Object} BB width data
 */
export function calculateBBWidth(closes, period = 20, stdDev = 2) {
    if (!closes || closes.length < period) return null;

    const recent = closes.slice(-period);
    const sma = recent.reduce((a, b) => a + b, 0) / period;
    
    const variance = recent.reduce((sum, price) => sum + Math.pow(price - sma, 2), 0) / period;
    const std = Math.sqrt(variance);
    
    const upperBand = sma + (std * stdDev);
    const lowerBand = sma - (std * stdDev);
    const width = ((upperBand - lowerBand) / sma) * 100;

    return {
        width,
        upper: upperBand,
        lower: lowerBand,
        sma,
        interpretation: width < 2 ? 'SQUEEZE' : width > 4 ? 'EXPANSION' : 'NORMAL'
    };
}

/**
 * Detect price-indicator divergence
 * 
 * @param {Array} prices - Price data
 * @param {Array} indicator - Indicator values
 * @param {number} lookback - Lookback period
 * @returns {Object} Divergence information
 */
export function detectDivergence(prices, indicator, lookback = 20) {
    if (!prices || !indicator || prices.length < lookback || indicator.length < lookback) {
        return { type: 'NONE', bullish: null };
    }

    const recentPrices = prices.slice(-lookback);
    const recentIndicator = indicator.slice(-lookback);

    // Find peaks and troughs
    const pricePeaks = findPeaks(recentPrices);
    const indicatorPeaks = findPeaks(recentIndicator);
    const priceTroughs = findTroughs(recentPrices);
    const indicatorTroughs = findTroughs(recentIndicator);

    // Bullish divergence: price makes lower low, indicator makes higher low
    if (priceTroughs.length >= 2 && indicatorTroughs.length >= 2) {
        const priceLL = recentPrices[priceTroughs[priceTroughs.length - 1]] < 
                        recentPrices[priceTroughs[priceTroughs.length - 2]];
        const indHL = recentIndicator[indicatorTroughs[indicatorTroughs.length - 1]] > 
                      recentIndicator[indicatorTroughs[indicatorTroughs.length - 2]];
        
        if (priceLL && indHL) {
            return { type: 'BULLISH', bullish: true, strength: 'STRONG' };
        }
    }

    // Bearish divergence: price makes higher high, indicator makes lower high
    if (pricePeaks.length >= 2 && indicatorPeaks.length >= 2) {
        const priceHH = recentPrices[pricePeaks[pricePeaks.length - 1]] > 
                        recentPrices[pricePeaks[pricePeaks.length - 2]];
        const indLH = recentIndicator[indicatorPeaks[indicatorPeaks.length - 1]] < 
                      recentIndicator[indicatorPeaks[indicatorPeaks.length - 2]];
        
        if (priceHH && indLH) {
            return { type: 'BEARISH', bullish: false, strength: 'STRONG' };
        }
    }

    return { type: 'NONE', bullish: null };
}

/**
 * Analyze multi-timeframe trend alignment
 * 
 * @param {Object} multiTFData - Multi-timeframe OHLCV data
 * @returns {Object} Trend alignment analysis
 */
export function analyzeMultiTimeframeTrend(multiTFData) {
    const trends = {};
    const timeframes = Object.keys(multiTFData);

    for (const tf of timeframes) {
        const data = multiTFData[tf]?.data;
        if (!data || data.length < 50) continue;

        const closes = data.map(d => d.close);
        const sma20 = simpleMA(closes, 20);
        const sma50 = simpleMA(closes, 50);
        
        const currentPrice = closes[closes.length - 1];
        const currentSMA20 = sma20[sma20.length - 1];
        const currentSMA50 = sma50[sma50.length - 1];

        // Determine trend
        let trend = 'NEUTRAL';
        if (currentPrice > currentSMA20 && currentSMA20 > currentSMA50) {
            trend = 'UPTREND';
        } else if (currentPrice < currentSMA20 && currentSMA20 < currentSMA50) {
            trend = 'DOWNTREND';
        }

        trends[tf] = trend;
    }

    // Check alignment
    const trendValues = Object.values(trends);
    const uptrends = trendValues.filter(t => t === 'UPTREND').length;
    const downtrends = trendValues.filter(t => t === 'DOWNTREND').length;
    const total = trendValues.length;

    let alignment = 'MIXED';
    let score = 50;

    if (uptrends === total) {
        alignment = 'STRONG_BULLISH';
        score = 80;
    } else if (uptrends >= total * 0.7) {
        alignment = 'BULLISH';
        score = 65;
    } else if (downtrends === total) {
        alignment = 'STRONG_BEARISH';
        score = 20;
    } else if (downtrends >= total * 0.7) {
        alignment = 'BEARISH';
        score = 35;
    }

    return {
        trends,
        alignment,
        score,
        bullish: alignment.includes('BULLISH') ? true : alignment.includes('BEARISH') ? false : null
    };
}

/**
 * Calculate comprehensive technical features
 * 
 * @param {Object} priceData - Price data with multiple timeframes
 * @returns {Object} All technical features
 */
export function calculateTechnicalFeatures(priceData) {
    const features = {};

    // Multi-timeframe trend
    features.multiTFTrend = analyzeMultiTimeframeTrend(priceData);

    // Use 1d data for detailed analysis
    const dailyData = priceData['1d']?.data;
    if (dailyData && dailyData.length > 0) {
        const closes = dailyData.map(d => d.close);
        const ohlc = dailyData;

        // Volume indicators
        features.vwap = calculateVWAP(dailyData);
        features.obv = calculateOBV(dailyData);
        features.obvTrend = features.obv.length > 20 ? 
            (features.obv[features.obv.length - 1] > features.obv[features.obv.length - 20] ? 'RISING' : 'FALLING') : 
            'UNKNOWN';

        // Momentum indicators
        features.stochastic = calculateStochastic(ohlc);
        features.cci = calculateCCI(ohlc);
        features.williamsR = calculateWilliamsR(ohlc);

        // Volatility
        features.bbWidth = calculateBBWidth(closes);

        // Divergence detection
        if (features.obv.length > 0) {
            features.obvDivergence = detectDivergence(closes, features.obv);
        }
    }

    // Calculate composite score
    features.score = calculateTechnicalScore(features);

    return features;
}

/**
 * Calculate composite technical score
 * 
 * @param {Object} features - Technical features
 * @returns {number} Composite score (0-100)
 */
function calculateTechnicalScore(features) {
    let score = 50;
    let weights = 0;

    // Multi-timeframe trend (30% weight)
    if (features.multiTFTrend) {
        score += (features.multiTFTrend.score - 50) * 0.3;
        weights += 0.3;
    }

    // Stochastic (15% weight)
    if (features.stochastic?.k !== null) {
        const stochScore = features.stochastic.k < 20 ? 70 : features.stochastic.k > 80 ? 30 : 50;
        score += (stochScore - 50) * 0.15;
        weights += 0.15;
    }

    // CCI (15% weight)
    if (features.cci !== null) {
        const cciScore = features.cci < -100 ? 75 : features.cci > 100 ? 25 : 50;
        score += (cciScore - 50) * 0.15;
        weights += 0.15;
    }

    // Williams %R (10% weight)
    if (features.williamsR !== null) {
        const wrScore = features.williamsR < -80 ? 70 : features.williamsR > -20 ? 30 : 50;
        score += (wrScore - 50) * 0.1;
        weights += 0.1;
    }

    // OBV trend (15% weight)
    if (features.obvTrend) {
        const obvScore = features.obvTrend === 'RISING' ? 60 : features.obvTrend === 'FALLING' ? 40 : 50;
        score += (obvScore - 50) * 0.15;
        weights += 0.15;
    }

    // Divergence (15% weight)
    if (features.obvDivergence) {
        const divScore = features.obvDivergence.bullish === true ? 70 : 
                        features.obvDivergence.bullish === false ? 30 : 50;
        score += (divScore - 50) * 0.15;
        weights += 0.15;
    }

    return Math.max(0, Math.min(100, score));
}

// Helper functions
function simpleMA(values, period) {
    const result = [];
    for (let i = period - 1; i < values.length; i++) {
        const slice = values.slice(i - period + 1, i + 1);
        const avg = slice.reduce((a, b) => a + b, 0) / period;
        result.push(avg);
    }
    return result;
}

function findPeaks(data) {
    const peaks = [];
    for (let i = 1; i < data.length - 1; i++) {
        if (data[i] > data[i - 1] && data[i] > data[i + 1]) {
            peaks.push(i);
        }
    }
    return peaks;
}

function findTroughs(data) {
    const troughs = [];
    for (let i = 1; i < data.length - 1; i++) {
        if (data[i] < data[i - 1] && data[i] < data[i + 1]) {
            troughs.push(i);
        }
    }
    return troughs;
}

export default {
    calculateVWAP,
    calculateOBV,
    calculateStochastic,
    calculateCCI,
    calculateWilliamsR,
    calculateBBWidth,
    detectDivergence,
    analyzeMultiTimeframeTrend,
    calculateTechnicalFeatures
};