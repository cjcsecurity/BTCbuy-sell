# BTCbuy-sell New Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add auto-refresh, price alerts, sparklines, export/import, candlestick charts, backtest visualization, portfolio tracking, PWA support, multi-asset support, correlation dashboard, social sentiment, and architectural improvements.

**Architecture:** The app is a pure client-side vanilla JS dashboard with ES6 modules loaded from `index.html` via `<script type="module" src="js/app.js">`. All state lives in the `appState` object defined at `js/app.js:14-59`. Data persistence uses localStorage (settings, logs) and IndexedDB via Dexie (`js/data/cache/cacheManager.js`). Charts use Chart.js 4.4.0 with chartjs-plugin-zoom 2.0.1 loaded from CDN.

**Tech Stack:** Vanilla JS (ES6 modules), Tailwind CSS (CDN), Chart.js (CDN), Dexie 3.2.4 (ESM CDN), localStorage, IndexedDB

**Key files reference:**
- Entry: `index.html` (569 lines)
- Orchestrator: `js/app.js` (exports `init()`, `fetchData()`, `setupEventListeners()`)
- State: `appState` object at `js/app.js:14-59`
- Config: `js/config.js` (exports `API_ENDPOINTS`, `SCORING_CONFIG`, `RISK_CONFIG`, `STORAGE_KEYS`, `DATA_SOURCES`, `CACHE_TTL`, `FEATURES`)
- Scoring: `js/scoring.js` (exports `computeScore()`, `computeMomentumScore()`, `computeTrendScore()`, `computeSentimentScore()`, `computeOnChainScore()`, `computeConfidence()`)
- UI: `js/ui.js` (exports `updateUI()`, `updateRiskDescription()`, `updateWFOResults()`)
- Charts: `js/charts.js` (exports `updateCharts()`, `updatePriceChart()`, `updateIndicatorChart()`)
- Settings: `js/settings.js` (exports `loadSettings()`, `saveSettings()`, `resetSettings()`, `applySettings()`, `initSettingsPanel()`)
- API: `js/api.js` (exports `fetchAllData()`)
- Reports: `js/analytics/reports.js` (exports `generatePerformanceReport()`, `exportReport()`)
- Cache: `js/data/cache/cacheManager.js` (Dexie singleton with `marketData`, `features`, `metadata` tables)
- Price: `js/data/price/multiTimeframeAPI.js` (exports singleton `multiTimeframeAPI` with `getCurrentPrice()`, `fetchTimeframe()`)
- Indicators: `js/indicators.js` (exports `calculateRSI()`, `calculateMACD()`, `calculateBollingerBands()`, `calculateRSIArray()`, `calculateMACDArray()`, `calculateBollingerBandsArray()`, `calculateSMAArray()`, `calculateEMA()`)
- Utils: `js/utils.js` (exports `sigmoid()`, `normalizeToScore()`, `formatCurrency()`, `formatNumber()`, `formatLarge()`, `formatThousands()`, `debug()`)

---

## Task 1: Auto-Refresh System

**Files:**
- Create: `js/autoRefresh.js`
- Modify: `js/app.js`
- Modify: `js/config.js`
- Modify: `index.html`

- [ ] **Step 1: Add storage key and config defaults in `js/config.js`**

Add to the `STORAGE_KEYS` object (after line 70):
```javascript
AUTO_REFRESH_INTERVAL: 'btc_auto_refresh_interval',
AUTO_REFRESH_ENABLED: 'btc_auto_refresh_enabled'
```

Add after the `CACHE_TTL` block (after line 317):
```javascript
export const AUTO_REFRESH_OPTIONS = [
    { label: 'Off', value: 0 },
    { label: '1 min', value: 60000 },
    { label: '5 min', value: 300000 },
    { label: '15 min', value: 900000 },
    { label: '30 min', value: 1800000 }
];
```

Add rate limit metadata to each entry in `DATA_SOURCES` -- note that `rateLimit` objects already exist (e.g., `coingecko.rateLimit: { maxCalls: 10, windowMs: 60000 }` at line 295). These are already sufficient for the rate-limit awareness check.

- [ ] **Step 2: Create `js/autoRefresh.js`**

Create a module exporting a singleton `AutoRefreshManager` class with methods:
- `init(refreshFn, countdownFn)` -- accepts the `fetchData` callback and a UI countdown callback
- `start(ms)` -- begins auto-refresh at given interval, persists to localStorage via `STORAGE_KEYS.AUTO_REFRESH_INTERVAL`
- `stop()` -- clears timers, persists '0'
- `pause()` / `resume()` -- called by Page Visibility API listener (`document.addEventListener('visibilitychange', ...)`)
- `getMinSafeIntervalMs()` -- iterates `DATA_SOURCES` entries, finds the most restrictive `rateLimit.windowMs / rateLimit.maxCalls`, returns at least 60000ms

Internal implementation:
- Use `setInterval` at 1000ms for the countdown ticker; decrement `remainingMs` each tick
- When `remainingMs` hits 0, reset to `intervalMs` and call `_doRefresh()`
- `_doRefresh()` checks `Date.now() - lastRefreshTime >= getMinSafeIntervalMs()` before calling `this.onRefresh()`
- `visibilitychange` handler: `document.hidden ? this.pause() : this.resume()`

- [ ] **Step 3: Add auto-refresh UI to `index.html`**

Insert immediately after the Refresh button (after line 110, inside the gauge column `<div>`):

```html
<!-- Auto-Refresh Controls -->
<div id="auto-refresh-controls" class="mt-3 w-full">
    <div class="flex items-center justify-between text-sm">
        <label class="text-gray-400" for="auto-refresh-select">Auto-Refresh:</label>
        <select id="auto-refresh-select"
                class="px-2 py-1 bg-gray-700 border border-gray-600 rounded text-white text-xs">
            <option value="0">Off</option>
            <option value="60000">1 min</option>
            <option value="300000">5 min</option>
            <option value="900000">15 min</option>
            <option value="1800000">30 min</option>
        </select>
    </div>
    <div id="auto-refresh-countdown" class="text-center text-xs text-gray-500 mt-1 hidden">
        Next refresh in <span id="countdown-value">--</span>
    </div>
</div>
```

- [ ] **Step 4: Wire auto-refresh into `js/app.js`**

