# BTCbuy-sell Holistic Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix critical bugs, make scoring configurable, clean up dead stubs, improve security and error handling, and polish the UI.

**Architecture:** The app is a pure client-side vanilla JS dashboard with ES6 modules. All changes stay within the existing module structure. A new `js/settings.js` module handles the settings panel. Config centralization happens in `js/config.js` and consumers (`scoring.js`, `atr.js`, `riskManager.js`) read from it.

**Tech Stack:** Vanilla JS (ES6 modules), Tailwind CSS (CDN), Chart.js, localStorage

---

### Task 1: Add Debug Logger and Replace console.log Calls

**Files:**
- Modify: `js/utils.js`
- Modify: `js/app.js`
- Modify: `js/indicators.js`
- Modify: `js/backtest/optimizer.js`
- Modify: `js/backtest/wfo.js`
- Modify: `js/data/price/multiTimeframeAPI.js`
- Modify: `js/data/cache/cacheManager.js`
- Modify: `js/risk/atr.js`

- [ ] **Step 1: Add debug utility to utils.js**

Add at the end of `js/utils.js`:

```javascript
/**
 * Conditional debug logger.
 * Enable: localStorage.setItem('btc_debug', 'true')
 * Disable: localStorage.removeItem('btc_debug')
 */
export function debug(...args) {
    if (localStorage.getItem('btc_debug') === 'true') {
        console.log('[BTC]', ...args);
    }
}
```

- [ ] **Step 2: Replace console.log in js/app.js**

Add `debug` to the import from `./utils.js`:
```javascript
import { debug } from './utils.js';
```

Replace line 318:
```javascript
// Before:
console.log(`Successfully fetched ${historicalData.length} days of historical data from ${priceData.metadata?.source || 'unknown source'}`);
// After:
debug(`Successfully fetched ${historicalData.length} days of historical data from ${priceData.metadata?.source || 'unknown source'}`);
```

- [ ] **Step 3: Replace console.log in js/backtest/optimizer.js**

Add import at top:
```javascript
import { debug } from '../utils.js';
```

Replace all 3 `console.log` calls (lines 28, 57, 162) with `debug(...)`.

- [ ] **Step 4: Replace console.log in js/backtest/wfo.js**

Add import at top:
```javascript
import { debug } from '../utils.js';
```

Replace all 5 `console.log` calls (lines 35, 59, 60, 61, 338) with `debug(...)`.

- [ ] **Step 5: Replace console.log in js/data/price/multiTimeframeAPI.js**

Add import at top:
```javascript
import { debug } from '../../utils.js';
```

Replace all 8 `console.log` calls (lines 148, 149, 158, 159, 160, 233, 234, 243) with `debug(...)`.

- [ ] **Step 6: Replace console.log in js/data/cache/cacheManager.js**

Add import at top:
```javascript
import { debug } from '../../utils.js';
```

Replace all 4 `console.log` calls (lines 69, 221, 255, 340) with `debug(...)`. Leave the `console.warn` on line 236 as-is (it signals a real problem).

- [ ] **Step 7: Replace console.warn with debug in js/risk/atr.js and js/indicators.js**

In `js/risk/atr.js`, add import and replace the `console.warn` on line 31 with `debug(...)`. Leave the `console.warn` calls in `cacheATR`/`getCachedATR` (lines 190, 219) as-is — those are real storage errors.

In `js/indicators.js`, add import and replace the `console.warn` on line 8 with `debug(...)`.

- [ ] **Step 8: Commit**

```bash
git add js/utils.js js/app.js js/indicators.js js/backtest/optimizer.js js/backtest/wfo.js js/data/price/multiTimeframeAPI.js js/data/cache/cacheManager.js js/risk/atr.js
git commit -m "Replace console.log calls with conditional debug logger"
```

---

### Task 2: Fix RSI Calculation

**Files:**
- Modify: `js/indicators.js`

- [ ] **Step 1: Fix calculateRSIArray to use Wilder's smoothing**

The current `calculateRSIArray` (lines 102-130) recalculates from scratch for each window using only simple averages — it never applies Wilder's smoothing. Replace lines 99-130 with:

