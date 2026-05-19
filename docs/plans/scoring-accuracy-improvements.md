# Scoring Accuracy Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate scoring bugs that distort signal accuracy, wire up existing but unused infrastructure (feature weights, volatility regimes, risk halting), add missing indicators and data sources (derivatives, on-chain, multi-timeframe), and harden the backtesting pipeline against overfitting and look-ahead bias.

**Architecture:** Pure client-side vanilla JS dashboard with ES6 modules. All scoring flows through `js/scoring.js` which calls four sub-score functions (`computeMomentumScore`, `computeTrendScore`, `computeSentimentScore`, `computeOnChainScore`) and combines them in `computeScore`. Configuration lives in `js/config.js` (exports: `SCORING_CONFIG`, `FEATURE_WEIGHTS`, `PARAMETER_GRIDS`, `DATA_SOURCES`, `TIMEFRAMES`, `RISK_CONFIG`). Backtesting uses `js/backtest/optimizer.js` (grid/Bayesian/cross-validation) and `js/backtest/wfo.js` (walk-forward optimization with rolling and anchored windows). Risk management uses `js/risk/atr.js` (ATR calculation, volatility regime detection) and `js/risk/riskManager.js` (position sizing, drawdown halting via `tradingHalted` flag). Technical indicators live in `js/indicators.js`.

**Tech Stack:** Vanilla JS (ES6 modules), Tailwind CSS (CDN), Chart.js, localStorage, OpenRouter AI integration

---

### Task 1: Fix Critical Scoring Bugs

**Files:**
- Modify: `js/backtest/optimizer.js`
- Modify: `js/scoring.js`
- Modify: `js/config.js`
- Modify: `js/utils.js`

- [ ] **Step 1: Fix cross-validation look-ahead bias in `crossValidateParameters`**

In `js/backtest/optimizer.js`, the `crossValidateParameters` function (lines 306-367) creates its training set by concatenating data from before AND after the test fold:

```javascript
// CURRENT (lines 322-325) — BUGGY: future data leaks into training set
const trainData = [
    ...historicalData.slice(0, testStart),
    ...historicalData.slice(testEnd)
];
```

This is standard k-fold CV for i.i.d. data, but financial time-series are NOT i.i.d. — using future data in training introduces look-ahead bias.

**Fix option A (recommended): Convert to expanding-window CV.**

Replace the train/test split logic inside the `for` loop (lines 317-351) with:

```javascript
for (let i = 0; i < numFolds; i++) {
    const testStart = (i + 1) * foldSize;  // test always comes AFTER training
    const testEnd = Math.min((i + 2) * foldSize, historicalData.length);
    
    if (testStart >= historicalData.length || testEnd > historicalData.length) break;
    
    // Expanding window: training = all data from start up to testStart
    const trainData = historicalData.slice(0, testStart);
    const testData = historicalData.slice(testStart, testEnd);
```

This ensures the training set only contains data that is temporally before the test set. The first fold uses 1/numFolds of data for training and the second fold for testing; each subsequent fold expands the training window.

**Fix option B: Deprecate `crossValidateParameters` and route callers to `combinatorialPurgedCV`.**

The `combinatorialPurgedCV` function in `js/backtest/wfo.js` (lines 360-411) already implements proper temporal separation with an embargo period (`embargoDays = 10`). Add a deprecation notice to `crossValidateParameters` and update any call sites to use `combinatorialPurgedCV` instead.

**Expected behavior:** No future price data should ever appear in a training set. Backtest metrics should decrease slightly (reflecting reality) because the model can no longer "peek" at future patterns.

- [ ] **Step 2: Fix RSI double-counting in scoring**

RSI is used in BOTH sub-score functions, giving it approximately 2x influence on the final score:

1. `computeMomentumScore` (line 29): `normalizeToScore(indicators.rsi, cfg.rsiCenter, cfg.rsiRange, true)` with `rsiCenter: 30` and `rsiWeight: 8`
2. `computeTrendScore` (line 64): `normalizeToScore(indicators.rsi, 40, 20, true)` with hardcoded center=40 and `rsiWeight: 5`

**Fix:** Remove RSI from `computeTrendScore` and redistribute its weight to the remaining trend indicators.

In `js/scoring.js`, delete lines 63-67 from `computeTrendScore`:

```javascript
// DELETE this block from computeTrendScore:
if (indicators.rsi !== null) {
    const rsiScore = normalizeToScore(indicators.rsi, 40, 20, true) * (cfg.rsiWeight / 100);
    score += rsiScore;
    weights += cfg.rsiWeight;
}
```

In `js/config.js`, update the `trend` section of `SCORING_CONFIG` (lines 40-47):

```javascript
trend: {
    smaRatioWeight: 13,       // was 10 — absorb some of the removed RSI weight
    smaCenter: 0.95,
    smaRange: 0.1,
    bollingerWeight: 12,      // was 10 — absorb remaining RSI weight
    bbCenter: 20,
    bbRange: 30
    // rsiWeight removed entirely
},
```

**Expected behavior:** RSI influences only the momentum sub-score. SMA ratio and Bollinger position each gain a bit more influence in the trend sub-score, which is appropriate since they are true trend indicators.

- [ ] **Step 3: Fix sigmoid sensitivity — `normalizeToScore` too flat with `rsiRange=20`**

In `js/utils.js` (line 28), the `normalizeToScore` function uses `1/range` as the sigmoid steepness. With `rsiRange: 20` (from `SCORING_CONFIG.momentum`), the steepness becomes `1/20 = 0.05`, making the sigmoid extremely flat. An RSI of 10 vs 50 produces nearly the same score.

**Fix:** In `js/config.js`, change the momentum `rsiRange` from 20 to 10:

```javascript
momentum: {
    macdWeight: 10,
    rsiWeight: 8,
    mempoolWeight: 7,
    rsiCenter: 30,
    rsiRange: 10       // was 20 — steepness changes from 0.05 to 0.1
},
```