Add import at top of `js/app.js`:
```javascript
import autoRefreshManager from './autoRefresh.js';
```

In the `init()` function (after `fetchData()` call at line 152), add:
```javascript
// Initialize auto-refresh
autoRefreshManager.init(
    () => fetchData(),
    ({ remainingMs, totalMs, paused }) => {
        const countdownContainer = document.getElementById('auto-refresh-countdown');
        const countdownValue = document.getElementById('countdown-value');
        if (totalMs === 0) {
            countdownContainer.classList.add('hidden');
        } else {
            countdownContainer.classList.remove('hidden');
            const secs = Math.ceil(remainingMs / 1000);
            countdownValue.textContent = paused ? 'paused' : secs + 's';
        }
    }
);

// Restore saved interval in select
const savedInterval = localStorage.getItem(STORAGE_KEYS.AUTO_REFRESH_INTERVAL);
const refreshSelect = document.getElementById('auto-refresh-select');
if (savedInterval && refreshSelect) {
    refreshSelect.value = savedInterval;
}
```

`STORAGE_KEYS` is already imported at line 3.

In `setupEventListeners()`, add after the refresh button handler (after line 278):
```javascript
// Auto-refresh selector
document.getElementById('auto-refresh-select').addEventListener('change', (e) => {
    const ms = parseInt(e.target.value, 10);
    if (ms > 0) {
        autoRefreshManager.start(ms);
    } else {
        autoRefreshManager.stop();
    }
});
```

---

## Task 2: Price & Score Alerts

**Files:**
- Create: `js/alerts.js`
- Modify: `js/app.js`
- Modify: `js/config.js`
- Modify: `index.html`

- [ ] **Step 1: Add storage keys in `js/config.js`**

Add to `STORAGE_KEYS`:
```javascript
ALERT_RULES: 'btc_alert_rules',
ALERT_HISTORY: 'btc_alert_history'
```

- [ ] **Step 2: Create `js/alerts.js`**

Create a singleton `AlertManager` class with:

**Properties:**
- `rules: Array` -- each rule: `{ id, type: 'score'|'price'|'rsi'|'fng', direction: 'above'|'below', threshold: number, enabled: boolean, triggered: boolean }`
- `history: Array` -- each entry: `{ message, timestamp }`
- `audioCtx: AudioContext|null`
- `notificationsGranted: boolean`

**Methods:**
- `init()` -- loads rules/history from `STORAGE_KEYS.ALERT_RULES` / `STORAGE_KEYS.ALERT_HISTORY`, requests `Notification.requestPermission()` if `'Notification' in window && Notification.permission === 'default'`
- `addRule({ type, direction, threshold })` -- generates `id` via `Date.now().toString(36)`, sets `enabled: true, triggered: false`, pushes to `this.rules`, calls `_persist()`
- `removeRule(id)` -- filters out by id, persists
- `toggleRule(id)` -- flips `enabled`, resets `triggered` to false, persists
- `evaluate(appState)` -- loops all enabled, non-triggered rules; maps `rule.type` to the appropriate `appState` value (`score` -> `appState.score.final`, `price` -> `appState.indicators.btcPrice`, `rsi` -> `appState.indicators.rsi`, `fng` -> `appState.indicators.fearAndGreed`); checks crossing condition; if triggered: sets `rule.triggered = true`, builds message string, calls `_fire(message)`, prepends to `this.history` (capped at 50)
- `resetTriggered()` -- resets all rules' `triggered` to false
- `_fire(message)` -- sends `new Notification('BTC Dashboard Alert', { body: message })` if granted; calls `_beep()`
- `_beep()` -- creates `AudioContext`, `OscillatorNode` at 440Hz, `GainNode` at 0.3, plays for 200ms
- `_persist()` -- writes rules and history to localStorage

- [ ] **Step 3: Add alert UI section in `index.html`**

Insert after the Score Log section (after line 565, before `</main>`):

```html
<!-- Alert System -->
<div class="mt-8 bg-gray-800 p-6 rounded-lg shadow-lg">
    <h2 class="text-xl font-semibold text-white mb-4">Alert Rules</h2>

    <!-- Add Rule Form -->
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
        <select id="alert-type" class="px-2 py-1 bg-gray-700 border border-gray-600 rounded text-white text-xs">
            <option value="score">Score</option>
            <option value="price">Price</option>
            <option value="rsi">RSI</option>
            <option value="fng">Fear & Greed</option>
        </select>
        <select id="alert-direction" class="px-2 py-1 bg-gray-700 border border-gray-600 rounded text-white text-xs">
            <option value="above">Crosses Above</option>
            <option value="below">Drops Below</option>
        </select>
        <input type="number" id="alert-threshold" placeholder="Value"
               class="px-2 py-1 bg-gray-700 border border-gray-600 rounded text-white text-xs">
        <button id="add-alert-rule" class="px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded text-white text-xs font-semibold">
            Add Rule
        </button>
    </div>

    <!-- Active Rules -->
    <div id="alert-rules-list" class="space-y-1 text-sm text-gray-400 mb-4">
        <p>No alert rules configured.</p>
    </div>

    <!-- Alert History -->
    <details class="mt-2">
        <summary class="text-sm text-gray-400 cursor-pointer hover:text-gray-300">Alert History</summary>
        <div id="alert-history-list" class="mt-2 space-y-1 text-xs text-gray-500 max-h-40 overflow-y-auto">
            <p>No alerts fired yet.</p>
        </div>
    </details>
</div>
```

- [ ] **Step 4: Wire alerts into `js/app.js`**

Add import:
```javascript
import alertManager from './alerts.js';
```

In `init()` (after settings panel initialization around line 143):
```javascript
alertManager.init();
```

In `fetchData()` (after `computeScore(appState)` at line 229):
```javascript
alertManager.evaluate(appState);
updateAlertUI();
```

Add a new function `updateAlertUI()` in `app.js` that:
1. Gets `#alert-rules-list` element
2. If `alertManager.rules.length === 0`, shows "No alert rules configured."
3. Otherwise, renders each rule as a row showing type, direction symbol (> or <), threshold, triggered status, and Disable/Enable + Remove buttons
4. Renders `alertManager.history` into `#alert-history-list` with message and timestamp
5. Button handlers use `window._alertToggle(id)` and `window._alertRemove(id)` exposed globally

