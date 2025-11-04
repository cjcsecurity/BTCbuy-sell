/**
 * Sentiment Features Module
 * 
 * Transforms sentiment data into trading signals:
 * - Social volume momentum
 * - News sentiment score
 * - Fear & Greed extremes
 * - Contrarian signals
 * 
 * @module features/sentimentFeatures
 */

import sentimentAPI from '../data/sentiment/sentimentAPI.js';

/**
 * Generate sentiment trading signals
 * 
 * @param {Object} sentimentData - Raw sentiment data
 * @returns {Object} Sentiment signals and score
 */
export async function generateSentimentSignals(sentimentData = null) {
    // Fetch data if not provided
    if (!sentimentData) {
        sentimentData = await sentimentAPI.fetchAllMetrics();
    }

    const signals = {
        social: analyzeSocialMetrics(sentimentData.social),
        fearGreed: analyzeFearGreed(sentimentData.fearGreed),
        news: analyzeNews(sentimentData.news),
        contrarian: null,
        composite: null
    };

    // Generate contrarian signals
    signals.contrarian = generateContrarianSignals(signals);

    // Calculate composite score
    signals.composite = calculateCompositeScore(signals);

    return signals;
}

/**
 * Analyze social media metrics
 * 
 * @param {Object} socialData - Social metrics data
 * @returns {Object} Social analysis
 */
