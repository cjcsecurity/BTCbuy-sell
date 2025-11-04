/**
 * Macro Features Module
 * 
 * Transforms macroeconomic data into trading signals:
 * - BTC/S&P500 correlation tracking
 * - Dollar strength impact
 * - Interest rate regime classification
 * - Risk-on/risk-off environment
 * 
 * @module features/macroFeatures
 */

import macroAPI from '../data/macro/macroAPI.js';

/**
 * Generate macro trading signals
 * 
 * @param {Object} macroData - Raw macro data
 * @returns {Object} Macro signals and score
 */
export async function generateMacroSignals(macroData = null) {
    // Fetch data if not provided
    if (!macroData) {
        macroData = await macroAPI.fetchAllIndicators();
    }

    const signals = {
        dollar: analyzeDollarStrength(macroData.dxy),
        yields: analyzeYields(macroData.treasury),
        inflation: analyzeInflation(macroData.cpi),
        rates: analyzeRates(macroData.fedFunds),
        correlation: analyzeCorrelation(macroData.btcSP500Correlation),
        environment: null,
        composite: null
    };

    // Determine macro environment
    signals.environment = determineMacroEnvironment(signals);

    // Calculate composite score
    signals.composite = calculateCompositeScore(signals);

    return signals;
}

/**
 * Analyze dollar strength impact on BTC
 * 
 * @param {Object} dxyData - DXY data
 * @returns {Object} Dollar analysis
 */