In `setupEventListeners()`, add:
```javascript
// Alert rule management
document.getElementById('add-alert-rule').addEventListener('click', () => {
    const type = document.getElementById('alert-type').value;
    const direction = document.getElementById('alert-direction').value;
    const threshold = parseFloat(document.getElementById('alert-threshold').value);
    if (isNaN(threshold)) { alert('Enter a valid threshold number'); return; }
    alertManager.addRule({ type, direction, threshold });
    updateAlertUI();
});

// Expose toggle/remove for inline onclick handlers
window._alertToggle = (id) => { alertManager.toggleRule(id); updateAlertUI(); };
window._alertRemove = (id) => { alertManager.removeRule(id); updateAlertUI(); };
```

---

## Task 3: Score Trend Sparkline

**Files:**
- Create: `js/sparkline.js`
- Modify: `index.html`
- Modify: `js/ui.js`

- [ ] **Step 1: Add sparkline canvas in `index.html`**

Insert after the Confidence row (after line 107, inside the sub-scores `<div class="mt-4 w-full space-y-2">`):

```html
<!-- Score Sparkline -->
<div class="pt-2 border-t border-gray-700 mt-2">
    <div class="flex justify-between items-center text-sm">
        <span class="text-gray-400">Trend:</span>
        <span id="score-trend-arrow" class="text-lg font-bold">--</span>
    </div>
    <canvas id="score-sparkline" width="200" height="40" class="w-full mt-1"></canvas>
</div>
```

- [ ] **Step 2: Create `js/sparkline.js`**

Export a single function `updateSparkline(log)`:

1. Get `#score-sparkline` canvas and `#score-trend-arrow` element
2. Extract `scores` from `log.slice(0, 10).map(e => e.score).reverse()` (oldest to newest)
3. If fewer than 2 scores, show '--' and return
4. Calculate trend: `diff = last - first`
   - diff > 3: arrow = up arrow unicode, color = green `rgb(34, 197, 94)`
   - diff < -3: arrow = down arrow unicode, color = red `rgb(239, 68, 68)`
   - else: arrow = right arrow unicode, color = yellow `rgb(234, 179, 8)`
5. Set arrow text content and color
6. Create gradient fill based on trend direction
7. Destroy existing sparkline chart if it exists (module-level `let sparklineChart = null`)
8. Create new `Chart(ctx, { type: 'line', ... })` with:
   - `responsive: false, maintainAspectRatio: false`
   - No legend, no tooltip
   - Hidden x and y axes
   - y scale: `min: 0, max: 100`
   - `pointRadius: 0, tension: 0.4, fill: true`
   - `animation: { duration: 300 }`

- [ ] **Step 3: Wire into `js/ui.js`**

Add import at top of `js/ui.js`:
```javascript
import { updateSparkline } from './sparkline.js';
```

At the end of the `updateUI()` function (after line 22), add:
```javascript
updateSparkline(appState.log);
```

---

## Task 4: Export/Import System

**Files:**
- Create: `js/exportImport.js`
- Modify: `index.html`
- Modify: `js/app.js`

- [ ] **Step 1: Create `js/exportImport.js`**

Exports:
- `exportSettings()` -- collects `loadSettings()` result, alert rules from `STORAGE_KEYS.ALERT_RULES`, AI model from `STORAGE_KEYS.AI_MODEL`, auto-refresh interval from `STORAGE_KEYS.AUTO_REFRESH_INTERVAL`; wraps in `{ _version: 1, _exportedAt, scoring, risk, alertRules, aiModel, autoRefreshInterval }`; triggers browser download as JSON
- `importSettings(file, onApply)` -- reads file via `file.text()`, parses JSON, validates structure (must have `_version`, `scoring` with `momentum/trend/sentiment/onchain` groups, and `risk`), calls `saveSettings()` + `applySettings()` from `settings.js`, writes alert rules and AI model to localStorage if present, calls `onApply()` callback
- `exportScoreHistoryCSV(log)` -- generates CSV with header `Timestamp,Score,Risk Mode,Confidence` from `appState.log`, triggers download
- `exportBacktestResults(backtestResults, format)` -- calls `generatePerformanceReport(backtestResults)` from `reports.js`, then `exportReport(report, filename, format)` from `reports.js` (the `exportReport` function at `reports.js:398` already handles blob creation and download)

Helper functions (private):
- `_downloadFile(content, filename, mimeType)` -- creates Blob, Object URL, anchor click, revokes URL
- `_dateStamp()` -- returns `new Date().toISOString().slice(0, 10)`

- [ ] **Step 2: Add export/import buttons to `index.html`**

Insert after the Advanced Settings panel (after line 141), as a sibling `<div>`:

```html
<!-- Export / Import Buttons -->
<div class="bg-gray-800 p-4 rounded-lg shadow-lg mt-2">
    <h3 class="text-sm font-semibold text-white mb-2">Data Management</h3>
    <div class="flex flex-wrap gap-2">
        <button id="btn-export-settings" class="px-3 py-1 bg-gray-600 hover:bg-gray-500 rounded text-xs text-white">Export Settings</button>
        <label class="px-3 py-1 bg-gray-600 hover:bg-gray-500 rounded text-xs text-white cursor-pointer">
            Import Settings
            <input type="file" id="btn-import-settings" accept=".json" class="hidden">
        </label>
        <button id="btn-export-history" class="px-3 py-1 bg-gray-600 hover:bg-gray-500 rounded text-xs text-white">Export History CSV</button>
        <button id="btn-export-backtest" class="px-3 py-1 bg-gray-600 hover:bg-gray-500 rounded text-xs text-white">Export Backtest</button>
    </div>
</div>
```

- [ ] **Step 3: Wire export/import buttons in `js/app.js`**

Add import:
```javascript
import { exportSettings, importSettings, exportScoreHistoryCSV, exportBacktestResults } from './exportImport.js';
```

