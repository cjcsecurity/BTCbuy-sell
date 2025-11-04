/**
 * On-Chain Features Module
 * 
 * Transforms on-chain data into trading signals:
 * - MVRV Z-Score regime (extreme over/undervaluation)
 * - SOPR bullish/bearish divergence detection
 * - Exchange flow accumulation score
 * - Whale activity alerts
 * 
 * @module features/onchainFeatures
 */

import glassnodeAPI from '../data/onchain/glassnodeAPI.js';

/**
 * Generate on-chain trading signals
 * 
 * @param {Object} onchainData - Raw on-chain data
 * @returns {Object} On-chain signals and score
 */
export async function generateOnChainSignals(onchainData = null) {
    // Fetch data if not provided
    if (!onchainData) {
        onchainData = await glassnodeAPI.fetchAllMetrics();
    }

    const signals = {
        mvrv: analyzeMVRV(onchainData.mvrv),
        sopr: analyzeSOPR(onchainData.sopr),
        exchangeFlows: analyzeExchangeFlows(onchainData.exchangeFlows),
        nvt: analyzeNVT(onchainData.nvt),
        nupl: analyzeNUPL(onchainData.nupl),
        networkActivity: analyzeNetworkActivity(onchainData.activeAddresses, onchainData.txCount),
        composite: null
    };

    // Calculate composite score
    signals.composite = calculateCompositeScore(signals);

    return signals;
}

/**
 * Analyze MVRV Z-Score for valuation regime
 * 
 * @param {Object} mvrvData - MVRV data
 * @returns {Object} MVRV analysis
 */
