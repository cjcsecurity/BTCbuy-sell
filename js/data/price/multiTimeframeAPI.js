/**
 * Multi-Timeframe Price API
 * 
 * Enhanced price data aggregation from multiple sources:
 * - 1h, 4h, 1d, 1w OHLCV data
 * - Multiple exchange aggregation
 * - Better granularity than CoinGecko for technical analysis
 * 
 * @module data/price/multiTimeframeAPI
 */

import cacheManager from '../cache/cacheManager.js';
import dataAggregator from '../cache/dataAggregator.js';

/**
 * Timeframe configurations
 */
const TIMEFRAMES = {
    '1m': { interval: '1m', limit: 60, ttl: 60 * 1000 },
    '5m': { interval: '5m', limit: 288, ttl: 5 * 60 * 1000 },
    '15m': { interval: '15m', limit: 96, ttl: 15 * 60 * 1000 },
    '1h': { interval: '1h', limit: 168, ttl: 60 * 60 * 1000 },
    '4h': { interval: '4h', limit: 180, ttl: 4 * 60 * 60 * 1000 },
    '1d': { interval: '1d', limit: 365, ttl: 24 * 60 * 60 * 1000 },
    '1w': { interval: '1w', limit: 104, ttl: 7 * 24 * 60 * 60 * 1000 }
};

/**
 * Multi-Timeframe Price API class
 */
class MultiTimeframeAPI {
    constructor() {
        this.baseUrls = {
            binance: 'https://api.binance.com/api/v3',
            coinbase: 'https://api.exchange.coinbase.com',
            kraken: 'https://api.kraken.com/0/public',
            coingecko: 'https://api.coingecko.com/api/v3'
        };
    }

    /**
     * Fetch OHLCV data for multiple timeframes
     * 
     * @param {string} symbol - Trading symbol (e.g., 'BTC', 'BTCUSDT')
     * @param {Array<string>} timeframes - Array of timeframes to fetch
     * @returns {Promise<Object>} Multi-timeframe OHLCV data
     */
    async fetchMultiTimeframe(symbol = 'BTC', timeframes = ['1h', '4h', '1d']) {
        const results = {};

        for (const tf of timeframes) {
            const cacheKey = `price_${symbol}_${tf}`;
            
            try {
                const data = await cacheManager.getOrFetch(
                    cacheKey,
                    () => this.fetchTimeframe(symbol, tf),
                    { category: 'price', ttl: TIMEFRAMES[tf]?.ttl }
                );
                results[tf] = data;
            } catch (error) {
                console.error(`Failed to fetch ${tf} data for ${symbol}:`, error);
                results[tf] = null;
            }
        }

        return results;
    }

    /**
     * Fetch single timeframe data with fallback sources
     * 
     * @param {string} symbol - Trading symbol
     * @param {string} timeframe - Timeframe (e.g., '1h', '4h', '1d')
     * @returns {Promise<Object>} OHLCV data
     */
    async fetchTimeframe(symbol, timeframe) {
        const config = TIMEFRAMES[timeframe];
        if (!config) {
            throw new Error(`Invalid timeframe: ${timeframe}`);
        }

        // Configure sources with fallback priority
        // For daily data in browser environment, prioritize CoinGecko (no CORS issues)
        const sources = [];
        
        if (config.interval === '1d') {
            // For daily data, CoinGecko works best in browser (no CORS)
            sources.push(
                {
                    name: 'coingecko',
                    priority: 1,
                    fetchFn: () => this.fetchCoinGecko(symbol, config),
                    rateLimit: { maxCalls: 10, windowMs: 60000 }
                },
                {
                    name: 'binance',
                    priority: 2,
                    fetchFn: () => this.fetchBinance(symbol, config),
                    rateLimit: { maxCalls: 20, windowMs: 60000 }
                },
                {
                    name: 'coinbase',
                    priority: 3,
                    fetchFn: () => this.fetchCoinbase(symbol, config),
                    rateLimit: { maxCalls: 10, windowMs: 60000 }
                }
            );
        } else {
            // For intraday data, try Binance first
            sources.push(
                {
                    name: 'binance',
                    priority: 1,
                    fetchFn: () => this.fetchBinance(symbol, config),
                    rateLimit: { maxCalls: 20, windowMs: 60000 }
                },
                {
                    name: 'coinbase',
                    priority: 2,
                    fetchFn: () => this.fetchCoinbase(symbol, config),
                    rateLimit: { maxCalls: 10, windowMs: 60000 }
                }
            );
        }

        const result = await dataAggregator.fetchWithFallback(sources, {
            strategy: 'first-success',
            timeout: 10000
        });

        return this.normalizeOHLCV(result.data, symbol, timeframe);
    }

