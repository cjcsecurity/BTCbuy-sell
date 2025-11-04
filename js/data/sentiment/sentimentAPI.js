/**
 * Sentiment Analysis API
 * 
 * Aggregates sentiment data from:
 * - LunarCrush (crypto social metrics)
 * - News sentiment
 * - Social volume and engagement
 * - Fear & Greed Index (already integrated, enhanced here)
 * 
 * @module data/sentiment/sentimentAPI
 */

import cacheManager from '../cache/cacheManager.js';

/**
 * Sentiment API class
 */
class SentimentAPI {
    constructor(lunarCrushKey = null) {
        this.lunarCrushKey = lunarCrushKey;
        this.lunarCrushBase = 'https://api.lunarcrush.com/v2';
        this.fearGreedUrl = 'https://api.alternative.me/fng/?limit=30';
    }

    /**
     * Set LunarCrush API key
     * 
     * @param {string} apiKey - LunarCrush API key
     */
    setApiKey(apiKey) {
        this.lunarCrushKey = apiKey;
    }

    /**
     * Fetch all sentiment metrics
     * 
     * @param {string} symbol - Crypto symbol
     * @returns {Promise<Object>} All sentiment data
     */
    async fetchAllMetrics(symbol = 'BTC') {
        const cacheKey = `sentiment_all_${symbol}`;
        
        return await cacheManager.getOrFetch(
            cacheKey,
            async () => {
                const [social, fearGreed, news] = await Promise.allSettled([
                    this.fetchSocialMetrics(symbol),
                    this.fetchFearGreedIndex(),
                    this.fetchNewsSentiment(symbol)
                ]);

                return {
                    social: social.status === 'fulfilled' ? social.value : null,
                    fearGreed: fearGreed.status === 'fulfilled' ? fearGreed.value : null,
                    news: news.status === 'fulfilled' ? news.value : null,
                    timestamp: Date.now()
                };
            },
            { category: 'sentiment', ttl: 15 * 60 * 1000 } // 15 minute cache
        );
    }