function analyzeMVRV(mvrvData) {
    if (!mvrvData || mvrvData.zScore === undefined) {
        return {
            signal: 'NO_DATA',
            regime: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { value, zScore, interpretation } = mvrvData;
    let regime, signal, score, confidence;

    // Z-Score based regime classification
    if (zScore > 7) {
        regime = 'EXTREME_BUBBLE';
        signal = 'STRONG_SELL';
        score = 5;
        confidence = 0.95;
    } else if (zScore > 3.5) {
        regime = 'OVERHEATED';
        signal = 'SELL';
        score = 20;
        confidence = 0.80;
    } else if (zScore > 2) {
        regime = 'OVERVALUED';
        signal = 'CAUTION';
        score = 35;
        confidence = 0.70;
    } else if (zScore < -0.5) {
        regime = 'UNDERVALUED';
        signal = 'BUY';
        score = 70;
        confidence = 0.75;
    } else if (zScore < -1) {
        regime = 'DEEPLY_UNDERVALUED';
        signal = 'STRONG_BUY';
        score = 85;
        confidence = 0.85;
    } else {
        regime = 'FAIR_VALUE';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    return {
        signal,
        regime,
        score,
        confidence,
        zScore,
        value,
        interpretation: `MVRV Z-Score at ${zScore.toFixed(2)} indicates ${regime.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Analyze SOPR for profit-taking or capitulation
 * 
 * @param {Object} soprData - SOPR data
 * @returns {Object} SOPR analysis
 */
function analyzeSOPR(soprData) {
    if (!soprData || soprData.value === undefined) {
        return {
            signal: 'NO_DATA',
            type: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { value, change, interpretation } = soprData;
    let type, signal, score, confidence;

    // SOPR analysis
    if (value > 1.05) {
        type = 'STRONG_PROFIT_TAKING';
        signal = 'BEARISH';
        score = 25;
        confidence = 0.75;
    } else if (value > 1.02) {
        type = 'PROFIT_TAKING';
        signal = 'SLIGHTLY_BEARISH';
        score = 40;
        confidence = 0.65;
    } else if (value < 0.95) {
        type = 'CAPITULATION';
        signal = 'BULLISH';
        score = 75;
        confidence = 0.80;
    } else if (value < 0.98) {
        type = 'FEAR';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.70;
    } else {
        type = 'NEUTRAL';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.50;
    }

    // Divergence detection
    const divergence = detectSOPRDivergence(value, change);

    return {
        signal,
        type,
        score,
        confidence,
        value,
        change,
        divergence,
        interpretation: `SOPR at ${value.toFixed(3)} shows ${type.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Analyze exchange flows for accumulation/distribution
 * 
 * @param {Object} flowData - Exchange flow data
 * @returns {Object} Flow analysis
 */
function analyzeExchangeFlows(flowData) {
    if (!flowData || flowData.netFlow === undefined) {
        return {
            signal: 'NO_DATA',
            pattern: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { netFlow, exchangeBalance, interpretation } = flowData;
    let pattern, signal, score, confidence, accumulationScore;

    // Negative flow = outflow from exchanges = accumulation
    if (netFlow < -5000) {
        pattern = 'STRONG_ACCUMULATION';
        signal = 'BULLISH';
        score = 80;
        confidence = 0.85;
        accumulationScore = 90;
    } else if (netFlow < -1000) {
        pattern = 'ACCUMULATION';
        signal = 'BULLISH';
        score = 70;
        confidence = 0.75;
        accumulationScore = 75;
    } else if (netFlow < 0) {
        pattern = 'MILD_ACCUMULATION';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.65;
        accumulationScore = 60;
    } else if (netFlow > 5000) {
        pattern = 'STRONG_DISTRIBUTION';
        signal = 'BEARISH';
        score = 20;
        confidence = 0.85;
        accumulationScore = 10;
    } else if (netFlow > 1000) {
        pattern = 'DISTRIBUTION';
        signal = 'BEARISH';
        score = 35;
        confidence = 0.75;
        accumulationScore = 25;
    } else if (netFlow > 0) {
        pattern = 'MILD_DISTRIBUTION';
        signal = 'SLIGHTLY_BEARISH';
        score = 45;
        confidence = 0.65;
        accumulationScore = 40;
    } else {
        pattern = 'BALANCED';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.50;
        accumulationScore = 50;
    }

    return {
        signal,
        pattern,
        score,
        confidence,
        netFlow,
        exchangeBalance,
        accumulationScore,
        interpretation: `Net flow of ${netFlow.toFixed(0)} BTC shows ${pattern.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Analyze NVT ratio for network valuation
 * 
 * @param {Object} nvtData - NVT data
 * @returns {Object} NVT analysis
 */
function analyzeNVT(nvtData) {
    if (!nvtData || nvtData.value === undefined) {
        return {
            signal: 'NO_DATA',
            valuation: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { value, interpretation } = nvtData;
    let valuation, signal, score, confidence;

    if (value > 150) {
        valuation = 'HIGHLY_OVERVALUED';
        signal = 'BEARISH';
        score = 20;
        confidence = 0.80;
    } else if (value > 100) {
        valuation = 'OVERVALUED';
        signal = 'SLIGHTLY_BEARISH';
        score = 35;
        confidence = 0.70;
    } else if (value < 30) {
        valuation = 'UNDERVALUED';
        signal = 'BULLISH';
        score = 70;
        confidence = 0.75;
    } else if (value < 50) {
        valuation = 'FAIRLY_VALUED';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.65;
    } else {
        valuation = 'NEUTRAL';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    return {
        signal,
        valuation,
        score,
        confidence,
        value,
        interpretation: `NVT at ${value.toFixed(1)} indicates ${valuation.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Analyze NUPL for market psychology
 * 
 * @param {Object} nuplData - NUPL data
 * @returns {Object} NUPL analysis
 */
function analyzeNUPL(nuplData) {
    if (!nuplData || nuplData.value === undefined) {
        return {
            signal: 'NO_DATA',
            phase: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { value, interpretation } = nuplData;
    let phase, signal, score, confidence;

    if (value > 0.75) {
        phase = 'EUPHORIA';
        signal = 'EXTREME_SELL';
        score = 10;
        confidence = 0.90;
    } else if (value > 0.5) {
        phase = 'GREED';
        signal = 'SELL';
        score = 30;
        confidence = 0.75;
    } else if (value > 0.25) {
        phase = 'HOPE';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    } else if (value > 0) {
        phase = 'FEAR';
        signal = 'BUY';
        score = 70;
        confidence = 0.75;
    } else if (value > -0.25) {
        phase = 'CAPITULATION';
        signal = 'STRONG_BUY';
        score = 85;
        confidence = 0.85;
    } else {
        phase = 'EXTREME_CAPITULATION';
        signal = 'EXTREME_BUY';
        score = 95;
        confidence = 0.90;
    }

    return {
        signal,
        phase,
        score,
        confidence,
        value,
        interpretation: `NUPL at ${value.toFixed(3)} indicates ${phase.toLowerCase()} phase`
    };
}

/**
 * Analyze network activity
 * 
 * @param {Object} addressData - Active addresses data
 * @param {Object} txData - Transaction count data
 * @returns {Object} Network activity analysis
 */
function analyzeNetworkActivity(addressData, txData) {
    if (!addressData?.value || !txData?.value) {
        return {
            signal: 'NO_DATA',
            health: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const activeAddresses = addressData.value;
    const ma7 = addressData.ma7 || activeAddresses;
    const txCount = txData.value;

    // Compare current to MA7
    const addressTrend = activeAddresses > ma7 * 1.1 ? 'RISING' : 
                        activeAddresses < ma7 * 0.9 ? 'FALLING' : 'STABLE';

    let health, signal, score, confidence;

    if (addressTrend === 'RISING' && activeAddresses > 800000) {
        health = 'VERY_HEALTHY';
        signal = 'BULLISH';
        score = 70;
        confidence = 0.70;
    } else if (addressTrend === 'RISING') {
        health = 'HEALTHY';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.65;
    } else if (addressTrend === 'FALLING' && activeAddresses < 600000) {
        health = 'WEAK';
        signal = 'BEARISH';
        score = 35;
        confidence = 0.70;
    } else if (addressTrend === 'FALLING') {
        health = 'DECLINING';
        signal = 'SLIGHTLY_BEARISH';
        score = 45;
        confidence = 0.65;
    } else {
        health = 'STABLE';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    return {
        signal,
        health,
        score,
        confidence,
        activeAddresses,
        txCount,
        addressTrend,
        interpretation: `Network activity is ${health.toLowerCase()} with ${addressTrend.toLowerCase()} active addresses`
    };
}

/**
 * Detect SOPR divergence
 * 
 * @param {number} value - Current SOPR value
 * @param {number} change - SOPR change
 * @returns {Object} Divergence info
 */
function detectSOPRDivergence(value, change) {
    // Simplified divergence detection
    if (value < 1 && change > 0) {
        return { type: 'BULLISH', description: 'SOPR turning up from below 1' };
    } else if (value > 1 && change < 0) {
        return { type: 'BEARISH', description: 'SOPR turning down from above 1' };
    }
    return { type: 'NONE', description: 'No divergence detected' };
}

/**
 * Calculate composite on-chain score
 * 
 * @param {Object} signals - All on-chain signals
 * @returns {Object} Composite score and analysis
 */
function calculateCompositeScore(signals) {
    let totalScore = 0;
    let totalWeight = 0;
    const contributors = [];

    // MVRV (weight: 25%)
    if (signals.mvrv.score !== undefined) {
        const weight = 0.25 * signals.mvrv.confidence;
        totalScore += signals.mvrv.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'MVRV', score: signals.mvrv.score, weight });
    }

    // SOPR (weight: 20%)
    if (signals.sopr.score !== undefined) {
        const weight = 0.20 * signals.sopr.confidence;
        totalScore += signals.sopr.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'SOPR', score: signals.sopr.score, weight });
    }

    // Exchange Flows (weight: 25%)
    if (signals.exchangeFlows.score !== undefined) {
        const weight = 0.25 * signals.exchangeFlows.confidence;
        totalScore += signals.exchangeFlows.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Exchange Flows', score: signals.exchangeFlows.score, weight });
    }

    // NVT (weight: 15%)
    if (signals.nvt.score !== undefined) {
        const weight = 0.15 * signals.nvt.confidence;
        totalScore += signals.nvt.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'NVT', score: signals.nvt.score, weight });
    }

    // NUPL (weight: 15%)
    if (signals.nupl.score !== undefined) {
        const weight = 0.15 * signals.nupl.confidence;
        totalScore += signals.nupl.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'NUPL', score: signals.nupl.score, weight });
    }

    const finalScore = totalWeight > 0 ? totalScore / totalWeight : 50;
    const sentiment = finalScore > 65 ? 'BULLISH' : finalScore < 35 ? 'BEARISH' : 'NEUTRAL';

    return {
        score: Math.round(finalScore),
        sentiment,
        confidence: totalWeight,
        contributors
    };
}

export default {
    generateOnChainSignals,
    analyzeMVRV,
    analyzeSOPR,
    analyzeExchangeFlows,
    analyzeNVT,
    analyzeNUPL,
    analyzeNetworkActivity
};