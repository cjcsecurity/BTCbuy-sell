/**
 * Macroeconomic Data API
 * 
 * Integrates macro indicators from:
 * - FRED (Federal Reserve Economic Data)
 * - Yahoo Finance
 * 
 * Key metrics:
 * - DXY (U.S. Dollar Index)
 * - S&P 500 correlation
 * - U.S. 10-Year Treasury Yield
 * - CPI (inflation data)
 * - Federal Funds Rate
 * 
 * @module data/macro/macroAPI
 */

import cacheManager from '../cache/cacheManager.js';

/**
 * Macro API class
 */
class MacroAPI {
    constructor(fredApiKey = null) {
        this.fredApiKey = fredApiKey;
        this.fredBase = 'https://api.stlouisfed.org/fred/series/observations';
        this.yahooBase = 'https://query1.finance.yahoo.com/v8/finance/chart';
    }

    /**
     * Set FRED API key
     * 
     * @param {string} apiKey - FRED API key
     */
    setApiKey(apiKey) {
        this.fredApiKey = apiKey;
    }

    /**
     * Fetch all macro indicators
     * 
     * @returns {Promise<Object>} All macro indicators
     */
    async fetchAllIndicators() {
        const cacheKey = 'macro_all_indicators';
        
        return await cacheManager.getOrFetch(
            cacheKey,
            async () => {
                const [dxy, sp500, treasury, cpi, fedFunds, correlation] = await Promise.allSettled([
                    this.fetchDXY(),
                    this.fetchSP500(),
                    this.fetchTreasuryYield(),
                    this.fetchCPI(),
                    this.fetchFedFundsRate(),
                    this.calculateBTCSP500Correlation()
                ]);

                return {
                    dxy: dxy.status === 'fulfilled' ? dxy.value : null,
                    sp500: sp500.status === 'fulfilled' ? sp500.value : null,
                    treasury: treasury.status === 'fulfilled' ? treasury.value : null,
                    cpi: cpi.status === 'fulfilled' ? cpi.value : null,
                    fedFunds: fedFunds.status === 'fulfilled' ? fedFunds.value : null,
                    btcSP500Correlation: correlation.status === 'fulfilled' ? correlation.value : null,
                    timestamp: Date.now()
                };
            },
            { category: 'macro', ttl: 24 * 60 * 60 * 1000 } // 24 hour cache
        );
    }

    /**
     * Fetch DXY (U.S. Dollar Index)
     * 
     * @returns {Promise<Object>} DXY data
     */
    async fetchDXY() {
        try {
            // Yahoo Finance DXY
            const url = `${this.yahooBase}/DX-Y.NYB?interval=1d&range=30d`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Yahoo Finance API error: ${response.status}`);
            }

            const data = await response.json();
            const quotes = data.chart.result[0];
            const timestamps = quotes.timestamp;
            const closes = quotes.indicators.quote[0].close;
            
            const current = closes[closes.length - 1];
            const previous = closes[closes.length - 2];
            const change = ((current - previous) / previous) * 100;

            // Calculate 30-day average
            const avg30 = closes.reduce((a, b) => a + b, 0) / closes.length;

            return {
                current,
                change24h: change,
                average30d: avg30,
                timestamp: timestamps[timestamps.length - 1] * 1000,
                interpretation: this.interpretDXY(current, avg30)
            };
        } catch (error) {
            console.error('DXY fetch error:', error);
            return this.getMockDXY();
        }
    }

    /**
     * Fetch S&P 500 data
     * 
     * @returns {Promise<Object>} S&P 500 data
     */
    async fetchSP500() {
        try {
            const url = `${this.yahooBase}/^GSPC?interval=1d&range=30d`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Yahoo Finance API error: ${response.status}`);
            }

            const data = await response.json();
            const quotes = data.chart.result[0];
            const timestamps = quotes.timestamp;
            const closes = quotes.indicators.quote[0].close;
            
            const current = closes[closes.length - 1];
            const previous = closes[closes.length - 2];
            const change = ((current - previous) / previous) * 100;

