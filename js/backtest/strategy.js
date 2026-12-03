// Backtest strategy used by the "Run Backtest" panel.
//
// Kept separate from app.js so it can be unit-tested and so the engine's
// contract (see backtester.js) lives next to the code that implements it.

import { calculateRSIArray, calculateBollingerBandsArray } from '../indicators.js';

/**
 * Turn daily candles into bar objects with the indicators the strategy
 * reads. Indicators are computed once over the whole series, and bar i only
 * uses closes up to i, so there is no look-ahead. Computing them on the full
 * history (rather than inside each walk-forward window) means out-of-sample
 * windows don't lose their first weeks to indicator warm-up.
 *
 * @param {Array<{timestamp:number, open:number, high:number, low:number, close:number, volume?:number}>} candles
 * @returns {Array<Object>} bars: { date, open, high, low, close, volume, rsi, bollingerPosition }
 */
export function prepareStrategyBars(candles, { rsiPeriod = 14, bbPeriod = 20, bbStdDev = 2 } = {}) {
    const closes = candles.map(c => c.close);
    const rsi = calculateRSIArray(closes, rsiPeriod);              // starts at index rsiPeriod
    const bb = calculateBollingerBandsArray(closes, bbPeriod, bbStdDev); // starts at index bbPeriod - 1

    return candles.map((c, i) => {
        const rsiIdx = i - rsiPeriod;
        const bbIdx = i - (bbPeriod - 1);
        let bollingerPosition = null;
        if (bbIdx >= 0) {
            const width = bb.upper[bbIdx] - bb.lower[bbIdx];
            bollingerPosition = width > 0 ? ((c.close - bb.lower[bbIdx]) / width) * 100 : 50;
        }
        return {
            date: c.timestamp,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
            volume: c.volume ?? 0,
            rsi: rsiIdx >= 0 ? rsi[rsiIdx] : null,
            bollingerPosition
        };
    });
}

/**
 * Long-only mean-reversion strategy mirroring the dashboard's buy-the-dip
 * logic: buy when RSI and Bollinger position are both depressed, exit when
 * either is stretched. Returns 'EXIT' rather than 'SELL' because the engine
 * treats SELL-while-flat as opening a short, which this dashboard never
 * recommends.
 *
 * @param {Array<Object>} data - Bars up to and including the current one
 * @param {Object} bar - Current bar
 * @param {Object} params - { rsiThreshold, bollingerPosition, exitRsi, exitBollinger }
 */
export function meanReversionStrategy(data, bar, params = {}) {
    if (!bar || !Number.isFinite(bar.rsi) || !Number.isFinite(bar.bollingerPosition)) return null;

    const rsiThreshold = params.rsiThreshold ?? 35;
    const bbThreshold = params.bollingerPosition ?? 25;
    const exitRsi = params.exitRsi ?? 70;
    const exitBollinger = params.exitBollinger ?? 75;

    if (bar.rsi < rsiThreshold && bar.bollingerPosition < bbThreshold) return 'BUY';
    if (bar.rsi > exitRsi || bar.bollingerPosition > exitBollinger) return 'EXIT';
    return null;
}

/**
 * Buy-and-hold return between two bar indexes (inclusive), for comparison
 * with the strategy's out-of-sample result.
 */
export function buyAndHoldReturn(bars, startIdx, endIdx) {
    const start = bars[startIdx]?.close;
    const end = bars[endIdx]?.close;
    return Number.isFinite(start) && Number.isFinite(end) && start > 0 ? (end - start) / start : null;
}
