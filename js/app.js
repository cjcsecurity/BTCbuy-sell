// Bitcoin Smart HODL Buy Signal - Main Application

import { RISK_DESCRIPTIONS, STORAGE_KEYS } from './config.js';
import { debug } from './utils.js';
import { fetchAllData } from './api.js';
import { computeScore } from './scoring.js';
import { updateCharts } from './charts.js';
import { updateUI, updateRiskDescription, updateWFOResults, showBacktestLoading, showBacktestError } from './ui.js';
import { getApiKey, saveApiKey, getSelectedModel, saveSelectedModel, fetchAvailableModels, getAIAnalysis, displayAIAnalysis, showAILoading, hideAILoading, showAIError, hideAIError } from './ai.js';
import { initSettingsPanel, loadSettings, applySettings } from './settings.js';
import { runWalkForwardOptimization } from './backtest/wfo.js';
import multiTimeframeAPI from './data/price/multiTimeframeAPI.js';
import autoRefreshManager from './autoRefresh.js';
import alertManager from './alerts.js';
import { updateSparkline } from './sparkline.js';
import { exportSettings, importSettings, exportScoreHistoryCSV } from './exportImport.js';
import { loadSentiment, getRedditSentimentScore } from './sentiment.js';

// Application State
const appState = {
    loading: true,
    error: null,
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

/**
 * Initialize application
 */
function init() {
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

    // Load saved log
    const savedLog = localStorage.getItem(STORAGE_KEYS.LOG);
    if (savedLog) {
        appState.log = JSON.parse(savedLog);
    }

    // Initialize AI model selector
    initializeModelSelector();

    // Check if API key exists and show saved status
    const apiKey = getApiKey();
    if (apiKey) {
        const apiKeyInput = document.getElementById('openrouter-api-key');
        const saveButton = document.getElementById('save-api-key');
        const savedStatus = document.getElementById('key-saved-status');
        
        apiKeyInput.value = '••••••••••••••••'; // Mask the key
        apiKeyInput.disabled = true;
        saveButton.textContent = 'Change Key';
        saveButton.classList.remove('bg-gray-600', 'hover:bg-gray-500');
        saveButton.classList.add('bg-green-600', 'hover:bg-green-700');
        savedStatus.classList.remove('hidden');
        
        // Add click handler to toggle between Change Key and Save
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
    }

    setupEventListeners();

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
                countdownValue.textContent = paused ? 'paused' : Math.ceil(remainingMs / 1000) + 's';
            }
        }
    );

    // Restore saved auto-refresh interval
    const savedInterval = localStorage.getItem('btc_auto_refresh_interval');
    const refreshSelect = document.getElementById('auto-refresh-select');
    if (savedInterval && refreshSelect) {
        refreshSelect.value = savedInterval;
        const ms = parseInt(savedInterval, 10);
        if (ms > 0) autoRefreshManager.start(ms);
    }

    // Initialize alerts
    alertManager.init();

    fetchData();
}

/**
 * Initialize AI model selector
 */
async function initializeModelSelector() {
    const selector = document.getElementById('ai-model-selector');
    const selectedModel = getSelectedModel();
    
    // Show loading state
    selector.innerHTML = '<option>Loading models...</option>';
    selector.disabled = true;
    
    try {
        // Fetch models from OpenRouter API
        const models = await fetchAvailableModels();
        
        // Clear loading state
        selector.innerHTML = '';
        selector.disabled = false;
        
        // Group models by provider
        const groupedModels = {};
        models.forEach(model => {
            if (!groupedModels[model.provider]) {
                groupedModels[model.provider] = [];
            }
            groupedModels[model.provider].push(model);
        });
        
        // Populate selector with optgroups
        Object.keys(groupedModels).sort().forEach(provider => {
            const optgroup = document.createElement('optgroup');
            optgroup.label = provider;
            
            groupedModels[provider].forEach(model => {
                const option = document.createElement('option');
                option.value = model.id;
                
                // Build display name with optional indicators
                let displayName = model.name;
                if (model.recommended) displayName += ' ⭐';
                
                option.textContent = displayName;
                
                if (model.id === selectedModel) {
                    option.selected = true;
                }
                optgroup.appendChild(option);
            });
            
            selector.appendChild(optgroup);
        });
        
        // Save selection on change
        selector.addEventListener('change', (e) => {
            saveSelectedModel(e.target.value);
        });
        
    } catch (error) {
        console.error('Error initializing model selector:', error);
        selector.innerHTML = '<option>Error loading models</option>';
        selector.disabled = true;
    }
}

/**
 * Update the alert rules and history UI sections
 */
