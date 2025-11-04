/**
 * Glassnode On-Chain API Integration
 * 
 * Provides access to institutional-grade on-chain metrics:
 * - MVRV Ratio & Z-Score (macro valuation)
 * - SOPR (Spent Output Profit Ratio)
 * - Exchange Net Flows (accumulation/distribution)
 * - NVT Ratio (Network Value to Transactions)
 * - NUPL (Net Unrealized Profit/Loss)
 * - Active Addresses, Transaction Count
 * 
 * @module data/onchain/glassnodeAPI
 */

import cacheManager from '../cache/cacheManager.js';
import dataAggregator from '../cache/dataAggregator.js';

/**
 * Glassnode API class
 */
class GlassnodeAPI {
    constructor(apiKey = null) {
        this.apiKey = apiKey;
        this.baseUrl = 'https://api.glassnode.com/v1/metrics';
        this.rateLimits = {
            free: { maxCalls: 20, windowMs: 60000 },
            basic: { maxCalls: 100, windowMs: 60000 },
            advanced: { maxCalls: 1000, windowMs: 60000 }
        };
    }

    /**
     * Set API key
     * 
     * @param {string} apiKey - Glassnode API key
     */
    setApiKey(apiKey) {
        this.apiKey = apiKey;
    }

    /**
     * Fetch all key on-chain metrics
     * 
     * @param {string} asset - Asset symbol (default: 'BTC')
     * @returns {Promise<Object>} All on-chain metrics
     */
    async fetchAllMetrics(asset = 'BTC') {
        const cacheKey = `glassnode_all_${asset}`;
        
        return await cacheManager.getOrFetch(
            cacheKey,
            async () => {
                const metrics = await Promise.allSettled([
                    this.fetchMVRV(asset),
                    this.fetchSOPR(asset),
                    this.fetchExchangeFlows(asset),
                    this.fetchNVT(asset),
                    this.fetchNUPL(asset),
                    this.fetchActiveAddresses(asset),
                    this.fetchTransactionCount(asset),
                    this.fetchMinerMetrics(asset)
                ]);

                return {
                    mvrv: metrics[0].status === 'fulfilled' ? metrics[0].value : null,
                    sopr: metrics[1].status === 'fulfilled' ? metrics[1].value : null,
                    exchangeFlows: metrics[2].status === 'fulfilled' ? metrics[2].value : null,
                    nvt: metrics[3].status === 'fulfilled' ? metrics[3].value : null,
                    nupl: metrics[4].status === 'fulfilled' ? metrics[4].value : null,
                    activeAddresses: metrics[5].status === 'fulfilled' ? metrics[5].value : null,
                    txCount: metrics[6].status === 'fulfilled' ? metrics[6].value : null,
                    miner: metrics[7].status === 'fulfilled' ? metrics[7].value : null,
                    timestamp: Date.now()
                };
            },
            { category: 'onchain', ttl: 60 * 60 * 1000 } // 1 hour cache
        );
    }