    /**
     * Fetch social media metrics from LunarCrush
     * 
     * @param {string} symbol - Crypto symbol
     * @returns {Promise<Object>} Social metrics
     */
    async fetchSocialMetrics(symbol = 'BTC') {
        if (!this.lunarCrushKey) {
            return this.getMockSocialMetrics(symbol);
        }

        try {
            const url = `${this.lunarCrushBase}?data=assets&key=${this.lunarCrushKey}&symbol=${symbol}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`LunarCrush API error: ${response.status}`);
            }

            const data = await response.json();
            const asset = data.data[0];

            if (!asset) {
                throw new Error('No data returned for symbol');
            }

            // Calculate social momentum
            const socialScore = this.calculateSocialScore(asset);

            return {
                galaxyScore: asset.galaxy_score,
                altRank: asset.alt_rank,
                socialVolume: asset.social_volume,
                socialVolume24h: asset.social_volume_24h_change,
                socialEngagement: asset.social_engagement,
                socialContributors: asset.social_contributors,
                socialDominance: asset.social_dominance,
                twitterFollowers: asset.twitter_followers,
                twitterVolume: asset.twitter_volume,
                redditPosts: asset.reddit_posts_24h,
                sentiment: asset.sentiment,
                socialScore,
                interpretation: this.interpretSocialMetrics(socialScore, asset.sentiment),
                timestamp: Date.now()
            };
        } catch (error) {
            console.error('Social metrics fetch error:', error);
            return this.getMockSocialMetrics(symbol);
        }
    }

    /**
     * Fetch Fear & Greed Index with historical context
     * 
     * @returns {Promise<Object>} Fear & Greed data
     */
    async fetchFearGreedIndex() {
        try {
            const response = await fetch(this.fearGreedUrl);
            
            if (!response.ok) {
                throw new Error(`Fear & Greed API error: ${response.status}`);
            }

            const data = await response.json();
            const current = data.data[0];
            const historical = data.data;

            // Calculate averages
            const values = historical.map(d => parseInt(d.value));
            const avg7d = values.slice(0, 7).reduce((a, b) => a + b, 0) / 7;
            const avg30d = values.reduce((a, b) => a + b, 0) / values.length;

            // Detect extremes
            const extremeFear = values.filter(v => v < 25).length;
            const extremeGreed = values.filter(v => v > 75).length;

            return {
                current: parseInt(current.value),
                classification: current.value_classification,
                average7d: Math.round(avg7d),
                average30d: Math.round(avg30d),
                extremeFearDays: extremeFear,
                extremeGreedDays: extremeGreed,
                trend: this.calculateFearGreedTrend(values),
                interpretation: this.interpretFearGreed(parseInt(current.value), avg30d),
                timestamp: current.timestamp * 1000
            };
        } catch (error) {
            console.error('Fear & Greed fetch error:', error);
            return this.getMockFearGreed();
        }
    }

    /**
     * Fetch news sentiment (placeholder for news API integration)
     * 
     * @param {string} symbol - Crypto symbol
     * @returns {Promise<Object>} News sentiment
     */
    async fetchNewsSentiment(symbol = 'BTC') {
        // This would integrate with news APIs like NewsAPI, CryptoPanic, etc.
        // For now, return mock data
        return this.getMockNewsSentiment(symbol);
    }

    /**
     * Calculate social score from metrics
     * 
     * @param {Object} asset - Asset data from LunarCrush
     * @returns {number} Social score (0-100)
     */
    calculateSocialScore(asset) {
        let score = 0;
        let weights = 0;

        // Galaxy score (0-100)
        if (asset.galaxy_score) {
            score += asset.galaxy_score * 0.3;
            weights += 0.3;
        }

        // AltRank (lower is better, invert and normalize)
        if (asset.alt_rank) {
            const altScore = Math.max(0, (1500 - asset.alt_rank) / 1500) * 100;
            score += altScore * 0.2;
            weights += 0.2;
        }

        // Social volume change
        if (asset.social_volume_24h_change !== null) {
            const volumeScore = Math.min(100, Math.max(0, 50 + asset.social_volume_24h_change));
            score += volumeScore * 0.2;
            weights += 0.2;
        }

        // Social dominance
        if (asset.social_dominance) {
            score += asset.social_dominance * 10 * 0.15; // Scale up dominance
            weights += 0.15;
        }

        // Sentiment
        if (asset.sentiment) {
            score += asset.sentiment * 0.15;
            weights += 0.15;
        }

        return weights > 0 ? score / weights : 50;
    }

    /**
     * Calculate Fear & Greed trend
     * 
     * @param {Array} values - Historical values
     * @returns {string} Trend direction
     */
    calculateFearGreedTrend(values) {
        if (values.length < 7) return 'UNKNOWN';

        const recent = values.slice(0, 3).reduce((a, b) => a + b, 0) / 3;
        const older = values.slice(3, 7).reduce((a, b) => a + b, 0) / 4;

        const change = recent - older;

        if (change > 10) return 'INCREASING';
        if (change < -10) return 'DECREASING';
        return 'STABLE';
    }

    /**
     * Get composite sentiment score
     * 
     * @param {string} symbol - Crypto symbol
     * @returns {Promise<Object>} Composite sentiment
     */
    async getCompositeSentiment(symbol = 'BTC') {
        const metrics = await this.fetchAllMetrics(symbol);
        
        let score = 50; // Neutral baseline
        let signals = [];

        // Social metrics contribution
        if (metrics.social?.socialScore) {
            score += (metrics.social.socialScore - 50) * 0.3;
            signals.push(metrics.social.interpretation.signal);
        }

        // Fear & Greed contribution (contrarian)
        if (metrics.fearGreed?.interpretation) {
            score += (metrics.fearGreed.interpretation.score - 50) * 0.4;
            signals.push(metrics.fearGreed.interpretation.signal);
        }

        // News sentiment contribution
        if (metrics.news?.score) {
            score += (metrics.news.score - 50) * 0.3;
            signals.push(metrics.news.interpretation.signal);
        }

        score = Math.max(0, Math.min(100, score));

        return {
            ...metrics,
            composite: {
                score,
                sentiment: score > 60 ? 'BULLISH' : score < 40 ? 'BEARISH' : 'NEUTRAL',
                signals,
                contrarian: this.getContrarianSignal(metrics)
            }
        };
    }

    /**
     * Get contrarian signal based on extreme sentiment
     * 
     * @param {Object} metrics - Sentiment metrics
     * @returns {Object} Contrarian signal
     */
    getContrarianSignal(metrics) {
        const fearGreed = metrics.fearGreed?.current || 50;
        
        if (fearGreed < 20) {
            return {
                signal: 'EXTREME_FEAR_BUY',
                description: 'Extreme fear - potential contrarian buy opportunity',
                score: 80
            };
        }
        
        if (fearGreed > 80) {
            return {
                signal: 'EXTREME_GREED_SELL',
                description: 'Extreme greed - potential contrarian sell signal',
                score: 20
            };
        }

        return {
            signal: 'NO_EXTREME',
            description: 'Sentiment within normal range',
            score: 50
        };
    }

    // Interpretation methods
    interpretSocialMetrics(socialScore, sentiment) {
        let signal = 'NEUTRAL';
        let bullish = null;
        
        if (socialScore > 70 && sentiment > 3) {
            signal = 'STRONG_SOCIAL_BULLISH';
            bullish = true;
        } else if (socialScore > 60) {
            signal = 'SOCIAL_BULLISH';
            bullish = true;
        } else if (socialScore < 30 && sentiment < 2) {
            signal = 'SOCIAL_BEARISH';
            bullish = false;
        } else if (socialScore < 40) {
            signal = 'WEAK_SOCIAL';
            bullish = false;
        }

        return {
            signal,
            bullish,
            score: socialScore
        };
    }

    interpretFearGreed(current, average) {
        // Contrarian interpretation
        if (current < 20) {
            return {
                signal: 'EXTREME_FEAR',
                contrarian: 'BUY_OPPORTUNITY',
                score: 80, // High score for extreme fear (contrarian)
                bullish: true
            };
        }
        
        if (current < 40) {
            return {
                signal: 'FEAR',
                contrarian: 'POTENTIAL_BUY',
                score: 65,
                bullish: true
            };
        }
        
        if (current > 80) {
            return {
                signal: 'EXTREME_GREED',
                contrarian: 'SELL_SIGNAL',
                score: 20, // Low score for extreme greed (contrarian)
                bullish: false
            };
        }
        
        if (current > 60) {
            return {
                signal: 'GREED',
                contrarian: 'CAUTION',
                score: 35,
                bullish: false
            };
        }

        return {
            signal: 'NEUTRAL',
            contrarian: 'NEUTRAL',
            score: 50,
            bullish: null
        };
    }

    // Mock data methods
    getMockSocialMetrics() {
        return {
            galaxyScore: 65,
            altRank: 1,
            socialVolume: 125000,
            socialVolume24h: 5.2,
            socialEngagement: 850000,
            socialContributors: 15000,
            socialDominance: 42.5,
            twitterFollowers: 5200000,
            twitterVolume: 45000,
            redditPosts: 1200,
            sentiment: 3.2,
            socialScore: 62,
            interpretation: { signal: 'SOCIAL_BULLISH', bullish: true, score: 62 },
            timestamp: Date.now(),
            mock: true
        };
    }

    getMockFearGreed() {
        return {
            current: 45,
            classification: 'Neutral',
            average7d: 48,
            average30d: 50,
            extremeFearDays: 2,
            extremeGreedDays: 1,
            trend: 'STABLE',
            interpretation: {
                signal: 'NEUTRAL',
                contrarian: 'NEUTRAL',
                score: 50,
                bullish: null
            },
            timestamp: Date.now(),
            mock: true
        };
    }

    getMockNewsSentiment() {
        return {
            score: 55,
            positive: 45,
            negative: 30,
            neutral: 25,
            articles: 150,
            sources: ['CoinDesk', 'CoinTelegraph', 'Bloomberg'],
            interpretation: {
                signal: 'SLIGHTLY_POSITIVE',
                score: 55
            },
            timestamp: Date.now(),
            mock: true
        };
    }
}

// Create singleton instance
const sentimentAPI = new SentimentAPI();

export default sentimentAPI;
export { SentimentAPI };