```javascript
/**
 * Calculate RSI array for all data points using Wilder's smoothing
 */
export function calculateRSIArray(ohlc, period = 14) {
    if (!ohlc || ohlc.length <= period) return [];
    
    const closes = ohlc.map(data => data[4]);
    const rsiArray = [];
    
    // Calculate price changes
    const changes = [];
    for (let i = 1; i < closes.length; i++) {
        changes.push(closes[i] - closes[i - 1]);
    }
    
    const gains = changes.map(chg => (chg > 0 ? chg : 0));
    const losses = changes.map(chg => (chg < 0 ? -chg : 0));
    
    // Seed with simple average of first 'period' values
    let avgGain = gains.slice(0, period).reduce((sum, val) => sum + val, 0) / period;
    let avgLoss = losses.slice(0, period).reduce((sum, val) => sum + val, 0) / period;
    
    // First RSI value
    if (avgLoss === 0) {
        rsiArray.push(100);
    } else {
        const rs = avgGain / avgLoss;
        rsiArray.push(100 - (100 / (1 + rs)));
    }
    
    // Apply Wilder's smoothing for remaining values
    for (let i = period; i < changes.length; i++) {
        avgGain = (avgGain * (period - 1) + gains[i]) / period;
        avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
        
        if (avgLoss === 0) {
            rsiArray.push(100);
        } else {
            const rs = avgGain / avgLoss;
            rsiArray.push(100 - (100 / (1 + rs)));
        }
    }
    
    return rsiArray;
}
```

- [ ] **Step 2: Commit**

```bash
git add js/indicators.js
git commit -m "Fix RSI array calculation to use Wilder's smoothing instead of simple averages"
```

---

### Task 3: Centralize Scoring Config

**Files:**
- Modify: `js/config.js`
- Modify: `js/scoring.js`

- [ ] **Step 1: Add SCORING_CONFIG to config.js**

Add after the `RISK_THRESHOLDS` block (after line 26) in `js/config.js`:

```javascript
/**
 * Scoring weights and thresholds — read by scoring.js
 * All magic numbers centralized here for transparency and UI configurability
 */
export const SCORING_CONFIG = {
    momentum: {
        macdWeight: 10,
        rsiWeight: 8,
        mempoolWeight: 7,
        rsiCenter: 30,
        rsiRange: 20
    },
    trend: {
        smaRatioWeight: 10,
        smaCenter: 0.95,
        smaRange: 0.1,
        bollingerWeight: 10,
        bbCenter: 20,
        bbRange: 30,
        rsiWeight: 5
    },
    sentiment: {
        fngWeight: 20,
        fngCenter: 25,
        fngRange: 30,
        volumeWeight: 5,
        volumeNormalizer: 30000000000
    },
    onchain: {
        activityWeight: 10,
        activityNormalizer: 400000,
        unconfirmedWeight: 8,
        unconfirmedRange: 50000,
        feeWeight: 7,
        feeRange: 50
    }
};
```

- [ ] **Step 2: Update scoring.js to read from SCORING_CONFIG**

Add `SCORING_CONFIG` to the import from `./config.js`:
```javascript
import { RISK_THRESHOLDS, FEATURES, RISK_CONFIG, SCORING_CONFIG } from './config.js';
```

Replace `computeMomentumScore` (lines 17-42):
```javascript
export function computeMomentumScore(indicators) {
    const cfg = SCORING_CONFIG.momentum;
    let score = 0;
    let weights = 0;

    if (indicators.macdHistogram !== null) {
        const macdScore = sigmoid(indicators.macdHistogram, 0, 0.01) * cfg.macdWeight;
        score += macdScore;
        weights += cfg.macdWeight;
    }

    if (indicators.rsi !== null) {
        const rsiScore = normalizeToScore(indicators.rsi, cfg.rsiCenter, cfg.rsiRange, true) * (cfg.rsiWeight / 100);
        score += rsiScore;
        weights += cfg.rsiWeight;
    }

    if (indicators.mempoolCongestion !== null) {
        score += indicators.mempoolCongestion * (cfg.mempoolWeight / 100);
        weights += cfg.mempoolWeight;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}
```

Replace `computeTrendScore` (lines 47-74):
```javascript
export function computeTrendScore(indicators) {
    const cfg = SCORING_CONFIG.trend;
    let score = 0;
    let weights = 0;

    if (indicators.btcPrice && indicators.sma50) {
        const smaRatio = indicators.btcPrice / indicators.sma50;
        const smaScore = normalizeToScore(smaRatio, cfg.smaCenter, cfg.smaRange, true) * (cfg.smaRatioWeight / 100);
        score += smaScore;
        weights += cfg.smaRatioWeight;
    }

    if (indicators.bollingerPosition !== null) {
        const bbScore = normalizeToScore(indicators.bollingerPosition, cfg.bbCenter, cfg.bbRange, true) * (cfg.bollingerWeight / 100);
        score += bbScore;
        weights += cfg.bollingerWeight;
    }

    if (indicators.rsi !== null) {
        const rsiScore = normalizeToScore(indicators.rsi, 40, 20, true) * (cfg.rsiWeight / 100);
        score += rsiScore;
        weights += cfg.rsiWeight;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}
```

