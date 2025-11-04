/**
 * Derivatives Features Module
 * 
 * Transforms derivatives data into trading signals:
 * - OI + Price confluence analysis
 * - Funding rate extremes (long/short squeeze risk)
 * - Liquidation cascade detection
 * - Options sentiment (put/call ratio)
 * 
 * @module features/derivativesFeatures
 */

import derivativesAPI from '../data/derivatives/derivativesAPI.js';

/**
 * Generate derivatives trading signals
 * 
 * @param {Object} derivativesData - Raw derivatives data
 * @param {Object} priceData - Current price data for confluence
 * @returns {Object} Derivatives signals and score
 */
export async function generateDerivativesSignals(derivativesData = null, priceData = null) {
    // Fetch data if not provided
    if (!derivativesData) {
        derivativesData = await derivativesAPI.fetchAllMetrics();
    }

    const signals = {
        funding: analyzeFundingRate(derivativesData.fundingRate),
        openInterest: analyzeOpenInterest(derivativesData.openInterest, priceData),
        longShort: analyzeLongShortRatio(derivativesData.longShortRatio),
        liquidations: analyzeLiquidations(derivativesData.liquidations),
        options: analyzeOptions(derivativesData.options),
        composite: null
    };

    // Detect squeeze potential
    signals.squeezeRisk = detectSqueezeRisk(signals);

    // OI/Price confluence
    if (priceData) {
        signals.confluence = analyzeOIPriceConfluence(derivativesData.openInterest, priceData);
    }

    // Calculate composite score
    signals.composite = calculateCompositeScore(signals);

    return signals;
}

/**
 * Analyze funding rate for long/short bias
 * 
 * @param {Object} fundingData - Funding rate data
 * @returns {Object} Funding analysis
 */
