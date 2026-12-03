// Bitcoin Smart HODL Buy Signal - Main Application

import { RISK_DESCRIPTIONS, RISK_THRESHOLDS, STORAGE_KEYS, DEFAULT_AI_MODEL } from './config.js';
import { debug, readJSON } from './utils.js';
import { fetchAllData } from './api.js';
import { computeScore } from './scoring.js';
import { updateCharts } from './charts.js';
import { updateUI, updateRiskDescription, updateWFOResults, showBacktestLoading, showBacktestError, clearBacktestStatus } from './ui.js';
import { getApiKey, saveApiKey, clearApiKey, validateApiKey, getSelectedModel, saveSelectedModel, fetchAvailableModels, getAIAnalysis, displayAIAnalysis, showAILoading, hideAILoading, showAIError, hideAIError } from './ai.js';
import { initSettingsPanel, loadSettings, applySettings } from './settings.js';
import autoRefreshManager from './autoRefresh.js';
import alertManager, { describeRule } from './alerts.js';
import { updateSparkline } from './sparkline.js';
import { exportSettings, importSettings, exportScoreHistoryCSV } from './exportImport.js';
import { loadSentiment, getRedditSentimentScore } from './sentiment.js';

// Manual refresh cooldown, to stay inside CoinGecko's free-tier rate limit
const REFRESH_COOLDOWN_MS = 30000;
// Daily bars requested for the walk-forward backtest
const BACKTEST_HISTORY_DAYS = 730;

// Application State
const appState = {
    loading: true,
    error: null,
    lastUpdated: null,
    indicators: {
        btcPrice: null,
        sma50: null,
        fearAndGreed: null,
        rsi: null,
        macd: null,
        macdSignal: null,
        macdHistogram: null,
        bollingerBands: null,
        bollingerPosition: null,
        mempoolCongestion: null,
        networkActivity: null,
        volume24h: null,
        feeRate: null,
        unconfirmedTx: null,
        // Reddit netScore (-50..+50) populated from js/data/sentiment.json
        // by scripts/fetch_sentiment.mjs. Null when the file is missing.
        redditSentimentNet: null
    },
    dataStatus: {
        coingecko: true,
        feargreed: true,
        mempool: true,
        coinpaprika: true,
        blockchain: true
    },
    aggressiveness: 'Balanced',
    score: {
        raw: 0,
        final: 0,
        momentum: 0,
        trend: 0,
        sentiment: 0,
        onchain: 0,
        confidence: 0
    },
    log: [],
    priceHistory: [],
    priceData: [],
    ohlcData: [],
    charts: {
        priceChart: null,
        indicatorChart: null
    }
};

const $ = id => document.getElementById(id);

/**
 * Re-score with the current data (risk mode or settings changed). Does not
 * add a history entry or count toward signal confirmation.
 */
function rescore() {
    computeScore(appState);
    updateUI(appState);
}

/**
 * Initialize application
 */
function init() {
    // Migrate from old storage key names (one-time)
    try {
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
    } catch { /* storage unavailable */ }

    // Load saved log (a corrupt entry used to throw and kill the whole app)
    const savedLog = readJSON(STORAGE_KEYS.LOG, []);
    appState.log = Array.isArray(savedLog) ? savedLog.slice(0, 10) : [];

    initializeModelSelector();
    initApiKeySection();
    initTooltips();
    setupEventListeners();
    restoreRiskMode();

    // Apply persisted user settings
    applySettings(loadSettings());
    initSettingsPanel(rescore);

    // Toggle settings visibility
    $('toggle-settings').addEventListener('click', () => {
        const content = $('settings-panel-content');
        const chevron = $('settings-chevron');
        const nowHidden = content.classList.toggle('hidden');
        chevron.style.transform = nowHidden ? '' : 'rotate(180deg)';
        $('toggle-settings').setAttribute('aria-expanded', String(!nowHidden));
    });

    // Initialize auto-refresh
    autoRefreshManager.init(
        () => fetchData(),
        ({ remainingMs, totalMs, paused }) => {
            const countdownContainer = $('auto-refresh-countdown');
            const countdownValue = $('countdown-value');
            if (totalMs === 0) {
                countdownContainer.classList.add('hidden');
            } else {
                countdownContainer.classList.remove('hidden');
                countdownValue.textContent = paused ? 'paused' : Math.max(0, Math.ceil(remainingMs / 1000)) + 's';
            }
        }
    );
    restoreAutoRefresh();

    // Initialize alerts
    alertManager.init();
    updateAlertUI();

    fetchData();
}