Replace `computeSentimentScore` (lines 79-98):
```javascript
export function computeSentimentScore(indicators) {
    const cfg = SCORING_CONFIG.sentiment;
    let score = 0;
    let weights = 0;

    if (indicators.fearAndGreed !== null) {
        const fngScore = normalizeToScore(indicators.fearAndGreed, cfg.fngCenter, cfg.fngRange, true) * (cfg.fngWeight / 100);
        score += fngScore;
        weights += cfg.fngWeight;
    }

    if (indicators.volume24h !== null) {
        const volumeNormalized = Math.min(100, (indicators.volume24h / cfg.volumeNormalizer) * 100);
        score += volumeNormalized * (cfg.volumeWeight / 100);
        weights += cfg.volumeWeight;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}
```

Replace `computeOnChainScore` (lines 103-129):
```javascript
export function computeOnChainScore(indicators) {
    const cfg = SCORING_CONFIG.onchain;
    let score = 0;
    let weights = 0;

    if (indicators.networkActivity !== null) {
        const activityScore = Math.min(100, (indicators.networkActivity / cfg.activityNormalizer) * 100) * (cfg.activityWeight / 100);
        score += activityScore;
        weights += cfg.activityWeight;
    }

    if (indicators.unconfirmedTx !== null) {
        const unconfirmedScore = normalizeToScore(indicators.unconfirmedTx, 0, cfg.unconfirmedRange, true) * (cfg.unconfirmedWeight / 100);
        score += unconfirmedScore;
        weights += cfg.unconfirmedWeight;
    }

    if (indicators.feeRate !== null) {
        const feeScore = normalizeToScore(indicators.feeRate, 1, cfg.feeRange, true) * (cfg.feeWeight / 100);
        score += feeScore;
        weights += cfg.feeWeight;
    }

    return weights > 0 ? (score / weights) * 25 : 0;
}
```

- [ ] **Step 3: Commit**

```bash
git add js/config.js js/scoring.js
git commit -m "Centralize scoring weights into SCORING_CONFIG in config.js"
```

---

### Task 4: Centralize Risk/ATR Thresholds

**Files:**
- Modify: `js/config.js`
- Modify: `js/risk/atr.js`
- Modify: `js/risk/riskManager.js`

- [ ] **Step 1: Extend RISK_CONFIG in config.js**

Add these keys to the existing `RISK_CONFIG` object in `js/config.js` (after `drawdownHalt: true` on line 90, before the closing `}`):

```javascript
    // Volatility regime thresholds (ATR ratio to historical average)
    volExtremeThreshold: 1.5,
    volHighThreshold: 1.2,
    volLowThreshold: 0.8,
    volExtremeMultiplier: 0.5,
    volHighMultiplier: 0.7,
    volNormalMultiplier: 1.0,
    volLowMultiplier: 1.2,
    // Streak and correlation adjustments
    streakReductionPerLoss: 0.2,
    maxStreakReduction: 0.6,
    correlationMaxReduction: 0.5,
    maxTotalExposure: 0.5
```

- [ ] **Step 2: Update atr.js getVolatilityRegime to use config**

Add `RISK_CONFIG` import at the top of `js/risk/atr.js`:
```javascript
import { RISK_CONFIG } from '../config.js';
```

Replace the `getVolatilityRegime` function (lines 232-270):

```javascript
export function getVolatilityRegime(atrArray, currentATR) {
    if (!atrArray || atrArray.length === 0 || currentATR === null) {
        return { regime: 'UNKNOWN', multiplier: 1.0, description: 'Insufficient data' };
    }
    
    const avg = atrArray.reduce((a, b) => a + b, 0) / atrArray.length;
    const ratio = currentATR / avg;
    
    if (ratio > RISK_CONFIG.volExtremeThreshold) {
        return {
            regime: 'EXTREME_VOLATILITY',
            multiplier: RISK_CONFIG.volExtremeMultiplier,
            description: 'Extreme volatility - use caution'
        };
    } else if (ratio > RISK_CONFIG.volHighThreshold) {
        return {
            regime: 'HIGH_VOLATILITY',
            multiplier: RISK_CONFIG.volHighMultiplier,
            description: 'High volatility - reduce exposure'
        };
    } else if (ratio > RISK_CONFIG.volLowThreshold) {
        return {
            regime: 'NORMAL_VOLATILITY',
            multiplier: RISK_CONFIG.volNormalMultiplier,
            description: 'Normal volatility conditions'
        };
    } else {
        return {
            regime: 'LOW_VOLATILITY',
            multiplier: RISK_CONFIG.volLowMultiplier,
            description: 'Low volatility - potential for expansion'
        };
    }
}
```