**Verification:** After this change, `normalizeToScore(10, 30, 10, true)` should return a significantly higher score (more oversold = more bullish) than `normalizeToScore(50, 30, 10, true)`. The sigmoid steepness of 0.1 produces meaningful differentiation in the 15-45 RSI range.

- [ ] **Step 4: Fix hardcoded volume normalizer**

In `js/config.js`, line 54: `volumeNormalizer: 30000000000` (30B USD). This is a static value that becomes stale as BTC market cap and trading volume grow over time.

**Fix:** Replace the hardcoded normalizer with a rolling 20-period volume average calculated at runtime.

In `js/scoring.js`, modify `computeSentimentScore` (lines 86-90):

```javascript
// BEFORE:
if (indicators.volume24h !== null) {
    const volumeNormalized = Math.min(100, (indicators.volume24h / cfg.volumeNormalizer) * 100);
    score += volumeNormalized * (cfg.volumeWeight / 100);
    weights += cfg.volumeWeight;
}

// AFTER:
if (indicators.volume24h !== null) {
    // Use rolling average if available, fall back to config static value
    const normalizer = indicators.volumeAvg20 || cfg.volumeNormalizer;
    const volumeRatio = indicators.volume24h / normalizer;
    // volumeRatio > 1 means above-average volume (bullish for conviction)
    const volumeNormalized = Math.min(100, volumeRatio * 50); // 50 = average, 100 = 2x average
    score += volumeNormalized * (cfg.volumeWeight / 100);
    weights += cfg.volumeWeight;
}
```

In `js/api.js` (or wherever indicators are populated from the CoinGecko market chart response), compute `volumeAvg20` from the last 20 days of volume data and add it to the indicators object:

```javascript
// After fetching volume data from CoinGecko market_chart:
const volumes = marketChartData.total_volumes.map(v => v[1]);
const last20 = volumes.slice(-20);
indicators.volumeAvg20 = last20.reduce((a, b) => a + b, 0) / last20.length;
```

**Expected behavior:** Volume scoring is now relative to recent history. A $40B volume day when the 20-day average is $35B scores as above-average. The static `volumeNormalizer: 30000000000` in config.js becomes a fallback only, used when historical volume data is unavailable.

---

### Task 2: Wire Existing Infrastructure

**Files:**
- Modify: `js/scoring.js`
- Modify: `js/config.js`

- [ ] **Step 1: Connect `FEATURE_WEIGHTS` into `computeScore`**

The `FEATURE_WEIGHTS` config (config.js lines 333-339) defines a 5-category weight split (technical 25%, onchain 25%, derivatives 20%, macro 15%, sentiment 15%) but `computeScore` in scoring.js ignores it entirely. Currently each sub-score computes to a 0-25 range and they are simply added (line 165: `rawScore = momentum + trend + sentiment + onchain`), producing a hardcoded equal 25/25/25/25 split.

**Fix:** Import `FEATURE_WEIGHTS` in scoring.js and use it to weight the sub-scores:

```javascript
// In computeScore, replace lines 164-166:
// BEFORE:
const rawScore = momentum + trend + sentiment + onchain;

// AFTER:
// Each sub-score is 0-25; normalize to 0-1 then apply weights
const technicalNorm = ((momentum + trend) / 50);  // momentum+trend = technical
const onchainNorm = (onchain / 25);
const sentimentNorm = (sentiment / 25);

// derivatives and macro sub-scores default to 0 until Task 4/5 add them
const derivativesNorm = (appState.score.derivatives || 0) / 25;
const macroNorm = (appState.score.macro || 0) / 25;

const rawScore = (
    technicalNorm * FEATURE_WEIGHTS.technical +
    onchainNorm * FEATURE_WEIGHTS.onchain +
    derivativesNorm * FEATURE_WEIGHTS.derivatives +
    macroNorm * FEATURE_WEIGHTS.macro +
    sentimentNorm * FEATURE_WEIGHTS.sentiment
) * 100;
```

Add `FEATURE_WEIGHTS` to the import statement at line 4 of scoring.js:

```javascript
import { RISK_THRESHOLDS, FEATURES, RISK_CONFIG, SCORING_CONFIG, FEATURE_WEIGHTS } from './config.js';
```

**Expected behavior:** The overall score is now weighted according to `FEATURE_WEIGHTS`. When derivatives and macro scoring are added (Tasks 4+), they plug in via `appState.score.derivatives` and `appState.score.macro`. Until then, their weight is effectively redistributed across available categories.

- [ ] **Step 2: Add scoring weight parameters to `PARAMETER_GRIDS` for WFO optimization**

In `js/config.js`, add a `weights` section to `PARAMETER_GRIDS` (after line 186):

```javascript
// Scoring weights (must sum to 1.0)
weights: {
    technical: [0.20, 0.25, 0.30, 0.35],
    onchain: [0.15, 0.20, 0.25, 0.30],
    sentiment: [0.10, 0.15, 0.20],
    derivatives: [0.10, 0.15, 0.20, 0.25],
    macro: [0.05, 0.10, 0.15, 0.20]
}
```

Then update the strategy function used by `gridSearchOptimization` and `bayesianOptimization` in `js/backtest/optimizer.js` to accept weight parameters and apply them when calling `computeScore`. The parameterized strategy should inject the weight overrides into a temporary scoring config.

- [ ] **Step 3: Feed volatility regime into scoring weight adjustment**

In `js/scoring.js`, inside `computeScore` (after sub-scores are computed, before the ensemble combination), add regime-adaptive weight adjustment:

```javascript
// After computing sub-scores, before ensemble combination:
let weights = { ...FEATURE_WEIGHTS };

if (FEATURES.ENABLE_DYNAMIC_RISK && appState.ohlcData) {
    const atrArray = calculateATRArray(appState.ohlcData, RISK_CONFIG.atrPeriod);
    const currentATR = calculateATR(appState.ohlcData, RISK_CONFIG.atrPeriod);
    const volRegime = getVolatilityRegime(atrArray, currentATR);
    
    appState.score.volatilityRegime = volRegime.regime;
    
    // Adjust weights based on regime
    if (volRegime.regime === 'HIGH_VOLATILITY' || volRegime.regime === 'EXTREME_VOLATILITY') {
        // In high vol: increase sentiment weight (fear = opportunity), decrease technical
        weights.sentiment *= 1.3;
        weights.technical *= 0.8;
    } else if (volRegime.regime === 'LOW_VOLATILITY') {
        // In low vol/ranging: increase technical (mean-reversion works), decrease sentiment
        weights.technical *= 1.2;
        weights.sentiment *= 0.8;
    }
    
    // Renormalize weights to sum to 1.0
    const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
    for (const key of Object.keys(weights)) {
        weights[key] /= totalWeight;
    }
}
```