function analyzeSocialMetrics(socialData) {
    if (!socialData || socialData.socialScore === undefined) {
        return {
            signal: 'NO_DATA',
            momentum: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { socialScore, socialVolume24h, galaxyScore, altRank, sentiment } = socialData;
    let momentum, signal, score, confidence;

    // Analyze social volume momentum
    if (socialVolume24h > 30) {
        momentum = 'SURGING';
        signal = 'STRONG_BUZZ';
        score = 70;
        confidence = 0.75;
    } else if (socialVolume24h > 15) {
        momentum = 'RISING';
        signal = 'INCREASING_INTEREST';
        score = 60;
        confidence = 0.70;
    } else if (socialVolume24h < -30) {
        momentum = 'COLLAPSING';
        signal = 'FADING_INTEREST';
        score = 35;
        confidence = 0.75;
    } else if (socialVolume24h < -15) {
        momentum = 'DECLINING';
        signal = 'DECREASING_INTEREST';
        score = 40;
        confidence = 0.70;
    } else {
        momentum = 'STABLE';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    // Adjust for galaxy score and sentiment
    if (galaxyScore > 75 && sentiment > 3.5) {
        score += 10;
    } else if (galaxyScore < 40 && sentiment < 2.5) {
        score -= 10;
    }

    // AltRank adjustment (lower rank = more bullish)
    if (altRank === 1) score += 5;

    score = Math.max(0, Math.min(100, score));

    return {
        signal,
        momentum,
        score,
        confidence,
        socialScore,
        galaxyScore,
        volumeChange: socialVolume24h,
        interpretation: `Social volume ${momentum.toLowerCase()} (${socialVolume24h > 0 ? '+' : ''}${socialVolume24h.toFixed(1)}%)`
    };
}

/**
 * Analyze Fear & Greed Index
 * 
 * @param {Object} fgData - Fear & Greed data
 * @returns {Object} F&G analysis
 */
function analyzeFearGreed(fgData) {
    if (!fgData || fgData.current === undefined) {
        return {
            signal: 'NO_DATA',
            state: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { current, average7d, average30d, trend, extremeFearDays, extremeGreedDays } = fgData;
    let state, signal, score, confidence, contrarian;

    // Contrarian interpretation
    if (current < 10) {
        state = 'EXTREME_FEAR';
        signal = 'STRONG_BUY_OPPORTUNITY';
        score = 90;
        confidence = 0.90;
        contrarian = true;
    } else if (current < 20) {
        state = 'FEAR';
        signal = 'BUY_OPPORTUNITY';
        score = 75;
        confidence = 0.80;
        contrarian = true;
    } else if (current < 40) {
        state = 'MILD_FEAR';
        signal = 'ACCUMULATION_ZONE';
        score = 65;
        confidence = 0.70;
        contrarian = false;
    } else if (current > 90) {
        state = 'EXTREME_GREED';
        signal = 'STRONG_SELL_WARNING';
        score = 10;
        confidence = 0.90;
        contrarian = true;
    } else if (current > 80) {
        state = 'GREED';
        signal = 'TAKE_PROFIT_ZONE';
        score = 25;
        confidence = 0.80;
        contrarian = true;
    } else if (current > 60) {
        state = 'MILD_GREED';
        signal = 'CAUTION';
        score = 40;
        confidence = 0.70;
        contrarian = false;
    } else {
        state = 'NEUTRAL';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
        contrarian = false;
    }

    // Trend adjustment
    if (trend === 'INCREASING' && current > 60) score -= 5;
    else if (trend === 'DECREASING' && current < 40) score += 5;

    // Extreme days context
    if (extremeFearDays > 7) score += 10; // Prolonged fear = contrarian bullish
    else if (extremeGreedDays > 7) score -= 10; // Prolonged greed = contrarian bearish

    score = Math.max(0, Math.min(100, score));

    return {
        signal,
        state,
        score,
        confidence,
        contrarian,
        current,
        trend,
        interpretation: `F&G at ${current} (${state.toLowerCase().replace(/_/g, ' ')}) - ${signal.toLowerCase().replace(/_/g, ' ')}`
    };
}

/**
 * Analyze news sentiment
 * 
 * @param {Object} newsData - News sentiment data
 * @returns {Object} News analysis
 */
function analyzeNews(newsData) {
    if (!newsData || newsData.score === undefined) {
        return {
            signal: 'NO_DATA',
            sentiment: 'UNKNOWN',
            score: 50,
            confidence: 0
        };
    }

    const { score: newsScore, positive, negative, neutral } = newsData;
    let sentiment, signal, score, confidence;

    if (newsScore > 70) {
        sentiment = 'VERY_POSITIVE';
        signal = 'BULLISH_NEWS';
        score = 65;
        confidence = 0.70;
    } else if (newsScore > 55) {
        sentiment = 'POSITIVE';
        signal = 'SLIGHTLY_BULLISH';
        score = 60;
        confidence = 0.65;
    } else if (newsScore < 30) {
        sentiment = 'VERY_NEGATIVE';
        signal = 'BEARISH_NEWS';
        score = 35;
        confidence = 0.70;
    } else if (newsScore < 45) {
        sentiment = 'NEGATIVE';
        signal = 'SLIGHTLY_BEARISH';
        score = 40;
        confidence = 0.65;
    } else {
        sentiment = 'NEUTRAL';
        signal = 'NEUTRAL';
        score = 50;
        confidence = 0.60;
    }

    // Calculate sentiment balance
    const total = positive + negative + neutral;
    const netSentiment = total > 0 ? ((positive - negative) / total) * 100 : 0;

    return {
        signal,
        sentiment,
        score,
        confidence,
        newsScore,
        netSentiment,
        distribution: { positive, negative, neutral },
        interpretation: `News sentiment ${sentiment.toLowerCase()} (${positive}+ ${negative}- ${neutral}=)`
    };
}

/**
 * Generate contrarian signals
 * 
 * @param {Object} signals - All sentiment signals
 * @returns {Object} Contrarian analysis
 */
function generateContrarianSignals(signals) {
    const extremes = [];
    let contrarianScore = 50;
    let signal = 'NO_EXTREME';

    // Check Fear & Greed extremes
    if (signals.fearGreed?.contrarian) {
        extremes.push({
            type: 'FEAR_GREED',
            value: signals.fearGreed.current,
            signal: signals.fearGreed.signal,
            score: signals.fearGreed.score
        });
        contrarianScore = signals.fearGreed.score;
        signal = signals.fearGreed.current < 50 ? 'CONTRARIAN_BUY' : 'CONTRARIAN_SELL';
    }

    // Check social extremes
    if (signals.social?.socialScore > 80) {
        extremes.push({
            type: 'SOCIAL_EUPHORIA',
            value: signals.social.socialScore,
            signal: 'EXCESSIVE_OPTIMISM',
            score: 30
        });
        if (contrarianScore === 50) contrarianScore = 30;
        signal = 'CONTRARIAN_SELL';
    } else if (signals.social?.socialScore < 20) {
        extremes.push({
            type: 'SOCIAL_APATHY',
            value: signals.social.socialScore,
            signal: 'EXCESSIVE_PESSIMISM',
            score: 70
        });
        if (contrarianScore === 50) contrarianScore = 70;
        signal = 'CONTRARIAN_BUY';
    }

    return {
        signal,
        score: contrarianScore,
        extremes,
        hasExtreme: extremes.length > 0,
        interpretation: extremes.length > 0 ? 
            `${extremes.length} extreme(s) detected - ${signal.toLowerCase().replace(/_/g, ' ')}` :
            'No extreme sentiment detected'
    };
}

/**
 * Calculate composite sentiment score
 * 
 * @param {Object} signals - All sentiment signals
 * @returns {Object} Composite score
 */
function calculateCompositeScore(signals) {
    let totalScore = 0;
    let totalWeight = 0;
    const contributors = [];

    // Fear & Greed (40% weight - most reliable)
    if (signals.fearGreed?.score !== undefined) {
        const weight = 0.40 * signals.fearGreed.confidence;
        totalScore += signals.fearGreed.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Fear & Greed', score: signals.fearGreed.score, weight });
    }

    // Social metrics (30% weight)
    if (signals.social?.score !== undefined) {
        const weight = 0.30 * signals.social.confidence;
        totalScore += signals.social.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Social', score: signals.social.score, weight });
    }

    // News sentiment (20% weight)
    if (signals.news?.score !== undefined) {
        const weight = 0.20 * signals.news.confidence;
        totalScore += signals.news.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'News', score: signals.news.score, weight });
    }

    // Contrarian bonus (10% weight)
    if (signals.contrarian?.hasExtreme) {
        const weight = 0.10;
        totalScore += signals.contrarian.score * weight;
        totalWeight += weight;
        contributors.push({ name: 'Contrarian', score: signals.contrarian.score, weight });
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

/**
 * Get sentiment momentum
 * 
 * @param {Object} signals - Sentiment signals
 * @returns {Object} Momentum analysis
 */
export function analyzeSentimentMomentum(signals) {
    const social = signals.social?.momentum || 'STABLE';
    const fearGreed = signals.fearGreed?.trend || 'STABLE';
    
    let momentum = 'NEUTRAL';
    let score = 50;

    if (social === 'SURGING' && fearGreed === 'INCREASING') {
        momentum = 'STRONG_POSITIVE';
        score = 70;
    } else if (social === 'COLLAPSING' && fearGreed === 'DECREASING') {
        momentum = 'STRONG_NEGATIVE';
        score = 30;
    } else if (social === 'RISING' || fearGreed === 'INCREASING') {
        momentum = 'POSITIVE';
        score = 60;
    } else if (social === 'DECLINING' || fearGreed === 'DECREASING') {
        momentum = 'NEGATIVE';
        score = 40;
    }

    return {
        momentum,
        score,
        interpretation: `Sentiment momentum is ${momentum.toLowerCase().replace(/_/g, ' ')}`
    };
}

export default {
    generateSentimentSignals,
    analyzeSocialMetrics,
    analyzeFearGreed,
    analyzeNews,
    generateContrarianSignals,
    analyzeSentimentMomentum
};