- [ ] **Step 3: Update riskManager.js to use config for hardcoded values**

In `DynamicRiskManager.adjustRiskForStreak` (lines 249-257), replace the body:

```javascript
    adjustRiskForStreak(consecutiveLosses) {
        if (consecutiveLosses === 0) {
            return this.config.riskPerTrade;
        }
        const reduction = Math.min(
            this.config.maxStreakReduction || 0.6,
            consecutiveLosses * (this.config.streakReductionPerLoss || 0.2)
        );
        return this.config.riskPerTrade * (1 - reduction);
    }
```

In `adjustForCorrelation` (lines 267-275), replace the body:

```javascript
    adjustForCorrelation(existingPositions, correlation = 0) {
        if (existingPositions.length === 0) return 1.0;
        const correlationFactor = Math.abs(correlation);
        const reduction = correlationFactor * (this.config.correlationMaxReduction || 0.5);
        return 1 - reduction;
    }
```

In `assessTrade`, replace the exposure check on line 343:

```javascript
        if (totalExposurePercent > (this.config.maxTotalExposure || 0.5)) {
            return {
                ...positionCalc,
                size: 0,
                allowed: false,
                reason: `Total exposure would exceed ${((this.config.maxTotalExposure || 0.5) * 100).toFixed(0)}% of capital`
            };
        }
```

- [ ] **Step 4: Commit**

```bash
git add js/config.js js/risk/atr.js js/risk/riskManager.js
git commit -m "Centralize risk/ATR thresholds into RISK_CONFIG"
```

---

### Task 5: Remove Phase 2 Stubs

**Files:**
- Delete: `js/data/onchain/glassnodeAPI.js`, `js/data/sentiment/sentimentAPI.js`, `js/data/macro/macroAPI.js`, `js/data/derivatives/derivativesAPI.js`
- Delete: `js/features/technicalFeatures.js`, `js/features/onchainFeatures.js`, `js/features/sentimentFeatures.js`, `js/features/macroFeatures.js`, `js/features/derivativesFeatures.js`
- Modify: `js/config.js`

- [ ] **Step 1: Delete stub files and empty directories**

```bash
cd /home/staycold66/projects/BTCbuy-sell
rm js/data/onchain/glassnodeAPI.js
rm js/data/sentiment/sentimentAPI.js
rm js/data/macro/macroAPI.js
rm js/data/derivatives/derivativesAPI.js
rm js/features/technicalFeatures.js
rm js/features/onchainFeatures.js
rm js/features/sentimentFeatures.js
rm js/features/macroFeatures.js
rm js/features/derivativesFeatures.js
rmdir js/data/onchain js/data/sentiment js/data/macro js/data/derivatives js/features
```

- [ ] **Step 2: Comment out PHASE2_FEATURES in config.js**

Replace the `PHASE2_FEATURES` export (lines 163-175) with:

```javascript
// Phase 2 feature flags — stubs removed, kept commented for future re-add
// export const PHASE2_FEATURES = { ... };
```

- [ ] **Step 3: Verify no remaining imports reference deleted files**

```bash
grep -r "glassnodeAPI\|sentimentAPI\|macroAPI\|derivativesAPI\|technicalFeatures\|onchainFeatures\|sentimentFeatures\|macroFeatures\|derivativesFeatures" js/ --include="*.js"
```

