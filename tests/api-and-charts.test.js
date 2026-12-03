import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePriceIndicators, mempoolCongestionScore } from '../js/api.js';
import { buildChartSeries, alignToLength } from '../js/charts.js';
import { calculateRSI } from '../js/indicators.js';

const DAY = 86400000;
// Same length as the dashboard's CoinGecko request (days=120 -> 121 points)
const closes = Array.from({ length: 121 }, (_, i) => 60000 + Math.sin(i / 5) * 3000 + i * 50);
const priceData = closes.map((c, i) => [Date.UTC(2026, 0, 1) + i * DAY, c]);

test('price indicators come from daily closes', () => {
    const ind = computePriceIndicators(closes);
    assert.equal(ind.btcPrice, closes.at(-1));
    assert.equal(ind.rsi, calculateRSI(closes));
    const expectedSma = closes.slice(-50).reduce((a, b) => a + b, 0) / 50;
    assert.ok(Math.abs(ind.sma50 - expectedSma) < 1e-6);
    assert.ok(Number.isFinite(ind.macdHistogram));
    assert.ok(Number.isFinite(ind.bollingerPosition));
});

test('SMA50 is null rather than wrong when history is short', () => {
    assert.equal(computePriceIndicators(closes.slice(0, 30)).sma50, null);
});

test('mempool congestion uses the full 0-100 range so "Low" is reachable', () => {
    assert.ok(mempoolCongestionScore(0) > 90);
    assert.ok(Math.abs(mempoolCongestionScore(50e6) - 50) < 1e-9);
    assert.ok(mempoolCongestionScore(150e6) < 10);
    assert.equal(mempoolCongestionScore(undefined), null);
});

test('alignToLength left-pads and trims', () => {
    assert.deepEqual(alignToLength([1, 2], 4), [null, null, 1, 2]);
    assert.deepEqual(alignToLength([1, 2, 3], 2), [2, 3]);
});

test('chart overlays line up with the price they belong to', () => {
    const s = buildChartSeries(priceData, 60);
    for (const key of ['labels', 'prices', 'bbUpper', 'bbLower', 'sma50', 'rsi', 'macdHistogram']) {
        assert.equal(s[key].length, 60, key);
    }

    // Bollinger middle for the last visible day = SMA20 of the 20 closes ending there
    const last20 = closes.slice(-20);
    const mid = last20.reduce((a, b) => a + b, 0) / 20;
    assert.ok(Math.abs((s.bbUpper.at(-1) + s.bbLower.at(-1)) / 2 - mid) < 1e-6);

    // With 121 days of history the overlays are warmed up across the whole window
    assert.ok(s.bbUpper.every(Number.isFinite));
    assert.ok(s.sma50.every(Number.isFinite));
    assert.ok(Math.abs(s.rsi.at(-1) - calculateRSI(closes)) < 1e-9);
});
