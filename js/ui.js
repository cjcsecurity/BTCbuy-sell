// Bitcoin Smart HODL Buy Signal - UI Functions

import { formatCurrency, formatNumber, formatLarge, formatThousands } from './utils.js';
import { FEATURES } from './config.js';
import { verdictFor, SIGNAL_RULES } from './scoring.js';

/**
 * Update all UI components
 */
export function updateUI(appState) {
    updateIndicatorCards(appState);
    updateMainGauge(appState);
    updateDataStatus(appState);
    updateScoreLog(appState);

    // Update Phase 1 features if enabled
    if (FEATURES.SHOW_RISK_PARAMS && appState.score.riskParams) {
        updateRiskParameters(appState.score.riskParams);
    }

    if (FEATURES.SHOW_ADVANCED_METRICS && appState.advancedMetrics) {
        updateAdvancedMetrics(appState.advancedMetrics);
    }
}

/**
 * Update indicator cards
 */
function updateIndicatorCards(appState) {
    document.getElementById('btc-price').textContent = formatCurrency(appState.indicators.btcPrice);
    document.getElementById('sma-50').textContent = formatCurrency(appState.indicators.sma50);
    const fngEl = document.getElementById('fear-greed');
    fngEl.textContent = appState.indicators.fearAndGreed != null ? `${appState.indicators.fearAndGreed}` : '--';
    if (appState.indicators.fearAndGreed != null && appState.indicators.fearAndGreedLabel) {
        const cls = document.createElement('span');
        cls.className = 'block text-sm font-medium text-gray-300';
        cls.textContent = appState.indicators.fearAndGreedLabel;
        fngEl.appendChild(cls);
    }
    document.getElementById('rsi').textContent = formatNumber(appState.indicators.rsi);

    // MACD Signal
    const macdEl = document.getElementById('macd-signal');
    if (appState.indicators.macdHistogram !== null) {
        const signal = appState.indicators.macdHistogram > 0 ? 'Bullish' : 'Bearish';
        macdEl.textContent = signal;
        macdEl.className = `text-2xl font-bold mt-2 ${appState.indicators.macdHistogram > 0 ? 'text-green-500' : 'text-red-500'}`;
    } else {
        macdEl.textContent = '--';
        macdEl.className = 'text-2xl font-bold text-white mt-2';
    }

    // Bollinger Position
    const bbEl = document.getElementById('bollinger-position');
    if (appState.indicators.bollingerPosition !== null) {
        const pos = appState.indicators.bollingerPosition;
        let label = 'Mid';
        let colorClass = 'text-yellow-500';
        if (pos < 20) { label = 'Lower'; colorClass = 'text-green-500'; }
        else if (pos > 80) { label = 'Upper'; colorClass = 'text-red-500'; }
        bbEl.textContent = label;
        bbEl.className = `text-2xl font-bold mt-2 ${colorClass}`;
    } else {
        bbEl.textContent = '--';
        bbEl.className = 'text-2xl font-bold text-white mt-2';
    }

    // Mempool Congestion
    const mempoolEl = document.getElementById('mempool-congestion');
    if (appState.indicators.mempoolCongestion !== null) {
        const level = appState.indicators.mempoolCongestion > 70 ? 'Low' :
                     appState.indicators.mempoolCongestion > 40 ? 'Medium' : 'High';
        const colorClass = appState.indicators.mempoolCongestion > 70 ? 'text-green-500' :
                          appState.indicators.mempoolCongestion > 40 ? 'text-yellow-500' : 'text-red-500';
        mempoolEl.textContent = level;
        mempoolEl.className = `text-2xl font-bold mt-2 ${colorClass}`;
    } else {
        mempoolEl.textContent = '--';
        mempoolEl.className = 'text-2xl font-bold text-white mt-2';
    }

    // Network Activity
    document.getElementById('network-activity').textContent = formatThousands(appState.indicators.networkActivity);

    // Volume
    const volume = appState.indicators.volume24h;
    document.getElementById('volume-24h').textContent = Number.isFinite(volume) ? `$${formatLarge(volume)}` : '--';

}