In `setupEventListeners()`:
- `#btn-export-settings` click -> call `exportSettings()`
- `#btn-import-settings` change -> get `e.target.files[0]`, call `await importSettings(file, () => { computeScore(appState); updateUI(appState); initSettingsPanel(...); })`, show success alert, reset file input
- `#btn-export-history` click -> call `exportScoreHistoryCSV(appState.log)`
- `#btn-export-backtest` click -> read `localStorage.getItem('wfo_results')`, if present call `exportBacktestResults(JSON.parse(stored))`, else alert user to run backtest first

Also in the backtest button handler (around line 411), after `updateWFOResults(wfoResults)`, persist results:
```javascript
localStorage.setItem('wfo_results', JSON.stringify(wfoResults));
```

---

## Task 5: Candlestick Charts

**Files:**
- Modify: `index.html` (add CDN script + toggle button)
- Modify: `js/charts.js` (add candlestick rendering function)
- Modify: `js/app.js` (add chart type toggle handler)

- [ ] **Step 1: Add chartjs-chart-financial CDN in `index.html`**

Add after the Chart.js zoom plugin script tag (after line 9):
```html
<script src="https://cdn.jsdelivr.net/npm/luxon@3.4.4/build/global/luxon.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/chartjs-adapter-luxon@1.3.1/dist/chartjs-adapter-luxon.umd.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/chartjs-chart-financial@0.2.1/dist/chartjs-chart-financial.min.js"></script>
```

- [ ] **Step 2: Add chart type toggle button in `index.html`**

In the price chart header (around line 507), add a toggle button next to "Reset Zoom":
```html
<div class="flex gap-2">
    <button id="toggle-chart-type" class="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white text-sm rounded transition">Candlestick</button>
    <button id="reset-price-zoom" class="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white text-sm rounded transition">Reset Zoom</button>
</div>
```

- [ ] **Step 3: Add candlestick chart function in `js/charts.js`**

Add module-level state:
```javascript
let chartType = 'line'; // 'line' or 'candlestick'
export function setChartType(type) { chartType = type; }
export function getChartType() { return chartType; }
```

Add `updateCandlestickChart(appState)`:
- Check `appState.ohlcData` availability (ohlcData is `[timestamp, open, high, low, close]` arrays from CoinGecko OHLC)
- Map to `{ x: timestamp, o: open, h: high, l: low, c: close }` objects
- Create `Chart(ctx, { type: 'candlestick', ... })` with:
  - Color config: `up: 'rgb(34, 197, 94)', down: 'rgb(239, 68, 68)'`
  - x scale: `type: 'timeseries'`
  - y scale: dollar formatting callback
  - Same zoom/pan config as existing price chart

Modify `updateCharts()` (line 380):
```javascript
export function updateCharts(appState) {
    if (chartType === 'candlestick') {
        updateCandlestickChart(appState);
    } else {
        updatePriceChart(appState);
    }
    updateIndicatorChart(appState);
}
```

- [ ] **Step 4: Wire toggle in `js/app.js`**

Add `setChartType, getChartType` to the import from `./charts.js`.

In `setupEventListeners()`:
```javascript
document.getElementById('toggle-chart-type').addEventListener('click', (e) => {
    const current = getChartType();
    const next = current === 'line' ? 'candlestick' : 'line';
    setChartType(next);
    e.target.textContent = next === 'line' ? 'Candlestick' : 'Line';
    updateCharts(appState);
});
```

---

## Task 6: Backtest Equity Curve Visualization

**Files:**
- Modify: `index.html`
- Create: `js/backtestCharts.js`
- Modify: `js/app.js`

- [ ] **Step 1: Add canvas elements to backtest panel in `index.html`**

Insert after `#wfo-results` div (after line 346):

```html
<!-- Backtest Visualization Canvases -->
<div id="backtest-charts" class="mt-4 hidden">
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-gray-700 p-4 rounded-lg">
            <h4 class="text-sm font-semibold text-white mb-2">Equity Curve</h4>
            <div style="height: 250px;">
                <canvas id="equity-curve-chart"></canvas>
            </div>
        </div>
        <div class="bg-gray-700 p-4 rounded-lg">
            <h4 class="text-sm font-semibold text-white mb-2">Drawdown</h4>
            <div style="height: 250px;">
                <canvas id="drawdown-chart"></canvas>
            </div>
        </div>
    </div>
    <div class="bg-gray-700 p-4 rounded-lg mt-4">
        <h4 class="text-sm font-semibold text-white mb-2">Monthly Returns Heatmap</h4>
        <div id="monthly-returns-heatmap" class="overflow-x-auto"></div>
    </div>
</div>
```

- [ ] **Step 2: Create `js/backtestCharts.js`**

Export `renderBacktestCharts(chartData)` which accepts the output of `generateChartData()` from `reports.js` (line 182). This function returns `{ equityCurve, drawdown, returns, monthlyReturns }`.

Internal functions:
- `renderEquityCurve(data)` -- line chart on `#equity-curve-chart` canvas; blue line with fill; y-axis dollar formatting; no x labels
- `renderDrawdownChart(data)` -- line chart on `#drawdown-chart` canvas; red fill area; y-axis percentage formatting; data values are negative (as returned by `calculateDrawdownChart()` at `reports.js:205`)
- `renderMonthlyHeatmap(data)` -- HTML table in `#monthly-returns-heatmap`; cells colored green (positive) or red (negative) with alpha proportional to magnitude; uses `data.labels` and `data.data` from `generateMonthlyReturns()` at `reports.js:228`

Note: `generateMonthlyReturns()` currently returns placeholder data. The heatmap will render whatever data is provided but will show placeholder values until that function is properly implemented.

- [ ] **Step 3: Wire into backtest button handler in `js/app.js`**

Add import:
```javascript
import { renderBacktestCharts } from './backtestCharts.js';
```

After `updateWFOResults(wfoResults)` in the backtest handler (around line 418):
```javascript
// Render equity/drawdown charts if results contain equity data
if (wfoResults.equity) {
    const { generatePerformanceReport } = await import('./analytics/reports.js');
    const report = generatePerformanceReport(wfoResults);
    if (report.charts) {
        renderBacktestCharts(report.charts);
    }
}
```

Show the container:
```javascript
const chartContainer = document.getElementById('backtest-charts');
if (chartContainer) chartContainer.classList.remove('hidden');
```

---

## Task 7: Portfolio Tracker

