// Bitcoin Smart HODL Buy Signal - API Functions

import { API_ENDPOINTS } from './config.js';
import { normalizeToScore } from './utils.js';
import { calculateRSI, calculateMACD, calculateBollingerBands } from './indicators.js';

/**
 * Fetch data from all APIs
 */
export async function fetchAllData(appState) {
    appState.loading = true;
    appState.error = null;

    const results = await Promise.allSettled([
        fetchCoinGeckoData(appState),
        fetchFearAndGreed(appState),
        fetchMempoolData(appState),
        fetchCoinPaprikaData(appState),
        fetchBlockchainData(appState)
    ]);

    // Update data status based on results
    appState.dataStatus.coingecko = results[0].status === 'fulfilled';
    appState.dataStatus.feargreed = results[1].status === 'fulfilled';
    appState.dataStatus.mempool = results[2].status === 'fulfilled';
    appState.dataStatus.coinpaprika = results[3].status === 'fulfilled';
    appState.dataStatus.blockchain = results[4].status === 'fulfilled';

    appState.loading = false;
}

/**
 * Fetch CoinGecko market data
 */
async function fetchCoinGeckoData(appState) {
    try {
        const [chartResponse, ohlcResponse] = await Promise.all([
            fetch(API_ENDPOINTS.COINGECKO_MARKET_CHART),
            fetch(API_ENDPOINTS.COINGECKO_OHLC)
        ]);

        if (!chartResponse.ok || !ohlcResponse.ok) {
            throw new Error('CoinGecko API error');
        }

        const chartData = await chartResponse.json();
        const ohlcData = await ohlcResponse.json();

        // Store chart data with timestamps (last 60 days)
        appState.priceData = chartData.prices.slice(-60);
        appState.ohlcData = ohlcData;

        // Price data
        const prices = chartData.prices.map(p => p[1]);
        appState.priceHistory = prices;
        appState.indicators.btcPrice = prices[prices.length - 1];
        
        // SMA 50
        const closingPrices = prices.slice(-50);
        const sum = closingPrices.reduce((a, b) => a + b, 0);
        appState.indicators.sma50 = sum / 50;

        // RSI
        appState.indicators.rsi = calculateRSI(ohlcData);

        // MACD
        const macdData = calculateMACD(prices);
        appState.indicators.macd = macdData.macd;
        appState.indicators.macdSignal = macdData.signal;
        appState.indicators.macdHistogram = macdData.histogram;

        // Bollinger Bands
        const bbData = calculateBollingerBands(prices);
        appState.indicators.bollingerBands = bbData;
        appState.indicators.bollingerPosition = bbData.position;

    } catch (error) {
        console.error('CoinGecko fetch failed:', error);
        throw error;
    }
}

/**
 * Fetch Fear & Greed Index
 */
async function fetchFearAndGreed(appState) {
    try {
        const response = await fetch(API_ENDPOINTS.FEAR_AND_GREED);
        if (!response.ok) throw new Error('Fear & Greed API error');
        
        const data = await response.json();
        appState.indicators.fearAndGreed = parseInt(data.data[0].value, 10);
    } catch (error) {
        console.error('Fear & Greed fetch failed:', error);
        throw error;
    }
}

/**
 * Fetch Mempool data
 */
async function fetchMempoolData(appState) {
    try {
        const [feesResponse, statsResponse] = await Promise.all([
            fetch(API_ENDPOINTS.MEMPOOL_FEES),
            fetch(API_ENDPOINTS.MEMPOOL_STATS)
        ]);

        if (!feesResponse.ok || !statsResponse.ok) {
            throw new Error('Mempool API error');
        }

        const feesData = await feesResponse.json();
        const statsData = await statsResponse.json();

        appState.indicators.feeRate = feesData.fastestFee;
        
        // Mempool congestion: normalize based on typical range (0-50MB = low, >200MB = high)
        const mempoolSize = statsData.vsize / 1000000; // Convert to MB
        appState.indicators.mempoolCongestion = normalizeToScore(mempoolSize, 0, 100, true);

    } catch (error) {
        console.error('Mempool fetch failed:', error);
        throw error;
    }
}

/**
 * Fetch CoinPaprika data
 */
async function fetchCoinPaprikaData(appState) {
    try {
        const response = await fetch(API_ENDPOINTS.COINPAPRIKA_TICKER);
        if (!response.ok) throw new Error('CoinPaprika API error');
        
        const data = await response.json();
        appState.indicators.volume24h = data.quotes.USD.volume_24h;
    } catch (error) {
        console.error('CoinPaprika fetch failed:', error);
        throw error;
    }
}

/**
 * Fetch Blockchain.com data
 */
async function fetchBlockchainData(appState) {
    try {
        const [txCountResponse, unconfirmedResponse] = await Promise.all([
            fetch(API_ENDPOINTS.BLOCKCHAIN_TX_COUNT),
            fetch(API_ENDPOINTS.BLOCKCHAIN_UNCONFIRMED)
        ]);

        if (!txCountResponse.ok || !unconfirmedResponse.ok) {
            throw new Error('Blockchain.com API error');
        }

        const txCount = await txCountResponse.text();
        const unconfirmed = await unconfirmedResponse.text();

        appState.indicators.networkActivity = parseInt(txCount, 10);
        appState.indicators.unconfirmedTx = parseInt(unconfirmed, 10);
    } catch (error) {
        console.error('Blockchain.com fetch failed:', error);
        throw error;
    }
}