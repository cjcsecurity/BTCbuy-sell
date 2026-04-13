// Bitcoin Smart HODL Buy Signal - Scoring System

import { sigmoid, normalizeToScore } from './utils.js';
import { RISK_THRESHOLDS, FEATURES, RISK_CONFIG, SCORING_CONFIG } from './config.js';
import { createRiskManager } from './risk/riskManager.js';
import { calculateATR, getVolatilityRegime, calculateATRArray } from './risk/atr.js';

// Initialize risk manager if dynamic risk is enabled
let riskManager = null;
if (FEATURES.ENABLE_DYNAMIC_RISK) {
    riskManager = createRiskManager(RISK_CONFIG);
}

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

    if (indicators.rsi !== null) {
        const rsiScore = normalizeToScore(indicators.rsi, 40, 20, true) * (cfg.rsiWeight / 100);
        score += rsiScore;
        weights += cfg.rsiWeight;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}

/**
 * Compute sentiment score (0-25) based on market psychology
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

    return weights > 0 ? (score / weights) * 25 : 0;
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

    // Ensemble: weighted combination of sub-scores
    const rawScore = momentum + trend + sentiment + onchain;
    appState.score.raw = rawScore;

    // Risk tolerance thresholds
    const config = RISK_THRESHOLDS[appState.aggressiveness];
    
    // Apply risk-adjusted scoring
    let finalScore = rawScore * config.multiplier;
    
    // Threshold penalty: reduce score if below minimum threshold
    if (rawScore < config.min) {
        finalScore *= (rawScore / config.min);
    }

    appState.score.final = Math.min(100, Math.round(finalScore));
    appState.score.confidence = computeConfidence(appState.dataStatus, {
        momentum,
        trend,
        sentiment,
        onchain
    });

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