Expected: No output.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "Remove Phase 2 stub modules (onchain, derivatives, sentiment, macro, features)"
```

---

### Task 6: Fix Backtester Math

**Files:**
- Modify: `js/backtest/backtester.js`

- [ ] **Step 1: Add warm-up period and fix entry slippage direction**

Replace lines 39-48 (the loop setup and signal generation):

```javascript
    let currentCapital = initialCapital;
    let currentPosition = null;
    let equityCurve = [initialCapital];

    // Warm-up period: skip bars where indicators aren't valid yet
    const warmupBars = Math.max(50, 26 + 9); // max(SMA period, MACD slow + signal)

    for (let i = 0; i < historicalData.length; i++) {
        const currentBar = historicalData[i];
        
        // Skip warm-up bars
        if (i < warmupBars) {
            equityCurve.push(currentCapital);
            results.signals.push({ action: null });
            continue;
        }

        // Generate signal for current bar
        const signal = await strategyFunction(historicalData.slice(0, i + 1), currentBar);
        results.signals.push(signal);
```

- [ ] **Step 2: Fix entry price slippage to be direction-aware**

Replace line 108:

```javascript
            const direction = signal.action === 'BUY' ? 'long' : 'short';
            const entryPrice = direction === 'long'
                ? currentBar.close * (1 + slippage)
                : currentBar.close * (1 - slippage);
```

- [ ] **Step 3: Fix stop loss fallback to use percentage-of-price ATR proxy**

Replace lines 111-132:

```javascript
            // ATR-proxy stop/TP when strategy doesn't provide them
            const atrProxy = stopLossATRMultiplier * 0.02; // ~2% per ATR unit
            const tpProxy = takeProfitATRMultiplier * 0.02;
            
            const effectiveStop = signal.stopLoss || (direction === 'long'
                ? entryPrice * (1 - atrProxy)
                : entryPrice * (1 + atrProxy));
            const effectiveTP = signal.takeProfit || (direction === 'long'
                ? entryPrice * (1 + tpProxy)
                : entryPrice * (1 - tpProxy));
            
            const size = calculatePositionSize(
                currentCapital,
                entryPrice,
                effectiveStop,
                riskPerTrade
            );

            // Deduct entry commission from available capital
            const entryCommission = entryPrice * size * commission;
            currentCapital -= entryCommission;

            currentPosition = {
                entryDate: currentBar.date,
                entryIndex: i,
                entryPrice: entryPrice,
                direction: direction,
                size: size,
                cost: entryPrice * size,
                stopLoss: effectiveStop,
                takeProfit: effectiveTP,
                signal: signal
            };

            results.positions.push(currentPosition);
```

- [ ] **Step 4: Fix equity curve to only track realized capital**

Replace lines 137-143:

```javascript
        // Track only realized capital in equity curve (no unrealized P&L)
        equityCurve.push(currentCapital);
```

- [ ] **Step 5: Commit**

```bash
git add js/backtest/backtester.js
git commit -m "Fix backtester: warm-up period, slippage direction, ATR stops, realized-only equity"
```

---

### Task 7: Fix CoinGecko OHLC Fallback

**Files:**
- Modify: `js/data/price/multiTimeframeAPI.js`

- [ ] **Step 1: Replace flat-candle CoinGecko method with OHLC endpoint**

Replace the `fetchCoinGecko` method (lines 225-271):

```javascript
    async fetchCoinGecko(symbol, config) {
        const coinId = symbol === 'BTC' ? 'bitcoin' : symbol.toLowerCase();
        
        if (config.interval === '1d') {
            const ohlcUrl = `${this.baseUrls.coingecko}/coins/${coinId}/ohlc?vs_currency=usd&days=${config.limit}`;
            
            debug(`CoinGecko OHLC URL: ${ohlcUrl}`);
            
            const response = await fetch(ohlcUrl);
            if (!response.ok) {
                throw new Error(`CoinGecko API error: ${response.status}`);
            }

            const ohlcData = await response.json();
            
            debug(`CoinGecko returned ${ohlcData?.length || 0} OHLC candles`);
            
            if (!ohlcData || ohlcData.length === 0) {
                throw new Error('CoinGecko returned no OHLC data');
            }
            
            // CoinGecko OHLC format: [timestamp, open, high, low, close]
            return ohlcData.map(candle => ({
                timestamp: candle[0],
                open: candle[1],
                high: candle[2],
                low: candle[3],
                close: candle[4],
                volume: null
            }));
        }
        
        throw new Error('CoinGecko only supports daily timeframe');
    }
```

- [ ] **Step 2: Add ohlcQuality to normalizeOHLCV metadata**

In the `normalizeOHLCV` method, add to the metadata object (after line 312, the `source` line):

```javascript
                    ohlcQuality: data.every(d => d.high !== d.low || d.open !== d.close) ? 'full' : 'price-only',
```

- [ ] **Step 3: Commit**

```bash
git add js/data/price/multiTimeframeAPI.js
git commit -m "Fix CoinGecko fallback to use OHLC endpoint instead of flat candles"
```

---

### Task 8: API Key Security

**Files:**
- Modify: `js/config.js`
- Modify: `js/ai.js`
- Modify: `js/app.js`

- [ ] **Step 1: Update STORAGE_KEYS with obfuscated names**

In `js/config.js`, replace the `STORAGE_KEYS` object (lines 28-32):

```javascript
export const STORAGE_KEYS = {
    LOG: 'btcBuySignalLog',
    API_KEY: '_bsc_t',
    AI_MODEL: '_bsc_m'
};
```

- [ ] **Step 2: Add base64 encoding to ai.js key functions**

Replace `getApiKey` and `saveApiKey` in `js/ai.js` (lines 8-16):

```javascript
export function getApiKey() {
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.API_KEY);
        return stored ? atob(stored) : null;
    } catch {
        return null;
    }
}