The `getVolatilityRegime` function already exists in `js/risk/atr.js` (line 235) and compares current ATR to the historical ATR array average, returning one of: `EXTREME_VOLATILITY`, `HIGH_VOLATILITY`, `NORMAL_VOLATILITY`, `LOW_VOLATILITY`.

- [ ] **Step 4: Force score to 0/hold when `riskManager.tradingHalted` is true**

In `js/scoring.js`, in `computeScore` (after line 178 where `finalScore` is set), add:

```javascript
// Check if trading is halted by risk manager (drawdown exceeded)
if (riskManager && riskManager.tradingHalted) {
    appState.score.final = 0;
    appState.score.haltReason = 'Trading halted: maximum drawdown exceeded';
    appState.score.confidence = 0;
} else {
    appState.score.final = Math.min(100, Math.round(finalScore));
    appState.score.confidence = computeConfidence(appState.dataStatus, {
        momentum, trend, sentiment, onchain
    });
    appState.score.haltReason = null;
}
```

The `riskManager` module variable is already initialized at line 9-12 of scoring.js when `FEATURES.ENABLE_DYNAMIC_RISK` is true. The `tradingHalted` flag is set to `true` by `checkDrawdown()` in `js/risk/riskManager.js` (line 196) when drawdown exceeds `RISK_CONFIG.maxDrawdown` (15%).

**Expected behavior:** When the risk manager detects max drawdown breach, the score drops to 0 and a halt reason is surfaced to the UI. No buy signal can fire while halted.

---

### Task 3: Add Missing Indicators

**Files:**
- Modify: `js/indicators.js`
- Modify: `js/scoring.js`
- Modify: `js/config.js`

- [ ] **Step 1: Add ADX (Average Directional Index) calculation**

Add to `js/indicators.js`:

```javascript
/**
 * Calculate ADX (Average Directional Index) for trend strength
 * @param {Array} ohlc - OHLC data [timestamp, open, high, low, close]
 * @param {number} period - ADX period (default: 14)
 * @returns {number|null} ADX value (0-100) or null
 */
export function calculateADX(ohlc, period = 14) {
    if (!ohlc || ohlc.length < period * 2 + 1) return null;
    
    const highs = ohlc.map(d => d[2]);
    const lows = ohlc.map(d => d[3]);
    const closes = ohlc.map(d => d[4]);
    
    // Calculate +DM, -DM, and TR
    const plusDM = [];
    const minusDM = [];
    const tr = [];
    
    for (let i = 1; i < highs.length; i++) {
        const upMove = highs[i] - highs[i - 1];
        const downMove = lows[i - 1] - lows[i];
        
        plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
        minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
        
        const highLow = highs[i] - lows[i];
        const highClose = Math.abs(highs[i] - closes[i - 1]);
        const lowClose = Math.abs(lows[i] - closes[i - 1]);
        tr.push(Math.max(highLow, highClose, lowClose));
    }
    
    // Wilder's smoothing for +DI, -DI
    let smoothPlusDM = plusDM.slice(0, period).reduce((a, b) => a + b, 0);
    let smoothMinusDM = minusDM.slice(0, period).reduce((a, b) => a + b, 0);
    let smoothTR = tr.slice(0, period).reduce((a, b) => a + b, 0);
    
    const dx = [];
    
    for (let i = period; i < plusDM.length; i++) {
        smoothPlusDM = smoothPlusDM - (smoothPlusDM / period) + plusDM[i];
        smoothMinusDM = smoothMinusDM - (smoothMinusDM / period) + minusDM[i];
        smoothTR = smoothTR - (smoothTR / period) + tr[i];
        
        const plusDI = (smoothPlusDM / smoothTR) * 100;
        const minusDI = (smoothMinusDM / smoothTR) * 100;
        const diSum = plusDI + minusDI;
        
        if (diSum > 0) {
            dx.push(Math.abs(plusDI - minusDI) / diSum * 100);
        }
    }
    
    if (dx.length < period) return null;
    
    // ADX = smoothed average of DX
    let adx = dx.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < dx.length; i++) {
        adx = ((adx * (period - 1)) + dx[i]) / period;
    }
    
    return adx;
}
```

Add ADX trend-strength filtering to `computeTrendScore` in `js/scoring.js`. After computing the base trend score, apply an ADX discount when trend is weak:

```javascript
// At the end of computeTrendScore, before the return:
let trendScore = weights > 0 ? (score / weights) * 25 : 0;

if (indicators._adx !== undefined && indicators._adx !== null && indicators._adx < 25) {
    // ADX < 25 means trend is weak — discount trend score proportionally
    const trendDiscount = indicators._adx / 25; // 0.0 at ADX=0, 1.0 at ADX=25
    trendScore *= trendDiscount;
}

return trendScore;
```

The ADX value should be calculated in the data refresh cycle and stored as `indicators._adx`. Import `calculateADX` from `./indicators.js` in the data-fetching code.

- [ ] **Step 2: Add Stochastic RSI for overbought/oversold detection**

Add to `js/indicators.js`:

```javascript
/**
 * Calculate Stochastic RSI
 * @param {Array} ohlc - OHLC data
 * @param {number} rsiPeriod - RSI period (default: 14)
 * @param {number} stochPeriod - Stochastic lookback (default: 14)
 * @param {number} kSmooth - %K smoothing (default: 3)
 * @param {number} dSmooth - %D smoothing (default: 3)
 * @returns {Object} { k, d } values 0-100 or nulls
 */
export function calculateStochRSI(ohlc, rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3) {
    const rsiArray = calculateRSIArray(ohlc, rsiPeriod);
    if (rsiArray.length < stochPeriod) return { k: null, d: null };
    
    // Calculate Stochastic of RSI
    const stochK = [];
    for (let i = stochPeriod - 1; i < rsiArray.length; i++) {
        const window = rsiArray.slice(i - stochPeriod + 1, i + 1);
        const min = Math.min(...window);
        const max = Math.max(...window);
        const range = max - min;
        stochK.push(range === 0 ? 50 : ((rsiArray[i] - min) / range) * 100);
    }
    
    // Smooth %K
    if (stochK.length < kSmooth) return { k: null, d: null };
    const smoothedK = [];
    for (let i = kSmooth - 1; i < stochK.length; i++) {
        const avg = stochK.slice(i - kSmooth + 1, i + 1).reduce((a, b) => a + b, 0) / kSmooth;
        smoothedK.push(avg);
    }
    
    // %D = SMA of smoothed %K
    if (smoothedK.length < dSmooth) return { k: smoothedK[smoothedK.length - 1], d: null };
    const dValues = [];
    for (let i = dSmooth - 1; i < smoothedK.length; i++) {
        const avg = smoothedK.slice(i - dSmooth + 1, i + 1).reduce((a, b) => a + b, 0) / dSmooth;
        dValues.push(avg);
    }
    
    return {
        k: smoothedK[smoothedK.length - 1],
        d: dValues[dValues.length - 1]
    };
}
```

Integrate into `computeMomentumScore` as an additional weighted signal. Add `stochRsiWeight: 6` to `SCORING_CONFIG.momentum` in config.js. In `computeMomentumScore`:

```javascript
if (indicators.stochRSI?.k !== null && indicators.stochRSI?.k !== undefined) {
    // StochRSI < 20 = oversold (bullish), > 80 = overbought (bearish)
    const stochScore = normalizeToScore(indicators.stochRSI.k, 20, 15, true) * (cfg.stochRsiWeight / 100);
    score += stochScore;
    weights += cfg.stochRsiWeight;
}
```

The StochRSI should be calculated during data refresh and stored as `indicators.stochRSI`.

- [ ] **Step 3: Add VWAP (Volume Weighted Average Price) calculation**

Add to `js/indicators.js`:

```javascript
/**
 * Calculate VWAP from OHLC + volume data
 * @param {Array} ohlc - OHLC data [timestamp, open, high, low, close]
 * @param {Array} volumes - Volume data matching ohlc indices
 * @param {number} period - Lookback period (default: 20)
 * @returns {number|null} VWAP value or null
 */
export function calculateVWAP(ohlc, volumes, period = 20) {
    if (!ohlc || !volumes || ohlc.length < period || volumes.length < period) return null;
    
    const recentOHLC = ohlc.slice(-period);
    const recentVol = volumes.slice(-period);
    
    let cumulativeTPV = 0;  // cumulative typical-price * volume
    let cumulativeVol = 0;
    
    for (let i = 0; i < period; i++) {
        const typicalPrice = (recentOHLC[i][2] + recentOHLC[i][3] + recentOHLC[i][4]) / 3;
        cumulativeTPV += typicalPrice * recentVol[i];
        cumulativeVol += recentVol[i];
    }
    
    return cumulativeVol > 0 ? cumulativeTPV / cumulativeVol : null;
}
```

Use VWAP in `computeTrendScore`: price below VWAP = bullish (buying opportunity), price above VWAP = less bullish. Add `vwapWeight: 5` to `SCORING_CONFIG.trend`.

- [ ] **Step 4: Add OBV (On-Balance Volume) and volume-relative-to-MA**

Add to `js/indicators.js`:

```javascript
/**
 * Calculate OBV (On-Balance Volume) trend
 * @param {Array} closes - Close prices
 * @param {Array} volumes - Volume data
 * @returns {Object} { obv, obvTrend } — obvTrend is 'rising', 'falling', or 'flat'
 */
export function calculateOBV(closes, volumes) {
    if (!closes || !volumes || closes.length < 2) return { obv: null, obvTrend: null };
    
    let obv = 0;
    const obvArray = [0];
    
    for (let i = 1; i < closes.length; i++) {
        if (closes[i] > closes[i - 1]) obv += volumes[i];
        else if (closes[i] < closes[i - 1]) obv -= volumes[i];
        obvArray.push(obv);
    }
    
    // Determine trend from last 10 OBV values
    const recent = obvArray.slice(-10);
    const firstHalf = recent.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
    const secondHalf = recent.slice(5).reduce((a, b) => a + b, 0) / 5;
    const obvTrend = secondHalf > firstHalf * 1.02 ? 'rising'
                   : secondHalf < firstHalf * 0.98 ? 'falling' : 'flat';
    
    return { obv, obvTrend };
}

/**
 * Calculate volume relative to 20-period MA
 * @param {Array} volumes - Volume data
 * @param {number} period - MA period (default: 20)
 * @returns {number|null} Ratio of current volume to MA (e.g. 1.5 = 50% above average)
 */
export function calculateVolumeRelativeToMA(volumes, period = 20) {
    if (!volumes || volumes.length < period + 1) return null;
    const ma = volumes.slice(-(period + 1), -1).reduce((a, b) => a + b, 0) / period;
    return ma > 0 ? volumes[volumes.length - 1] / ma : null;
}
```

Integrate both into `computeSentimentScore` as additional volume confirmation signals.

---

### Task 4: Add Derivatives Scoring

**Files:**
- Modify: `js/scoring.js`
- New: `js/data/derivatives.js`
- Modify: `js/config.js`

- [ ] **Step 1: Create `js/data/derivatives.js` to fetch Binance Futures data**

The `DATA_SOURCES.binance` config (config.js line 249-254) already defines `baseUrl: 'https://fapi.binance.com/fapi/v1'` with no API key required (`FREE_APIS.binance: true`).