const VERDICT_STYLES = {
    buy:         { text: 'text-green-400', ring: '#22c55e' },
    'lean-buy':  { text: 'text-green-300', ring: '#86efac' },
    hold:        { text: 'text-gray-100',  ring: '#9ca3af' },
    'lean-sell': { text: 'text-red-300',   ring: '#fca5a5' },
    sell:        { text: 'text-red-400',   ring: '#f87171' },
    none:        { text: 'text-gray-300',  ring: '#4b5563' }
};

const SUB_SCORES = [
    ['momentum', 'Momentum'],
    ['trend', 'Trend'],
    ['sentiment', 'Sentiment'],
    ['onchain', 'On-Chain']
];

const SOURCE_NAMES = {
    coingecko: 'CoinGecko',
    feargreed: 'Fear & Greed',
    mempool: 'Mempool',
    coinpaprika: 'CoinPaprika',
    blockchain: 'Blockchain'
};

/**
 * Update main gauge: score, verdict on the symmetric Sell-Hold-Buy scale,
 * confirmation state, sub-scores and what is driving them.
 */
function updateMainGauge(appState) {
    const finalScoreEl = document.getElementById('final-score');
    const gaugeLabelEl = document.getElementById('gauge-label');
    const statusEl = document.getElementById('signal-status');
    const gauge = document.getElementById('gauge-container');
    const hasScore = appState.lastUpdated != null && !appState.error && !appState.loading;

    const scaleEl = document.getElementById('score-scale');
    if (scaleEl && !scaleEl.textContent) {
        scaleEl.textContent = `Sell at ${SIGNAL_RULES.SELL_THRESHOLD} or below \u00b7 Hold \u00b7 Buy at ${SIGNAL_RULES.BUY_THRESHOLD}+`;
    }

    // Sub-scores, each out of 25 (a legitimate 0 used to render as "--")
    const available = [];
    for (const [key, name] of SUB_SCORES) {
        const v = appState.score[key];
        const ok = hasScore && Number.isFinite(v);
        document.getElementById(`${key}-score`).textContent = ok ? `${Math.round(v)} / 25` : '--';
        if (ok) available.push({ name, v });
    }
    document.getElementById('confidence-level').textContent =
        (hasScore && Number.isFinite(appState.score.confidence)) ? `${appState.score.confidence}%` : '--';

    const driversEl = document.getElementById('score-drivers');
    if (driversEl) {
        if (available.length >= 2) {
            const sorted = [...available].sort((a, b) => b.v - a.v);
            const top = sorted[0];
            const low = sorted[sorted.length - 1];
            driversEl.textContent = `Strongest: ${top.name} (${Math.round(top.v)}/25) \u00b7 Weakest: ${low.name} (${Math.round(low.v)}/25)`;
        } else {
            driversEl.textContent = '';
        }
    }

    updateScoreMeta(appState);

    finalScoreEl.classList.toggle('animate-pulse', Boolean(appState.loading));

    if (appState.loading) {
        finalScoreEl.textContent = '--';
        gaugeLabelEl.textContent = 'Fetching data\u2026';
        gaugeLabelEl.className = 'mt-4 text-2xl font-semibold text-gray-300';
        if (statusEl) statusEl.textContent = '';
        return;
    }

    if (appState.error) {
        finalScoreEl.textContent = '--';
        gaugeLabelEl.textContent = 'No signal';
        gaugeLabelEl.className = 'mt-4 text-2xl font-semibold text-gray-300';
        if (statusEl) statusEl.textContent = `${appState.error}. Try Refresh in a minute.`;
        if (gauge) gauge.setAttribute('aria-label', `No signal: ${appState.error}`);
        updateGaugeVisual(0, VERDICT_STYLES.none.ring);
        return;
    }

    const score = appState.score.final;
    const verdict = verdictFor(score);
    const style = VERDICT_STYLES[verdict.tone];

    finalScoreEl.textContent = score;
    gaugeLabelEl.textContent = verdict.label;
    gaugeLabelEl.className = `mt-4 text-2xl font-semibold ${style.text}`;
    if (statusEl) statusEl.textContent = describeSignalState(appState.score);
    if (gauge) gauge.setAttribute('aria-label', `Signal score ${score} out of 100: ${verdict.label}`);

    updateGaugeVisual(score, style.ring);
}