export function saveApiKey(apiKey) {
    localStorage.setItem(STORAGE_KEYS.API_KEY, btoa(apiKey));
}
```

- [ ] **Step 3: Fix key masking in app.js — don't expose real key on Change**

Replace the "Change Key" handler block in `init()` (lines 87-116):

```javascript
        saveButton.addEventListener('click', () => {
            if (saveButton.textContent === 'Change Key') {
                apiKeyInput.value = '';
                apiKeyInput.disabled = false;
                apiKeyInput.type = 'password';
                apiKeyInput.placeholder = 'Paste new key here...';
                apiKeyInput.focus();
                saveButton.textContent = 'Save';
                saveButton.classList.remove('bg-green-600', 'hover:bg-green-700');
                saveButton.classList.add('bg-gray-600', 'hover:bg-gray-500');
                savedStatus.classList.add('hidden');
            } else {
                const newApiKey = apiKeyInput.value.trim();
                
                if (!newApiKey) {
                    alert('Please enter an API key');
                    return;
                }

                if (!newApiKey.startsWith('sk-or-')) {
                    alert('Invalid API key format. OpenRouter keys start with "sk-or-"');
                    return;
                }

                saveApiKey(newApiKey);
                alert('API key saved successfully! Refreshing page...');
                location.reload();
            }
        });
```

- [ ] **Step 4: Add migration for old storage key names**

At the top of `init()` in `js/app.js`, before the saved log loading:

```javascript
    // Migrate from old storage key names (one-time)
    const oldKey = localStorage.getItem('openrouterApiKey');
    if (oldKey) {
        saveApiKey(oldKey);
        localStorage.removeItem('openrouterApiKey');
    }
    const oldModel = localStorage.getItem('openrouterAiModel');
    if (oldModel) {
        localStorage.setItem(STORAGE_KEYS.AI_MODEL, oldModel);
        localStorage.removeItem('openrouterAiModel');
    }
```

- [ ] **Step 5: Commit**

```bash
git add js/config.js js/ai.js js/app.js
git commit -m "Secure API key storage with base64 encoding and obfuscated key names"
```

---

### Task 9: Settings Panel UI

**Files:**
- Create: `js/settings.js`
- Modify: `index.html`
- Modify: `js/app.js`

- [ ] **Step 1: Create js/settings.js**

Create new file `js/settings.js` with settings panel logic. The panel reads/writes `SCORING_CONFIG` and `RISK_CONFIG` values from localStorage, renders labeled number inputs grouped by category, and provides Apply/Reset buttons.

Key exports:
- `loadSettings()` — reads localStorage, merges with defaults
- `saveSettings(settings)` — persists to localStorage
- `resetSettings()` — clears localStorage, returns defaults
- `applySettings(settings)` — mutates the live config objects
- `initSettingsPanel(onApply)` — renders inputs into `#settings-panel-content`, wires Apply/Reset

The panel renders input groups (Momentum, Trend, Sentiment, On-Chain, Risk) in a responsive grid using DOM creation methods (createElement/appendChild) rather than innerHTML to avoid XSS concerns. Each input has `data-group` and `data-key` attributes for reading values on Apply.