```javascript
// js/data/derivatives.js
import { DATA_SOURCES } from '../config.js';
import { debug } from '../utils.js';

const BASE = DATA_SOURCES.binance.baseUrl;

/**
 * Fetch funding rate for BTCUSDT perpetual
 * Endpoint: GET /fapi/v1/fundingRate?symbol=BTCUSDT&limit=1
 * @returns {number|null} Current funding rate (e.g. 0.0001 = 0.01%)
 */
export async function fetchFundingRate() {
    try {
        const resp = await fetch(`${BASE}/fundingRate?symbol=BTCUSDT&limit=1`);
        const data = await resp.json();
        return data[0]?.fundingRate ? parseFloat(data[0].fundingRate) : null;
    } catch (e) {
        debug('Failed to fetch funding rate:', e);
        return null;
    }
}

/**
 * Fetch open interest for BTCUSDT
 * Endpoint: GET /fapi/v1/openInterest?symbol=BTCUSDT
 * @returns {number|null} Open interest in contracts
 */
export async function fetchOpenInterest() {
    try {
        const resp = await fetch(`${BASE}/openInterest?symbol=BTCUSDT`);
        const data = await resp.json();
        return data.openInterest ? parseFloat(data.openInterest) : null;
    } catch (e) {
        debug('Failed to fetch open interest:', e);
        return null;
    }
}

/**
 * Fetch long/short ratio (top traders)
 * Endpoint: GET /fapi/v1/topLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit=1
 * @returns {number|null} Long/short ratio
 */
export async function fetchLongShortRatio() {
    try {
        const resp = await fetch(`${BASE}/topLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit=1`);
        const data = await resp.json();
        return data[0]?.longShortRatio ? parseFloat(data[0].longShortRatio) : null;
    } catch (e) {
        debug('Failed to fetch long/short ratio:', e);
        return null;
    }
}
```

- [ ] **Step 2: Add `computeDerivativesScore` to `js/scoring.js`**

```javascript
/**
 * Compute derivatives score (0-25) based on futures market data
 * Uses contrarian logic: extreme positioning = potential reversal
 */
export function computeDerivativesScore(derivativesData) {
    if (!derivativesData) return 0;
    
    let score = 0;
    let weights = 0;
    
    const { fundingRate, openInterest, longShortRatio, prevOpenInterest } = derivativesData;
    
    // 1. Funding rate contrarian signal (weight: 10)
    if (fundingRate !== null) {
        const fundingWeight = 10;
        // Extreme negative funding = shorts paying longs = bullish (market too bearish)
        // Extreme positive funding = longs paying shorts = bearish (market too bullish)
        // Threshold: +/-0.001 (0.1%) is extreme
        if (fundingRate < -0.0005) {
            score += (Math.min(Math.abs(fundingRate) / 0.001, 1)) * fundingWeight;
        } else if (fundingRate > 0.0005) {
            score += (1 - Math.min(fundingRate / 0.001, 1)) * fundingWeight * 0.3;
        } else {
            score += fundingWeight * 0.5; // Neutral funding = moderate score
        }
        weights += fundingWeight;
    }
    
    // 2. Open interest divergence from price (weight: 8)
    if (openInterest !== null && prevOpenInterest !== null) {
        const oiWeight = 8;
        const oiChange = (openInterest - prevOpenInterest) / prevOpenInterest;
        // Rising OI + rising price = trend confirmation (moderate bullish)
        // Rising OI + falling price = bearish pressure
        // Falling OI + rising price = short squeeze potential (bullish)
        // Falling OI + falling price = long liquidation (bearish)
        // Simplified: OI decrease = potential squeeze opportunity
        if (oiChange < -0.05) {
            score += oiWeight * 0.7; // Falling OI — possible squeeze
        } else if (oiChange > 0.05) {
            score += oiWeight * 0.4; // Rising OI — crowded trade risk
        } else {
            score += oiWeight * 0.5; // Neutral
        }
        weights += oiWeight;
    }
    
    // 3. Long/short ratio (weight: 7)
    if (longShortRatio !== null) {
        const lsWeight = 7;
        // Extreme long = bearish (crowd is wrong)
        // Extreme short = bullish (contrarian)
        if (longShortRatio < 0.8) {
            score += lsWeight * 0.8; // More shorts than longs — bullish contrarian
        } else if (longShortRatio > 2.0) {
            score += lsWeight * 0.2; // Too many longs — bearish contrarian
        } else {
            score += lsWeight * 0.5;
        }
        weights += lsWeight;
    }
    
    return weights > 0 ? (score / weights) * 25 : 0;
}
```

- [ ] **Step 3: Wire `computeDerivativesScore` into `computeScore`**

In `computeScore`, after the existing sub-score computations:

```javascript
// Fetch and compute derivatives score
if (appState.derivativesData) {
    const derivatives = computeDerivativesScore(appState.derivativesData);
    appState.score.derivatives = derivatives;
}
```

The derivatives data should be fetched in the main data refresh cycle (`js/app.js`) using the functions from `js/data/derivatives.js` and stored in `appState.derivativesData`.

---

### Task 5: Multi-Timeframe Confluence

**Files:**
- Modify: `js/scoring.js`
- New: `js/data/multiTimeframe.js` (or use existing `js/data/price/multiTimeframeAPI.js` if present)
- Modify: `js/config.js`

- [ ] **Step 1: Fetch multi-timeframe OHLC data**

Use the `TIMEFRAMES.confluence` config (config.js line 326): `['1h', '4h', '1d']`.

Create `js/data/multiTimeframe.js` (or extend existing multi-TF API module):

```javascript
import { TIMEFRAMES } from '../config.js';

/**
 * Fetch OHLC data for confluence timeframes
 * Uses Binance public API (no key needed)
 * @returns {Object} { '1h': ohlcArray, '4h': ohlcArray, '1d': ohlcArray }
 */
export async function fetchConfluenceData() {
    const binanceBase = 'https://api.binance.com/api/v3';
    const intervalMap = { '1h': '1h', '4h': '4h', '1d': '1d' };
    const result = {};
    
    for (const tf of TIMEFRAMES.confluence) {
        try {
            const resp = await fetch(
                `${binanceBase}/klines?symbol=BTCUSDT&interval=${intervalMap[tf]}&limit=100`
            );
            const data = await resp.json();
            // Binance kline format: [openTime, open, high, low, close, volume, ...]
            result[tf] = data.map(k => [
                k[0], parseFloat(k[1]), parseFloat(k[2]),
                parseFloat(k[3]), parseFloat(k[4])
            ]);
        } catch (e) {
            result[tf] = null;
        }
    }
    
    return result;
}
```

