// Bitcoin Smart HODL Buy Signal - Scoring System

import { sigmoid, normalizeToScore } from './utils.js';
import { RISK_THRESHOLDS, FEATURES, RISK_CONFIG, SCORING_CONFIG, FEATURE_WEIGHTS } from './config.js';
import { createRiskManager } from './risk/riskManager.js';
import { calculateATR, getVolatilityRegime, calculateATRArray } from './risk/atr.js';

// Initialize risk manager if dynamic risk is enabled
let riskManager = null;
if (FEATURES.ENABLE_DYNAMIC_RISK) {
    riskManager = createRiskManager(RISK_CONFIG);
}

// Hysteresis state for whipsaw prevention
const signalState = {
    currentSignal: 'hold',     // 'buy', 'sell', 'hold'
    consecutiveCount: 0,       // consecutive evaluations in same direction
    lastSignalTime: null,      // timestamp of last confirmed signal change
    REQUIRED_CONFIRMATIONS: 3, // evaluations needed before signal changes
    BUY_THRESHOLD: 65,         // score above this = potential buy
    SELL_THRESHOLD: 35,        // score below this = potential sell
    SIGNAL_MAX_AGE_MS: 24 * 60 * 60 * 1000  // signals expire after 24h
};

/**
 * Compute momentum score (0-25) based on short-term signals
 */