```javascript
import { SCORING_CONFIG, RISK_CONFIG } from './config.js';

const SETTINGS_KEY = 'btc_user_settings';

const DEFAULTS = {
    scoring: JSON.parse(JSON.stringify(SCORING_CONFIG)),
    risk: JSON.parse(JSON.stringify(RISK_CONFIG))
};

export function loadSettings() {
    try {
        const stored = localStorage.getItem(SETTINGS_KEY);
        if (stored) {
            const parsed = JSON.parse(stored);
            return {
                scoring: { ...DEFAULTS.scoring, ...parsed.scoring },
                risk: { ...DEFAULTS.risk, ...parsed.risk }
            };
        }
    } catch { /* fall through */ }
    return JSON.parse(JSON.stringify(DEFAULTS));
}

export function saveSettings(settings) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function resetSettings() {
    localStorage.removeItem(SETTINGS_KEY);
    return JSON.parse(JSON.stringify(DEFAULTS));
}

export function applySettings(settings) {
    if (settings.scoring) {
        for (const [group, values] of Object.entries(settings.scoring)) {
            if (SCORING_CONFIG[group]) {
                Object.assign(SCORING_CONFIG[group], values);
            }
        }
    }
    if (settings.risk) {
        Object.assign(RISK_CONFIG, settings.risk);
    }
}

const SETTING_GROUPS = [
    {
        label: 'Momentum', prefix: 'scoring.momentum',
        fields: [
            { key: 'macdWeight', label: 'MACD Weight', step: 1 },
            { key: 'rsiWeight', label: 'RSI Weight', step: 1 },
            { key: 'mempoolWeight', label: 'Mempool Weight', step: 1 },
            { key: 'rsiCenter', label: 'RSI Center', step: 1 },
            { key: 'rsiRange', label: 'RSI Range', step: 1 }
        ]
    },
    {
        label: 'Trend', prefix: 'scoring.trend',
        fields: [
            { key: 'smaRatioWeight', label: 'SMA Weight', step: 1 },
            { key: 'bollingerWeight', label: 'BB Weight', step: 1 },
            { key: 'rsiWeight', label: 'RSI Weight', step: 1 },
            { key: 'smaCenter', label: 'SMA Center', step: 0.01 },
            { key: 'bbCenter', label: 'BB Center', step: 1 }
        ]
    },
    {
        label: 'Sentiment', prefix: 'scoring.sentiment',
        fields: [
            { key: 'fngWeight', label: 'F&G Weight', step: 1 },
            { key: 'fngCenter', label: 'F&G Center', step: 1 },
            { key: 'volumeWeight', label: 'Volume Weight', step: 1 }
        ]
    },
    {
        label: 'On-Chain', prefix: 'scoring.onchain',
        fields: [
            { key: 'activityWeight', label: 'Activity Weight', step: 1 },
            { key: 'unconfirmedWeight', label: 'Unconfirmed Wt', step: 1 },
            { key: 'feeWeight', label: 'Fee Weight', step: 1 }
        ]
    },
    {
        label: 'Risk', prefix: 'risk',
        fields: [
            { key: 'atrMultiplier', label: 'ATR Multiplier', step: 0.1 },
            { key: 'atrPeriod', label: 'ATR Period', step: 1 },
            { key: 'riskPerTrade', label: 'Risk/Trade', step: 0.005 },
            { key: 'maxPositionSize', label: 'Max Position %', step: 0.05 },
            { key: 'maxDrawdown', label: 'Max Drawdown', step: 0.01 },
            { key: 'minRiskReward', label: 'Min R/R', step: 0.1 }
        ]
    }
];

function getSettingValue(settings, prefix, key) {
    const path = prefix.split('.');
    if (path[0] === 'scoring') return settings.scoring[path[1]][key];
    return settings.risk[key];
}

function setSettingValue(settings, prefix, key, value) {
    const path = prefix.split('.');
    if (path[0] === 'scoring') {
        settings.scoring[path[1]][key] = value;
    } else {
        settings.risk[key] = value;
    }
}

export function initSettingsPanel(onApply) {
    const container = document.getElementById('settings-panel-content');
    if (!container) return;

    const settings = loadSettings();
    container.replaceChildren(); // Clear

    // Grid wrapper
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

    for (const group of SETTING_GROUPS) {
        const card = document.createElement('div');
        card.className = 'bg-gray-700 p-3 rounded-lg';

        const title = document.createElement('h4');
        title.className = 'text-sm font-semibold text-white mb-2';
        title.textContent = group.label;
        card.appendChild(title);

        for (const field of group.fields) {
            const value = getSettingValue(settings, group.prefix, field.key);
            const row = document.createElement('div');
            row.className = 'flex justify-between items-center mb-1';

            const label = document.createElement('label');
            label.className = 'text-xs text-gray-400';
            label.textContent = field.label;

            const input = document.createElement('input');
            input.type = 'number';
            input.value = value;
            input.step = field.step;
            input.dataset.group = group.prefix;
            input.dataset.key = field.key;
            input.className = 'w-20 px-2 py-1 bg-gray-600 border border-gray-500 rounded text-white text-xs text-right';

            row.appendChild(label);
            row.appendChild(input);
            card.appendChild(row);
        }

        grid.appendChild(card);
    }

    container.appendChild(grid);

    // Button row
    const btnRow = document.createElement('div');
    btnRow.className = 'flex gap-2 mt-4';

    const applyBtn = document.createElement('button');
    applyBtn.textContent = 'Apply';
    applyBtn.className = 'px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-md text-sm font-semibold transition';
    applyBtn.addEventListener('click', () => {
        const current = loadSettings();
        container.querySelectorAll('input[data-group]').forEach(inp => {
            const val = parseFloat(inp.value);
            if (!isNaN(val)) {
                setSettingValue(current, inp.dataset.group, inp.dataset.key, val);
            }
        });
        saveSettings(current);
        applySettings(current);
        if (onApply) onApply();
    });

    const resetBtn = document.createElement('button');
    resetBtn.textContent = 'Reset to Defaults';
    resetBtn.className = 'px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-md text-sm font-semibold transition';
    resetBtn.addEventListener('click', () => {
        const defaults = resetSettings();
        applySettings(defaults);
        initSettingsPanel(onApply);
        if (onApply) onApply();
    });

    btnRow.appendChild(applyBtn);
    btnRow.appendChild(resetBtn);
    container.appendChild(btnRow);
}
```