/**
 * The ⓘ tooltips only opened on mouse hover. Make each icon focusable,
 * show its tooltip on keyboard focus (Escape hides it), and expose the
 * text to screen readers via aria-describedby.
 */
function initTooltips() {
    document.querySelectorAll('.tooltip-wrapper').forEach((wrapper, i) => {
        const icon = wrapper.querySelector('.info-icon');
        const tip = wrapper.querySelector('.info-tooltip');
        if (!icon || !tip) return;

        tip.id ||= `info-tip-${i}`;
        tip.setAttribute('role', 'tooltip');
        icon.tabIndex = 0;
        icon.setAttribute('aria-label', 'More info');
        icon.setAttribute('aria-describedby', tip.id);

        icon.addEventListener('focus', () => tip.classList.add('tooltip-visible'));
        icon.addEventListener('blur', () => tip.classList.remove('tooltip-visible'));
        icon.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') tip.classList.remove('tooltip-visible');
        });
    });
}

/**
 * Apply a risk mode to state and the toggle buttons. The mode scales the
 * score, so the gauge also names it (see updateScoreMeta in ui.js).
 */
function setRiskMode(mode) {
    if (!RISK_THRESHOLDS[mode]) return;
    appState.aggressiveness = mode;
    $('aggressiveness-selector').querySelectorAll('button[data-mode]').forEach(btn => {
        const active = btn.getAttribute('data-mode') === mode;
        btn.classList.toggle('bg-blue-600', active);
        btn.classList.toggle('bg-gray-700', !active);
        btn.setAttribute('aria-pressed', String(active));
    });
    updateRiskDescription(RISK_DESCRIPTIONS[mode]);
}

/**
 * Risk mode used to reset to Balanced on every visit.
 */
function restoreRiskMode() {
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEYS.RISK_MODE); } catch { /* storage unavailable */ }
    setRiskMode(RISK_THRESHOLDS[saved] ? saved : appState.aggressiveness);
}

/**
 * Restore the saved auto-refresh interval into the selector and manager.
 */
function restoreAutoRefresh() {
    const refreshSelect = $('auto-refresh-select');
    const saved = parseInt(localStorage.getItem(STORAGE_KEYS.AUTO_REFRESH), 10);
    if (!refreshSelect || !Number.isFinite(saved)) return;

    const valid = [...refreshSelect.options].some(o => Number(o.value) === saved);
    refreshSelect.value = valid ? String(saved) : '0';
    if (valid && saved > 0) {
        autoRefreshManager.start(saved);
    } else {
        autoRefreshManager.stop();
    }
}

/**
 * Initialize AI model selector
 */
async function initializeModelSelector() {
    const selector = $('ai-model-selector');
    let selectedModel = getSelectedModel();

    // Show loading state
    selector.innerHTML = '<option>Loading models...</option>';
    selector.disabled = true;

    try {
        const models = await fetchAvailableModels();

        selector.innerHTML = '';
        selector.disabled = false;

        // A saved model that OpenRouter retired would stay selected in
        // storage while the dropdown showed a different one, so every AI
        // request failed. Fall back to the default (or first) model.
        if (!models.some(m => m.id === selectedModel)) {
            selectedModel = models.some(m => m.id === DEFAULT_AI_MODEL) ? DEFAULT_AI_MODEL : models[0]?.id;
            if (selectedModel) saveSelectedModel(selectedModel);
        }

        // Group models by provider
        const groupedModels = {};
        models.forEach(model => {
            (groupedModels[model.provider] ||= []).push(model);
        });

        Object.keys(groupedModels).sort().forEach(provider => {
            const optgroup = document.createElement('optgroup');
            optgroup.label = provider;

            groupedModels[provider].forEach(model => {
                const option = document.createElement('option');
                option.value = model.id;
                option.textContent = model.recommended ? `${model.name} (recommended)` : model.name;
                option.selected = model.id === selectedModel;
                optgroup.appendChild(option);
            });

            selector.appendChild(optgroup);
        });
    } catch (error) {
        console.error('Error initializing model selector:', error);
        selector.innerHTML = '<option>Error loading models</option>';
        selector.disabled = true;
    }
}

/**
 * API key input: one handler for save / change / remove. (Previously two
 * code paths depending on page-load state, each ending in alert() and a full
 * page reload.)
 */