            return {
                current,
                change24h: change,
                timestamp: timestamps[timestamps.length - 1] * 1000,
                closes: closes // Store for correlation calculation
            };
        } catch (error) {
            console.error('S&P 500 fetch error:', error);
            return this.getMockSP500();
        }
    }

    /**
     * Fetch U.S. 10-Year Treasury Yield
     * 
     * @returns {Promise<Object>} Treasury yield data
     */
    async fetchTreasuryYield() {
        if (!this.fredApiKey) {
            return this.getMockTreasuryYield();
        }

        try {
            const url = `${this.fredBase}?series_id=DGS10&api_key=${this.fredApiKey}&file_type=json&limit=30`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`FRED API error: ${response.status}`);
            }

            const data = await response.json();
            const observations = data.observations.filter(o => o.value !== '.');
            const latest = observations[observations.length - 1];
            const previous = observations[observations.length - 2];

            const current = parseFloat(latest.value);
            const prev = parseFloat(previous.value);
            const change = current - prev;

            return {
                current,
                change: change,
                date: latest.date,
                interpretation: this.interpretTreasuryYield(current)
            };
        } catch (error) {
            console.error('Treasury yield fetch error:', error);
            return this.getMockTreasuryYield();
        }
    }

    /**
     * Fetch CPI (Consumer Price Index)
     * 
     * @returns {Promise<Object>} CPI data
     */
    async fetchCPI() {
        if (!this.fredApiKey) {
            return this.getMockCPI();
        }

        try {
            const url = `${this.fredBase}?series_id=CPIAUCSL&api_key=${this.fredApiKey}&file_type=json&limit=12`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`FRED API error: ${response.status}`);
            }

            const data = await response.json();
            const observations = data.observations.filter(o => o.value !== '.');
            const latest = observations[observations.length - 1];
            const yearAgo = observations[observations.length - 12];

            const current = parseFloat(latest.value);
            const yearAgoValue = parseFloat(yearAgo.value);
            const yoyInflation = ((current - yearAgoValue) / yearAgoValue) * 100;

            return {
                current,
                yoyInflation,
                date: latest.date,
                interpretation: this.interpretCPI(yoyInflation)
            };
        } catch (error) {
            console.error('CPI fetch error:', error);
            return this.getMockCPI();
        }
    }

    /**
     * Fetch Federal Funds Rate
     * 
     * @returns {Promise<Object>} Fed funds rate data
     */
    async fetchFedFundsRate() {
        if (!this.fredApiKey) {
            return this.getMockFedFunds();
        }

        try {
            const url = `${this.fredBase}?series_id=FEDFUNDS&api_key=${this.fredApiKey}&file_type=json&limit=12`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`FRED API error: ${response.status}`);
            }

            const data = await response.json();
            const observations = data.observations.filter(o => o.value !== '.');
            const latest = observations[observations.length - 1];
            const previous = observations[observations.length - 2];

            const current = parseFloat(latest.value);
            const prev = parseFloat(previous.value);
            const change = current - prev;

            return {
                current,
                change,
                date: latest.date,
                interpretation: this.interpretFedFunds(current, change)
            };
        } catch (error) {
            console.error('Fed funds rate fetch error:', error);
            return this.getMockFedFunds();
        }
    }

    /**
     * Calculate BTC/S&P 500 correlation
     * 
     * @returns {Promise<Object>} Correlation data
     */
    async calculateBTCSP500Correlation() {
        try {
            // Fetch both BTC and S&P 500 data
            const [btcData, sp500Data] = await Promise.all([
                this.fetchBTCPrices(),
                this.fetchSP500()
            ]);

            if (!btcData.closes || !sp500Data.closes) {
                throw new Error('Missing price data for correlation');
            }

            // Calculate returns
            const btcReturns = this.calculateReturns(btcData.closes);
            const sp500Returns = this.calculateReturns(sp500Data.closes);

            // Calculate correlation
            const correlation = this.pearsonCorrelation(btcReturns, sp500Returns);

            return {
                correlation,
                interpretation: this.interpretCorrelation(correlation),
                timestamp: Date.now()
            };
        } catch (error) {
            console.error('Correlation calculation error:', error);
            return this.getMockCorrelation();
        }
    }

    /**
     * Fetch BTC prices for correlation
     * 
     * @returns {Promise<Object>} BTC price data
     */
    async fetchBTCPrices() {
        try {
            const url = `${this.yahooBase}/BTC-USD?interval=1d&range=30d`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Yahoo Finance API error: ${response.status}`);
            }

            const data = await response.json();
            const quotes = data.chart.result[0];
            const closes = quotes.indicators.quote[0].close;

            return { closes };
        } catch (error) {
            console.error('BTC prices fetch error:', error);
            return { closes: null };
        }
    }

    /**
     * Calculate returns from price array
     * 
     * @param {Array} prices - Price array
     * @returns {Array} Returns array
     */
    calculateReturns(prices) {
        const returns = [];
        for (let i = 1; i < prices.length; i++) {
            if (prices[i] && prices[i - 1]) {
                returns.push((prices[i] - prices[i - 1]) / prices[i - 1]);
            }
        }
        return returns;
    }

    /**
     * Calculate Pearson correlation coefficient
     * 
     * @param {Array} x - First data series
     * @param {Array} y - Second data series
     * @returns {number} Correlation coefficient
     */
    pearsonCorrelation(x, y) {
        const n = Math.min(x.length, y.length);
        if (n === 0) return 0;

        const meanX = x.slice(0, n).reduce((a, b) => a + b, 0) / n;
        const meanY = y.slice(0, n).reduce((a, b) => a + b, 0) / n;

        let numerator = 0;
        let denomX = 0;
        let denomY = 0;

        for (let i = 0; i < n; i++) {
            const diffX = x[i] - meanX;
            const diffY = y[i] - meanY;
            numerator += diffX * diffY;
            denomX += diffX * diffX;
            denomY += diffY * diffY;
        }

        if (denomX === 0 || denomY === 0) return 0;
        return numerator / Math.sqrt(denomX * denomY);
    }

    /**
     * Get macro environment assessment
     * 
     * @returns {Promise<Object>} Environment assessment
     */
    async getEnvironmentAssessment() {
        const indicators = await this.fetchAllIndicators();
        
        let score = 50; // Neutral baseline
        let riskOnFactors = 0;
        let riskOffFactors = 0;

        // Assess each indicator
        if (indicators.dxy?.interpretation) {
            if (indicators.dxy.interpretation.bullishForBTC) riskOnFactors++;
            else riskOffFactors++;
        }

        if (indicators.treasury?.interpretation) {
            if (indicators.treasury.interpretation.bullishForBTC) riskOnFactors++;
            else riskOffFactors++;
        }

        if (indicators.fedFunds?.interpretation) {
            if (indicators.fedFunds.interpretation.bullishForBTC) riskOnFactors++;
            else riskOffFactors++;
        }

        if (indicators.btcSP500Correlation?.interpretation) {
            score += indicators.btcSP500Correlation.interpretation.score - 50;
        }

        // Adjust score based on risk factors
        score += (riskOnFactors - riskOffFactors) * 10;
        score = Math.max(0, Math.min(100, score));

        return {
            ...indicators,
            environment: {
                score,
                regime: score > 60 ? 'RISK_ON' : score < 40 ? 'RISK_OFF' : 'NEUTRAL',
                riskOnFactors,
                riskOffFactors
            }
        };
    }

    // Interpretation methods
    interpretDXY(current, average) {
        const deviation = ((current - average) / average) * 100;
        
        if (deviation > 2) return { signal: 'STRONG_DOLLAR', bullishForBTC: false, score: 35 };
        if (deviation < -2) return { signal: 'WEAK_DOLLAR', bullishForBTC: true, score: 65 };
        return { signal: 'NEUTRAL', bullishForBTC: null, score: 50 };
    }

    interpretTreasuryYield(current) {
        if (current > 4.5) return { signal: 'HIGH_YIELDS', bullishForBTC: false, score: 35 };
        if (current < 3.0) return { signal: 'LOW_YIELDS', bullishForBTC: true, score: 65 };
        return { signal: 'NEUTRAL', bullishForBTC: null, score: 50 };
    }

    interpretCPI(yoyInflation) {
        if (yoyInflation > 5) return { signal: 'HIGH_INFLATION', bullishForBTC: true, score: 65 };
        if (yoyInflation < 2) return { signal: 'LOW_INFLATION', bullishForBTC: false, score: 45 };
        return { signal: 'MODERATE_INFLATION', bullishForBTC: null, score: 50 };
    }

    interpretFedFunds(current, change) {
        if (current > 5 && change > 0) return { signal: 'HAWKISH', bullishForBTC: false, score: 30 };
        if (current < 3 && change < 0) return { signal: 'DOVISH', bullishForBTC: true, score: 70 };
        return { signal: 'NEUTRAL', bullishForBTC: null, score: 50 };
    }

    interpretCorrelation(correlation) {
        if (correlation > 0.7) return { signal: 'HIGH_CORRELATION', score: 55 };
        if (correlation < -0.3) return { signal: 'NEGATIVE_CORRELATION', score: 45 };
        return { signal: 'LOW_CORRELATION', score: 50 };
    }

    // Mock data methods
    getMockDXY() {
        return {
            current: 104.5,
            change24h: 0.15,
            average30d: 104.2,
            timestamp: Date.now(),
            interpretation: { signal: 'NEUTRAL', bullishForBTC: null, score: 50 },
            mock: true
        };
    }

    getMockSP500() {
        return {
            current: 4500,
            change24h: 0.35,
            timestamp: Date.now(),
            closes: Array(30).fill(4500),
            mock: true
        };
    }

    getMockTreasuryYield() {
        return {
            current: 4.2,
            change: 0.05,
            date: new Date().toISOString().split('T')[0],
            interpretation: { signal: 'NEUTRAL', bullishForBTC: null, score: 50 },
            mock: true
        };
    }

    getMockCPI() {
        return {
            current: 315.5,
            yoyInflation: 3.2,
            date: new Date().toISOString().split('T')[0],
            interpretation: { signal: 'MODERATE_INFLATION', bullishForBTC: null, score: 50 },
            mock: true
        };
    }

    getMockFedFunds() {
        return {
            current: 5.25,
            change: 0,
            date: new Date().toISOString().split('T')[0],
            interpretation: { signal: 'NEUTRAL', bullishForBTC: null, score: 50 },
            mock: true
        };
    }

    getMockCorrelation() {
        return {
            correlation: 0.45,
            interpretation: { signal: 'LOW_CORRELATION', score: 50 },
            timestamp: Date.now(),
            mock: true
        };
    }
}

// Create singleton instance
const macroAPI = new MacroAPI();

export default macroAPI;
export { MacroAPI };