/**
 * One line on whether a Buy/Sell reading is confirmed. A signal needs
 * several consecutive fresh readings (see SIGNAL_RULES) before it counts.
 */
function describeSignalState(score) {
    const need = SIGNAL_RULES.REQUIRED_CONFIRMATIONS;
    if (score.pendingSignal) {
        return `${capitalize(score.pendingSignal)} signal confirming: ${score.pendingCount} of ${need} readings`;
    }
    if (score.signal === 'buy' || score.signal === 'sell') {
        return `Confirmed ${score.signal} signal`;
    }
    return `No confirmed buy or sell signal (needs ${need} readings in a row)`;
}

function capitalize(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * "Balanced mode · Updated 14:05", plus which sources failed (amber).
 */
function updateScoreMeta(appState) {
    const el = document.getElementById('last-updated');
    if (!el) return;
    el.replaceChildren();
    const parts = [`${appState.aggressiveness} mode`];
    if (appState.lastUpdated) {
        parts.push(`Updated ${new Date(appState.lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    }
    el.append(parts.join(' \u00b7 '));

    if (appState.lastUpdated && !appState.loading) {
        const failed = Object.entries(appState.dataStatus)
            .filter(([, ok]) => !ok)
            .map(([key]) => SOURCE_NAMES[key] || key);
        if (failed.length) {
            const warn = document.createElement('span');
            warn.className = 'block text-amber-300';
            warn.textContent = `Unavailable: ${failed.join(', ')}`;
            el.appendChild(warn);
        }
    }
}

/**
 * Update gauge visual
 */
function updateGaugeVisual(score, color) {
    const ring = document.getElementById('score-ring');
    if (!ring) return;
    const circumference = 2 * Math.PI * 54;
    const offset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;
    ring.style.strokeDashoffset = offset;
    ring.setAttribute('stroke', color);
}

/**
 * Update data source status
 * SECURITY FIX (MEDIUM): replaced innerHTML template interpolation with DOM construction
 * to prevent XSS from attacker-controlled name values.
 */
function updateDataStatus(appState) {
    const statusContainer = document.getElementById('data-status');
    const statuses = [
        { name: 'CoinGecko', key: 'coingecko' },
        { name: 'Fear & Greed', key: 'feargreed' },
        { name: 'Mempool', key: 'mempool' },
        { name: 'CoinPaprika', key: 'coinpaprika' },
        { name: 'Blockchain', key: 'blockchain' }
    ];

    statusContainer.textContent = '';
    statuses.forEach(({ name, key }) => {
        const status = appState.dataStatus[key];
        const span = document.createElement('span');
        // Darker fills: light text on green-600 / red-600 failed contrast (2.7:1).
        span.className = (status ? 'bg-green-800' : 'bg-red-800') + ' text-white px-2 py-1 rounded';
        span.textContent = (status ? '\u2713' : '\u2717') + ' ' + name;
        span.title = `${name}: ${status ? 'data received' : 'unavailable, its tiles show --'}`;
        statusContainer.appendChild(span);
    });
}

/**
 * Update score log
 * SECURITY FIX (HIGH): replaced innerHTML template-literal (entry.score,
 * entry.aggressiveness, entry.confidence from localStorage) with DOM construction.
 */
function updateScoreLog(appState) {
    const logContainer = document.getElementById('score-log');
    if (appState.log.length === 0) {
        logContainer.textContent = '';
        const p = document.createElement('p');
        p.textContent = 'No calculations yet.';
        logContainer.appendChild(p);
    } else {
        logContainer.textContent = '';
        appState.log.forEach(entry => {
            const date = new Date(entry.timestamp);
            const formattedDate = `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

            const row = document.createElement('div');
            row.className = 'flex justify-between items-center gap-3 bg-gray-700 text-gray-200 p-2 rounded-md text-sm';

            const leftSpan = document.createElement('span');
            leftSpan.appendChild(document.createTextNode('Score: '));

            const scoreBold = document.createElement('span');
            scoreBold.className = 'font-bold text-white';
            scoreBold.textContent = entry.score;
            leftSpan.appendChild(scoreBold);

            const verdict = verdictFor(entry.score);
            leftSpan.appendChild(document.createTextNode(` ${verdict.label}`));
            if (Number.isFinite(entry.price)) {
                leftSpan.appendChild(document.createTextNode(` at ${formatCurrency(entry.price)}`));
            }

            const aggrText = entry.confidence
                ? ` (${entry.aggressiveness} \u2022 ${entry.confidence}% confidence)`
                : ` (${entry.aggressiveness})`;
            leftSpan.appendChild(document.createTextNode(aggrText));

            const rightSpan = document.createElement('span');
            rightSpan.textContent = formattedDate;

            row.appendChild(leftSpan);
            row.appendChild(rightSpan);
            logContainer.appendChild(row);
        });
    }
}