    /**
     * Fetch MVRV (Market Value to Realized Value) Ratio
     * 
     * @param {string} asset - Asset symbol
     * @returns {Promise<Object>} MVRV data
     */
    async fetchMVRV(asset = 'BTC') {
        if (!this.apiKey) {
            return this.getMockMVRV(asset);
        }

        try {
            const url = `${this.baseUrl}/market/mvrv?a=${asset}&api_key=${this.apiKey}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Glassnode API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];

            // Calculate Z-Score
            const values = data.slice(-365).map(d => d.v); // Last year
            const mean = values.reduce((a, b) => a + b, 0) / values.length;
            const stdDev = Math.sqrt(
                values.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / values.length
            );
            const zScore = (latest.v - mean) / stdDev;

            return {
                value: latest.v,
                zScore: zScore,
                timestamp: latest.t * 1000,
                interpretation: this.interpretMVRV(latest.v, zScore)
            };
        } catch (error) {
            console.error('MVRV fetch error:', error);
            return this.getMockMVRV(asset);
        }
    }

    /**
     * Fetch SOPR (Spent Output Profit Ratio)
     * 
     * @param {string} asset - Asset symbol
     * @returns {Promise<Object>} SOPR data
     */
    async fetchSOPR(asset = 'BTC') {
        if (!this.apiKey) {
            return this.getMockSOPR(asset);
        }

        try {
            const url = `${this.baseUrl}/indicators/sopr?a=${asset}&api_key=${this.apiKey}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Glassnode API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];
            const previous = data[data.length - 2];

            return {
                value: latest.v,
                change: latest.v - previous.v,
                timestamp: latest.t * 1000,
                interpretation: this.interpretSOPR(latest.v)
            };
        } catch (error) {
            console.error('SOPR fetch error:', error);
            return this.getMockSOPR(asset);
        }
    }

    /**
     * Fetch Exchange Net Flows
     * 
     * @param {string} asset - Asset symbol
     * @returns {Promise<Object>} Exchange flow data
     */
    async fetchExchangeFlows(asset = 'BTC') {
        if (!this.apiKey) {
            return this.getMockExchangeFlows(asset);
        }

        try {
            const [inflow, outflow] = await Promise.all([
                fetch(`${this.baseUrl}/transactions/transfers_volume_exchanges_net?a=${asset}&api_key=${this.apiKey}`).then(r => r.json()),
                fetch(`${this.baseUrl}/distribution/balance_exchanges?a=${asset}&api_key=${this.apiKey}`).then(r => r.json())
            ]);

            const latestFlow = inflow[inflow.length - 1];
            const latestBalance = outflow[outflow.length - 1];

            return {
                netFlow: latestFlow.v,
                exchangeBalance: latestBalance.v,
                timestamp: latestFlow.t * 1000,
                interpretation: this.interpretExchangeFlows(latestFlow.v)
            };
        } catch (error) {
            console.error('Exchange flows fetch error:', error);
            return this.getMockExchangeFlows(asset);
        }
    }

    /**
     * Fetch NVT (Network Value to Transactions) Ratio
     * 
     * @param {string} asset - Asset symbol
     * @returns {Promise<Object>} NVT data
     */
    async fetchNVT(asset = 'BTC') {
        if (!this.apiKey) {
            return this.getMockNVT(asset);
        }

        try {
            const url = `${this.baseUrl}/indicators/nvt?a=${asset}&api_key=${this.apiKey}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Glassnode API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];

            return {
                value: latest.v,
                timestamp: latest.t * 1000,
                interpretation: this.interpretNVT(latest.v)
            };
        } catch (error) {
            console.error('NVT fetch error:', error);
            return this.getMockNVT(asset);
        }
    }

    /**
     * Fetch NUPL (Net Unrealized Profit/Loss)
     * 
     * @param {string} asset - Asset symbol
     * @returns {Promise<Object>} NUPL data
     */
    async fetchNUPL(asset = 'BTC') {
        if (!this.apiKey) {
            return this.getMockNUPL(asset);
        }

        try {
            const url = `${this.baseUrl}/indicators/nupl?a=${asset}&api_key=${this.apiKey}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Glassnode API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];

            return {
                value: latest.v,
                timestamp: latest.t * 1000,
                interpretation: this.interpretNUPL(latest.v)
            };
        } catch (error) {
            console.error('NUPL fetch error:', error);
            return this.getMockNUPL(asset);
        }
    }

    /**
     * Fetch Active Addresses
     * 
     * @param {string} asset - Asset symbol
     * @returns {Promise<Object>} Active addresses data
     */
    async fetchActiveAddresses(asset = 'BTC') {
        if (!this.apiKey) {
            return this.getMockActiveAddresses(asset);
        }

        try {
            const url = `${this.baseUrl}/addresses/active_count?a=${asset}&api_key=${this.apiKey}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Glassnode API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];
            const ma7 = data.slice(-7).reduce((sum, d) => sum + d.v, 0) / 7;

            return {
                value: latest.v,
                ma7: ma7,
                timestamp: latest.t * 1000
            };
        } catch (error) {
            console.error('Active addresses fetch error:', error);
            return this.getMockActiveAddresses(asset);
        }
    }

    /**
     * Fetch Transaction Count
     * 
     * @param {string} asset - Asset symbol
     * @returns {Promise<Object>} Transaction count data
     */
    async fetchTransactionCount(asset = 'BTC') {
        if (!this.apiKey) {
            return this.getMockTransactionCount(asset);
        }

        try {
            const url = `${this.baseUrl}/transactions/count?a=${asset}&api_key=${this.apiKey}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Glassnode API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];

            return {
                value: latest.v,
                timestamp: latest.t * 1000
            };
        } catch (error) {
            console.error('Transaction count fetch error:', error);
            return this.getMockTransactionCount(asset);
        }
    }

    /**
     * Fetch Miner Metrics
     * 
     * @param {string} asset - Asset symbol
     * @returns {Promise<Object>} Miner metrics
     */
    async fetchMinerMetrics(asset = 'BTC') {
        if (!this.apiKey) {
            return this.getMockMinerMetrics(asset);
        }

        try {
            const url = `${this.baseUrl}/mining/revenue_from_fees?a=${asset}&api_key=${this.apiKey}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Glassnode API error: ${response.status}`);
            }

            const data = await response.json();
            const latest = data[data.length - 1];

            return {
                revenueFromFees: latest.v,
                timestamp: latest.t * 1000
            };
        } catch (error) {
            console.error('Miner metrics fetch error:', error);
            return this.getMockMinerMetrics(asset);
        }
    }

    /**
     * Interpret MVRV values
     */
    interpretMVRV(value, zScore) {
        if (zScore > 2) return { signal: 'EXTREME_OVERVALUED', bullish: false, score: 0 };
        if (zScore > 1) return { signal: 'OVERVALUED', bullish: false, score: 30 };
        if (zScore < -1) return { signal: 'UNDERVALUED', bullish: true, score: 70 };
        if (zScore < -2) return { signal: 'EXTREME_UNDERVALUED', bullish: true, score: 100 };
        return { signal: 'NEUTRAL', bullish: null, score: 50 };
    }

    /**
     * Interpret SOPR values
     */
    interpretSOPR(value) {
        if (value > 1.02) return { signal: 'PROFIT_TAKING', bullish: false, score: 30 };
        if (value < 0.98) return { signal: 'CAPITULATION', bullish: true, score: 80 };
        return { signal: 'NEUTRAL', bullish: null, score: 50 };
    }

    /**
     * Interpret exchange flows
     */
    interpretExchangeFlows(netFlow) {
        if (netFlow < -1000) return { signal: 'STRONG_ACCUMULATION', bullish: true, score: 80 };
        if (netFlow < 0) return { signal: 'ACCUMULATION', bullish: true, score: 65 };
        if (netFlow > 1000) return { signal: 'DISTRIBUTION', bullish: false, score: 30 };
        return { signal: 'NEUTRAL', bullish: null, score: 50 };
    }

    /**
     * Interpret NVT values
     */
    interpretNVT(value) {
        if (value > 100) return { signal: 'OVERVALUED', bullish: false, score: 30 };
        if (value < 50) return { signal: 'UNDERVALUED', bullish: true, score: 70 };
        return { signal: 'NEUTRAL', bullish: null, score: 50 };
    }

    /**
     * Interpret NUPL values
     */
    interpretNUPL(value) {
        if (value > 0.75) return { signal: 'EUPHORIA', bullish: false, score: 10 };
        if (value > 0.5) return { signal: 'GREED', bullish: false, score: 35 };
        if (value < 0) return { signal: 'CAPITULATION', bullish: true, score: 85 };
        if (value < 0.25) return { signal: 'FEAR', bullish: true, score: 70 };
        return { signal: 'NEUTRAL', bullish: null, score: 50 };
    }

    // Mock data methods for when API key is not available
    getMockMVRV() {
        return {
            value: 1.2,
            zScore: -0.5,
            timestamp: Date.now(),
            interpretation: { signal: 'NEUTRAL', bullish: null, score: 50 },
            mock: true
        };
    }

    getMockSOPR() {
        return {
            value: 1.01,
            change: 0.005,
            timestamp: Date.now(),
            interpretation: { signal: 'NEUTRAL', bullish: null, score: 50 },
            mock: true
        };
    }

    getMockExchangeFlows() {
        return {
            netFlow: -500,
            exchangeBalance: 2500000,
            timestamp: Date.now(),
            interpretation: { signal: 'ACCUMULATION', bullish: true, score: 65 },
            mock: true
        };
    }

    getMockNVT() {
        return {
            value: 75,
            timestamp: Date.now(),
            interpretation: { signal: 'NEUTRAL', bullish: null, score: 50 },
            mock: true
        };
    }

    getMockNUPL() {
        return {
            value: 0.35,
            timestamp: Date.now(),
            interpretation: { signal: 'NEUTRAL', bullish: null, score: 50 },
            mock: true
        };
    }

    getMockActiveAddresses() {
        return {
            value: 850000,
            ma7: 820000,
            timestamp: Date.now(),
            mock: true
        };
    }

    getMockTransactionCount() {
        return {
            value: 250000,
            timestamp: Date.now(),
            mock: true
        };
    }

    getMockMinerMetrics() {
        return {
            revenueFromFees: 0.12,
            timestamp: Date.now(),
            mock: true
        };
    }
}

// Create singleton instance
const glassnodeAPI = new GlassnodeAPI();

export default glassnodeAPI;
export { GlassnodeAPI };