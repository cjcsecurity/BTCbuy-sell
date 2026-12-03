import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    calculateRSI,
    calculateRSIArray,
    calculateBollingerBands,
    calculateMACD,
    aggregateDailyCandles
} from '../js/indicators.js';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

test('RSI accepts plain closes and OHLC rows with the same result', () => {
    const closes = Array.from({ length: 40 }, (_, i) => 100 + Math.sin(i / 3) * 10 + i * 0.2);
    const rows = closes.map((c, i) => [i * DAY, c, c + 1, c - 1, c]);
    assert.equal(calculateRSI(closes), calculateRSI(rows));
});

test('RSI is 100 for a series that only rises, and null when too short', () => {
    const rising = Array.from({ length: 20 }, (_, i) => 100 + i);
    assert.equal(calculateRSI(rising), 100);
    assert.equal(calculateRSI(rising.slice(0, 10)), null);
});

test('RSI array ends at the same value as the scalar RSI', () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + Math.cos(i / 4) * 8);
    const arr = calculateRSIArray(closes);
    assert.equal(arr.length, closes.length - 14);
    assert.ok(Math.abs(arr[arr.length - 1] - calculateRSI(closes)) < 1e-9);
});

test('Bollinger position is 50 (not NaN) for flat prices', () => {
    const flat = Array(25).fill(100);
    assert.equal(calculateBollingerBands(flat).position, 50);
});

test('MACD needs slow + signal periods of data', () => {
    assert.equal(calculateMACD(Array(30).fill(1)).histogram, null);
    assert.ok(Number.isFinite(calculateMACD(Array.from({ length: 40 }, (_, i) => i)).histogram));
});

test('aggregateDailyCandles rolls 4h candles (timestamped at close) into UTC days', () => {
    const day0 = Date.UTC(2026, 0, 10);
    // Six 4h candles for day0: closes at 04:00 ... 24:00 (= next midnight)
    const rows = [];
    for (let k = 1; k <= 6; k++) {
        const close = 100 + k;
        rows.push([day0 + k * 4 * HOUR, close - 0.5, close + 2, close - 3, close]);
    }
    // One candle belonging to day1
    rows.push([day0 + DAY + 4 * HOUR, 200, 205, 195, 201]);

    const days = aggregateDailyCandles(rows.reverse()); // order must not matter
    assert.equal(days.length, 2);

    const [d0, d1] = days;
    assert.equal(d0[0], day0);
    assert.equal(d0[1], 100.5);     // open of first 4h candle
    assert.equal(d0[2], 108);       // max high
    assert.equal(d0[3], 98);        // min low
    assert.equal(d0[4], 106);       // close of the candle ending at midnight
    assert.equal(d1[0], day0 + DAY);
    assert.equal(d1[4], 201);
});