    /**
     * Fetch from Binance API
     * 
     * @param {string} symbol - Symbol
     * @param {Object} config - Timeframe config
     * @returns {Promise<Array>} Raw OHLCV data
     */
    async fetchBinance(symbol, config) {
        // Convert symbol format (BTC -> BTCUSDT)
        const binanceSymbol = symbol === 'BTC' ? 'BTCUSDT' : symbol;
        
        const url = `${this.baseUrls.binance}/klines?symbol=${binanceSymbol}&interval=${config.interval}&limit=${config.limit}`;
        
        console.log(`[DEBUG] Binance API URL: ${url}`);
        console.log(`[DEBUG] Requesting ${config.limit} ${config.interval} candles for ${symbol}`);
        
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Binance API error: ${response.status}`);
        }

        const data = await response.json();
        
        console.log(`[DEBUG] Binance returned ${data.length} candles`);
        console.log(`[DEBUG] First candle timestamp: ${new Date(data[0]?.[0]).toISOString()}`);
        console.log(`[DEBUG] Last candle timestamp: ${new Date(data[data.length - 1]?.[0]).toISOString()}`);
        
        // Binance format: [timestamp, open, high, low, close, volume, ...]
        return data.map(candle => ({
            timestamp: candle[0],
            open: parseFloat(candle[1]),
            high: parseFloat(candle[2]),
            low: parseFloat(candle[3]),
            close: parseFloat(candle[4]),
            volume: parseFloat(candle[5])
        }));
    }

    /**
     * Fetch from Coinbase API
     * 
     * @param {string} symbol - Symbol
     * @param {Object} config - Timeframe config
     * @returns {Promise<Array>} Raw OHLCV data
     */
    async fetchCoinbase(symbol, config) {
        // Coinbase uses BTC-USD format
        const coinbaseSymbol = symbol === 'BTC' ? 'BTC-USD' : symbol;
        
        // Map interval to Coinbase granularity (in seconds)
        const granularityMap = {
            '1m': 60,
            '5m': 300,
            '15m': 900,
            '1h': 3600,
            '4h': 14400,
            '1d': 86400
        };
        
        const granularity = granularityMap[config.interval] || 3600;
        const end = Math.floor(Date.now() / 1000);
        const start = end - (granularity * config.limit);

        const url = `${this.baseUrls.coinbase}/products/${coinbaseSymbol}/candles?granularity=${granularity}&start=${start}&end=${end}`;
        
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Coinbase API error: ${response.status}`);
        }

        const data = await response.json();
        
        // Coinbase format: [timestamp, low, high, open, close, volume]
        return data.map(candle => ({
            timestamp: candle[0] * 1000, // Convert to milliseconds
            open: candle[3],
            high: candle[2],
            low: candle[1],
            close: candle[4],
            volume: candle[5]
        })).reverse(); // Coinbase returns newest first
    }

    /**
     * Fetch from CoinGecko API (fallback for daily data)
     *
     * @param {string} symbol - Symbol
     * @param {Object} config - Timeframe config
     * @returns {Promise<Array>} Raw OHLCV data
     */
    async fetchCoinGecko(symbol, config) {
        const coinId = symbol === 'BTC' ? 'bitcoin' : symbol.toLowerCase();
        
        // For daily data, use market_chart endpoint which supports more history
        if (config.interval === '1d') {
            // CoinGecko market_chart supports up to 365 days with 'max' or specific days
            const url = `${this.baseUrls.coingecko}/coins/${coinId}/market_chart?vs_currency=usd&days=${config.limit}&interval=daily`;
            
            console.log(`[DEBUG] CoinGecko API URL: ${url}`);
            console.log(`[DEBUG] Requesting ${config.limit} days for ${symbol}`);
            
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`CoinGecko API error: ${response.status}`);
            }

            const data = await response.json();
            
            console.log(`[DEBUG] CoinGecko returned ${data.prices?.length || 0} price points`);
            
            // CoinGecko market_chart format: { prices: [[timestamp, price]], total_volumes: [[timestamp, volume]] }
            if (!data.prices || data.prices.length === 0) {
                throw new Error('CoinGecko returned no price data');
            }
            
            // Convert to OHLCV format (for daily data, we approximate OHLC from price points)
            return data.prices.map((pricePoint, index) => {
                const timestamp = pricePoint[0];
                const price = pricePoint[1];
                const volume = data.total_volumes?.[index]?.[1] || null;
                
                // For daily approximation: open = close of previous, high/low = same as close
                // This is a simplification but works for backtesting
                return {
                    timestamp,
                    open: price,
                    high: price,
                    low: price,
                    close: price,
                    volume
                };
            });
        }
        
        // For other timeframes, CoinGecko doesn't support well
        throw new Error('CoinGecko only supports daily timeframe');
    }

    /**
     * Normalize OHLCV data to standard format
     * 
     * @param {Array} data - Raw OHLCV data
     * @param {string} symbol - Symbol
     * @param {string} timeframe - Timeframe
     * @returns {Object} Normalized data
     */
    normalizeOHLCV(data, symbol, timeframe) {
        if (!data || data.length === 0) {
            return {
                symbol,
                timeframe,
                data: [],
                metadata: {
                    count: 0,
                    firstTimestamp: null,
                    lastTimestamp: null,
                    source: 'unknown'
                }
            };
        }

        // Sort by timestamp ascending
        const sorted = data.sort((a, b) => a.timestamp - b.timestamp);

        // Calculate additional metrics
        const closes = sorted.map(d => d.close);
        const volumes = sorted.map(d => d.volume).filter(v => v !== null);

        return {
            symbol,
            timeframe,
            data: sorted,
            metadata: {
                count: sorted.length,
                firstTimestamp: sorted[0].timestamp,
                lastTimestamp: sorted[sorted.length - 1].timestamp,
                currentPrice: sorted[sorted.length - 1].close,
                priceChange24h: this.calculatePriceChange(sorted),
                avgVolume: volumes.length > 0 ? volumes.reduce((a, b) => a + b, 0) / volumes.length : null,
                high24h: Math.max(...sorted.slice(-24).map(d => d.high)),
                low24h: Math.min(...sorted.slice(-24).map(d => d.low))
            }
        };
    }

    /**
     * Calculate price change percentage
     * 
     * @param {Array} data - OHLCV data
     * @returns {number} Price change percentage
     */
    calculatePriceChange(data) {
        if (data.length < 24) return 0;
        
        const current = data[data.length - 1].close;
        const past = data[data.length - 24].close;
        
        return ((current - past) / past) * 100;
    }

    /**
     * Get current price from fastest source
     * 
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Current price data
     */
    async getCurrentPrice(symbol = 'BTC') {
        const cacheKey = `price_current_${symbol}`;
        
        return await cacheManager.getOrFetch(
            cacheKey,
            async () => {
                // Try Binance first (fastest)
                try {
                    const binanceSymbol = symbol === 'BTC' ? 'BTCUSDT' : symbol;
                    const url = `${this.baseUrls.binance}/ticker/24hr?symbol=${binanceSymbol}`;
                    const response = await fetch(url);
                    
                    if (response.ok) {
                        const data = await response.json();
                        return {
                            symbol,
                            price: parseFloat(data.lastPrice),
                            change24h: parseFloat(data.priceChangePercent),
                            high24h: parseFloat(data.highPrice),
                            low24h: parseFloat(data.lowPrice),
                            volume24h: parseFloat(data.volume),
                            timestamp: Date.now(),
                            source: 'binance'
                        };
                    }
                } catch (error) {
                    console.error('Binance current price fetch failed:', error);
                }

                // Fallback to CoinGecko
                const coinId = symbol === 'BTC' ? 'bitcoin' : symbol.toLowerCase();
                const url = `${this.baseUrls.coingecko}/simple/price?ids=${coinId}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`;
                const response = await fetch(url);
                
                if (!response.ok) {
                    throw new Error('All price sources failed');
                }

                const data = await response.json();
                const coinData = data[coinId];

                return {
                    symbol,
                    price: coinData.usd,
                    change24h: coinData.usd_24h_change,
                    volume24h: coinData.usd_24h_vol,
                    timestamp: Date.now(),
                    source: 'coingecko'
                };
            },
            { category: 'price', ttl: 10000 } // 10 second cache for current price
        );
    }

    /**
     * Get aggregate exchange data
     * 
     * @param {string} symbol - Trading symbol
     * @returns {Promise<Object>} Aggregate data from multiple exchanges
     */
    async getAggregateData(symbol = 'BTC') {
        const sources = ['binance', 'coinbase', 'coingecko'];
        const prices = [];

        for (const source of sources) {
            try {
                let price;
                if (source === 'binance') {
                    const data = await this.fetchBinance(symbol, TIMEFRAMES['1h']);
                    price = data[data.length - 1].close;
                } else if (source === 'coinbase') {
                    const data = await this.fetchCoinbase(symbol, TIMEFRAMES['1h']);
                    price = data[data.length - 1].close;
                }
                
                if (price) {
                    prices.push({ source, price });
                }
            } catch (error) {
                console.error(`Failed to get price from ${source}:`, error);
            }
        }

        if (prices.length === 0) {
            throw new Error('Could not fetch prices from any exchange');
        }

        const avgPrice = prices.reduce((sum, p) => sum + p.price, 0) / prices.length;
        const priceSpread = Math.max(...prices.map(p => p.price)) - Math.min(...prices.map(p => p.price));
        const spreadPercent = (priceSpread / avgPrice) * 100;

        return {
            symbol,
            averagePrice: avgPrice,
            exchangePrices: prices,
            spread: priceSpread,
            spreadPercent,
            timestamp: Date.now()
        };
    }
}

// Create singleton instance
const multiTimeframeAPI = new MultiTimeframeAPI();

export default multiTimeframeAPI;
export { MultiTimeframeAPI, TIMEFRAMES };