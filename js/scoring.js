// Bitcoin Smart HODL Buy Signal - Scoring System

import { sigmoid, normalizeToScore } from './utils.js';
import { RISK_THRESHOLDS, FEATURES, RISK_CONFIG } from './config.js';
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
    let score = 0;
    let weights = 0;

    // MACD Histogram (bullish if positive)
    if (indicators.macdHistogram !== null) {
        const macdScore = sigmoid(indicators.macdHistogram, 0, 0.01) * 10;
        score += macdScore;
        weights += 10;
    }

    // RSI oversold bonus (short-term reversal signal)
    if (indicators.rsi !== null) {
        const rsiScore = normalizeToScore(indicators.rsi, 30, 20, true) * 0.08;
        score += rsiScore;
        weights += 8;
    }

    // Mempool congestion (low = bullish for accumulation)
    if (indicators.mempoolCongestion !== null) {
        score += indicators.mempoolCongestion * 0.07;
        weights += 7;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}

/**
 * Compute trend score (0-25) based on medium-term signals
 */
export function computeTrendScore(indicators) {
    let score = 0;
    let weights = 0;

    // Price vs SMA50 (below = accumulation opportunity)
    if (indicators.btcPrice && indicators.sma50) {
        const smaRatio = indicators.btcPrice / indicators.sma50;
        const smaScore = normalizeToScore(smaRatio, 0.95, 0.1, true) * 0.10;
        score += smaScore;
        weights += 10;
    }

    // Bollinger Band position (lower = better buy)
    if (indicators.bollingerPosition !== null) {
        const bbScore = normalizeToScore(indicators.bollingerPosition, 20, 30, true) * 0.10;
        score += bbScore;
        weights += 10;
    }

    // RSI trend
    if (indicators.rsi !== null) {
        const rsiScore = normalizeToScore(indicators.rsi, 40, 20, true) * 0.05;
        score += rsiScore;
        weights += 5;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}

/**
 * Compute sentiment score (0-25) based on market psychology
 */
export function computeSentimentScore(indicators) {
    let score = 0;
    let weights = 0;

    // Fear & Greed (extreme fear = buy opportunity)
    if (indicators.fearAndGreed !== null) {
        const fngScore = normalizeToScore(indicators.fearAndGreed, 25, 30, true) * 0.20;
        score += fngScore;
        weights += 20;
    }

    // Volume spike detection (unusual volume can indicate opportunity)
    if (indicators.volume24h !== null) {
        const volumeNormalized = Math.min(100, (indicators.volume24h / 30000000000) * 100);
        score += volumeNormalized * 0.05;
        weights += 5;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}

/**
 * Compute on-chain score (0-25) based on blockchain metrics
 */
export function computeOnChainScore(indicators) {
    let score = 0;
    let weights = 0;

    // Network activity (healthy network = bullish)
    if (indicators.networkActivity !== null) {
        const activityScore = Math.min(100, (indicators.networkActivity / 400000) * 100) * 0.10;
        score += activityScore;
        weights += 10;
    }

    // Unconfirmed transactions (lower = less congestion = better)
    if (indicators.unconfirmedTx !== null) {
        const unconfirmedScore = normalizeToScore(indicators.unconfirmedTx, 0, 50000, true) * 0.08;
        score += unconfirmedScore;
        weights += 8;
    }

    // Fee rate (lower = better for accumulation)
    if (indicators.feeRate !== null) {
        const feeScore = normalizeToScore(indicators.feeRate, 1, 50, true) * 0.07;
        score += feeScore;
        weights += 7;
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