function analyzeFundingRate(fundingData) {
    if (!fundingData || fundingData.current === undefined) {
        return {
            signal: 'NO_DATA',
            bias: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { current, currentAnnualized, average } = fundingData;
    let bias, signal, score, confidence, squeezeRisk;

    // Annualized funding rate analysis
    if (currentAnnualized > 100) {
        bias = 'EXTREME_LONG';
        signal = 'LONG_SQUEEZE_RISK';
        score = 20; // Contrarian bearish
        confidence = 0.90;
        squeezeRisk = 'HIGH';
    } else if (currentAnnualized > 50) {
        bias = 'HEAVY_LONG';
        signal = 'OVERHEATED';
        score = 30;
        confidence = 0.80;
        squeezeRisk = 'MODERATE';
    } else if (currentAnnualized > 20) {
        bias = 'LONG';
        signal = 'SLIGHTLY_BEARISH';
        score = 40;
        confidence = 0.70;
        squeezeRisk = 'LOW';
    } else if (currentAnnualized < -100) {
        bias = 'EXTREME_SHORT';
        signal = 'SHORT_SQUEEZE_RISK';
        score = 80; // Contrarian bullish
        confidence = 0.90;
        squeezeRisk = 'HIGH';
    } else if (currentAnnualized < -50) {
        bias = 'HEAVY_SHORT';
        signal = 'UNDERHEATED';
        score = 70;
        confidence = 0.80;
        squeezeRisk = 'MODERATE';
    } else if (currentAnnualized < -20) {
        bias = 'SHORT';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.70;
        squeezeRisk = 'LOW';
    } else {
        bias = 'BALANCED';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
        squeezeRisk = 'NONE';
    }

    return {
        signal,
        bias,
        score,
        confidence,
        squeezeRisk,
        currentRate: current,
        annualizedRate: currentAnnualized,
        interpretation: `Funding at ${currentAnnualized.toFixed(1)}% annualized shows ${bias.toLowerCase()} bias`
    };
}

/**
 * Analyze open interest trends
 * 
 * @param {Object} oiData - Open interest data
 * @param {Object} priceData - Price data for confluence
 * @returns {Object} OI analysis
 */
function analyzeOpenInterest(oiData, priceData) {
    if (!oiData || oiData.current === undefined) {
        return {
            signal: 'NO_DATA',
            trend: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { current, average24h, change24h } = oiData;
    let trend, signal, score, confidence;

    // OI change analysis
    if (change24h > 20) {
        trend = 'SURGING';
        signal = 'STRONG_INTEREST';
        score = 65;
        confidence = 0.75;
    } else if (change24h > 10) {
        trend = 'RISING';
        signal = 'INCREASING';
        score = 60;
        confidence = 0.70;
    } else if (change24h > 5) {
        trend = 'GROWING';
        signal = 'SLIGHTLY_BULLISH';
        score = 55;
        confidence = 0.65;
    } else if (change24h < -20) {
        trend = 'COLLAPSING';
        signal = 'WEAK_INTEREST';
        score = 35;
        confidence = 0.75;
    } else if (change24h < -10) {
        trend = 'FALLING';
        signal = 'DECREASING';
        score = 40;
        confidence = 0.70;
    } else if (change24h < -5) {
        trend = 'DECLINING';
        signal = 'SLIGHTLY_BEARISH';
        score = 45;
        confidence = 0.65;
    } else {
        trend = 'STABLE';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    return {
        signal,
        trend,
        score,
        confidence,
        current,
        change24h,
        interpretation: `OI ${trend.toLowerCase()} with ${change24h > 0 ? '+' : ''}${change24h.toFixed(1)}% change`
    };
}

/**
 * Analyze long/short ratio
 * 
 * @param {Object} lsData - Long/short ratio data
 * @returns {Object} L/S analysis
 */
function analyzeLongShortRatio(lsData) {
    if (!lsData || lsData.current === undefined) {
        return {
            signal: 'NO_DATA',
            imbalance: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { current, average24h } = lsData;
    let imbalance, signal, score, confidence, contrarian;

    if (current > 3) {
        imbalance = 'EXTREME_LONG';
        signal = 'CONTRARIAN_SELL';
        score = 20;
        confidence = 0.85;
        contrarian = true;
    } else if (current > 2) {
        imbalance = 'HEAVY_LONG';
        signal = 'BEARISH';
        score = 30;
        confidence = 0.75;
        contrarian = true;
    } else if (current > 1.5) {
        imbalance = 'LONG_BIAS';
        signal = 'SLIGHTLY_BEARISH';
        score = 40;
        confidence = 0.65;
        contrarian = false;
    } else if (current < 0.33) {
        imbalance = 'EXTREME_SHORT';
        signal = 'CONTRARIAN_BUY';
        score = 80;
        confidence = 0.85;
        contrarian = true;
    } else if (current < 0.5) {
        imbalance = 'HEAVY_SHORT';
        signal = 'BULLISH';
        score = 70;
        confidence = 0.75;
        contrarian = true;
    } else if (current < 0.67) {
        imbalance = 'SHORT_BIAS';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.65;
        contrarian = false;
    } else {
        imbalance = 'BALANCED';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
        contrarian = false;
    }

    return {
        signal,
        imbalance,
        score,
        confidence,
        contrarian,
        ratio: current,
        average: average24h,
        interpretation: `L/S ratio at ${current.toFixed(2)} shows ${imbalance.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Analyze liquidation patterns
 * 
 * @param {Object} liqData - Liquidation data
 * @returns {Object} Liquidation analysis
 */
function analyzeLiquidations(liqData) {
    if (!liqData || liqData.total === undefined) {
        return {
            signal: 'NO_DATA',
            pattern: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { longs, shorts, longShortRatio, total } = liqData;
    let pattern, signal, score, confidence, cascadeRisk;

    const longPercent = (longs / total) * 100;

    if (longPercent > 80) {
        pattern = 'LONG_LIQUIDATION_CASCADE';
        signal = 'CAPITULATION_BUY';
        score = 75;
        confidence = 0.80;
        cascadeRisk = 'LONGS';
    } else if (longPercent > 65) {
        pattern = 'HEAVY_LONG_LIQUIDATIONS';
        signal = 'BULLISH';
        score = 65;
        confidence = 0.70;
        cascadeRisk = 'LOW';
    } else if (longPercent < 20) {
        pattern = 'SHORT_LIQUIDATION_CASCADE';
        signal = 'FOMO_SELL';
        score = 25;
        confidence = 0.80;
        cascadeRisk = 'SHORTS';
    } else if (longPercent < 35) {
        pattern = 'HEAVY_SHORT_LIQUIDATIONS';
        signal = 'BEARISH';
        score = 35;
        confidence = 0.70;
        cascadeRisk = 'LOW';
    } else {
        pattern = 'BALANCED_LIQUIDATIONS';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
        cascadeRisk = 'NONE';
    }

    return {
        signal,
        pattern,
        score,
        confidence,
        cascadeRisk,
        longPercent,
        total,
        interpretation: `${longPercent.toFixed(0)}% of liquidations are longs - ${pattern.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Analyze options market sentiment
 * 
 * @param {Object} optionsData - Options data
 * @returns {Object} Options analysis
 */
function analyzeOptions(optionsData) {
    if (!optionsData || optionsData.putCallRatio === undefined) {
        return {
            signal: 'NO_DATA',
            sentiment: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { putCallRatio, avgImpliedVolatility } = optionsData;
    let sentiment, signal, score, confidence;

    // Put/Call ratio (contrarian indicator)
    if (putCallRatio > 1.5) {
        sentiment = 'EXTREME_FEAR';
        signal = 'CONTRARIAN_BUY';
        score = 75;
        confidence = 0.80;
    } else if (putCallRatio > 1.2) {
        sentiment = 'FEAR';
        signal = 'BULLISH';
        score = 65;
        confidence = 0.70;
    } else if (putCallRatio < 0.5) {
        sentiment = 'EXTREME_GREED';
        signal = 'CONTRARIAN_SELL';
        score = 25;
        confidence = 0.80;
    } else if (putCallRatio < 0.7) {
        sentiment = 'GREED';
        signal = 'BEARISH';
        score = 35;
        confidence = 0.70;
    } else {
        sentiment = 'NEUTRAL';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    // IV adjustment
    if (avgImpliedVolatility > 80) {
        score += 10; // High IV = fear = contrarian bullish
    } else if (avgImpliedVolatility < 40) {
        score -= 10; // Low IV = complacency = bearish
    }

    score = Math.max(0, Math.min(100, score));

    return {
        signal,
        sentiment,
        score,
        confidence,
        putCallRatio,
        impliedVolatility: avgImpliedVolatility,
        interpretation: `P/C ratio at ${putCallRatio.toFixed(2)} shows ${sentiment.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Detect squeeze risk
 * 
 * @param {Object} signals - All derivatives signals
 * @returns {Object} Squeeze risk assessment
 */
function detectSqueezeRisk(signals) {
    const fundingRisk = signals.funding?.squeezeRisk || 'NONE';
    const lsImbalance = signals.longShort?.imbalance || 'BALANCED';
    const cascadeRisk = signals.liquidations?.cascadeRisk || 'NONE';

    let riskType = 'NONE';
    let riskLevel = 'LOW';
    let score = 50;

    // Long squeeze detection
    if (fundingRisk === 'HIGH' && lsImbalance.includes('LONG') && cascadeRisk === 'LONGS') {
        riskType = 'LONG_SQUEEZE';
        riskLevel = 'EXTREME';
        score = 80; // Bullish if long squeeze imminent
    } else if ((fundingRisk === 'MODERATE' || fundingRisk === 'HIGH') && lsImbalance.includes('LONG')) {
        riskType = 'LONG_SQUEEZE';
        riskLevel = 'MODERATE';
        score = 65;
    }
    
    // Short squeeze detection
    else if (fundingRisk === 'HIGH' && lsImbalance.includes('SHORT') && cascadeRisk === 'SHORTS') {
        riskType = 'SHORT_SQUEEZE';
        riskLevel = 'EXTREME';
        score = 20; // Bearish if short squeeze imminent
    } else if ((fundingRisk === 'MODERATE' || fundingRisk === 'HIGH') && lsImbalance.includes('SHORT')) {
        riskType = 'SHORT_SQUEEZE';
        riskLevel = 'MODERATE';
        score = 35;
    }

    return {
        type: riskType,
        level: riskLevel,
        score,
        interpretation: riskType !== 'NONE' ? 
            `${riskLevel.toLowerCase()} ${riskType.toLowerCase().replace(/_/g, ' ')} risk detected` :
            'No squeeze risk detected'
    };
}

/**
 * Analyze OI and price confluence
 * 
 * @param {Object} oiData - Open interest data
 * @param {Object} priceData - Price data
 * @returns {Object} Confluence analysis
 */
function analyzeOIPriceConfluence(oiData, priceData) {
    if (!oiData || !priceData) {
        return { confluence: 'UNKNOWN', score: 50 };
    }

    const oiTrend = oiData.change24h > 5 ? 'UP' : oiData.change24h < -5 ? 'DOWN' : 'FLAT';
    const priceTrend = priceData.change24h > 2 ? 'UP' : priceData.change24h < -2 ? 'DOWN' : 'FLAT';

    let confluence, score;

    if (oiTrend === 'UP' && priceTrend === 'UP') {
        confluence = 'BULLISH_CONFIRMATION';
        score = 70;
    } else if (oiTrend === 'DOWN' && priceTrend === 'DOWN') {
        confluence = 'BEARISH_CONFIRMATION';
        score = 30;
    } else if (oiTrend === 'UP' && priceTrend === 'DOWN') {
        confluence = 'BEARISH_DIVERGENCE';
        score = 35;
    } else if (oiTrend === 'DOWN' && priceTrend === 'UP') {
        confluence = 'BULLISH_EXHAUSTION';
        score = 40;
    } else {
        confluence = 'NEUTRAL';
        score = 50;
    }

    return {
        confluence,
        score,
        interpretation: `OI ${oiTrend.toLowerCase()}, Price ${priceTrend.toLowerCase()} = ${confluence.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Calculate composite derivatives score
 * 
 * @param {Object} signals - All derivatives signals
 * @returns {Object} Composite score
 */
function calculateCompositeScore(signals) {
    let totalScore = 0;
    let totalWeight = 0;
    const contributors = [];

    // Funding rate (25% weight)
    if (signals.funding?.score !== undefined) {
        const weight = 0.25 * signals.funding.confidence;
        totalScore += signals.funding.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Funding', score: signals.funding.score, weight });
    }

    // Long/Short ratio (25% weight)
    if (signals.longShort?.score !== undefined) {
        const weight = 0.25 * signals.longShort.confidence;
        totalScore += signals.longShort.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'L/S Ratio', score: signals.longShort.score, weight });
    }

    // Open Interest (20% weight)
    if (signals.openInterest?.score !== undefined) {
        const weight = 0.20 * signals.openInterest.confidence;
        totalScore += signals.openInterest.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'OI', score: signals.openInterest.score, weight });
    }

    // Liquidations (15% weight)
    if (signals.liquidations?.score !== undefined) {
        const weight = 0.15 * signals.liquidations.confidence;
        totalScore += signals.liquidations.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Liquidations', score: signals.liquidations.score, weight });
    }

    // Options (15% weight)
    if (signals.options?.score !== undefined) {
        const weight = 0.15 * signals.options.confidence;
        totalScore += signals.options.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Options', score: signals.options.score, weight });
    }

    const finalScore = totalWeight > 0 ? totalScore / totalWeight : 50;
    const sentiment = finalScore > 60 ? 'BULLISH' : finalScore < 40 ? 'BEARISH' : 'NEUTRAL';

    return {
        score: Math.round(finalScore),
        sentiment,
        confidence: totalWeight,
        contributors
    };
}

export default {
    generateDerivativesSignals,
    analyzeFundingRate,
    analyzeOpenInterest,
    analyzeLongShortRatio,
    analyzeLiquidations,
    analyzeOptions,
    detectSqueezeRisk
};