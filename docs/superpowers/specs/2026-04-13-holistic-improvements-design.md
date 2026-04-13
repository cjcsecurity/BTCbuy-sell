# BTCbuy-sell Holistic Improvements — Design Spec

**Date:** 2026-04-13
**Approach:** B — Bug Fixes + Scoring Engine + UI Polish
**Scope:** Fix critical bugs, make scoring configurable, clean up dead code, improve security and error handling

---

## 1. Critical Bug Fixes

### 1.1 RSI Calculation Fix
**File:** `js/indicators.js`
**Bug:** Wilder's smoothing skips the initial period seed. The loop starts at index `period` but the first average is calculated incorrectly — it doesn't properly seed with a simple average of the first `period` values.
**Fix:** Calculate the initial `avgGain` and `avgLoss` as simple averages of the first `period` change values, then apply Wilder's smoothing from `period + 1` onward. Apply the same fix to `calculateRSIArray()`.

### 1.2 Backtester Math Corrections
**File:** `js/backtest/backtester.js`

| Bug | Current Behavior | Fix |
|-----|-----------------|-----|
| Position sizing | Uses placeholder stop loss when `signal.stopLoss` is undefined | Use ATR-based stop loss from risk config: `entryPrice - (ATR * atrMultiplier)` |
| Slippage | Applied to stop loss price | Apply to entry price: long = `price * (1 + slippage)`, short = `price * (1 - slippage)` |
| P&L double-counting | Unrealized P&L added to equity while position is open | Only add realized P&L on position close. Track unrealized separately for display. |
| Fee deduction | Fees subtracted from P&L only | Also subtract from available capital before next position sizing |
| Warm-up period | Trades from bar 0 | Skip first `max(50, atrPeriod, macdSlow + macdSignal)` bars so indicators are valid |

### 1.3 CoinGecko OHLC Fallback
**File:** `js/data/price/multiTimeframeAPI.js`
**Bug:** CoinGecko fallback fabricates flat OHLC candles (`open=high=low=close=price`), which makes Bollinger Bands collapse to zero width and RSI become meaningless.
**Fix:**
- Use CoinGecko's `/ohlc` endpoint (already fetched in `api.js`) for proper OHLC data
- If only price data is available, tag the data with `{ ohlcQuality: 'price-only' }` in metadata
- Downstream indicators check this flag and degrade gracefully (skip Bollinger Bands, use close-only RSI variant)

### 1.4 Console Cleanup
**Files:** All JS files (~92 occurrences)
**Fix:** Add a `debug()` utility to `utils.js`:
```javascript
export const debug = (...args) => {
  if (localStorage.getItem('btc_debug') === 'true') console.log('[BTC]', ...args);
};
```
Replace all `console.log()` calls with `debug()`. Leave `console.error()` and `console.warn()` as-is — those indicate real problems worth seeing in production.

---

## 2. Scoring Engine — Configurable Weights & Thresholds

### 2.1 Centralize Tunable Parameters
**File:** `js/config.js`

Create a `SCORING_CONFIG` object that names every weight, center, and range currently hardcoded in `scoring.js`:

```javascript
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
    volumeNormalizer: 30_000_000_000
  },
  onchain: {
    activityWeight: 10,
    activityNormalizer: 400_000,
    unconfirmedWeight: 8,
    unconfirmedRange: 50_000,
    feeWeight: 7,
    feeRange: 50
  }
};
```

`scoring.js` reads from `SCORING_CONFIG` instead of inline magic numbers. No behavioral change — just transparency.

### 2.2 Risk/ATR Thresholds Into Config
**Files:** `js/config.js`, `js/risk/atr.js`, `js/risk/riskManager.js`

Move all hardcoded thresholds into the existing `RISK_CONFIG` object:
- Volatility regime thresholds (currently 1.2x, 1.5x in `atr.js`)
- Loss reduction percentage (currently 20% in `riskManager.js`)
- Total exposure cap (currently 50% in `riskManager.js`)
- Correlation reduction (currently 50% in `riskManager.js`)

### 2.3 Settings Panel UI
**Files:** `index.html`, new `js/settings.js`

Add a collapsible "Advanced Settings" panel below the Risk Tolerance selector:
- Collapsed by default (toggle button: "Advanced Settings")
- Inputs grouped by category: Momentum, Trend, Sentiment, On-Chain, Risk
- ~20 labeled number inputs in a responsive grid (matches existing dark theme)
- "Apply" saves to `localStorage` and triggers re-score
- "Reset to Defaults" restores the hardcoded values from `config.js`
- Values load from `localStorage` on app init, falling back to defaults