export function computeMomentumScore(indicators) {
    const cfg = SCORING_CONFIG.momentum;
    let score = 0;
    let weights = 0;

    if (indicators.macdHistogram !== null) {
        const macdScore = sigmoid(indicators.macdHistogram, 0, 0.01) * cfg.macdWeight;
        score += macdScore;
        weights += cfg.macdWeight;
    }

    if (indicators.rsi !== null) {
        const rsiScore = normalizeToScore(indicators.rsi, cfg.rsiCenter, cfg.rsiRange, true) * (cfg.rsiWeight / 100);
        score += rsiScore;
        weights += cfg.rsiWeight;
    }

    if (indicators.mempoolCongestion !== null) {
        score += indicators.mempoolCongestion * (cfg.mempoolWeight / 100);
        weights += cfg.mempoolWeight;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}

/**
 * Compute trend score (0-25) based on medium-term signals
 */
export function computeTrendScore(indicators) {
    const cfg = SCORING_CONFIG.trend;
    let score = 0;
    let weights = 0;

    if (indicators.btcPrice && indicators.sma50) {
        const smaRatio = indicators.btcPrice / indicators.sma50;
        const smaScore = normalizeToScore(smaRatio, cfg.smaCenter, cfg.smaRange, true) * (cfg.smaRatioWeight / 100);
        score += smaScore;
        weights += cfg.smaRatioWeight;
    }

    if (indicators.bollingerPosition !== null) {
        const bbScore = normalizeToScore(indicators.bollingerPosition, cfg.bbCenter, cfg.bbRange, true) * (cfg.bollingerWeight / 100);
        score += bbScore;
        weights += cfg.bollingerWeight;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}

/**
 * Compute sentiment score (0-25) based on market psychology.
 *
 * Combines the existing Fear & Greed + 24h volume signal with the Reddit
 * netScore produced offline by scripts/fetch_sentiment.mjs (loaded via
 * js/sentiment.js). The Reddit contribution is blended with a configurable
 * weight (cfg.redditBlendWeight, default 0.15) and falls back to neutral
 * when sentiment.json is missing — preserving the pre-existing scoring
 * behaviour for users who haven't generated the file.
 */
export function computeSentimentScore(indicators) {
    const cfg = SCORING_CONFIG.sentiment;
    let score = 0;
    let weights = 0;

    if (indicators.fearAndGreed !== null) {
        const fngScore = normalizeToScore(indicators.fearAndGreed, cfg.fngCenter, cfg.fngRange, true) * (cfg.fngWeight / 100);
        score += fngScore;
        weights += cfg.fngWeight;
    }

    if (indicators.volume24h !== null) {
        const volumeNormalized = Math.min(100, (indicators.volume24h / cfg.volumeNormalizer) * 100);
        score += volumeNormalized * (cfg.volumeWeight / 100);
        weights += cfg.volumeWeight;
    }

    const baseSubScore = weights > 0 ? (score / weights) * 25 : 0;

    // Blend in Reddit netScore (-50..+50) when available. Neutral (null)
    // skips the blend so users without sentiment.json see the original score.
    const reddit = indicators.redditSentimentNet;
    const blendWeight = typeof cfg.redditBlendWeight === 'number'
        ? Math.max(0, Math.min(1, cfg.redditBlendWeight))
        : 0;

    if (typeof reddit === 'number' && Number.isFinite(reddit) && blendWeight > 0) {
        // Map -50..+50 → 0..25 (12.5 = neutral).
        const redditSub = ((Math.max(-50, Math.min(50, reddit)) + 50) / 100) * 25;
        return (1 - blendWeight) * baseSubScore + blendWeight * redditSub;
    }

    return baseSubScore;
}

/**
 * Compute on-chain score (0-25) based on blockchain metrics
 */
export function computeOnChainScore(indicators) {
    const cfg = SCORING_CONFIG.onchain;
    let score = 0;
    let weights = 0;

    if (indicators.networkActivity !== null) {
        const activityScore = Math.min(100, (indicators.networkActivity / cfg.activityNormalizer) * 100) * (cfg.activityWeight / 100);
        score += activityScore;
        weights += cfg.activityWeight;
    }

    if (indicators.unconfirmedTx !== null) {
        const unconfirmedScore = normalizeToScore(indicators.unconfirmedTx, 0, cfg.unconfirmedRange, true) * (cfg.unconfirmedWeight / 100);
        score += unconfirmedScore;
        weights += cfg.unconfirmedWeight;
    }

    if (indicators.feeRate !== null) {
        const feeScore = normalizeToScore(indicators.feeRate, 1, cfg.feeRange, true) * (cfg.feeWeight / 100);
        score += feeScore;
        weights += cfg.feeWeight;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}

/**
 * Compute confidence level based on data source availability and agreement
 */
export function computeConfidence(dataStatus, subScores) {
    const sourcesAvailable = Object.values(dataStatus).filter(v => v).length;
    const totalSources = Object.keys(dataStatus).length;
    const availabilityScore = (sourcesAvailable / totalSources) * 60;

    // Agreement score: check if sub-scores align (within 40% variance = good agreement)
    const scores = Object.values(subScores).filter(s => s > 0);

    if (scores.length > 0) {
        const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
        const variance = scores.reduce((sum, score) => sum + Math.pow(score - mean, 2), 0) / scores.length;
        const stdDev = Math.sqrt(variance);
        const agreementScore = normalizeToScore(stdDev, 0, 15, true) * 0.4;
        
        return Math.min(100, Math.round(availabilityScore + agreementScore));
    }

    return Math.round(availabilityScore);
}

/**
 * Main scoring computation with ensemble method
 */
export function computeScore(appState) {
    if (appState.loading || appState.error) return;

    // Compute sub-scores
    const momentum = computeMomentumScore(appState.indicators);
    const trend = computeTrendScore(appState.indicators);
    const sentiment = computeSentimentScore(appState.indicators);
    const onchain = computeOnChainScore(appState.indicators);

    appState.score.momentum = momentum;
    appState.score.trend = trend;
    appState.score.sentiment = sentiment;
    appState.score.onchain = onchain;

    // Regime-adaptive weight adjustment
    let weights = { ...FEATURE_WEIGHTS };

    if (FEATURES.ENABLE_DYNAMIC_RISK && appState.ohlcData && appState.ohlcData.length >= 15) {
        try {
            const atrArray = calculateATRArray(appState.ohlcData, RISK_CONFIG.atrPeriod);
            const currentATR = calculateATR(appState.ohlcData, RISK_CONFIG.atrPeriod);
            const volRegime = getVolatilityRegime(atrArray, currentATR);

            appState.score.volatilityRegime = volRegime.regime;

            if (volRegime.regime === 'HIGH_VOLATILITY' || volRegime.regime === 'EXTREME_VOLATILITY') {
                weights.sentiment *= 1.3;
                weights.technical *= 0.8;
            } else if (volRegime.regime === 'LOW_VOLATILITY') {
                weights.technical *= 1.2;
                weights.sentiment *= 0.8;
            }

            // Renormalize weights to sum to 1.0
            const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
            for (const key of Object.keys(weights)) {
                weights[key] /= totalWeight;
            }
        } catch (e) {
            // Fall back to default weights on error
        }
    }

    // Ensemble: weighted combination using FEATURE_WEIGHTS
    // Each sub-score is 0-25; normalize to 0-1 then apply weights
    const technicalNorm = ((momentum + trend) / 50);
    const onchainNorm = (onchain / 25);
    const sentimentNorm = (sentiment / 25);
    // derivatives and macro default to 0 until those modules are added
    const derivativesNorm = (appState.score.derivatives || 0) / 25;
    const macroNorm = (appState.score.macro || 0) / 25;

    const rawScore = (
        technicalNorm * weights.technical +
        onchainNorm * weights.onchain +
        derivativesNorm * weights.derivatives +
        macroNorm * weights.macro +
        sentimentNorm * weights.sentiment
    ) * 100;

    appState.score.raw = rawScore;

    // Risk tolerance thresholds
    const config = RISK_THRESHOLDS[appState.aggressiveness];

    // Apply risk-adjusted scoring
    let finalScore = rawScore * config.multiplier;

    // Threshold penalty: reduce score if below minimum threshold
    if (rawScore < config.min) {
        finalScore *= (rawScore / config.min);
    }

    // Check if trading is halted by risk manager (drawdown exceeded)
    if (riskManager && riskManager.tradingHalted) {
        appState.score.final = 0;
        appState.score.haltReason = 'Trading halted: maximum drawdown exceeded';
        appState.score.confidence = 0;
    } else {
        appState.score.final = Math.min(100, Math.round(finalScore));
        appState.score.confidence = computeConfidence(appState.dataStatus, {
            momentum, trend, sentiment, onchain
        });
        appState.score.haltReason = null;
    }

    // Whipsaw prevention: require consecutive confirmations before signal changes
    const candidateSignal = appState.score.final >= signalState.BUY_THRESHOLD ? 'buy'
        : appState.score.final <= signalState.SELL_THRESHOLD ? 'sell' : 'hold';

    if (candidateSignal === signalState.currentSignal) {
        signalState.consecutiveCount++;
    } else if (candidateSignal !== 'hold') {
        signalState.consecutiveCount++;
        if (signalState.consecutiveCount >= signalState.REQUIRED_CONFIRMATIONS) {
            signalState.currentSignal = candidateSignal;
            signalState.consecutiveCount = 0;
            signalState.lastSignalTime = Date.now();
        }
    } else {
        signalState.consecutiveCount = 0;
    }

    // Expire stale signals
    if (signalState.lastSignalTime &&
        Date.now() - signalState.lastSignalTime > signalState.SIGNAL_MAX_AGE_MS) {
        signalState.currentSignal = 'hold';
        signalState.lastSignalTime = null;
    }

    appState.score.signal = signalState.currentSignal;
    appState.score.signalAge = signalState.lastSignalTime
        ? Date.now() - signalState.lastSignalTime : null;

    // Add dynamic risk parameters if enabled
    if (FEATURES.ENABLE_DYNAMIC_RISK && appState.ohlcData) {
        appState.score.riskParams = calculateDynamicRiskParams(appState);
    }

    // Log the calculation
    appState.log.unshift({
        timestamp: new Date().toISOString(),
        score: appState.score.final,
        aggressiveness: appState.aggressiveness,
        confidence: appState.score.confidence
    });
    
    if (appState.log.length > 10) {
        appState.log.pop();
    }
}

/**
 * Calculate dynamic risk parameters using ATR
 *
 * @param {Object} appState - Application state
 * @returns {Object} Risk parameters
 */
export function calculateDynamicRiskParams(appState) {
    if (!appState.ohlcData || appState.ohlcData.length < 15) {
        return {
            atr: null,
            stopLoss: null,
            takeProfit: null,
            volatilityRegime: 'UNKNOWN',
            positionSizeMultiplier: 1.0
        };
    }

    try {
        const currentPrice = appState.indicators.btcPrice;
        const atr = calculateATR(appState.ohlcData, RISK_CONFIG.atrPeriod);
        
        if (!atr) {
            return {
                atr: null,
                stopLoss: null,
                takeProfit: null,
                volatilityRegime: 'UNKNOWN',
                positionSizeMultiplier: 1.0
            };
        }

        // Calculate ATR-based stop loss and take profit
        const stopLoss = currentPrice - (atr * RISK_CONFIG.atrMultiplier);
        const takeProfit = currentPrice + (atr * RISK_CONFIG.atrMultiplier * 1.5);

        // Get volatility regime
        const atrArray = calculateATRArray(appState.ohlcData, RISK_CONFIG.atrPeriod);
        const volRegime = getVolatilityRegime(atrArray, atr);

        // Calculate position size if risk manager available
        let positionSize = null;
        let riskReward = null;
        
        if (riskManager) {
            const assessment = riskManager.calculatePositionSize({
                currentPrice: currentPrice,
                ohlcData: appState.ohlcData,
                signalStrength: appState.score.final / 100,
                accountSize: 10000 // Default, should come from user settings
            });

            if (assessment.allowed) {
                positionSize = assessment.size;
                riskReward = assessment.riskReward;
            }
        }

        return {
            atr: atr,
            atrPercent: (atr / currentPrice) * 100,
            stopLoss: stopLoss,
            takeProfit: takeProfit,
            riskReward: riskReward,
            volatilityRegime: volRegime.regime,
            volatilityDescription: volRegime.description,
            positionSizeMultiplier: volRegime.multiplier,
            recommendedPositionSize: positionSize,
            currentPrice: currentPrice
        };
    } catch (error) {
        console.error('Error calculating dynamic risk params:', error);
        return {
            atr: null,
            stopLoss: null,
            takeProfit: null,
            volatilityRegime: 'ERROR',
            positionSizeMultiplier: 1.0
        };
    }
}

/**
 * Get risk manager instance for external use
 *
 * @returns {Object|null} Risk manager instance
 */
export function getRiskManager() {
    return riskManager;
}

/**
 * Update risk manager equity for drawdown tracking
 *
 * @param {number} currentEquity - Current equity value
 */
export function updateRiskManagerEquity(currentEquity) {
    if (riskManager && FEATURES.ENABLE_DYNAMIC_RISK) {
        const status = riskManager.checkDrawdown(currentEquity);
        return status;
    }
    return null;
}