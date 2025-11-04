/**
 * Derivatives API Integration
 * 
 * Provides derivatives market data from:
 * - Binance: Funding rates, Open Interest, Long/Short ratio
 * - Deribit: Options IV, Put/Call ratio, Max Pain
 * 
 * Key metrics:
 * - Open Interest (OI) - total outstanding contracts
 * - Funding Rates - long/short balance indicator
 * - Long/Short Ratio
 * - Liquidation data
 * - Options Put/Call Ratio
 * 
 * @module data/derivatives/derivativesAPI
 */

import cacheManager from '../cache/cacheManager.js';
import dataAggregator from '../cache/dataAggregator.js';

/**
 * Derivatives API class
 */
class DerivativesAPI {
    constructor() {
        this.binanceBase = 'https://fapi.binance.com/fapi/v1';
        this.deribitBase = 'https://www.deribit.com/api/v2/public';
    }

    /**
     * Fetch all derivatives metrics
     * 
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} All derivatives data
     */
    async fetchAllMetrics(symbol = 'BTCUSDT') {
        const cacheKey = `derivatives_all_${symbol}`;
        
        return await cacheManager.getOrFetch(
            cacheKey,
            async () => {
                const [funding, oi, longShort, liquidations, options] = await Promise.allSettled([
                    this.fetchFundingRate(symbol),
                    this.fetchOpenInterest(symbol),
                    this.fetchLongShortRatio(symbol),
                    this.fetchLiquidations(symbol),
                    this.fetchOptionsData(symbol)
                ]);

                return {
                    fundingRate: funding.status === 'fulfilled' ? funding.value : null,
                    openInterest: oi.status === 'fulfilled' ? oi.value : null,
                    longShortRatio: longShort.status === 'fulfilled' ? longShort.value : null,
                    liquidations: liquidations.status === 'fulfilled' ? liquidations.value : null,
                    options: options.status === 'fulfilled' ? options.value : null,
                    timestamp: Date.now()
                };
            },
            { category: 'derivatives', ttl: 5 * 60 * 1000 } // 5 minute cache
        );
    }