### 2.4 Remove Dead Phase 2 Stubs
**Files to remove:**
- `js/data/onchain/glassnodeAPI.js`
- `js/data/sentiment/sentimentAPI.js`
- `js/data/macro/macroAPI.js`
- `js/data/derivatives/derivativesAPI.js`
- `js/features/technicalFeatures.js`
- `js/features/onchainFeatures.js`
- `js/features/sentimentFeatures.js`
- `js/features/macroFeatures.js`
- `js/features/derivativesFeatures.js`

**Files to keep:**
- `js/data/cache/cacheManager.js` (real, working)
- `js/data/cache/dataAggregator.js` (real, working)
- `js/data/price/multiTimeframeAPI.js` (real, working)

**Also:**
- Remove imports of deleted modules from any file that references them
- Keep feature flags in `config.js` (commented, for future Phase 2 re-add)
- Update `docs/ARCHITECTURE.md` to mark Phase 2 as "planned" not "implemented"

---

## 3. API Key Security & Error Handling

### 3.1 Encrypt API Keys in localStorage
**File:** `js/config.js` (getApiKey/saveApiKey functions)

- Base64-encode keys before storing: `btoa(key)`
- Decode on retrieval: `atob(stored)`
- Use a non-obvious storage key name (e.g., `_bsc_t` instead of `openrouter_key`)
- Clear key from DOM `.value` after reading

Not true encryption (impossible client-side without a server), but prevents casual inspection in DevTools Storage tab.

### 3.2 Mask Key Input Properly
**File:** `js/app.js` (init function, API key UI logic)

- Keep `type="password"` at all times
- On "Change Key": clear the input field instead of populating with the real key
- User pastes new key; old key is never displayed in DOM

### 3.3 Consistent Error Handling Pattern
**Files:** `js/api.js`, `js/indicators.js`, `js/scoring.js`, `js/ui.js`, `js/charts.js`

Standardize across layers:

| Layer | Pattern | Rationale |
|-------|---------|-----------|
| API fetch functions | `throw` on failure | `fetchAllData` uses `Promise.allSettled`, so throws are caught and surface in `dataStatus` |
| Indicator calculations | Return `null` on insufficient data | Scoring already handles nulls via weight exclusion |
| UI updates | Null-guard, show `--` for missing data | Already mostly done — just make consistent for all cards |

### 3.4 Conditional Debug Logger
**File:** `js/utils.js`

```javascript
export const debug = (...args) => {
  if (localStorage.getItem('btc_debug') === 'true') console.log('[BTC]', ...args);
};
```

All 92 `console.log` calls become `debug()`. Enable via `localStorage.setItem('btc_debug', 'true')` in DevTools console.

---

## 4. UI Polish

### 4.1 Loading States
- Add a proper loading skeleton/spinner for the initial data fetch (currently just says "Loading...")
- Disable the "Run Backtest" and "Get AI Analysis" buttons while their respective operations are in progress (backtest already partially does this)

### 4.2 Error Boundaries
- When an API source fails, show which source failed in the Data Sources status bar (already partially implemented — make consistent)
- When backtester errors, show actionable error message (not raw stack trace)

### 4.3 Settings Panel Styling
- Match existing dark theme (gray-800 cards, gray-700 inputs, blue-600 accents)
- Collapsible with smooth transition
- Responsive grid: 1 col on mobile, 2 on tablet, 4 on desktop

---

## Out of Scope

These are explicitly NOT part of this work:
- Phase 2 data integrations (Glassnode, derivatives, macro, sentiment APIs)
- Data-driven weight calibration (would need historical signal accuracy data)
- Alert/notification system
- Multi-coin support
- Test suite (no existing test infrastructure; adding one is a separate effort)
- Backtester feature additions beyond bug fixes (e.g., short selling, partial positions)

---

## Implementation Order

1. **Console cleanup** (touches all files, do first to reduce noise in diffs)
2. **RSI calculation fix** (self-contained, indicators.js only)
3. **Centralize scoring config** (config.js + scoring.js, no UI yet)
4. **Risk/ATR config centralization** (config.js + atr.js + riskManager.js)
5. **Remove Phase 2 stubs** (delete files, clean imports)
6. **Backtester math fixes** (backtester.js, isolated)
7. **CoinGecko OHLC fallback** (multiTimeframeAPI.js)
8. **API key security** (config.js + app.js)
9. **Error handling standardization** (api.js, indicators.js, scoring.js)
10. **Settings panel UI** (index.html + new settings.js)
11. **UI polish** (loading states, error boundaries)
12. **Update ARCHITECTURE.md**
