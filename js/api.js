// Bitcoin Smart HODL Buy Signal - API Functions

import { API_ENDPOINTS, MEMPOOL_CONGESTION } from './config.js';
import { normalizeToScore, fetchWithTimeout } from './utils.js';
import { calculateRSI, calculateMACD, calculateBollingerBands, aggregateDailyCandles } from './indicators.js';

/**
 * Fetch data from all APIs. Each source fails independently; its status
 * badge goes red and the scorer works with whatever did arrive.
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

    // Without price data there is no signal at all; say so instead of letting
    // the gauge render a stale or zero score as if it were a real reading.
    if (!appState.dataStatus.coingecko) {
        appState.error = 'Price data unavailable';
    }

    appState.lastUpdated = Date.now();
    appState.loading = false;
}

async function fetchJSON(url, label) {
    const response = await fetchWithTimeout(url);
    if (!response.ok) throw new Error(`${label} API error: HTTP ${response.status}`);
    return response.json();
}

/**
 * Compute every price-derived indicator from a series of daily closes.
 * Exported for tests.
 */
export function computePriceIndicators(closes) {
    const sma50 = closes.length >= 50
        ? closes.slice(-50).reduce((a, b) => a + b, 0) / 50
        : null;
    const macd = calculateMACD(closes);
    const bb = calculateBollingerBands(closes);

    return {
        btcPrice: closes.length ? closes[closes.length - 1] : null,
        sma50,
        rsi: calculateRSI(closes),
        macd: macd.macd,
        macdSignal: macd.signal,
        macdHistogram: macd.histogram,
        bollingerBands: bb,
        bollingerPosition: bb.position
    };
}

/**
 * Fetch CoinGecko market data: 90 daily closes for the price indicators,
 * plus 30 days of 4h candles rolled up into daily OHLC for ATR.
 */
async function fetchCoinGeckoData(appState) {
    try {
        const [chartResult, ohlcResult] = await Promise.allSettled([
            fetchJSON(API_ENDPOINTS.COINGECKO_MARKET_CHART, 'CoinGecko'),
            fetchJSON(API_ENDPOINTS.COINGECKO_OHLC, 'CoinGecko OHLC')
        ]);

        if (chartResult.status === 'rejected') throw chartResult.reason;

        const chartData = chartResult.value;
        if (!Array.isArray(chartData?.prices) || chartData.prices.length === 0) {
            throw new Error('CoinGecko returned no price data');
        }

        // Full daily series; charts decide how much of it to display.
        appState.priceData = chartData.prices;
        const closes = chartData.prices.map(p => p[1]);
        appState.priceHistory = closes;

        // RSI is computed from DAILY closes. It used to run on CoinGecko's
        // 4-day OHLC candles while the card said "Daily RSI".
        Object.assign(appState.indicators, computePriceIndicators(closes));

        if (ohlcResult.status === 'fulfilled' && Array.isArray(ohlcResult.value)) {
            appState.ohlcData = aggregateDailyCandles(ohlcResult.value);
        } else {
            console.warn('CoinGecko OHLC fetch failed; ATR/volatility unavailable:', ohlcResult.reason);
            appState.ohlcData = [];
        }
    } catch (error) {
        console.error('CoinGecko fetch failed:', error);
        // Clear the previous fetch's price series so nothing downstream
        // (tiles, charts, risk levels) presents it as current.
        Object.assign(appState.indicators, computePriceIndicators([]));
        appState.priceData = [];
        appState.priceHistory = [];
        appState.ohlcData = [];
        throw error;
    }
}

/**
 * Fetch Fear & Greed Index
 */
async function fetchFearAndGreed(appState) {
    try {
        const data = await fetchJSON(API_ENDPOINTS.FEAR_AND_GREED, 'Fear & Greed');
        const value = parseInt(data?.data?.[0]?.value, 10);
        if (!Number.isFinite(value)) throw new Error('Fear & Greed returned no value');
        appState.indicators.fearAndGreed = value;
        appState.indicators.fearAndGreedLabel = data?.data?.[0]?.value_classification || null;
    } catch (error) {
        // A failed source shows "--" rather than the previous fetch's value.
        appState.indicators.fearAndGreed = null;
        appState.indicators.fearAndGreedLabel = null;
        console.error('Fear & Greed fetch failed:', error);
        throw error;
    }
}

/**
 * Map mempool size (MvB) to a 0-100 congestion score where 100 = empty.
 * The old mapping was centred on 0 MB, so it never exceeded 50 and the
 * "Low" congestion label (> 70) could never appear.
 */
export function mempoolCongestionScore(vsizeBytes) {
    if (!Number.isFinite(vsizeBytes)) return null;
    const sizeMB = vsizeBytes / 1_000_000;
    return normalizeToScore(sizeMB, MEMPOOL_CONGESTION.centerMB, MEMPOOL_CONGESTION.rangeMB, true);
}

/**
 * Fetch Mempool data
 */
async function fetchMempoolData(appState) {
    try {
        const [feesData, statsData] = await Promise.all([
            fetchJSON(API_ENDPOINTS.MEMPOOL_FEES, 'Mempool'),
            fetchJSON(API_ENDPOINTS.MEMPOOL_STATS, 'Mempool')
        ]);

        appState.indicators.feeRate = Number.isFinite(feesData?.fastestFee) ? feesData.fastestFee : null;
        appState.indicators.mempoolCongestion = mempoolCongestionScore(statsData?.vsize);
    } catch (error) {
        appState.indicators.feeRate = null;
        appState.indicators.mempoolCongestion = null;
        console.error('Mempool fetch failed:', error);
        throw error;
    }
}

/**
 * Fetch CoinPaprika data
 */
async function fetchCoinPaprikaData(appState) {
    try {
        const data = await fetchJSON(API_ENDPOINTS.COINPAPRIKA_TICKER, 'CoinPaprika');
        const volume = data?.quotes?.USD?.volume_24h;
        if (!Number.isFinite(volume)) throw new Error('CoinPaprika returned no volume');
        appState.indicators.volume24h = volume;
    } catch (error) {
        appState.indicators.volume24h = null;
        console.error('CoinPaprika fetch failed:', error);
        throw error;
    }
}

/**
 * Parse a positive integer count; zero/garbage becomes null so a broken
 * upstream endpoint reads as "missing" rather than "no activity".
 */
function positiveCount(value) {
    const n = typeof value === 'number' ? value : parseInt(value, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Fetch Blockchain.com data
 */
async function fetchBlockchainData(appState) {
    try {
        const [statsResult, unconfirmedResult] = await Promise.allSettled([
            fetchJSON(API_ENDPOINTS.BLOCKCHAIN_STATS, 'Blockchain.com'),
            fetchWithTimeout(API_ENDPOINTS.BLOCKCHAIN_UNCONFIRMED).then(r => {
                if (!r.ok) throw new Error(`Blockchain.com API error: HTTP ${r.status}`);
                return r.text();
            })
        ]);

        const txCount = statsResult.status === 'fulfilled' ? positiveCount(statsResult.value?.n_tx) : null;
        const unconfirmed = unconfirmedResult.status === 'fulfilled' ? positiveCount(unconfirmedResult.value) : null;

        appState.indicators.networkActivity = txCount;
        appState.indicators.unconfirmedTx = unconfirmed;

        if (txCount === null && unconfirmed === null) {
            throw new Error('Blockchain.com returned no usable data');
        }
    } catch (error) {
        appState.indicators.networkActivity = null;
        appState.indicators.unconfirmedTx = null;
        console.error('Blockchain.com fetch failed:', error);
        throw error;
    }
}
