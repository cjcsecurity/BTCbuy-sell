// Bitcoin Smart HODL Buy Signal - UI Functions

import { formatCurrency, formatNumber, formatLarge, formatThousands } from './utils.js';
import { FEATURES } from './config.js';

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
    document.getElementById('fear-greed').textContent = appState.indicators.fearAndGreed != null ? `${appState.indicators.fearAndGreed}` : '--';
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
    document.getElementById('volume-24h').textContent = formatLarge(appState.indicators.volume24h);

}

/**
 * Update main gauge
 */
function updateMainGauge(appState) {
    const finalScoreEl = document.getElementById('final-score');
    const gaugeLabelEl = document.getElementById('gauge-label');

    // Update sub-scores
    document.getElementById('momentum-score').textContent =
        appState.score.momentum ? appState.score.momentum.toFixed(1) : '--';
    document.getElementById('trend-score').textContent =
        appState.score.trend ? appState.score.trend.toFixed(1) : '--';
    document.getElementById('sentiment-score').textContent =
        appState.score.sentiment ? appState.score.sentiment.toFixed(1) : '--';
    document.getElementById('onchain-score').textContent =
        appState.score.onchain ? appState.score.onchain.toFixed(1) : '--';
    document.getElementById('confidence-level').textContent =
        appState.score.confidence ? `${appState.score.confidence}%` : '--';

    if (appState.loading) {
        finalScoreEl.textContent = '--';
        finalScoreEl.classList.add('animate-pulse');
        gaugeLabelEl.textContent = 'Fetching data...';
    } else if (appState.error) {
        finalScoreEl.textContent = 'Err';
        finalScoreEl.classList.add('text-red-500');
        gaugeLabelEl.textContent = 'Data Fetch Failed';
    } else {
        const score = appState.score.final;
        finalScoreEl.classList.remove('animate-pulse');
        finalScoreEl.textContent = score;
        finalScoreEl.classList.remove('text-red-500');

        let label = 'Wait';
        if (score >= 70) label = 'Strong Buy';
        else if (score >= 50) label = 'Buy';
        else if (score >= 30) label = 'Neutral';
        gaugeLabelEl.textContent = label;

        updateGaugeVisual(score);
    }
}

/**
 * Update gauge visual
 */
function updateGaugeVisual(score) {
    const ring = document.getElementById('score-ring');
    if (!ring) return;
    const circumference = 2 * Math.PI * 54;
    const offset = circumference - (score / 100) * circumference;
    ring.style.strokeDashoffset = offset;

    let strokeColor = '#ef4444'; // red-500 (Wait)
    if (score >= 70) strokeColor = '#22c55e'; // green-500 (Strong Buy)
    else if (score >= 50) strokeColor = '#10b981'; // green-600 (Buy)
    else if (score >= 30) strokeColor = '#f59e0b'; // yellow-500 (Neutral)

    ring.setAttribute('stroke', strokeColor);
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
        span.className = (status ? 'bg-green-600' : 'bg-red-600') + ' px-2 py-1 rounded';
        span.textContent = (status ? '\u2713' : '\u2717') + ' ' + name;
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
            row.className = 'flex justify-between items-center bg-gray-700 p-2 rounded-md text-sm';

            const leftSpan = document.createElement('span');
            leftSpan.appendChild(document.createTextNode('Score: '));

            const scoreBold = document.createElement('span');
            scoreBold.className = 'font-bold text-white';
            scoreBold.textContent = entry.score;
            leftSpan.appendChild(scoreBold);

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

    if (atrEl && riskParams.atr) {
        atrEl.textContent = `${formatCurrency(riskParams.atr)} (${riskParams.atrPercent?.toFixed(2)}%)`;
    }

    if (stopLossEl && riskParams.stopLoss) {
        stopLossEl.textContent = formatCurrency(riskParams.stopLoss);
    }

    if (takeProfitEl && riskParams.takeProfit) {
        takeProfitEl.textContent = formatCurrency(riskParams.takeProfit);
    }

    if (volRegimeEl && riskParams.volatilityRegime) {
        volRegimeEl.textContent = riskParams.volatilityRegime.replace(/_/g, ' ');
        volRegimeEl.className = `font-bold ${getVolatilityColor(riskParams.volatilityRegime)}`;
    }

    if (positionSizeEl && riskParams.positionSizeMultiplier) {
        positionSizeEl.textContent = `${(riskParams.positionSizeMultiplier * 100).toFixed(0)}%`;
    }

    // Update risk/reward if available
    const rrEl = document.getElementById('risk-reward');
    if (rrEl && riskParams.riskReward) {
        rrEl.textContent = `${riskParams.riskReward.toFixed(2)}:1`;
        rrEl.className = `font-bold ${riskParams.riskReward >= 2 ? 'text-green-500' : riskParams.riskReward >= 1.5 ? 'text-yellow-500' : 'text-red-500'}`;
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
        case 'LOW_VOLATILITY':
            return 'text-blue-500';
        case 'NORMAL_VOLATILITY':
            return 'text-green-500';
        case 'HIGH_VOLATILITY':
            return 'text-yellow-500';
        case 'EXTREME_VOLATILITY':
            return 'text-red-500';
        default:
            return 'text-gray-500';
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
export function updateWFOResults(wfoResults) {
    const container = document.getElementById('wfo-results');
    if (!container) return;

    const avgDegradation = wfoResults.summary.avgDegradation * 100;
    const robustPercent = (wfoResults.summary.robustCount / wfoResults.summary.totalWindows) * 100;

    container.innerHTML = `
        <div class="bg-gray-800 rounded-lg p-4 mb-4">
            <h3 class="text-xl font-bold mb-3">Walk-Forward Optimization</h3>

            <div class="grid grid-cols-2 gap-4 mb-4">
                <div>
                    <p class="text-gray-400">Total Windows</p>
                    <p class="text-2xl font-bold">${wfoResults.summary.totalWindows}</p>
                </div>

                <div>
                    <p class="text-gray-400">Robust Windows</p>
                    <p class="text-2xl font-bold ${robustPercent >= 70 ? 'text-green-500' : 'text-yellow-500'}">
                        ${wfoResults.summary.robustCount} (${robustPercent.toFixed(0)}%)
                    </p>
                </div>

                <div>
                    <p class="text-gray-400">Avg IS Score</p>
                    <p class="text-2xl font-bold">${wfoResults.summary.avgInSampleScore.toFixed(2)}</p>
                </div>

                <div>
                    <p class="text-gray-400">Avg OOS Score</p>
                    <p class="text-2xl font-bold">${wfoResults.summary.avgOutSampleScore.toFixed(2)}</p>
                </div>

                <div class="col-span-2">
                    <p class="text-gray-400">Avg Degradation</p>
                    <p class="text-2xl font-bold ${avgDegradation <= 30 ? 'text-green-500' : 'text-red-500'}">
                        ${avgDegradation.toFixed(1)}%
                    </p>
                </div>
            </div>

            <div class="mt-4">
                <p class="text-sm text-gray-400">Most Consistent Parameters:</p>
                <pre class="text-xs bg-gray-900 p-2 rounded mt-2 overflow-auto">
${JSON.stringify(wfoResults.mostConsistentParameters, null, 2)}
                </pre>
            </div>
        </div>
    `;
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