- [ ] **Step 2: Compute per-timeframe RSI and MACD signals**

Add a confluence computation function to `js/scoring.js`:

```javascript
import { calculateRSI, calculateMACD } from './indicators.js';

/**
 * Compute multi-timeframe confluence score
 * @param {Object} mtfData - { '1h': ohlc, '4h': ohlc, '1d': ohlc }
 * @returns {Object} { multiplier, signals, alignedCount }
 */
export function computeConfluence(mtfData) {
    if (!mtfData) return { multiplier: 1.0, signals: {}, alignedCount: 0 };
    
    const signals = {};
    let bullishCount = 0;
    let bearishCount = 0;
    let totalTF = 0;
    
    for (const [tf, ohlc] of Object.entries(mtfData)) {
        if (!ohlc || ohlc.length < 35) continue;
        
        totalTF++;
        const closes = ohlc.map(d => d[4]);
        const rsi = calculateRSI(ohlc);
        const macd = calculateMACD(closes);
        
        const tfSignal = {
            rsi,
            macdHistogram: macd.histogram,
            bullish: (rsi !== null && rsi < 40) || (macd.histogram !== null && macd.histogram > 0),
            bearish: (rsi !== null && rsi > 65) || (macd.histogram !== null && macd.histogram < 0)
        };
        
        signals[tf] = tfSignal;
        if (tfSignal.bullish) bullishCount++;
        if (tfSignal.bearish) bearishCount++;
    }
    
    // Confluence multiplier based on agreement
    let multiplier = 1.0;
    const alignedCount = Math.max(bullishCount, bearishCount);
    
    if (alignedCount >= 3 && totalTF >= 3) {
        multiplier = 1.5;  // All timeframes agree
    } else if (alignedCount >= 2 && totalTF >= 2) {
        multiplier = 1.2;  // 2 of 3 agree
    }
    
    const direction = bullishCount > bearishCount ? 'bullish' : 
                      bearishCount > bullishCount ? 'bearish' : 'neutral';
    
    return { multiplier, signals, alignedCount, direction, totalTF };
}
```

- [ ] **Step 3: Apply confluence multiplier in `computeScore`**

In `computeScore`, after computing `rawScore`:

```javascript
// Multi-timeframe confluence
if (appState.mtfData) {
    const confluence = computeConfluence(appState.mtfData);
    appState.score.confluence = confluence;
    
    // Apply multiplier only if confluence direction matches signal direction
    if (confluence.direction === 'bullish' && rawScore > 50) {
        rawScore *= confluence.multiplier;
    } else if (confluence.direction === 'bearish' && rawScore < 50) {
        rawScore *= confluence.multiplier; // Amplifies bearish signal too
    }
}
```

- [ ] **Step 4: Add UI component for per-timeframe signal heatmap**

In `index.html`, add a new card after the existing score breakdown with `id="confluence-heatmap"`. In `js/ui.js`, add a render function that iterates over `appState.score.confluence.signals` and renders each timeframe as a colored cell (green for bullish, red for bearish, gray for neutral) showing RSI and MACD histogram values. Display the confluence multiplier and aligned count below the grid.

Use `document.createElement` and `textContent` (not template strings with markup injection) for safe DOM construction.

---

### Task 6: Divergence Detection

**Files:**
- New: `js/divergence.js`
- Modify: `js/scoring.js`
- Modify: `js/config.js`

- [ ] **Step 1: Create RSI and MACD divergence detectors**

Create `js/divergence.js` with two main functions:

**`detectRSIDivergence(closes, rsiArray, lookback = 20)`:**
- Aligns close prices with RSI array (RSI array may be shorter)
- Finds pivot lows and pivot highs using a simple radius-based method (check N bars on each side)
- Bullish divergence: price makes a lower low while RSI makes a higher low
- Bearish divergence: price makes a higher high while RSI makes a lower high
- Returns `{ type: 'bullish'|'bearish'|null, strength: 0-1 }`
- Strength is proportional to the price divergence magnitude

**`detectMACDDivergence(closes, macdArray, lookback = 20)`:**
- Same logic as RSI divergence but applied to MACD histogram values
- Returns `{ type: 'bullish'|'bearish'|null, strength: 0-1 }`

Helper functions: `findPivotLows(data, radius)` and `findPivotHighs(data, radius)` that scan for local extrema.

- [ ] **Step 2: Integrate divergence signals into scoring**

In `js/scoring.js`, after computing the raw ensemble score in `computeScore`:

```javascript
import { detectRSIDivergence, detectMACDDivergence } from './divergence.js';

// In computeScore, after rawScore calculation:
if (appState.ohlcData && appState.ohlcData.length > 30) {
    const closes = appState.ohlcData.map(d => d[4]);
    const rsiArray = calculateRSIArray(appState.ohlcData);
    const macdArray = calculateMACDArray(closes);
    
    const rsiDiv = detectRSIDivergence(closes, rsiArray);
    const macdDiv = detectMACDDivergence(closes, macdArray);
    
    appState.score.divergences = { rsi: rsiDiv, macd: macdDiv };
    
    // Apply divergence bonus/penalty (max +/-10 points)
    const divBonus = 10;
    if (rsiDiv.type === 'bullish') rawScore += divBonus * rsiDiv.strength;
    if (rsiDiv.type === 'bearish') rawScore -= divBonus * rsiDiv.strength;
    if (macdDiv.type === 'bullish') rawScore += (divBonus * 0.7) * macdDiv.strength;
    if (macdDiv.type === 'bearish') rawScore -= (divBonus * 0.7) * macdDiv.strength;
}
```