function analyzeDollarStrength(dxyData) {
    if (!dxyData || dxyData.current === undefined) {
        return {
            signal: 'NO_DATA',
            strength: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { current, average30d, change24h } = dxyData;
    let strength, signal, score, confidence;

    const deviation = ((current - average30d) / average30d) * 100;

    if (deviation > 3) {
        strength = 'VERY_STRONG';
        signal = 'BEARISH_FOR_BTC';
        score = 25;
        confidence = 0.80;
    } else if (deviation > 1.5) {
        strength = 'STRONG';
        signal = 'SLIGHTLY_BEARISH';
        score = 40;
        confidence = 0.70;
    } else if (deviation < -3) {
        strength = 'VERY_WEAK';
        signal = 'BULLISH_FOR_BTC';
        score = 75;
        confidence = 0.80;
    } else if (deviation < -1.5) {
        strength = 'WEAK';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence: 0.70;
    } else {
        strength = 'NEUTRAL';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    return {
        signal,
        strength,
        score,
        confidence,
        currentDXY: current,
        deviation,
        interpretation: `Dollar ${strength.toLowerCase()} - ${deviation > 0 ? '+' : ''}${deviation.toFixed(2)}% vs 30d avg`
    };
}

/**
 * Analyze treasury yields
 * 
 * @param {Object} yieldData - Treasury yield data
 * @returns {Object} Yield analysis
 */
function analyzeYields(yieldData) {
    if (!yieldData || yieldData.current === undefined) {
        return {
            signal: 'NO_DATA',
            level: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { current, change } = yieldData;
    let level, signal, score, confidence;

    if (current > 5.0) {
        level = 'VERY_HIGH';
        signal = 'BEARISH_FOR_BTC';
        score = 30;
        confidence = 0.75;
    } else if (current > 4.5) {
        level = 'HIGH';
        signal = 'SLIGHTLY_BEARISH';
        score = 40;
        confidence = 0.70;
    } else if (current < 3.0) {
        level = 'LOW';
        signal = 'BULLISH_FOR_BTC';
        score = 65;
        confidence = 0.70;
    } else if (current < 3.5) {
        level = 'MODERATE_LOW';
        signal = 'SLIGHTLY_BULLISH';
        score = 55;
        confidence = 0.65;
    } else {
        level = 'MODERATE';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    // Adjust for trend
    if (change > 0.2) score -= 5; // Rising yields = bearish
    else if (change < -0.2) score += 5; // Falling yields = bullish

    return {
        signal,
        level,
        score: Math.max(0, Math.min(100, score)),
        confidence,
        currentYield: current,
        change,
        interpretation: `10Y at ${current.toFixed(2)}% (${level.toLowerCase().replace(/_/g, ' ')})`
    };
}

/**
 * Analyze inflation impact
 * 
 * @param {Object} cpiData - CPI data
 * @returns {Object} Inflation analysis
 */
function analyzeInflation(cpiData) {
    if (!cpiData || cpiData.yoyInflation === undefined) {
        return {
            signal: 'NO_DATA',
            regime: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { yoyInflation } = cpiData;
    let regime, signal, score, confidence;

    if (yoyInflation > 7) {
        regime = 'HIGH_INFLATION';
        signal = 'BULLISH_FOR_BTC'; // BTC as inflation hedge
        score = 70;
        confidence = 0.75;
    } else if (yoyInflation > 5) {
        regime = 'ELEVATED_INFLATION';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.70;
    } else if (yoyInflation < 2) {
        regime = 'LOW_INFLATION';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    } else if (yoyInflation < 1) {
        regime = 'DEFLATION_RISK';
        signal = 'SLIGHTLY_BEARISH';
        score = 45;
        confidence = 0.65;
    } else {
        regime = 'MODERATE_INFLATION';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    return {
        signal,
        regime,
        score,
        confidence,
        inflation: yoyInflation,
        interpretation: `CPI at ${yoyInflation.toFixed(1)}% YoY (${regime.toLowerCase().replace(/_/g, ' ')})`
    };
}

/**
 * Analyze interest rates
 * 
 * @param {Object} rateData - Fed funds rate data
 * @returns {Object} Rate analysis
 */
function analyzeRates(rateData) {
    if (!rateData || rateData.current === undefined) {
        return {
            signal: 'NO_DATA',
            stance: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { current, change } = rateData;
    let stance, signal, score, confidence;

    // Determine stance based on rate and direction
    if (current > 5 && change > 0) {
        stance = 'VERY_HAWKISH';
        signal = 'BEARISH_FOR_BTC';
        score = 25;
        confidence = 0.80;
    } else if (current > 4.5 && change >= 0) {
        stance = 'HAWKISH';
        signal = 'SLIGHTLY_BEARISH';
        score = 35;
        confidence = 0.75;
    } else if (current < 2 && change < 0) {
        stance = 'VERY_DOVISH';
        signal = 'BULLISH_FOR_BTC';
        score = 75;
        confidence = 0.80;
    } else if (current < 3 && change <= 0) {
        stance = 'DOVISH';
        signal = 'SLIGHTLY_BULLISH';
        score = 65;
        confidence = 0.75;
    } else if (change > 0) {
        stance = 'TIGHTENING';
        signal = 'SLIGHTLY_BEARISH';
        score = 40;
        confidence = 0.70;
    } else if (change < 0) {
        stance = 'EASING';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.70;
    } else {
        stance = 'NEUTRAL';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    return {
        signal,
        stance,
        score,
        confidence,
        currentRate: current,
        change,
        interpretation: `Fed funds at ${current.toFixed(2)}% (${stance.toLowerCase().replace(/_/g, ' ')})`
    };
}

/**
 * Analyze BTC/S&P500 correlation
 * 
 * @param {Object} corrData - Correlation data
 * @returns {Object} Correlation analysis
 */
function analyzeCorrelation(corrData) {
    if (!corrData || corrData.correlation === undefined) {
        return {
            signal: 'NO_DATA',
            relationship: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { correlation } = corrData;
    let relationship, signal, score, confidence;

    if (correlation > 0.8) {
        relationship = 'VERY_HIGH_POSITIVE';
        signal = 'RISK_ON_TIED';
        score = 55; // Slightly bullish if stocks doing well
        confidence = 0.70;
    } else if (correlation > 0.6) {
        relationship = 'HIGH_POSITIVE';
        signal = 'STOCKS_LINKED';
        score = 52;
        confidence = 0.65;
    } else if (correlation < -0.3) {
        relationship = 'NEGATIVE';
        signal = 'INDEPENDENT';
        score = 48;
        confidence = 0.70;
    } else if (correlation < 0.2) {
        relationship = 'LOW';
        signal = 'UNCORRELATED';
        score = 50;
        confidence = 0.60;
    } else {
        relationship = 'MODERATE';
        signal = 'SOME_LINKAGE';
        score = 50;
        confidence = 0.65;
    }

    return {
        signal,
        relationship,
        score,
        confidence,
        correlation,
        interpretation: `BTC/SPX correlation at ${correlation.toFixed(2)} (${relationship.toLowerCase().replace(/_/g, ' ')})`
    };
}

/**
 * Determine overall macro environment
 * 
 * @param {Object} signals - All macro signals
 * @returns {Object} Environment assessment
 */
function determineMacroEnvironment(signals) {
    let riskOnFactors = 0;
    let riskOffFactors = 0;

    // Count risk-on factors
    if (signals.dollar?.signal?.includes('BULLISH')) riskOnFactors++;
    if (signals.yields?.signal?.includes('BULLISH')) riskOnFactors++;
    if (signals.inflation?.signal?.includes('BULLISH')) riskOnFactors++;
    if (signals.rates?.signal?.includes('BULLISH')) riskOnFactors++;

    // Count risk-off factors
    if (signals.dollar?.signal?.includes('BEARISH')) riskOffFactors++;
    if (signals.yields?.signal?.includes('BEARISH')) riskOffFactors++;
    if (signals.inflation?.signal?.includes('BEARISH')) riskOffFactors++;
    if (signals.rates?.signal?.includes('BEARISH')) riskOffFactors++;

    let environment, score;

    if (riskOnFactors >= 3) {
        environment = 'RISK_ON';
        score = 65;
    } else if (riskOffFactors >= 3) {
        environment = 'RISK_OFF';
        score = 35;
    } else if (riskOnFactors > riskOffFactors) {
        environment = 'MODERATELY_RISK_ON';
        score = 55;
    } else if (riskOffFactors > riskOnFactors) {
        environment = 'MODERATELY_RISK_OFF';
        score = 45;
    } else {
        environment = 'NEUTRAL';
        score = 50;
    }

    return {
        environment,
        score,
        riskOnFactors,
        riskOffFactors,
        interpretation: `Macro environment is ${environment.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Calculate composite macro score
 * 
 * @param {Object} signals - All macro signals
 * @returns {Object} Composite score
 */
function calculateCompositeScore(signals) {
    let totalScore = 0;
    let totalWeight = 0;
    const contributors = [];

    // Dollar (25% weight)
    if (signals.dollar?.score !== undefined) {
        const weight = 0.25 * signals.dollar.confidence;
        totalScore += signals.dollar.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Dollar', score: signals.dollar.score, weight });
    }

    // Yields (20% weight)
    if (signals.yields?.score !== undefined) {
        const weight = 0.20 * signals.yields.confidence;
        totalScore += signals.yields.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Yields', score: signals.yields.score, weight });
    }

    // Inflation (20% weight)
    if (signals.inflation?.score !== undefined) {
        const weight = 0.20 * signals.inflation.confidence;
        totalScore += signals.inflation.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Inflation', score: signals.inflation.score, weight });
    }

    // Rates (20% weight)
    if (signals.rates?.score !== undefined) {
        const weight = 0.20 * signals.rates.confidence;
        totalScore += signals.rates.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Rates', score: signals.rates.score, weight });
    }

    // Correlation (15% weight)
    if (signals.correlation?.score !== undefined) {
        const weight = 0.15 * signals.correlation.confidence;
        totalScore += signals.correlation.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Correlation', score: signals.correlation.score, weight });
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
    generateMacroSignals,
    analyzeDollarStrength,
    analyzeYields,
    analyzeInflation,
    analyzeRates,
    analyzeCorrelation,
    determineMacroEnvironment
};