function initApiKeySection() {
    const input = $('openrouter-api-key');
    const saveButton = $('save-api-key');
    const removeButton = $('remove-api-key');
    const savedStatus = $('key-saved-status');
    const message = $('api-key-message');
    let editing = false;

    const setMessage = (text, isError = false) => {
        message.textContent = text;
        message.className = `text-xs mt-1 ${isError ? 'text-red-400' : 'text-green-400'}`;
    };

    const render = () => {
        const hasKey = Boolean(getApiKey());
        const locked = hasKey && !editing;
        input.disabled = locked;
        input.value = locked ? '' : input.value;
        input.placeholder = locked ? 'Key saved (hidden)' : 'sk-or-v1-...';
        saveButton.textContent = locked ? 'Change Key' : 'Save';
        savedStatus.classList.toggle('hidden', !hasKey);
        removeButton.classList.toggle('hidden', !hasKey);
    };

    saveButton.addEventListener('click', () => {
        if (getApiKey() && !editing) {
            editing = true;
            render();
            input.focus();
            return;
        }
        const key = input.value.trim();
        const error = validateApiKey(key);
        if (error) {
            setMessage(error, true);
            return;
        }
        saveApiKey(key);
        editing = false;
        input.value = '';
        render();
        setMessage('API key saved in this browser.');
    });

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveButton.click();
    });

    removeButton.addEventListener('click', () => {
        clearApiKey();
        editing = false;
        input.value = '';
        render();
        setMessage('API key removed from this browser.');
    });

    render();
}

/**
 * Update the alert rules and history UI sections
 */
function updateAlertUI() {
    const rulesList = $('alert-rules-list');
    const historyList = $('alert-history-list');
    if (!rulesList) return;

    rulesList.textContent = '';
    if (alertManager.rules.length === 0) {
        const p = document.createElement('p');
        p.textContent = 'No alert rules configured.';
        rulesList.appendChild(p);
    } else {
        alertManager.rules.forEach(r => {
            const row = document.createElement('div');
            row.className = 'flex items-center justify-between ' +
                (r.triggered ? 'text-yellow-400' : (r.enabled ? 'text-green-400' : 'text-gray-400'));

            const label = document.createElement('span');
            const statusText = r.triggered ? 'triggered' : (r.enabled ? 'active' : 'disabled');
            label.textContent = `${describeRule(r)} (${statusText})`;

            const actions = document.createElement('span');
            actions.className = 'space-x-2';

            const toggleBtn = document.createElement('button');
            toggleBtn.type = 'button';
            toggleBtn.className = 'text-xs underline';
            toggleBtn.textContent = r.enabled ? 'Disable' : 'Enable';
            toggleBtn.addEventListener('click', () => { alertManager.toggleRule(r.id); updateAlertUI(); });

            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'text-xs underline text-red-400';
            removeBtn.textContent = 'Remove';
            removeBtn.setAttribute('aria-label', `Remove alert ${describeRule(r)}`);
            removeBtn.addEventListener('click', () => { alertManager.removeRule(r.id); updateAlertUI(); });

            actions.appendChild(toggleBtn);
            actions.appendChild(removeBtn);
            row.appendChild(label);
            row.appendChild(actions);
            rulesList.appendChild(row);
        });
    }

    if (historyList) {
        historyList.textContent = '';
        if (alertManager.history.length === 0) {
            const p = document.createElement('p');
            p.textContent = 'No alerts fired yet.';
            historyList.appendChild(p);
        } else {
            alertManager.history.forEach(h => {
                const div = document.createElement('div');
                div.textContent = `${new Date(h.timestamp).toLocaleString()}: ${h.message}`;
                historyList.appendChild(div);
            });
        }
    }
}

let inFlightFetch = null;

/**
 * Fetch all data and update UI. Concurrent callers (manual refresh and the
 * auto-refresh timer) share one in-flight request instead of racing.
 */
function fetchData() {
    if (!inFlightFetch) {
        inFlightFetch = doFetchData().finally(() => { inFlightFetch = null; });
    }
    return inFlightFetch;
}