    /**
     * Fetch funding rate
     * 
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Funding rate data
     */
    async fetchFundingRate(symbol = 'BTCUSDT') {
        try {
            const url = `${this.binanceBase}/fundingRate?symbol=${symbol}&limit=100`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Binance API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];
            const historical = data.map(d => parseFloat(d.fundingRate));
            const avgFunding = historical.reduce((a, b) => a + b, 0) / historical.length;

            return {
                current: parseFloat(latest.fundingRate),
                currentAnnualized: parseFloat(latest.fundingRate) * 3 * 365, // 3 times per day
                average: avgFunding,
                timestamp: latest.fundingTime,
                interpretation: this.interpretFundingRate(parseFloat(latest.fundingRate))
            };
        } catch (error) {
            console.error('Funding rate fetch error:', error);
            return this.getMockFundingRate();
        }
    }

    /**
     * Fetch open interest
     * 
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Open interest data
     */
    async fetchOpenInterest(symbol = 'BTCUSDT') {
        try {
            const url = `${this.binanceBase}/openInterest?symbol=${symbol}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Binance API error: ${response.status}`);
            }

            const data = await response.json();
            
            // Get historical OI for trend
            const histUrl = `${this.binanceBase}/openInterestHist?symbol=${symbol}&period=1h&limit=24`;
            const histResponse = await fetch(histUrl);
            const histData = histResponse.ok ? await histResponse.json() : [];

            const oiValues = histData.map(d => parseFloat(d.sumOpenInterest));
            const avgOI = oiValues.length > 0 ? oiValues.reduce((a, b) => a + b, 0) / oiValues.length : 0;
            const oiChange = oiValues.length > 1 ? ((parseFloat(data.openInterest) - oiValues[0]) / oiValues[0]) * 100 : 0;

            return {
                current: parseFloat(data.openInterest),
                average24h: avgOI,
                change24h: oiChange,
                timestamp: data.time,
                interpretation: this.interpretOpenInterest(parseFloat(data.openInterest), avgOI)
            };
        } catch (error) {
            console.error('Open interest fetch error:', error);
            return this.getMockOpenInterest();
        }
    }

    /**
     * Fetch long/short ratio
     * 
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Long/short ratio data
     */
    async fetchLongShortRatio(symbol = 'BTCUSDT') {
        try {
            const url = `${this.binanceBase}/globalLongShortAccountRatio?symbol=${symbol}&period=1h&limit=24`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Binance API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];
            const ratios = data.map(d => parseFloat(d.longShortRatio));
            const avgRatio = ratios.reduce((a, b) => a + b, 0) / ratios.length;

            return {
                current: parseFloat(latest.longShortRatio),
                average24h: avgRatio,
                longAccount: parseFloat(latest.longAccount),
                shortAccount: parseFloat(latest.shortAccount),
                timestamp: latest.timestamp,
                interpretation: this.interpretLongShortRatio(parseFloat(latest.longShortRatio))
            };
        } catch (error) {
            console.error('Long/short ratio fetch error:', error);
            return this.getMockLongShortRatio();
        }
    }

    /**
     * Fetch liquidation data
     * 
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Liquidation data
     */
    async fetchLiquidations(symbol = 'BTCUSDT') {
        try {
            // Use aggregated liquidation data from Binance
            const url = `${this.binanceBase}/allForceOrders?symbol=${symbol}&limit=100`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Binance API error: ${response.status}`);
            }

            const data = await response.json();
            
            // Aggregate liquidations
            const longs = data.filter(d => d.side === 'SELL'); // Long liquidations are sells
            const shorts = data.filter(d => d.side === 'BUY'); // Short liquidations are buys
            
            const longLiqValue = longs.reduce((sum, d) => sum + parseFloat(d.origQty) * parseFloat(d.price), 0);
            const shortLiqValue = shorts.reduce((sum, d) => sum + parseFloat(d.origQty) * parseFloat(d.price), 0);
            const totalLiqValue = longLiqValue + shortLiqValue;

            return {
                total: totalLiqValue,
                longs: longLiqValue,
                shorts: shortLiqValue,
                longShortRatio: shortLiqValue > 0 ? longLiqValue / shortLiqValue : 0,
                count: data.length,
                timestamp: Date.now(),
                interpretation: this.interpretLiquidations(longLiqValue, shortLiqValue)
            };
        } catch (error) {
            console.error('Liquidations fetch error:', error);
            return this.getMockLiquidations();
        }
    }

    /**
     * Fetch options data from Deribit
     * 
     * @param {string} symbol - Symbol (BTC or ETH)
     * @returns {Promise<Object>} Options data
     */
    async fetchOptionsData(symbol = 'BTC') {
        try {
            const currency = symbol.replace('USDT', '').toUpperCase();
            const url = `${this.deribitBase}/get_book_summary_by_currency?currency=${currency}&kind=option`;
            
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Deribit API error: ${response.status}`);
            }

            const data = await response.json();
            const options = data.result || [];

            // Calculate put/call volumes
            const puts = options.filter(o => o.instrument_name.includes('-P'));
            const calls = options.filter(o => o.instrument_name.includes('-C'));
            
            const putVolume = puts.reduce((sum, o) => sum + (o.volume || 0), 0);
            const callVolume = calls.reduce((sum, o) => sum + (o.volume || 0), 0);
            const putCallRatio = callVolume > 0 ? putVolume / callVolume : 0;

            // Calculate average IV
            const ivValues = options.map(o => o.mark_iv || 0).filter(iv => iv > 0);
            const avgIV = ivValues.length > 0 ? ivValues.reduce((a, b) => a + b, 0) / ivValues.length : 0;

            return {
                putCallRatio,
                putVolume,
                callVolume,
                avgImpliedVolatility: avgIV,
                optionsCount: options.length,
                timestamp: Date.now(),
                interpretation: this.interpretOptions(putCallRatio, avgIV)
            };
        } catch (error) {
            console.error('Options data fetch error:', error);
            return this.getMockOptionsData();
        }
    }

    /**
     * Get derivatives market overview
     * 
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Market overview
     */
    async getMarketOverview(symbol = 'BTCUSDT') {
        const metrics = await this.fetchAllMetrics(symbol);
        
        // Calculate composite score
        let score = 50; // Neutral baseline
        let signals = [];

        if (metrics.fundingRate?.interpretation) {
            score += metrics.fundingRate.interpretation.score - 50;
            signals.push(metrics.fundingRate.interpretation.signal);
        }

        if (metrics.openInterest?.interpretation) {
            score += metrics.openInterest.interpretation.score - 50;
            signals.push(metrics.openInterest.interpretation.signal);
        }

        if (metrics.longShortRatio?.interpretation) {
            score += metrics.longShortRatio.interpretation.score - 50;
            signals.push(metrics.longShortRatio.interpretation.signal);
        }

        if (metrics.options?.interpretation) {
            score += metrics.options.interpretation.score - 50;
            signals.push(metrics.options.interpretation.signal);
        }

        score = Math.max(0, Math.min(100, score)); // Clamp to 0-100

        return {
            ...metrics,
            overview: {
                score,
                signals,
                sentiment: score > 60 ? 'BULLISH' : score < 40 ? 'BEARISH' : 'NEUTRAL'
            }
        };
    }

    // Interpretation methods
    interpretFundingRate(rate) {
        const annualized = rate * 3 * 365 * 100; // Convert to annual percentage
        
        if (annualized > 50) return { signal: 'EXTREME_LONG_BIAS', bullish: false, score: 20 };
        if (annualized > 20) return { signal: 'LONG_BIAS', bullish: false, score: 40 };
        if (annualized < -50) return { signal: 'EXTREME_SHORT_BIAS', bullish: true, score: 80 };
        if (annualized < -20) return { signal: 'SHORT_BIAS', bullish: true, score: 65 };
        return { signal: 'NEUTRAL', bullish: null, score: 50 };
    }

    interpretOpenInterest(current, average) {
        const change = ((current - average) / average) * 100;
        
        if (change > 20) return { signal: 'OI_SURGE', bullish: true, score: 60 };
        if (change < -20) return { signal: 'OI_DROP', bullish: false, score: 40 };
        return { signal: 'OI_STABLE', bullish: null, score: 50 };
    }

    interpretLongShortRatio(ratio) {
        if (ratio > 2) return { signal: 'EXTREME_LONG', bullish: false, score: 25 };
        if (ratio > 1.5) return { signal: 'LONG_HEAVY', bullish: false, score: 40 };
        if (ratio < 0.5) return { signal: 'EXTREME_SHORT', bullish: true, score: 75 };
        if (ratio < 0.67) return { signal: 'SHORT_HEAVY', bullish: true, score: 60 };
        return { signal: 'BALANCED', bullish: null, score: 50 };
    }

    interpretLiquidations(longs, shorts) {
        const total = longs + shorts;
        if (total === 0) return { signal: 'NO_LIQUIDATIONS', bullish: null, score: 50 };
        
        const longRatio = longs / total;
        
        if (longRatio > 0.7) return { signal: 'LONG_SQUEEZE', bullish: true, score: 70 };
        if (longRatio < 0.3) return { signal: 'SHORT_SQUEEZE', bullish: false, score: 35 };
        return { signal: 'BALANCED_LIQUIDATIONS', bullish: null, score: 50 };
    }

    interpretOptions(putCallRatio, iv) {
        let score = 50;
        
        // Put/Call ratio interpretation
        if (putCallRatio > 1.2) score += 15; // More puts = bearish sentiment = contrarian bullish
        else if (putCallRatio < 0.8) score -= 15; // More calls = bullish sentiment = contrarian bearish
        
        // IV interpretation
        if (iv > 80) score += 10; // High IV = fear = contrarian bullish
        else if (iv < 40) score -= 10; // Low IV = complacency = bearish
        
        const signal = putCallRatio > 1 ? 'PUT_HEAVY' : 'CALL_HEAVY';
        
        return { signal, bullish: putCallRatio > 1, score: Math.max(0, Math.min(100, score)) };
    }

    // Mock data methods
    getMockFundingRate() {
        return {
            current: 0.0001,
            currentAnnualized: 10.95,
            average: 0.00008,
            timestamp: Date.now(),
            interpretation: { signal: 'NEUTRAL', bullish: null, score: 50 },
            mock: true
        };
    }

    getMockOpenInterest() {
        return {
            current: 25000000000,
            average24h: 24500000000,
            change24h: 2.04,
            timestamp: Date.now(),
            interpretation: { signal: 'OI_STABLE', bullish: null, score: 50 },
            mock: true
        };
    }

    getMockLongShortRatio() {
        return {
            current: 1.15,
            average24h: 1.08,
            longAccount: 53.5,
            shortAccount: 46.5,
            timestamp: Date.now(),
            interpretation: { signal: 'BALANCED', bullish: null, score: 50 },
            mock: true
        };
    }

    getMockLiquidations() {
        return {
            total: 50000000,
            longs: 28000000,
            shorts: 22000000,
            longShortRatio: 1.27,
            count: 450,
            timestamp: Date.now(),
            interpretation: { signal: 'BALANCED_LIQUIDATIONS', bullish: null, score: 50 },
            mock: true
        };
    }

    getMockOptionsData() {
        return {
            putCallRatio: 0.95,
            putVolume: 4500,
            callVolume: 4737,
            avgImpliedVolatility: 62.5,
            optionsCount: 156,
            timestamp: Date.now(),
            interpretation: { signal: 'CALL_HEAVY', bullish: false, score: 45 },
            mock: true
        };
    }
}

// Create singleton instance
const derivativesAPI = new DerivativesAPI();

export default derivativesAPI;
export { DerivativesAPI };