**Files:**
- Create: `js/portfolio.js`
- Modify: `index.html`
- Modify: `js/app.js`
- Modify: `js/data/cache/cacheManager.js`

- [ ] **Step 1: Add `positions` table to Dexie schema in `js/data/cache/cacheManager.js`**

In the `CacheDatabase` class constructor (line 40), bump version and add the new table:
```javascript
this.version(2).stores({
    marketData: '++id, key, category, timestamp, expiresAt',
    features: '++id, timestamp, type',
    metadata: 'key',
    positions: '++id, date, amountBtc, pricePaid, notes, createdAt'
});
```

Dexie handles the migration automatically when adding a new table.

- [ ] **Step 2: Create `js/portfolio.js`**

Exports:
- `addPosition({ date, amountBtc, pricePaid, notes })` -- adds to `cacheManager.db.positions`
- `removePosition(id)` -- deletes by id
- `getPositions()` -- returns all positions ordered by date
- `getPortfolioSummary()` -- computes: `totalBtc`, `totalInvested` (sum of `amountBtc * pricePaid`), `avgCost` (totalInvested / totalBtc), fetches live price via `multiTimeframeAPI.getCurrentPrice('BTC')`, computes `currentValue`, `unrealizedPnl`, `unrealizedPnlPercent`
- `renderPortfolio()` -- renders summary grid (Total BTC, Avg Cost, Current Value, Unrealized P&L) into `#portfolio-summary`, renders positions table into `#portfolio-table` with per-position P&L, Remove button using `window._removePosition(id)`

- [ ] **Step 3: Add portfolio section in `index.html`**

Insert before `</main>` (before line 566):

```html
<!-- Portfolio Tracker -->
<div class="mt-8 bg-gray-800 p-6 rounded-lg shadow-lg">
    <h2 class="text-xl font-semibold text-white mb-4">Portfolio Tracker</h2>

    <!-- Add Position Form -->
    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-4">
        <input type="date" id="position-date" class="px-2 py-1 bg-gray-700 border border-gray-600 rounded text-white text-xs">
        <input type="number" id="position-amount" placeholder="BTC Amount" step="0.00000001"
               class="px-2 py-1 bg-gray-700 border border-gray-600 rounded text-white text-xs">
        <input type="number" id="position-price" placeholder="Price Paid (USD)"
               class="px-2 py-1 bg-gray-700 border border-gray-600 rounded text-white text-xs">
        <input type="text" id="position-notes" placeholder="Notes (optional)"
               class="px-2 py-1 bg-gray-700 border border-gray-600 rounded text-white text-xs">
        <button id="add-position" class="px-3 py-1 bg-green-600 hover:bg-green-700 rounded text-white text-xs font-semibold">
            Add Position
        </button>
    </div>

    <!-- Portfolio Summary -->
    <div id="portfolio-summary" class="mb-4"></div>

    <!-- Positions Table -->
    <div id="portfolio-table"></div>

    <!-- P&L Chart -->
    <div class="mt-4" style="height: 200px;">
        <canvas id="portfolio-chart"></canvas>
    </div>
</div>
```

- [ ] **Step 4: Wire portfolio into `js/app.js`**

Add import:
```javascript
import { addPosition, removePosition, renderPortfolio } from './portfolio.js';
```

In `init()`, after `fetchData()`:
```javascript
renderPortfolio();
```

In `setupEventListeners()`:
```javascript
document.getElementById('add-position').addEventListener('click', async () => {
    const date = document.getElementById('position-date').value;
    const amountBtc = parseFloat(document.getElementById('position-amount').value);
    const pricePaid = parseFloat(document.getElementById('position-price').value);
    const notes = document.getElementById('position-notes').value;

    if (!date || isNaN(amountBtc) || isNaN(pricePaid)) {
        alert('Please fill in date, BTC amount, and price paid.');
        return;
    }

    await addPosition({ date, amountBtc, pricePaid, notes });
    renderPortfolio();

    // Clear form
    document.getElementById('position-date').value = '';
    document.getElementById('position-amount').value = '';
    document.getElementById('position-price').value = '';
    document.getElementById('position-notes').value = '';
});

window._removePosition = async (id) => {
    await removePosition(id);
    renderPortfolio();
};
```

---

## Task 8: PWA Support

**Files:**
- Create: `manifest.json` (project root)
- Create: `sw.js` (project root)
- Create: `icons/` directory with icon PNGs
- Modify: `index.html`
- Modify: `js/app.js`
- Modify: `js/ui.js`

- [ ] **Step 1: Create `manifest.json` in project root**

```json
{
    "name": "Bitcoin Smart HODL Dashboard",
    "short_name": "BTC HODL",
    "description": "Institutional-grade Bitcoin buy signal dashboard",
    "start_url": "/index.html",
    "display": "standalone",
    "background_color": "#111827",
    "theme_color": "#3b82f6",
    "icons": [
        { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
        { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png" }
    ]
}
```

Create `icons/` directory with 192x192 and 512x512 PNG icons.

- [ ] **Step 2: Create `sw.js` service worker in project root**