function updateAlertUI() {
    const rulesList = document.getElementById('alert-rules-list');
    const historyList = document.getElementById('alert-history-list');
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
                (r.triggered ? 'text-yellow-400' : (r.enabled ? 'text-green-400' : 'text-gray-600'));

            const label = document.createElement('span');
            const symbol = r.direction === 'above' ? '>' : '<';
            const statusText = r.triggered ? 'triggered' : (r.enabled ? 'active' : 'disabled');
            label.textContent = `${r.type} ${symbol} ${r.threshold} (${statusText})`;

            const actions = document.createElement('span');
            actions.className = 'space-x-2';

            const toggleBtn = document.createElement('button');
            toggleBtn.className = 'text-xs underline';
            toggleBtn.textContent = r.enabled ? 'Disable' : 'Enable';
            toggleBtn.addEventListener('click', () => { alertManager.toggleRule(r.id); updateAlertUI(); });

            const removeBtn = document.createElement('button');
            removeBtn.className = 'text-xs underline text-red-400';
            removeBtn.textContent = 'Remove';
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

/**
 * Fetch all data and update UI
 */
async function fetchData() {
    const backtestBtn = document.getElementById('run-backtest');
    const aiBtn = document.getElementById('get-ai-analysis');
    if (backtestBtn) backtestBtn.disabled = true;
    if (aiBtn) aiBtn.disabled = true;

    await fetchAllData(appState);

    // Load Reddit sentiment (cached for 10 min by sentiment.js). Failure is
    // non-fatal: if sentiment.json is absent the scorer falls back to its
    // pre-existing F&G + volume signal.
    try {
        await loadSentiment();
        const redditNet = getRedditSentimentScore();
        appState.indicators.redditSentimentNet = (typeof redditNet === 'number') ? redditNet : null;
        if (typeof redditNet === 'number') {
            console.log(`[sentiment] reddit netScore=${redditNet} (loaded from js/data/sentiment.json)`);
        }
    } catch (e) {
        appState.indicators.redditSentimentNet = null;
    }

    computeScore(appState);

    localStorage.setItem(STORAGE_KEYS.LOG, JSON.stringify(appState.log));

    // Evaluate alert rules against new data
    alertManager.evaluate(appState);
    updateAlertUI();

    updateUI(appState);
    updateCharts(appState);
    updateSparkline(appState.log);

    if (backtestBtn) backtestBtn.disabled = false;
    if (aiBtn) aiBtn.disabled = false;
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
    // Risk tolerance selector
    const selector = document.getElementById('aggressiveness-selector');
    selector.addEventListener('click', (e) => {
        if (e.target.tagName === 'BUTTON' && !e.target.disabled) {
            const mode = e.target.getAttribute('data-mode');
            appState.aggressiveness = mode;

            selector.querySelectorAll('button').forEach(btn => {
                btn.classList.remove('bg-blue-600');
                btn.classList.add('bg-gray-700');
            });
            e.target.classList.add('bg-blue-600');
            e.target.classList.remove('bg-gray-700');
            
            updateRiskDescription(RISK_DESCRIPTIONS[mode]);
            
            computeScore(appState);
            updateUI(appState);
        }
    });

    // Refresh button
    const refreshButton = document.getElementById('refresh-button');
    refreshButton.addEventListener('click', () => {
        fetchData();
        refreshButton.disabled = true;
        refreshButton.textContent = 'Refreshing...';
        refreshButton.classList.add('opacity-50', 'cursor-not-allowed');

        setTimeout(() => {
            refreshButton.disabled = false;
            refreshButton.textContent = 'Refresh';
            refreshButton.classList.remove('opacity-50', 'cursor-not-allowed');
        }, 60000);
    });

    // Auto-refresh selector
    document.getElementById('auto-refresh-select').addEventListener('change', (e) => {
        const ms = parseInt(e.target.value, 10);
        if (ms > 0) {
            autoRefreshManager.start(ms);
        } else {
            autoRefreshManager.stop();
        }
    });

    // Alert rule management
    document.getElementById('add-alert-rule').addEventListener('click', () => {
        const type = document.getElementById('alert-type').value;
        const direction = document.getElementById('alert-direction').value;
        const threshold = parseFloat(document.getElementById('alert-threshold').value);
        if (isNaN(threshold)) { alert('Enter a valid threshold number'); return; }
        alertManager.addRule({ type, direction, threshold });
        updateAlertUI();
    });

    // Expose toggle/remove for alert rules
    window._alertToggle = (id) => { alertManager.toggleRule(id); updateAlertUI(); };
    window._alertRemove = (id) => { alertManager.removeRule(id); updateAlertUI(); };

    // Export/Import handlers
    document.getElementById('btn-export-settings').addEventListener('click', () => exportSettings());
    document.getElementById('btn-import-settings').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            await importSettings(file);
            const userSettings = loadSettings();
            applySettings(userSettings);
            computeScore(appState);
            updateUI(appState);
            initSettingsPanel(() => { computeScore(appState); updateUI(appState); });
            alert('Settings imported successfully!');
        } catch (err) {
            alert('Import failed: ' + err.message);
        }
        e.target.value = '';
    });
    document.getElementById('btn-export-history').addEventListener('click', () => exportScoreHistoryCSV(appState.log));

    // Reset zoom buttons
    document.getElementById('reset-price-zoom').addEventListener('click', () => {
        if (appState.charts.priceChart) {
            appState.charts.priceChart.resetZoom();
        }
    });

    document.getElementById('reset-indicator-zoom').addEventListener('click', () => {
        if (appState.charts.indicatorChart) {
            appState.charts.indicatorChart.resetZoom();
        }
    });

    // AI Analysis button
    document.getElementById('get-ai-analysis').addEventListener('click', async () => {
        hideAIError();
        showAILoading();
        
        try {
            const analysis = await getAIAnalysis(appState);
            hideAILoading();
            displayAIAnalysis(analysis);
        } catch (error) {
            hideAILoading();
            showAIError(error.message);
        }
    });

    // Run Backtest button
    document.getElementById('run-backtest').addEventListener('click', async () => {
        try {
            // Get configuration from input fields
            const inSampleDays = parseInt(document.getElementById('in-sample-days').value) || 180;
            const outSampleDays = parseInt(document.getElementById('out-sample-days').value) || 60;
            const initialCapital = parseFloat(document.getElementById('initial-capital').value) || 10000;

            // Calculate minimum required days
            const minRequiredDays = inSampleDays + outSampleDays;

            // Show loading state for data fetching
            showBacktestLoading('Fetching historical data from Binance...');

            let historicalData;
            
            try {
                // Fetch 365+ days of historical data from Binance via multiTimeframeAPI
                // This will automatically fallback to Coinbase if Binance fails
                const priceData = await multiTimeframeAPI.fetchTimeframe('BTC', '1d');
                
                // Validate we received data
                if (!priceData || !priceData.data || priceData.data.length === 0) {
                    throw new Error('No data received from price APIs');
                }

                // Check if we have sufficient data
                const dataCount = priceData.data.length;
                if (dataCount < minRequiredDays) {
                    showBacktestError(
                        `Insufficient historical data for backtest. ` +
                        `Received ${dataCount} days, but need at least ${minRequiredDays} days ` +
                        `(${inSampleDays} in-sample + ${outSampleDays} out-sample).`
                    );
                    return;
                }

                // Convert data format from objects to arrays
                // MultiTimeframeAPI returns: { timestamp, open, high, low, close, volume }
                // Backtester expects: [timestamp, open, high, low, close, volume]
                historicalData = priceData.data.map(candle => [
                    candle.timestamp,
                    candle.open,
                    candle.high,
                    candle.low,
                    candle.close,
                    candle.volume || 0
                ]);

                debug(`Successfully fetched ${historicalData.length} days of historical data from ${priceData.metadata?.source || 'unknown source'}`);

            } catch (fetchError) {
                console.error('Failed to fetch historical data:', fetchError);
                showBacktestError(
                    `Failed to fetch historical data: ${fetchError.message}. ` +
                    `Please check your internet connection and try again.`
                );
                return;
            }

            // Update loading message
            showBacktestLoading('Running walk-forward optimization...');

            // Prepare WFO configuration
            const config = {
                inSampleDays,
                outSampleDays,
                stepDays: 30,
                optimizationMethod: 'grid',
                parameterGrid: {
                    rsiThreshold: [30, 35, 40],
                    macdThreshold: [0],
                    bollingerPosition: [20, 25, 30]
                },
                optimizationMetric: 'sharpeRatio',
                backtestConfig: {
                    initialCapital,
                    commission: 0.001,
                    slippage: 0.0005
                }
            };

            // Simple strategy function based on scoring logic
            const strategyFunction = (data, currentBar, params = {}) => {
                if (!data || currentBar < 1) return null;
                
                const current = data[currentBar];
                const prev = data[currentBar - 1];
                
                // Simple buy signal based on RSI and MACD
                const rsiThreshold = params.rsiThreshold || 35;
                const bollingerThreshold = params.bollingerPosition || 25;
                
                if (current.rsi < rsiThreshold && current.bollingerPosition < bollingerThreshold) {
                    return 'BUY';
                } else if (current.rsi > 70 || current.bollingerPosition > 75) {
                    return 'SELL';
                }
                
                return null;
            };

            // Run walk-forward optimization
            const wfoResults = await runWalkForwardOptimization(
                config,
                historicalData,
                strategyFunction
            );

            // Update UI with results
            updateWFOResults(wfoResults);
            
            // Show WFO results container
            const wfoContainer = document.getElementById('wfo-results');
            if (wfoContainer) {
                wfoContainer.classList.remove('hidden');
            }

        } catch (error) {
            console.error('Backtest error:', error);
            showBacktestError(error.message || 'An error occurred during backtesting');
        }
    });

    // Save API key button (only if no key is saved)
    if (!getApiKey()) {
        document.getElementById('save-api-key').addEventListener('click', () => {
            const apiKey = document.getElementById('openrouter-api-key').value.trim();
            
            if (!apiKey) {
                alert('Please enter an API key');
                return;
            }

            if (!apiKey.startsWith('sk-or-')) {
                alert('Invalid API key format. OpenRouter keys start with "sk-or-"');
                return;
            }

            saveApiKey(apiKey);
            alert('API key saved successfully! Refreshing page...');
            location.reload(); // Reload to show saved state
        });
    }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);