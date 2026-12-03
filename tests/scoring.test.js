import './helpers/storage.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextSignalState, SIGNAL_RULES, computeScore, ensembleScore, verdictFor, computeTrendScore } from '../js/scoring.js';
import { FEATURE_WEIGHTS } from '../js/config.js';

const initial = { currentSignal: 'hold', pendingSignal: null, pendingCount: 0, lastSignalTime: null, lastConfirmedTime: null };
const BUY = SIGNAL_RULES.BUY_THRESHOLD + 5;
const SELL = SIGNAL_RULES.SELL_THRESHOLD - 5;
const NEUTRAL = 50;

function run(scores, start = initial, t0 = 0) {
    return scores.reduce((s, score, i) => nextSignalState(s, score, t0 + i * 1000), start);
}

test('a buy signal needs REQUIRED_CONFIRMATIONS consecutive buy readings', () => {
    assert.equal(run([BUY, BUY]).currentSignal, 'hold');
    assert.equal(run([BUY, BUY, BUY]).currentSignal, 'buy');
});

test('regression: quiet readings no longer pre-load the confirmation counter', () => {
    // The old code counted "hold == hold" readings, so one buy reading after
    // a few quiet refreshes flipped the signal immediately.
    const s = run([NEUTRAL, NEUTRAL, NEUTRAL, NEUTRAL, BUY]);
    assert.equal(s.currentSignal, 'hold');
    assert.equal(s.pendingCount, 1);
});

test('an interrupted streak starts over', () => {
    assert.equal(run([BUY, BUY, NEUTRAL, BUY, BUY]).currentSignal, 'hold');
    assert.equal(run([BUY, BUY, SELL, BUY, BUY]).currentSignal, 'hold');
});

test('signal decays to hold when not re-confirmed for SIGNAL_MAX_AGE_MS', () => {
    const buy = run([BUY, BUY, BUY]);
    const later = nextSignalState(buy, NEUTRAL, buy.lastConfirmedTime + SIGNAL_RULES.SIGNAL_MAX_AGE_MS + 1);
    assert.equal(later.currentSignal, 'hold');

    // ...but readings that agree keep it alive
    const kept = nextSignalState(buy, BUY, buy.lastConfirmedTime + SIGNAL_RULES.SIGNAL_MAX_AGE_MS - 1);
    const stillKept = nextSignalState(kept, NEUTRAL, buy.lastConfirmedTime + SIGNAL_RULES.SIGNAL_MAX_AGE_MS + 1);
    assert.equal(stillKept.currentSignal, 'buy');
});

function makeState() {
    return {
        loading: false,
        error: null,
        aggressiveness: 'Balanced',
        indicators: {
            btcPrice: 90000, sma50: 95000, fearAndGreed: 20, rsi: 32, macdHistogram: -50,
            bollingerPosition: 15, mempoolCongestion: 70, networkActivity: 600000,
            volume24h: 30e9, feeRate: 3, unconfirmedTx: 40000, redditSentimentNet: null
        },
        dataStatus: { coingecko: true, feargreed: true, mempool: true, coinpaprika: true, blockchain: true },
        score: {},
        log: [],
        ohlcData: []
    };
}

test('re-scoring (risk mode / settings change) does not add history entries', () => {
    const state = makeState();
    computeScore(state, { record: true });
    assert.equal(state.log.length, 1);

    state.aggressiveness = 'Aggressive';
    computeScore(state);
    computeScore(state);
    assert.equal(state.log.length, 1);
    assert.equal(state.log[0].price, 90000);
});

test('score stays within 0-100 and sub-scores within 0-25', () => {
    const state = makeState();
    computeScore(state, { record: true });
    assert.ok(state.score.final >= 0 && state.score.final <= 100);
    for (const k of ['momentum', 'trend', 'sentiment', 'onchain']) {
        assert.ok(state.score[k] >= 0 && state.score[k] <= 25, `${k}=${state.score[k]}`);
    }
});

test('regression: a perfect reading scores 100, not 65 (phantom derivatives/macro weight)', () => {
    const all = { momentum: 25, trend: 25, sentiment: 25, onchain: 25 };
    assert.equal(Math.round(ensembleScore(all, FEATURE_WEIGHTS)), 100);
    const half = { momentum: 12.5, trend: 12.5, sentiment: 12.5, onchain: 12.5 };
    assert.equal(Math.round(ensembleScore(half, FEATURE_WEIGHTS)), 50);
});

test('a factor whose sources all failed is left out, not scored as 0', () => {
    const withGap = { momentum: 20, trend: 20, sentiment: null, onchain: 20 };
    assert.equal(Math.round(ensembleScore(withGap, FEATURE_WEIGHTS)), 80);
    assert.equal(computeTrendScore({ btcPrice: null, sma50: null, bollingerPosition: null }), null);
});

test('verdict scale is symmetric and matches the confirmation thresholds', () => {
    const { BUY_THRESHOLD: buy, SELL_THRESHOLD: sell } = SIGNAL_RULES;
    assert.equal(verdictFor(buy).label, 'Buy');
    assert.equal(verdictFor(buy - 1).label, 'Lean Buy');
    assert.equal(verdictFor(50).label, 'Hold');
    assert.equal(verdictFor(sell + 1).label, 'Lean Sell');
    assert.equal(verdictFor(sell).label, 'Sell');
    assert.equal(verdictFor(NaN).label, 'No signal');
    // mirror image around 50
    for (let s = 0; s <= 100; s++) {
        const a = verdictFor(s).tone;
        const b = verdictFor(100 - s).tone;
        assert.equal(a.replace('buy', 'X').replace('sell', 'buy').replace('X', 'sell'), b, `score ${s}`);
    }
});
