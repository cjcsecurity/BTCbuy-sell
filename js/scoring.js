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

/**
 * The risk manager copies its config at construction, so settings-panel
 * changes to RISK_CONFIG never reached it. Re-sync before each use.
 */
function syncRiskManagerConfig() {
    if (!riskManager) return;
    for (const key of Object.keys(riskManager.config)) {
        if (RISK_CONFIG[key] !== undefined) {
            riskManager.config[key] = RISK_CONFIG[key];
        }
    }
}

export const SIGNAL_RULES = {
    REQUIRED_CONFIRMATIONS: 3, // consecutive fresh readings needed before the signal flips
    BUY_THRESHOLD: 65,         // score at/above this = buy candidate
    SELL_THRESHOLD: 35,        // score at/below this = sell candidate
    SIGNAL_MAX_AGE_MS: 24 * 60 * 60 * 1000  // a signal not re-confirmed for 24h decays to hold
};

/**
 * One symmetric verdict scale shared by the gauge, chart markers and history.
 * Its outer bands match the confirmation thresholds above, so the label and
 * the confirmed signal can never disagree about what counts as Buy or Sell.
 * Exported for tests.
 */
export function verdictFor(score) {
    if (!Number.isFinite(score)) return { label: 'No signal', tone: 'none' };
    const { BUY_THRESHOLD: buy, SELL_THRESHOLD: sell } = SIGNAL_RULES;
    const mid = (buy + sell) / 2;
    const lean = (buy - sell) / 6;
    if (score >= buy) return { label: 'Buy', tone: 'buy' };
    if (score <= sell) return { label: 'Sell', tone: 'sell' };
    if (score >= mid + lean) return { label: 'Lean Buy', tone: 'lean-buy' };
    if (score <= mid - lean) return { label: 'Lean Sell', tone: 'lean-sell' };
    return { label: 'Hold', tone: 'hold' };
}

// Hysteresis state for whipsaw prevention
let signalState = {
    currentSignal: 'hold',     // 'buy', 'sell', 'hold'
    pendingSignal: null,       // candidate waiting for confirmations
    pendingCount: 0,           // consecutive readings of pendingSignal
    lastSignalTime: null,      // when currentSignal last changed
    lastConfirmedTime: null    // when a reading last agreed with currentSignal
};

/**
 * Pure hysteresis step. A new buy/sell signal needs REQUIRED_CONFIRMATIONS
 * consecutive readings of the same candidate; anything else resets the count.
 * (The old version kept counting while the signal was unchanged, so a single
 * reading could flip it after a few quiet refreshes.)
 */