Import `calculateRSIArray` and `calculateMACDArray` from `./indicators.js` (already available in the module).

**Expected behavior:** Bullish divergences (price lower low + RSI higher low) add up to +10 points as a bonus signal for potential reversal. Bearish divergences subtract points. The strength factor (0-1) scales the bonus proportionally to the divergence magnitude.

---

### Task 7: Whipsaw Prevention

**Files:**
- Modify: `js/scoring.js`
- Modify: `js/config.js`

- [ ] **Step 1: Add hysteresis/cooldown to signal transitions**

Add to `SCORING_CONFIG` in `js/config.js`:

```javascript
whipsaw: {
    consecutiveThreshold: 3,     // Require N consecutive evals above/below threshold
    signalDecayHours: 24,        // Signals older than this are marked stale
    minIndicatorAgreement: 0.6,  // At least 60% of indicators must agree on direction
    cooldownMinutes: 30          // Minimum time between signal direction changes
}
```

In `js/scoring.js`, add module-level state tracking:

```javascript
// Whipsaw prevention state
const signalState = {
    lastDirection: null,          // 'buy' | 'sell' | 'hold'
    lastChangeTimestamp: null,
    consecutiveBuy: 0,
    consecutiveSell: 0,
    consecutiveHold: 0
};
```

At the end of `computeScore`, before setting `appState.score.final`, add logic that:
1. Determines raw direction from the final score (>65 = buy, <35 = sell, else hold)
2. Increments the consecutive counter for the raw direction, resets others
3. Only allows a direction change if: (a) the consecutive counter exceeds `consecutiveThreshold` AND (b) the cooldown period has elapsed since the last direction change
4. Stores the confirmed direction in `appState.score.signalDirection`
5. Stores whether the signal is confirmed or pending in `appState.score.signalConfirmed`

- [ ] **Step 2: Add signal decay/expiry**

In `computeScore`, after the hysteresis check:

```javascript
// Signal decay — mark signal as stale if last confirmed change is too old
if (signalState.lastChangeTimestamp) {
    const ageHours = (Date.now() - signalState.lastChangeTimestamp) / (1000 * 60 * 60);
    const maxAge = SCORING_CONFIG.whipsaw.signalDecayHours;
    
    if (ageHours > maxAge) {
        appState.score.signalStale = true;
        appState.score.signalAge = ageHours;
        // Decay the final score toward 50 (neutral)
        const decayFactor = Math.min(1, (ageHours - maxAge) / maxAge);
        finalScore = finalScore + (50 - finalScore) * decayFactor;
    } else {
        appState.score.signalStale = false;
    }
}
```

- [ ] **Step 3: Add minimum indicator agreement threshold**

In `computeScore`, after computing sub-scores, check agreement:

```javascript
// Indicator agreement check
const subScores = [momentum, trend, sentiment, onchain];
const aboveNeutral = subScores.filter(s => s > 12.5).length; // 12.5 = midpoint of 0-25
const belowNeutral = subScores.filter(s => s < 12.5).length;
const agreementRatio = Math.max(aboveNeutral, belowNeutral) / subScores.length;

if (agreementRatio < SCORING_CONFIG.whipsaw?.minIndicatorAgreement) {
    // Indicators disagree — dampen the signal toward neutral
    const dampFactor = agreementRatio / SCORING_CONFIG.whipsaw.minIndicatorAgreement;
    rawScore = 50 + (rawScore - 50) * dampFactor;
    appState.score.indicatorAgreement = agreementRatio;
}
```

**Expected behavior:** Signals cannot flip between buy/sell without at least 3 consecutive evaluations confirming the new direction. Stale signals (older than 24 hours without re-confirmation) decay toward neutral. Mixed indicator readings dampen the signal strength.

---

### Task 8: Backtesting Fixes

**Files:**
- Modify: `js/backtest/wfo.js`
- Modify: `js/backtest/optimizer.js`

- [ ] **Step 1: Tighten WFO degradation threshold from 30% to 15-20%**

In `js/backtest/wfo.js`, function `calculateDegradation` (lines 230-253), update the acceptability criteria:

```javascript
// BEFORE (line 242-244):
const acceptable = 
    outSampleScore > 0 &&
    relativeDegradation < 0.3 &&
    outSampleScore >= inSampleScore * 0.6;

// AFTER:
const acceptable = 
    outSampleScore > 0 &&
    relativeDegradation < 0.18 &&                  // was 0.3 — tightened to 18%
    outSampleScore >= inSampleScore * 0.75;         // was 0.6 — tightened to 75%
```

**Rationale:** 30% degradation from in-sample to out-of-sample is too permissive and allows overfit strategies to pass. An 18% threshold means strategies must perform at least 82% as well on unseen data as they did on training data.

- [ ] **Step 2: Switch Monte Carlo from single-trade to block bootstrap**

Locate the Monte Carlo simulation code (should be in the backtesting pipeline, likely in `js/backtest/backtester.js` or a dedicated Monte Carlo module). The current implementation likely shuffles individual trade returns, which destroys serial correlation between trades.

**Fix:** Implement block bootstrap with 5-10 trade blocks. Create a `blockBootstrapMonteCarlo(trades, blockSize = 7, numSimulations = 1000)` function that:

1. Determines block size (default 7, adjusted down if trade count is small)
2. For each simulation: randomly selects contiguous blocks of `blockSize` trades (with replacement), concatenates them, and computes the simulated equity curve
3. Calculates path max drawdown for each simulation
4. Returns percentile statistics: median, 5th percentile, 95th percentile, worst case, and median max drawdown

This preserves serial correlation within blocks (autocorrelation in trade outcomes) which single-trade shuffling destroys.

- [ ] **Step 3: Complete the anchored WFO stub**

In `js/backtest/wfo.js`, the `runAnchoredWalkForward` function (lines 304-349) creates the window structure but returns a stub at lines 343-348:

```javascript
// Current stub:
return {
    type: 'anchored',
    windows: windows,
    message: 'Anchored WFO uses all data from start for each in-sample period'
};
```