async function doFetchData() {
    const backtestBtn = $('run-backtest');
    const aiBtn = $('get-ai-analysis');
    if (backtestBtn) backtestBtn.disabled = true;
    if (aiBtn) aiBtn.disabled = true;

    try {
        await fetchAllData(appState);

        // Load Reddit sentiment (cached for 10 min by sentiment.js). Failure is
        // non-fatal: if sentiment.json is absent the scorer falls back to its
        // pre-existing F&G + volume signal.
        try {
            await loadSentiment();
            const redditNet = getRedditSentimentScore();
            appState.indicators.redditSentimentNet = (typeof redditNet === 'number') ? redditNet : null;
            if (typeof redditNet === 'number') {
                debug(`[sentiment] reddit netScore=${redditNet} (loaded from js/data/sentiment.json)`);
            }
        } catch {
            appState.indicators.redditSentimentNet = null;
        }

        computeScore(appState, { record: true });

        try {
            localStorage.setItem(STORAGE_KEYS.LOG, JSON.stringify(appState.log));
        } catch { /* storage full or unavailable */ }

        // Evaluate alert rules against new data
        alertManager.evaluate(appState);
        updateAlertUI();

        updateUI(appState);
        updateCharts(appState);
        updateSparkline(appState.log);
    } catch (error) {
        console.error('Dashboard update failed:', error);
    } finally {
        appState.loading = false;
        if (backtestBtn) backtestBtn.disabled = false;
        if (aiBtn) aiBtn.disabled = false;
    }
}

/**
 * Read a numeric input, falling back to a default and clamping to a range.
 */
function readIntInput(id, fallback, min, max) {
    const value = parseInt($(id)?.value, 10);
    const n = Number.isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, n));
}

/**
 * Run the walk-forward backtest. The backtest stack (and the Dexie/IndexedDB
 * cache it pulls from a CDN) is loaded on demand, so a CDN hiccup can no
 * longer stop the main dashboard from loading.
 */