- [ ] **Step 2: Add settings panel HTML to index.html**

After the Risk Tolerance section closing `</div>` (after line 132), add:

```html
                <!-- Advanced Settings Panel -->
                <div class="bg-gray-800 p-6 rounded-lg shadow-lg">
                    <button id="toggle-settings" class="flex items-center justify-between w-full text-left">
                        <h3 class="text-lg font-semibold text-white">Advanced Settings</h3>
                        <span id="settings-chevron" class="text-gray-400 transition-transform">&#9660;</span>
                    </button>
                    <div id="settings-panel-content" class="mt-4 hidden"></div>
                </div>
```

- [ ] **Step 3: Wire up settings in app.js**

Add import at top of `js/app.js`:
```javascript
import { initSettingsPanel, loadSettings, applySettings } from './settings.js';
```

In `init()`, after `setupEventListeners()` and before `fetchData()`, add:

```javascript
    // Apply persisted user settings
    const userSettings = loadSettings();
    applySettings(userSettings);

    // Initialize settings panel
    initSettingsPanel(() => {
        computeScore(appState);
        updateUI(appState);
    });

    // Toggle settings visibility
    document.getElementById('toggle-settings').addEventListener('click', () => {
        const content = document.getElementById('settings-panel-content');
        const chevron = document.getElementById('settings-chevron');
        content.classList.toggle('hidden');
        chevron.style.transform = content.classList.contains('hidden') ? '' : 'rotate(180deg)';
    });
```

- [ ] **Step 4: Commit**

```bash
git add js/settings.js index.html js/app.js
git commit -m "Add collapsible Advanced Settings panel for scoring and risk configuration"
```

---

### Task 10: UI Polish — Loading States

**Files:**
- Modify: `js/app.js`
- Modify: `js/ui.js`

- [ ] **Step 1: Disable action buttons during data fetch**

In `js/app.js`, replace the `fetchData` function:

```javascript
async function fetchData() {
    const backtestBtn = document.getElementById('run-backtest');
    const aiBtn = document.getElementById('get-ai-analysis');
    if (backtestBtn) backtestBtn.disabled = true;
    if (aiBtn) aiBtn.disabled = true;

    await fetchAllData(appState);
    computeScore(appState);
    
    localStorage.setItem(STORAGE_KEYS.LOG, JSON.stringify(appState.log));
    
    updateUI(appState);
    updateCharts(appState);

    if (backtestBtn) backtestBtn.disabled = false;
    if (aiBtn) aiBtn.disabled = false;
}
```

- [ ] **Step 2: Add loading pulse to gauge**

In `js/ui.js` `updateMainGauge`, replace the loading block (lines 101-103):

```javascript
    if (appState.loading) {
        finalScoreEl.textContent = '--';
        finalScoreEl.classList.add('animate-pulse');
        gaugeLabelEl.textContent = 'Fetching data...';
    } else if (appState.error) {
```

And in the else block (around line 109), add:
```javascript
        finalScoreEl.classList.remove('animate-pulse');
```

- [ ] **Step 3: Commit**

```bash
git add js/app.js js/ui.js
git commit -m "Polish UI: disable buttons during fetch, add loading pulse to gauge"
```

---

### Task 11: Update ARCHITECTURE.md

**Files:**
- Modify: `docs/ARCHITECTURE.md`

- [ ] **Step 1: Read and update Phase 2 status**

Read `docs/ARCHITECTURE.md` and update any section describing Phase 2 data integrations (Glassnode, derivatives, macro, sentiment) to say "Planned — stub modules removed, to be re-implemented". Add a note about the new Advanced Settings panel and `SCORING_CONFIG`/`RISK_CONFIG` centralization.

- [ ] **Step 2: Commit**

```bash
git add docs/ARCHITECTURE.md
git commit -m "Update ARCHITECTURE.md: mark Phase 2 as planned, document settings panel"
```

---

### Task 12: Verify Everything Works

- [ ] **Step 1: Start a local server and test in browser**

```bash
cd /home/staycold66/projects/BTCbuy-sell && python3 -m http.server 8080 &
```

Open `http://localhost:8080` and verify:
1. No console errors with `btc_debug` off
2. Score gauge shows a value
3. Data sources show status indicators
4. Charts render with Bollinger Bands and RSI
5. Advanced Settings toggles open/closed
6. Changing a setting + Apply re-scores
7. Reset to Defaults restores values
8. Risk Tolerance buttons work
9. Run Backtest doesn't crash

- [ ] **Step 2: Stop the server**

```bash
kill %1
```