Replace with full optimization logic mirroring `runWalkForwardOptimization` (lines 16-183). The key difference is that anchored windows always start at index 0 (expanding training window) rather than using a rolling window. The implementation should:

1. Loop through each window
2. Run `gridSearchOptimization` or `bayesianOptimization` on `window.inSample.data`
3. Validate optimal parameters on `window.outSample.data` using `runBacktest`
4. Calculate degradation using `calculateDegradation`
5. Track combined equity across all out-of-sample periods
6. Find most consistent parameters using `findMostConsistentParameters`
7. Return the same result structure as `runWalkForwardOptimization`

Both `calculateDegradation` and `findMostConsistentParameters` are private functions already defined in `wfo.js` and available to `runAnchoredWalkForward`.

- [ ] **Step 4: Document Bayesian optimizer as random search**

In `js/backtest/optimizer.js`, the `bayesianOptimization` function (lines 114-177) is labeled "Bayesian" but is actually random search with exploitation near the best-known point. There is no surrogate model (Gaussian Process) or acquisition function (Expected Improvement, UCB).

**Fix:** Add a clear JSDoc note:

```javascript
/**
 * Pseudo-Bayesian optimization using random search with local exploitation.
 * NOTE: This is NOT true Bayesian optimization — it lacks a Gaussian Process
 * surrogate and acquisition function. It is effectively random search with
 * a 70% exploitation phase that samples near the current best.
 * For a true Bayesian approach, integrate a GP library (e.g., ml.js GP module).
 */
```

Adding a true acquisition function requires maintaining a surrogate model, which is significant effort for a client-side JS app. The documentation fix is recommended for now; a future task can upgrade to true Bayesian if the optimization budget justifies it.

---

### Task 9: On-Chain Scoring Enhancement

**Files:**
- New: `js/data/onchain.js`
- Modify: `js/scoring.js`
- Modify: `js/config.js`

- [ ] **Step 1: Add MVRV Z-Score integration via Glassnode API**

The Glassnode API is already configured in `DATA_SOURCES.glassnode` (config.js lines 231-237) with `baseUrl: 'https://api.glassnode.com/v1/metrics'` and rate limiting. API key management is handled by `getApiKey('glassnode')` (config.js line 356).

Create `js/data/onchain.js` with three fetch functions:

**`fetchMVRVZScore()`:**
- Endpoint: `GET /market/mvrv_z_score?a=BTC&api_key={key}&i=24h&f=JSON`
- Returns the latest MVRV Z-Score value
- Z > 7 = market top zone, Z < 0 = market bottom zone
- Requires Glassnode API key; returns null without it

**`fetchExchangeReserves()`:**
- Endpoint: `GET /distribution/balance_exchanges?a=BTC&api_key={key}&i=24h&f=JSON`
- Returns `{ current, change7d }` where change7d is the percentage change in exchange BTC balance over 7 days
- Negative change (outflow from exchanges) = bullish signal

**`fetchSOPR()`:**
- Endpoint: `GET /indicators/sopr?a=BTC&api_key={key}&i=24h&f=JSON`
- Returns the latest SOPR value
- SOPR > 1 = holders selling at profit, SOPR < 1 = selling at loss
- SOPR resetting to 1 from below = capitulation ending (bullish)

All three functions should check for API key availability via `getApiKey('glassnode')` and return null gracefully if not configured.

- [ ] **Step 2: Integrate on-chain metrics into enhanced `computeOnChainScore`**

Modify `computeOnChainScore` in `js/scoring.js` to incorporate the new metrics alongside existing ones (network activity, unconfirmed tx, fee rate).

Add scoring logic for each new metric:

**MVRV Z-Score (weight: 10):**
- Z < 0: score 90 (strong buy zone, market undervalued)
- Z 0-2: score 70 to 40 (fair value, decreasing linearly)
- Z 2-5: score 40 to 10 (overvalued)
- Z > 5: score 5 (extreme overvaluation)

**Exchange Reserves 7-day change (weight: 8):**
- change < -2%: score 85 (strong outflow, bullish)
- change -2% to 0%: score 60-85 (mild outflow)
- change 0% to +2%: score 20-40 (mild inflow, bearish)
- change > +2%: score 15 (strong inflow, bearish)

**SOPR (weight: 7):**
- SOPR < 0.95: score 80 (deep capitulation, bullish)
- SOPR 0.95-1.0: score 65 (selling at loss, potential bottom)
- SOPR 1.0-1.05: score 50 (normal)
- SOPR > 1.05: score 30 (taking profits, potential top)

Add the new weight constants to `SCORING_CONFIG.onchain` in `js/config.js`:

```javascript
onchain: {
    activityWeight: 10,
    activityNormalizer: 400000,
    unconfirmedWeight: 8,
    unconfirmedRange: 50000,
    feeWeight: 7,
    feeRange: 50,
    mvrvWeight: 10,
    exchangeReserveWeight: 8,
    soprWeight: 7
}
```

- [ ] **Step 3: Wire on-chain data fetching into the main refresh cycle**

In `js/app.js`, during the data refresh cycle, add calls to fetch on-chain data using `Promise.allSettled`:

```javascript
import { fetchMVRVZScore, fetchExchangeReserves, fetchSOPR } from './data/onchain.js';

// In the main data refresh function, alongside existing API calls:
const [mvrvZScore, exchangeReserves, sopr] = await Promise.allSettled([
    fetchMVRVZScore(),
    fetchExchangeReserves(),
    fetchSOPR()
]);

appState.indicators.mvrvZScore = mvrvZScore.status === 'fulfilled' ? mvrvZScore.value : null;
appState.indicators.exchangeReserves = exchangeReserves.status === 'fulfilled' ? exchangeReserves.value : null;
appState.indicators.sopr = sopr.status === 'fulfilled' ? sopr.value : null;
```

**Expected behavior:** When a Glassnode API key is configured (via UI or localStorage), on-chain metrics enhance the scoring with institutional-grade signals. Without the key, these metrics gracefully degrade to null and the existing on-chain sub-score (network activity, unconfirmed tx, fees) continues to work as before.
