import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBacktest } from '../js/backtest/backtester.js';
import { runWalkForwardOptimization } from '../js/backtest/wfo.js';
import { prepareStrategyBars, meanReversionStrategy, buyAndHoldReturn } from '../js/backtest/strategy.js';

const DAY = 86400000;

// Oscillating price with drift: gives the mean-reversion strategy real dips to buy
function makeCandles(n = 500) {
    return Array.from({ length: n }, (_, i) => {
        const close = 50000 + Math.sin(i / 7) * 6000 + Math.sin(i / 23) * 4000 + i * 20;
        return { timestamp: Date.UTC(2025, 0, 1) + i * DAY, open: close, high: close * 1.01, low: close * 0.99, close, volume: 1 };
    });
}

test('prepareStrategyBars attaches indicators without look-ahead', () => {
    const candles = makeCandles(100);
    const bars = prepareStrategyBars(candles);
    assert.equal(bars.length, 100);
    assert.equal(bars[13].rsi, null);
    assert.ok(Number.isFinite(bars[14].rsi));
    assert.equal(bars[18].bollingerPosition, null);
    assert.ok(Number.isFinite(bars[19].bollingerPosition));

    // Changing a future close must not change an earlier bar's indicators
    const altered = candles.map((c, i) => i === 80 ? { ...c, close: c.close * 2 } : c);
    const bars2 = prepareStrategyBars(altered);
    assert.equal(bars2[79].rsi, bars[79].rsi);
    assert.equal(bars2[79].bollingerPosition, bars[79].bollingerPosition);
});

test('engine accepts string / null signals (used to crash on signal.action)', async () => {
    const bars = prepareStrategyBars(makeCandles(120));
    const res = await runBacktest({ warmupBars: 0 }, bars, (data, bar) => meanReversionStrategy(data, bar));
    assert.ok(Array.isArray(res.trades));
    assert.ok(Number.isFinite(res.finalCapital));
});

test('long-only strategy never opens shorts', async () => {
    const bars = prepareStrategyBars(makeCandles(300));
    const res = await runBacktest({ warmupBars: 0 }, bars, (d, b) => meanReversionStrategy(d, b));
    assert.ok(res.trades.length > 0, 'expected at least one trade on oscillating data');
    assert.ok(res.trades.every(t => t.direction === 'long'));
});

test('walk-forward optimisation completes every window and trades out-of-sample', async () => {
    const bars = prepareStrategyBars(makeCandles(500));
    const wfo = await runWalkForwardOptimization({
        inSampleDays: 180,
        outSampleDays: 60,
        parameterGrid: { rsiThreshold: [30, 35, 40], bollingerPosition: [20, 25, 30] },
        backtestConfig: { initialCapital: 10000, warmupBars: 0 }
    }, bars, meanReversionStrategy);

    // stepDays defaults to outSampleDays: floor((500 - 240) / 60) + 1 = 5 windows
    assert.equal(wfo.summary.totalWindows, 5);
    assert.equal(wfo.summary.successfulWindows, 5);
    assert.ok(wfo.combinedMetrics.totalTrades > 0);
    assert.ok(Number.isFinite(wfo.summary.avgDegradation));
    assert.ok(Number.isFinite(wfo.windows[0].inSample.period.start), 'window dates come from bar.date');

    // Out-of-sample windows are contiguous and non-overlapping
    for (let i = 1; i < wfo.windows.length; i++) {
        assert.equal(wfo.windows[i].outSample.period.start - wfo.windows[i - 1].outSample.period.end, DAY);
    }
});

test('buyAndHoldReturn', () => {
    const bars = [{ close: 100 }, { close: 150 }, { close: 120 }];
    assert.equal(buyAndHoldReturn(bars, 0, 2), 0.2);
    assert.equal(buyAndHoldReturn(bars, 0, 9), null);
});