/**
 * Update risk description
 */
export function updateRiskDescription(description) {
    document.getElementById('risk-description').textContent = description;
}

/**
 * Update risk parameters display
 *
 * @param {Object} riskParams - Dynamic risk parameters
 */
export function updateRiskParameters(riskParams) {
    const container = document.getElementById('risk-params');
    if (!container) return;

    const atrEl = document.getElementById('atr-value');
    const stopLossEl = document.getElementById('stop-loss');
    const takeProfitEl = document.getElementById('take-profit');
    const volRegimeEl = document.getElementById('vol-regime');
    const positionSizeEl = document.getElementById('position-size');

    // Missing values reset to "--" instead of leaving the previous fetch's
    // numbers on screen.
    if (atrEl) {
        atrEl.textContent = Number.isFinite(riskParams.atr)
            ? `${formatCurrency(riskParams.atr)} (${riskParams.atrPercent?.toFixed(2)}%)`
            : '--';
    }

    if (stopLossEl) stopLossEl.textContent = formatCurrency(riskParams.stopLoss);
    if (takeProfitEl) takeProfitEl.textContent = formatCurrency(riskParams.takeProfit);

    if (volRegimeEl) {
        const regime = riskParams.volatilityRegime || 'UNKNOWN';
        volRegimeEl.textContent = regime.replace(/_/g, ' ');
        volRegimeEl.className = `text-lg font-bold mt-1 ${getVolatilityColor(regime)}`;
    }

    if (positionSizeEl) {
        positionSizeEl.textContent = Number.isFinite(riskParams.positionSizeMultiplier) && riskParams.atr
            ? `${(riskParams.positionSizeMultiplier * 100).toFixed(0)}%`
            : '--';
    }

    const rrEl = document.getElementById('risk-reward');
    if (rrEl) {
        const rr = riskParams.riskReward;
        // Color by the value shown: 1.4999 used to print "1.50:1" in red.
        const shown = Number.isFinite(rr) ? Math.round(rr * 100) / 100 : NaN;
        rrEl.textContent = Number.isFinite(shown) ? `${shown.toFixed(2)}:1` : '--';
        rrEl.className = `text-lg font-bold ${!Number.isFinite(shown) ? 'text-white' : shown >= 2 ? 'text-green-300' : shown >= 1.5 ? 'text-yellow-300' : 'text-red-300'}`;
    }
}

/**
 * Get color class for volatility regime
 *
 * @param {string} regime - Volatility regime
 * @returns {string} Tailwind color class
 */
function getVolatilityColor(regime) {
    switch (regime) {
        // 300 shades: the 500s fell to ~2.7:1 on the gray-700 tiles.
        case 'LOW_VOLATILITY':
            return 'text-blue-300';
        case 'NORMAL_VOLATILITY':
            return 'text-green-300';
        case 'HIGH_VOLATILITY':
            return 'text-yellow-300';
        case 'EXTREME_VOLATILITY':
            return 'text-red-300';
        default:
            return 'text-gray-300';
    }
}

/**
 * Update advanced metrics display
 *
 * @param {Object} metrics - Advanced performance metrics
 */