export function nextSignalState(state, score, now = Date.now()) {
    const s = { ...state };
    const candidate = score >= SIGNAL_RULES.BUY_THRESHOLD ? 'buy'
        : score <= SIGNAL_RULES.SELL_THRESHOLD ? 'sell' : 'hold';

    if (candidate === s.currentSignal) {
        s.pendingSignal = null;
        s.pendingCount = 0;
        s.lastConfirmedTime = now;
    } else if (candidate === 'hold') {
        s.pendingSignal = null;
        s.pendingCount = 0;
    } else if (candidate === s.pendingSignal) {
        s.pendingCount++;
    } else {
        s.pendingSignal = candidate;
        s.pendingCount = 1;
    }

    if (s.pendingSignal && s.pendingCount >= SIGNAL_RULES.REQUIRED_CONFIRMATIONS) {
        s.currentSignal = s.pendingSignal;
        s.pendingSignal = null;
        s.pendingCount = 0;
        s.lastSignalTime = now;
        s.lastConfirmedTime = now;
    }

    // Decay a signal that has not been re-confirmed recently
    if (s.currentSignal !== 'hold' && s.lastConfirmedTime &&
        now - s.lastConfirmedTime > SIGNAL_RULES.SIGNAL_MAX_AGE_MS) {
        s.currentSignal = 'hold';
        s.lastSignalTime = now;
    }

    return s;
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

    return weights > 0 ? (score / weights) * 25 : null;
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

    return weights > 0 ? (score / weights) * 25 : null;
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

    // null = no input arrived; the ensemble leaves the factor out instead of
    // treating a dead source as maximally bearish.
    const baseSubScore = weights > 0 ? (score / weights) * 25 : null;

    // Blend in Reddit netScore (-50..+50) when available. Neutral (null)
    // skips the blend so users without sentiment.json see the original score.
    const reddit = indicators.redditSentimentNet;
    const blendWeight = typeof cfg.redditBlendWeight === 'number'
        ? Math.max(0, Math.min(1, cfg.redditBlendWeight))
        : 0;

    if (typeof reddit === 'number' && Number.isFinite(reddit) && blendWeight > 0) {
        // Map -50..+50 → 0..25 (12.5 = neutral).
        const redditSub = ((Math.max(-50, Math.min(50, reddit)) + 50) / 100) * 25;
        if (baseSubScore === null) return redditSub;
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

    return weights > 0 ? (score / weights) * 25 : null;
}

/**
 * Compute confidence level based on data source availability and agreement
 */
export function computeConfidence(dataStatus, subScores) {
    const sourcesAvailable = Object.values(dataStatus).filter(v => v).length;
    const totalSources = Object.keys(dataStatus).length;
    const availabilityScore = (sourcesAvailable / totalSources) * 60;

    // Agreement score: check if sub-scores align (within 40% variance = good agreement)
    const scores = Object.values(subScores).filter(Number.isFinite);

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
 * Weighted average (0-100) of the factor groups that actually have data.
 * Each sub-score is 0-25. Derivatives and macro have no data source yet;
 * their 35% weight used to multiply a permanent 0, which capped the score at
 * 65 and made Strong Buy and the 65-point buy threshold unreachable. A group
 * whose sources all failed (null) is left out the same way.
 */
export function ensembleScore(subScores, weights) {
    const ok = Number.isFinite;
    const technicalParts = [subScores.momentum, subScores.trend].filter(ok);
    const groups = {
        technical: technicalParts.length
            ? technicalParts.reduce((a, b) => a + b, 0) / (technicalParts.length * 25) : null,
        onchain: ok(subScores.onchain) ? subScores.onchain / 25 : null,
        sentiment: ok(subScores.sentiment) ? subScores.sentiment / 25 : null,
        derivatives: ok(subScores.derivatives) ? subScores.derivatives / 25 : null,
        macro: ok(subScores.macro) ? subScores.macro / 25 : null
    };

    let weighted = 0;
    let weightSum = 0;
    for (const [key, value] of Object.entries(groups)) {
        const w = weights[key];
        if (value === null || !(w > 0)) continue;
        weighted += value * w;
        weightSum += w;
    }
    return weightSum > 0 ? (weighted / weightSum) * 100 : 0;
}

/**
 * Main scoring computation with ensemble method.
 *
 * @param {Object} appState
 * @param {Object} [options]
 * @param {boolean} [options.record=false] - true only for a fresh data fetch:
 *   advances the whipsaw filter and appends to the history log. Re-scoring
 *   after a risk-mode or settings change must not count as a new reading
 *   (it used to flood the log and could flip the signal by clicking).
 */
export function computeScore(appState, { record = false } = {}) {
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

    const rawScore = ensembleScore({
        momentum, trend, sentiment, onchain,
        derivatives: appState.score.derivatives,
        macro: appState.score.macro
    }, weights);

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

    // Whipsaw prevention: only fresh readings count as confirmations
    if (record) {
        signalState = nextSignalState(signalState, appState.score.final);
    }

    appState.score.signal = signalState.currentSignal;
    appState.score.pendingSignal = signalState.pendingSignal;
    appState.score.pendingCount = signalState.pendingCount;
    appState.score.signalAge = signalState.lastSignalTime
        ? Date.now() - signalState.lastSignalTime : null;

    // Add dynamic risk parameters if enabled
    if (FEATURES.ENABLE_DYNAMIC_RISK && appState.ohlcData) {
        appState.score.riskParams = calculateDynamicRiskParams(appState);
    }

    if (!record) return;

    // Log the calculation
    appState.log.unshift({
        timestamp: new Date().toISOString(),
        score: appState.score.final,
        aggressiveness: appState.aggressiveness,
        confidence: appState.score.confidence,
        price: appState.indicators.btcPrice
    });

    if (appState.log.length > 10) {
        appState.log.length = 10;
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
        syncRiskManagerConfig();
        const currentPrice = appState.indicators.btcPrice;
        const atr = calculateATR(appState.ohlcData, RISK_CONFIG.atrPeriod);

        if (!atr || !currentPrice) {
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