Strategy:
- `install` event: cache static assets (HTML, CSS, JS files) in a versioned cache (`btc-dashboard-v1`)
- `activate` event: delete old caches
- `fetch` event:
  - For same-origin requests: cache-first (static assets)
  - For cross-origin requests (API calls): network-first with cache fallback (this leverages cacheManager's existing behavior for offline data)

Static assets list: `['/', '/index.html', '/css/styles.css', '/js/app.js', '/js/api.js', '/js/charts.js', '/js/config.js', '/js/indicators.js', '/js/scoring.js', '/js/settings.js', '/js/ui.js', '/js/utils.js', '/js/ai.js', '/manifest.json']`

- [ ] **Step 3: Add manifest link and meta tags in `index.html` `<head>`**

After line 5:
```html
<link rel="manifest" href="manifest.json">
<meta name="theme-color" content="#3b82f6">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
```

- [ ] **Step 4: Register service worker in `js/app.js`**

At the bottom of `init()`:
```javascript
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(err => {
        console.error('SW registration failed:', err);
    });
}
```

- [ ] **Step 5: Add stale-data banner in `index.html`**

After `<body>` (after line 15):
```html
<div id="stale-data-banner" class="hidden bg-yellow-600 text-black text-center text-sm py-2 px-4">
    Showing cached data. You may be offline or data sources are unavailable.
</div>
```

- [ ] **Step 6: Show stale banner in `js/ui.js`**

At the end of `updateDataStatus()` (around line 162):
```javascript
const allFailed = Object.values(appState.dataStatus).every(v => !v);
const banner = document.getElementById('stale-data-banner');
if (banner) {
    banner.classList.toggle('hidden', !allFailed);
}
```

---

## Task 9: Multi-Asset Support

**Files:**
- Modify: `index.html`
- Modify: `js/config.js`
- Modify: `js/api.js`
- Modify: `js/app.js`
- Modify: `js/ui.js`

- [ ] **Step 1: Add asset configuration in `js/config.js`**

Add after `API_ENDPOINTS` (after line 14):
```javascript
export const SUPPORTED_ASSETS = {
    BTC: { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', coingeckoId: 'bitcoin', binanceSymbol: 'BTCUSDT', coinpaprikaId: 'btc-bitcoin' },
    ETH: { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', coingeckoId: 'ethereum', binanceSymbol: 'ETHUSDT', coinpaprikaId: 'eth-ethereum' },
    SOL: { id: 'solana', symbol: 'SOL', name: 'Solana', coingeckoId: 'solana', binanceSymbol: 'SOLUSDT', coinpaprikaId: 'sol-solana' }
};

export const STORAGE_KEY_ACTIVE_ASSET = 'btc_active_asset';

export function getAssetEndpoints(assetConfig) {
    return {
        COINGECKO_MARKET_CHART: `https://api.coingecko.com/api/v3/coins/${assetConfig.coingeckoId}/market_chart?vs_currency=usd&days=90&interval=daily`,
        COINGECKO_OHLC: `https://api.coingecko.com/api/v3/coins/${assetConfig.coingeckoId}/ohlc?vs_currency=usd&days=90`,
        COINPAPRIKA_TICKER: `https://api.coinpaprika.com/v1/tickers/${assetConfig.coinpaprikaId}`,
        COINGECKO_GLOBAL: 'https://api.coingecko.com/api/v3/global'
    };
}
```

- [ ] **Step 2: Add asset selector in `index.html`**

Inside `<header>` (after line 19):
```html
<div class="mt-2 flex justify-center items-center gap-2">
    <label class="text-sm text-gray-400">Asset:</label>
    <select id="asset-selector" class="px-3 py-1 bg-gray-700 border border-gray-600 rounded text-white text-sm">
        <option value="BTC" selected>Bitcoin (BTC)</option>
        <option value="ETH">Ethereum (ETH)</option>
        <option value="SOL">Solana (SOL)</option>
    </select>
    <span id="btc-dominance" class="text-xs text-gray-500 ml-2">BTC Dom: --</span>