async function runBacktest() {
    const button = $('run-backtest');
    const wfoContainer = $('wfo-results');
    button.disabled = true;
    wfoContainer?.classList.add('hidden');

    try {
        const inSampleDays = readIntInput('in-sample-days', 180, 30, 600);
        const outSampleDays = readIntInput('out-sample-days', 60, 10, 365);
        const initialCapital = Math.max(100, parseFloat($('initial-capital').value) || 10000);
        const minRequiredDays = inSampleDays + outSampleDays;

        showBacktestLoading('Fetching daily price history...');

        const [{ default: multiTimeframeAPI }, { runWalkForwardOptimization }, strategy] = await Promise.all([
            import('./data/price/multiTimeframeAPI.js'),
            import('./backtest/wfo.js'),
            import('./backtest/strategy.js')
        ]);

        let priceData;
        try {
            priceData = await multiTimeframeAPI.fetchTimeframe('BTC', '1d', { limit: BACKTEST_HISTORY_DAYS });
        } catch (fetchError) {
            console.error('Failed to fetch historical data:', fetchError);
            showBacktestError(`Failed to fetch historical data: ${fetchError.message}. Check your connection and try again.`);
            return;
        }

        const candles = priceData?.data ?? [];
        const source = priceData?.metadata?.source || 'unknown source';
        if (candles.length < minRequiredDays) {
            showBacktestError(
                `Not enough history for this window: received ${candles.length} days from ${source}, ` +
                `need at least ${minRequiredDays} (${inSampleDays} in-sample + ${outSampleDays} out-of-sample).`
            );
            return;
        }

        debug(`Fetched ${candles.length} daily candles from ${source}`);

        const bars = strategy.prepareStrategyBars(candles);

        showBacktestLoading('Running walk-forward optimization...');
        // Let the spinner paint before the CPU-bound optimisation starts
        await new Promise(resolve => setTimeout(resolve, 0));

        const wfoResults = await runWalkForwardOptimization(
            {
                inSampleDays,
                outSampleDays,
                stepDays: outSampleDays, // non-overlapping out-of-sample windows
                optimizationMethod: 'grid',
                parameterGrid: {
                    rsiThreshold: [30, 35, 40],
                    bollingerPosition: [20, 25, 30]
                },
                optimizationMetric: 'sharpeRatio',
                backtestConfig: {
                    initialCapital,
                    commission: 0.001,
                    slippage: 0.0005,
                    warmupBars: 0 // indicators were precomputed on the full history
                }
            },
            bars,
            strategy.meanReversionStrategy
        );

        if (wfoResults.summary.successfulWindows === 0) {
            showBacktestError('No walk-forward window completed. Try shorter in-sample/out-of-sample periods.');
            return;
        }

        const oosStart = inSampleDays;
        const oosEnd = Math.min(bars.length - 1, inSampleDays + wfoResults.summary.totalWindows * outSampleDays - 1);
        const first = new Date(bars[0].date).toLocaleDateString();
        const last = new Date(bars[bars.length - 1].date).toLocaleDateString();

        clearBacktestStatus();
        updateWFOResults(wfoResults, {
            buyAndHoldReturn: strategy.buyAndHoldReturn(bars, oosStart, oosEnd),
            note: `${bars.length} daily bars from ${source} (${first} – ${last}). Tests a long-only RSI + Bollinger mean-reversion strategy, not the composite score above; ` +
                `0.1% commission, 0.05% slippage. Past performance does not predict future results.`
        });
        wfoContainer?.classList.remove('hidden');
    } catch (error) {
        console.error('Backtest error:', error);
        showBacktestError(error.message || 'An error occurred during backtesting');
    } finally {
        button.disabled = false;
    }
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
    // Risk tolerance selector
    const selector = $('aggressiveness-selector');
    selector.addEventListener('click', (e) => {
        const button = e.target.closest('button[data-mode]');
        if (!button || button.disabled) return;

        setRiskMode(button.getAttribute('data-mode'));
        try {
            localStorage.setItem(STORAGE_KEYS.RISK_MODE, appState.aggressiveness);
        } catch { /* storage unavailable */ }
        rescore();
    });

    // Refresh button: disabled while fetching, then for a short cooldown
    const refreshButton = $('refresh-button');
    refreshButton.addEventListener('click', async () => {
        const startedAt = Date.now();
        refreshButton.disabled = true;
        refreshButton.textContent = 'Refreshing...';
        refreshButton.classList.add('opacity-50', 'cursor-not-allowed');

        await fetchData();
        autoRefreshManager.markRefreshed();
        refreshButton.textContent = 'Refresh';

        const wait = Math.max(0, REFRESH_COOLDOWN_MS - (Date.now() - startedAt));
        setTimeout(() => {
            refreshButton.disabled = false;
            refreshButton.classList.remove('opacity-50', 'cursor-not-allowed');
        }, wait);
    });

    // Auto-refresh selector
    $('auto-refresh-select').addEventListener('change', (e) => {
        const ms = parseInt(e.target.value, 10);
        if (ms > 0) {
            autoRefreshManager.start(ms);
        } else {
            autoRefreshManager.stop();
        }
    });

    // Alert rule management
    $('add-alert-rule').addEventListener('click', () => {
        const type = $('alert-type').value;
        const direction = $('alert-direction').value;
        const thresholdInput = $('alert-threshold');
        const threshold = parseFloat(thresholdInput.value);
        if (isNaN(threshold)) {
            thresholdInput.setAttribute('aria-invalid', 'true');
            thresholdInput.focus();
            return;
        }
        thresholdInput.removeAttribute('aria-invalid');
        if (alertManager.addRule({ type, direction, threshold })) {
            thresholdInput.value = '';
            alertManager.evaluate(appState);
        }
        updateAlertUI();
    });

    // Export/Import handlers
    $('btn-export-settings').addEventListener('click', () => exportSettings());
    $('btn-import-settings').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        const status = $('data-management-status');
        if (!file) return;
        try {
            const imported = await importSettings(file);
            applySettings(imported.settings);
            initSettingsPanel(rescore);
            alertManager.reload();
            updateAlertUI();
            if (imported.autoRefreshInterval !== null) restoreAutoRefresh();
            if (imported.aiModel) initializeModelSelector();
            rescore();
            status.textContent = 'Settings imported.';
            status.className = 'text-xs mt-2 text-green-400';
        } catch (err) {
            status.textContent = 'Import failed: ' + err.message;
            status.className = 'text-xs mt-2 text-red-400';
        }
        e.target.value = '';
    });
    $('btn-export-history').addEventListener('click', () => exportScoreHistoryCSV(appState.log));

    // Reset zoom buttons
    $('reset-price-zoom').addEventListener('click', () => {
        appState.charts.priceChart?.resetZoom();
    });

    $('reset-indicator-zoom').addEventListener('click', () => {
        appState.charts.indicatorChart?.resetZoom();
    });

    // AI Analysis button
    $('get-ai-analysis').addEventListener('click', async () => {
        const button = $('get-ai-analysis');
        button.disabled = true;
        hideAIError();
        showAILoading();

        try {
            const analysis = await getAIAnalysis(appState);
            hideAILoading();
            displayAIAnalysis(analysis);
        } catch (error) {
            hideAILoading();
            showAIError(error.message);
        } finally {
            button.disabled = Boolean(inFlightFetch);
        }
    });

    // AI model selection
    $('ai-model-selector').addEventListener('change', (e) => {
        saveSelectedModel(e.target.value);
    });

    // Run Backtest button
    $('run-backtest').addEventListener('click', runBacktest);
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