export function updateAdvancedMetrics(metrics) {
    const container = document.getElementById('advanced-metrics');
    if (!container) return;

    const sharpeEl = document.getElementById('sharpe-ratio');
    const calmarEl = document.getElementById('calmar-ratio');
    const sortinoEl = document.getElementById('sortino-ratio');
    const maxDDEl = document.getElementById('max-drawdown');

    if (sharpeEl && metrics.sharpeRatio !== undefined) {
        sharpeEl.textContent = metrics.sharpeRatio.toFixed(2);
    }

    if (calmarEl && metrics.calmarRatio !== undefined) {
        calmarEl.textContent = metrics.calmarRatio.toFixed(2);
    }

    if (sortinoEl && metrics.sortinoRatio !== undefined) {
        sortinoEl.textContent = metrics.sortinoRatio.toFixed(2);
    }

    if (maxDDEl && metrics.maxDrawdown !== undefined) {
        maxDDEl.textContent = `${(metrics.maxDrawdown * 100).toFixed(2)}%`;
    }
}

/**
 * Update backtest results display
 *
 * @param {Object} results - Backtest results
 */
export function updateBacktestResults(results) {
    const container = document.getElementById('backtest-results');
    if (!container) return;

    container.innerHTML = `
        <div class="bg-gray-800 rounded-lg p-4 mb-4">
            <h3 class="text-xl font-bold mb-3">Backtest Results</h3>

            <div class="grid grid-cols-2 gap-4">
                <div>
                    <p class="text-gray-400">Total Return</p>
                    <p class="text-2xl font-bold ${results.metrics.totalReturn >= 0 ? 'text-green-500' : 'text-red-500'}">
                        ${(results.metrics.totalReturn * 100).toFixed(2)}%
                    </p>
                </div>

                <div>
                    <p class="text-gray-400">Sharpe Ratio</p>
                    <p class="text-2xl font-bold">${results.metrics.sharpeRatio.toFixed(2)}</p>
                </div>

                <div>
                    <p class="text-gray-400">Max Drawdown</p>
                    <p class="text-2xl font-bold text-red-500">
                        ${(results.metrics.maxDrawdown * 100).toFixed(2)}%
                    </p>
                </div>

                <div>
                    <p class="text-gray-400">Win Rate</p>
                    <p class="text-2xl font-bold">${results.metrics.winRate.toFixed(1)}%</p>
                </div>

                <div>
                    <p class="text-gray-400">Total Trades</p>
                    <p class="text-2xl font-bold">${results.trades.length}</p>
                </div>

                <div>
                    <p class="text-gray-400">Profit Factor</p>
                    <p class="text-2xl font-bold">${results.metrics.profitFactor.toFixed(2)}</p>
                </div>
            </div>
        </div>
    `;
}

/**
 * Update WFO results display
 *
 * @param {Object} wfoResults - Walk-forward optimization results
 */