</div>
```

- [ ] **Step 3: Parameterize API fetching in `js/api.js`**

Modify `fetchAllData()` signature to accept optional endpoints:
```javascript
export async function fetchAllData(appState, assetEndpoints = null) {
```

Pass `assetEndpoints || API_ENDPOINTS` to `fetchCoinGeckoData()` and `fetchCoinPaprikaData()`. These two functions need their signatures updated to accept an `endpoints` parameter and use it instead of directly referencing `API_ENDPOINTS`.

`fetchFearAndGreed()`, `fetchMempoolData()`, and `fetchBlockchainData()` remain BTC-specific (Fear & Greed is BTC-only, mempool and blockchain.info are Bitcoin network metrics). For non-BTC assets, consider skipping these or showing "N/A".

- [ ] **Step 4: Add `activeAsset` to appState in `js/app.js`**

Add to `appState` object (after line 42):
```javascript
activeAsset: 'BTC',
```

- [ ] **Step 5: Wire asset selector in `js/app.js`**

Import `SUPPORTED_ASSETS`, `getAssetEndpoints`, `STORAGE_KEY_ACTIVE_ASSET` from config.

In `init()`:
```javascript
const savedAsset = localStorage.getItem(STORAGE_KEY_ACTIVE_ASSET) || 'BTC';
appState.activeAsset = savedAsset;
document.getElementById('asset-selector').value = savedAsset;
```

In `setupEventListeners()`:
```javascript
document.getElementById('asset-selector').addEventListener('change', (e) => {
    appState.activeAsset = e.target.value;
    localStorage.setItem(STORAGE_KEY_ACTIVE_ASSET, e.target.value);
    fetchData();
});
```

In `fetchData()`:
```javascript
const assetConfig = SUPPORTED_ASSETS[appState.activeAsset];
const endpoints = getAssetEndpoints(assetConfig);
await fetchAllData(appState, endpoints);
```

- [ ] **Step 6: Fetch BTC dominance indicator**

In `fetchData()`, after the main fetch:
```javascript
try {
    const globalResp = await fetch('https://api.coingecko.com/api/v3/global');
    if (globalResp.ok) {
        const globalData = await globalResp.json();
        const domEl = document.getElementById('btc-dominance');
        if (domEl) domEl.textContent = 'BTC Dom: ' + globalData.data.market_cap_percentage.btc.toFixed(1) + '%';
    }
} catch { /* non-critical */ }
```

- [ ] **Step 7: Update page title dynamically**

In `updateUI()` in `js/ui.js`, at the start:
```javascript
const headerH1 = document.querySelector('header h1');
if (headerH1 && appState.activeAsset) {
    const names = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana' };
    headerH1.textContent = (names[appState.activeAsset] || appState.activeAsset) + ' Smart HODL Buy Signal';
}
```

---

## Task 10: Correlation Dashboard

**Files:**
- Create: `js/correlation.js`
- Modify: `index.html`
- Modify: `js/app.js`

- [ ] **Step 1: Create `js/correlation.js`**

Exports:
- `computeCorrelations(btcPrices)` -- fetches S&P 500 (`^GSPC`), Gold (`GC=F`), DXY (`DX-Y.NYB`) from Yahoo Finance using the already-configured `DATA_SOURCES.yahooFinance.baseUrl` (`https://query1.finance.yahoo.com/v8/finance/chart`). Calculates 30-day rolling Pearson correlation between BTC daily returns and each asset's daily returns. Returns `{ correlations: { 'S&P 500': number, 'Gold': number, 'DXY': number }, decorrelationAlerts: string[] }`. Flags unusual decorrelation when BTC/S&P correlation falls below 0.1.

Internal helpers:
- `fetchYahooCloses(symbol, days)` -- builds URL: `${baseUrl}/${symbol}?period1=${start}&period2=${now}&interval=1d`, parses `data.chart.result[0]`, extracts `timestamp` and `indicators.quote[0].close`
- `pearsonCorrelation(x, y)` -- standard formula
- `calculateReturns(closes)` -- `(closes[i] - closes[i-1]) / closes[i-1]`

- `renderCorrelationChart(data)` -- horizontal bar chart on `#correlation-chart` canvas; bars colored green (positive) or red (negative); x-axis range -1 to 1; shows decorrelation alerts in `#decorrelation-alerts` div

- [ ] **Step 2: Add correlation panel in `index.html`**

After the charts section (after line 548):
```html
<!-- Correlation Dashboard -->
<div id="correlation-panel" class="mt-8 bg-gray-800 p-6 rounded-lg shadow-lg hidden">
    <div class="flex justify-between items-center mb-4">
        <h2 class="text-xl font-semibold text-white">Correlation Dashboard</h2>
        <button id="refresh-correlations" class="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white text-sm rounded">Refresh</button>
    </div>
    <div style="height: 200px;">
        <canvas id="correlation-chart"></canvas>
    </div>
    <div id="decorrelation-alerts" class="mt-2 space-y-1 hidden"></div>
</div>
```

- [ ] **Step 3: Wire into `js/app.js`**

Import `computeCorrelations, renderCorrelationChart` from `./correlation.js`.

In `fetchData()`, after `updateCharts(appState)` (non-blocking):
```javascript
computeCorrelations(appState.priceHistory).then(renderCorrelationChart).catch(err => {
    debug('Correlation fetch failed:', err);
});
```

In `setupEventListeners()`:
```javascript
document.getElementById('refresh-correlations')?.addEventListener('click', () => {
    computeCorrelations(appState.priceHistory).then(renderCorrelationChart);
});
```

**CORS note:** Yahoo Finance may block browser-side requests. If so, wrap the URL with a CORS proxy like `https://api.allorigins.win/raw?url=` + `encodeURIComponent(url)`. Test and adjust.

---

## Task 11: Social Sentiment Widget

**Files:**
- Create: `js/socialSentiment.js`
- Modify: `index.html`
- Modify: `js/app.js`
- Modify: `js/scoring.js`

- [ ] **Step 1: Create `js/socialSentiment.js`**

Exports:
- `fetchSocialMetrics()` -- reads API key from `localStorage.getItem('lunarcrush_api_key')` (key defined in `PHASE2_STORAGE_KEYS` at `config.js:345`). Fetches `${DATA_SOURCES.lunarcrush.baseUrl}?data=assets&key=${apiKey}&symbol=BTC`. Returns `{ galaxyScore, socialVolume, socialDominance, sentiment, socialVolumeChange }` from the response's `data[0]` object, or `null` if no key or fetch fails.
- `renderSocialWidget(metrics)` -- renders into `#social-sentiment-widget` container. Shows 4 metric cards: Galaxy Score, Social Volume (with 24h change), Social Dominance %, Avg Sentiment (/5). If no metrics, shows "Configure LunarCrush API key" link.

- [ ] **Step 2: Add social widget section in `index.html`**

After the indicator cards grid (after line 267):
```html
<!-- Social Sentiment Widget -->
<div class="bg-gray-800 p-4 rounded-lg shadow-lg">
    <h3 class="text-sm font-semibold text-white mb-2">Social Sentiment</h3>
    <div id="social-sentiment-widget">
        <p class="text-gray-500 text-sm">Loading social data...</p>
    </div>
</div>
```

- [ ] **Step 3: Wire into `js/app.js`**

Import `fetchSocialMetrics, renderSocialWidget` from `./socialSentiment.js`.

In `fetchData()`, after the main data fetch (non-blocking):
```javascript
fetchSocialMetrics().then(metrics => {
    renderSocialWidget(metrics);
    if (metrics) {
        appState.socialMetrics = metrics;
        appState.indicators.galaxyScore = metrics.galaxyScore;
    }
}).catch(err => debug('Social metrics error:', err));
```

- [ ] **Step 4: Integrate Galaxy Score into sentiment sub-score**

In `js/scoring.js`, in `computeSentimentScore()` (after the volume scoring block, around line 90), add:
```javascript
// LunarCrush Galaxy Score (if available)
if (indicators.galaxyScore != null) {
    const galaxyNormalized = Math.min(100, (indicators.galaxyScore / 80) * 100);
    score += galaxyNormalized * 0.05;
    weights += 5;
}
```

---

## Task 12: Architectural Improvements

### Sub-task 12a: Simple Pub/Sub Event Emitter

**Files:**
- Create: `js/eventBus.js`
- Modify: `js/app.js`

- [ ] **Step 1: Create `js/eventBus.js`**

Export a singleton `EventBus` class with:
- `listeners: Map<string, Set<Function>>`
- `on(event, callback)` -- returns unsubscribe function
- `emit(event, data)` -- calls all listeners, wraps each in try/catch
- `once(event, callback)` -- subscribes, unsubscribes after first call

Export named constant `EVENTS`:
```javascript
export const EVENTS = {
    DATA_FETCHED: 'data:fetched',
    SCORE_COMPUTED: 'score:computed',
    CHART_UPDATED: 'chart:updated',
    SETTINGS_CHANGED: 'settings:changed',
    ALERT_FIRED: 'alert:fired',
    ASSET_CHANGED: 'asset:changed',
    REFRESH_TICK: 'refresh:tick'
};
```

- [ ] **Step 2: Integrate event bus in `js/app.js`**

Import `eventBus, { EVENTS }` from `./eventBus.js`.

In `fetchData()`, emit events at appropriate points:
- After `fetchAllData()`: `eventBus.emit(EVENTS.DATA_FETCHED, appState)`
- After `computeScore()`: `eventBus.emit(EVENTS.SCORE_COMPUTED, appState.score)`
- After `updateCharts()`: `eventBus.emit(EVENTS.CHART_UPDATED, appState)`

This allows future modules to subscribe to state changes without modifying `fetchData()`.

### Sub-task 12b: Data Quality Indicator

**Files:**
- Create: `js/dataQuality.js`
- Modify: `js/api.js`
- Modify: `js/ui.js`

- [ ] **Step 3: Create `js/dataQuality.js`**

Export:
- `recordFetchTime(source)` -- stores `Date.now()` in module-level `sourceTimestamps` map
- `getDataQuality()` -- returns array of `{ source, lastFetch, ageMs, stale }` for each source (coingecko, feargreed, mempool, coinpaprika, blockchain) with staleness thresholds (2 min for price sources, 10 min for fear/greed)

- [ ] **Step 4: Call `recordFetchTime()` in `js/api.js`**

Import `recordFetchTime` from `./dataQuality.js`.

Add `recordFetchTime('coingecko')` at the end of `fetchCoinGeckoData()` (before the catch).
Add `recordFetchTime('feargreed')` at the end of `fetchFearAndGreed()`.
Add `recordFetchTime('mempool')` at the end of `fetchMempoolData()`.
Add `recordFetchTime('coinpaprika')` at the end of `fetchCoinPaprikaData()`.
Add `recordFetchTime('blockchain')` at the end of `fetchBlockchainData()`.

- [ ] **Step 5: Display data quality in `js/ui.js`**

Import `getDataQuality` from `./dataQuality.js`.

In `updateDataStatus()`, modify the status rendering (lines 156-162) to include staleness: add a `title` attribute showing "Last: Ns ago" and a yellow border class when stale.

### Sub-task 12c: Unit Tests with Vitest

**Files:**
- Modify: `package.json`
- Create: `vitest.config.js`
- Create: `tests/utils.test.js`
- Create: `tests/scoring.test.js`
- Create: `tests/indicators.test.js`

- [ ] **Step 6: Install vitest and configure**

Add to `package.json`:
```json
"devDependencies": {
    "vitest": "^3.0.0"
},
"scripts": {
    "start": "python -m http.server 8000",
    "test": "vitest run",
    "test:watch": "vitest"
}
```

Create `vitest.config.js`:
```javascript
import { defineConfig } from 'vitest/config';
export default defineConfig({
    test: { environment: 'jsdom', globals: true }
});
```

- [ ] **Step 7: Create `tests/utils.test.js`**

Test `sigmoid()` (returns 0.5 at midpoint, approaches 1/0 at extremes, respects custom midpoint), `normalizeToScore()` (returns ~50 at target, inverse mode returns higher for values below target), `formatCurrency()` (null -> '--', formats with dollar sign), `formatNumber()` (null -> '--', respects decimals).

- [ ] **Step 8: Create `tests/scoring.test.js`**

Test `computeMomentumScore()` (returns 0 for all-null indicators, positive for bullish MACD), `computeTrendScore()` (returns 0 for missing data, positive for price above SMA), `computeSentimentScore()` (higher on extreme fear than greed), `computeConfidence()` (higher with all sources vs partial).

- [ ] **Step 9: Create `tests/indicators.test.js`**

Test `calculateRSI()` (null for insufficient data, 100 for only gains, 0-100 range for mixed), `calculateMACD()` (nulls for insufficient data, non-null for 40+ prices), `calculateBollingerBands()` (nulls for insufficient data, upper > middle > lower), `calculateEMA()` (first value = first price, output length = input length), `calculateSMAArray()` (empty for insufficient data, correct output length).

### Sub-task 12d: API Key Security Warning

**Files:**
- Modify: `index.html`
- Modify: `js/ui.js`
- Modify: `js/app.js`

- [ ] **Step 10: Add security warning banner in `index.html`**

After `<body>`:
```html
<div id="security-warning" class="hidden bg-orange-800 text-orange-200 text-center text-xs py-1 px-4">
    API keys are stored in localStorage (not encrypted). Avoid using this app on shared or public computers.
</div>
```

- [ ] **Step 11: Add `checkApiKeySecurity()` in `js/ui.js`**

```javascript
export function checkApiKeySecurity() {
    const keysToCheck = ['_bsc_t', 'glassnode_api_key', 'fred_api_key', 'lunarcrush_api_key'];
    const storedKeys = keysToCheck.filter(k => localStorage.getItem(k));
    const banner = document.getElementById('security-warning');
    if (banner && storedKeys.length > 0) {
        banner.classList.remove('hidden');
    }
}
```

- [ ] **Step 12: Call from `js/app.js`**

Import `checkApiKeySecurity` from `./ui.js` (add to existing import).

Call `checkApiKeySecurity()` in `init()` after `fetchData()`.

---

## Implementation Priority & Dependencies

| Priority | Task | Dependencies | Estimated Effort |
|----------|------|-------------|-----------------|
| 1 | Task 12a (Event Bus) | None | Small - foundation for others |
| 2 | Task 1 (Auto-Refresh) | None | Small |
| 3 | Task 2 (Alerts) | None | Medium |
| 4 | Task 3 (Sparkline) | None | Small |
| 5 | Task 4 (Export/Import) | Task 2 (for alert rules export) | Medium |
| 6 | Task 5 (Candlestick) | None | Medium |
| 7 | Task 6 (Backtest Charts) | None | Medium |
| 8 | Task 8 (PWA) | None | Medium |
| 9 | Task 7 (Portfolio) | Dexie schema migration | Medium-Large |
| 10 | Task 9 (Multi-Asset) | Refactor api.js | Large |
| 11 | Task 10 (Correlations) | Yahoo Finance CORS may need proxy | Medium |
| 12 | Task 11 (Social Sentiment) | LunarCrush API key | Medium |
| 13 | Task 12b-d (Quality, Tests, Security) | None | Medium |

**Parallel implementation groups:**
- Group A (independent): Tasks 1, 2, 3, 12a can all be implemented in parallel
- Group B (after Group A): Tasks 4, 5, 6, 8
- Group C (after Group A): Tasks 7, 9, 10, 11
- Group D (any time): Task 12b-d

**CORS considerations:**
- Yahoo Finance (Task 10): The `query1.finance.yahoo.com` endpoint may block browser CORS. May need a CORS proxy or use an alternative data source.
- LunarCrush (Task 11): Check CORS headers; may need proxy.