export function updateWFOResults(wfoResults, extras = {}) {
    const container = document.getElementById('wfo-results');
    if (!container) return;

    const summary = wfoResults.summary || {};
    const total = summary.totalWindows || 0;
    const pct = v => Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '--';
    const num = v => Number.isFinite(v) ? v.toFixed(2) : '--';
    const signColor = v => !Number.isFinite(v) ? '' : v >= 0 ? 'text-green-500' : 'text-red-500';

    const robustPercent = total > 0 ? (summary.robustCount / total) * 100 : null;
    const degradation = summary.avgDegradation;
    const oosReturn = wfoResults.combinedMetrics?.totalReturn;
    const holdReturn = extras.buyAndHoldReturn;

    const stats = [
        { label: 'Windows (OK / total)', value: `${summary.successfulWindows ?? 0} / ${total}` },
        {
            label: 'Robust Windows',
            value: robustPercent === null ? '--' : `${summary.robustCount} (${robustPercent.toFixed(0)}%)`,
            color: robustPercent === null ? '' : robustPercent >= 70 ? 'text-green-500' : 'text-yellow-500'
        },
        { label: 'Avg IS Sharpe', value: num(summary.avgInSampleScore) },
        { label: 'Avg OOS Sharpe', value: num(summary.avgOutSampleScore) },
        {
            label: 'Avg Degradation',
            value: pct(degradation),
            color: Number.isFinite(degradation) ? (degradation <= 0.3 ? 'text-green-500' : 'text-red-500') : ''
        },
        { label: 'OOS Trades', value: String(wfoResults.combinedMetrics?.totalTrades ?? 0) },
        { label: 'OOS Strategy Return', value: pct(oosReturn), color: signColor(oosReturn) },
        { label: 'Buy & Hold (same span)', value: pct(holdReturn), color: signColor(holdReturn) }
    ];

    const card = document.createElement('div');
    card.className = 'bg-gray-800 rounded-lg p-4 mb-4';

    const title = document.createElement('h3');
    title.className = 'text-xl font-bold mb-1';
    title.textContent = 'Walk-Forward Optimization';
    card.appendChild(title);

    // Lead with the answer in words: a red "-11%" alone read as failure even
    // when it beat holding by 30 points.
    if (Number.isFinite(oosReturn) && Number.isFinite(holdReturn)) {
        const gap = (oosReturn - holdReturn) * 100;
        const verdict = document.createElement('p');
        verdict.className = 'text-base text-gray-100 mb-1';
        verdict.textContent = `Out of sample, the test strategy returned ${pct(oosReturn)} while buying and holding returned ${pct(holdReturn)}: ` +
            (Math.abs(gap) < 0.05 ? 'about the same.' : `${Math.abs(gap).toFixed(1)} points ${gap > 0 ? 'better' : 'worse'} than holding.`);
        card.appendChild(verdict);
    }

    if (extras.note) {
        const note = document.createElement('p');
        note.className = 'text-xs text-gray-400 mb-3 max-w-prose';
        note.textContent = extras.note;
        card.appendChild(note);
    }

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4';
    for (const { label, value, color } of stats) {
        const cell = document.createElement('div');
        const l = document.createElement('p');
        l.className = 'text-gray-400 text-sm';
        l.textContent = label;
        const v = document.createElement('p');
        v.className = `text-2xl font-bold ${color || ''}`;
        v.textContent = value;
        cell.appendChild(l);
        cell.appendChild(v);
        grid.appendChild(cell);
    }
    card.appendChild(grid);

    const paramsLabel = document.createElement('p');
    paramsLabel.className = 'text-sm text-gray-400';
    paramsLabel.textContent = 'Most consistent parameters (robust windows only):';
    const pre = document.createElement('pre');
    pre.className = 'text-xs bg-gray-900 p-2 rounded mt-2 overflow-auto';
    const params = wfoResults.mostConsistentParameters || {};
    pre.textContent = Object.keys(params).length ? JSON.stringify(params, null, 2) : 'No window passed the robustness check.';
    card.appendChild(paramsLabel);
    card.appendChild(pre);

    container.replaceChildren(card);
}

/**
 * Clear the backtest status area (spinner / error) once results are shown.
 */
export function clearBacktestStatus() {
    const container = document.getElementById('backtest-results');
    if (container) container.replaceChildren();
}

/**
 * Show loading state for backtest
 * SECURITY FIX (HIGH): replaced innerHTML template-literal (interpolated message param)
 * with DOM construction using textContent.
 *
 * @param {string} message - Optional custom loading message
 */
export function showBacktestLoading(message = 'Running backtest...') {
    const container = document.getElementById('backtest-results');
    if (!container) return;

    container.textContent = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'bg-gray-800 rounded-lg p-8 text-center';

    const spinner = document.createElement('div');
    spinner.className = 'animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4';

    const p = document.createElement('p');
    p.className = 'text-gray-400';
    p.textContent = message;

    wrapper.appendChild(spinner);
    wrapper.appendChild(p);
    container.appendChild(wrapper);
}

/**
 * Show error in backtest display
 * SECURITY FIX (HIGH): replaced innerHTML template-literal (error.message is
 * attacker-influenceable via upstream API response) with textContent.
 *
 * @param {string} error - Error message
 */
export function showBacktestError(error) {
    const container = document.getElementById('backtest-results');
    if (!container) return;

    container.textContent = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'bg-red-900 bg-opacity-20 border border-red-500 rounded-lg p-4';

    const title = document.createElement('p');
    title.className = 'text-red-500 font-bold';
    title.textContent = 'Backtest Error';

    const msg = document.createElement('p');
    msg.className = 'text-red-400 text-sm mt-2';
    msg.textContent = typeof error === 'string' ? error : (error && error.message ? error.message : String(error));

    wrapper.appendChild(title);
    wrapper.appendChild(msg);
    container.appendChild(wrapper);
}
