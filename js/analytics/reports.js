// Performance Reporting Module
// Generate formatted reports and visualizations

import { calculateAllMetrics } from './metrics.js';

/**
 * Generate comprehensive performance report
 * 
 * @param {Object} backtestResults - Backtest results
 * @param {Object} options - Report options
 * @returns {Object} Formatted report
 */
export function generatePerformanceReport(backtestResults, options = {}) {
    const {
        includeCharts = true,
        includeTrades = true,
        format = 'object' // 'object', 'html', 'text'
    } = options;

    const metrics = backtestResults.metrics || calculateAllMetrics(backtestResults);

    const report = {
        summary: generateSummary(metrics, backtestResults),
        performance: generatePerformanceSection(metrics),
        risk: generateRiskSection(metrics),
        trades: includeTrades ? generateTradeSection(backtestResults.trades) : null,
        charts: includeCharts ? generateChartData(backtestResults) : null,
        timestamp: new Date().toISOString()
    };

    if (format === 'html') {
        return formatAsHTML(report);
    } else if (format === 'text') {
        return formatAsText(report);
    }

    return report;
}

/**
 * Generate summary section
 * 
 * @param {Object} metrics - Performance metrics
 * @param {Object} results - Backtest results
 * @returns {Object} Summary data
 */
function generateSummary(metrics, results) {
    const finalCapital = results.finalCapital || results.equity[results.equity.length - 1];
    const initialCapital = results.equity[0];

    return {
        period: {
            start: results.metadata?.startDate,
            end: results.metadata?.endDate,
            days: results.metadata?.totalDays
        },
        capital: {
            initial: initialCapital,
            final: finalCapital,
            change: finalCapital - initialCapital,
            changePercent: ((finalCapital - initialCapital) / initialCapital) * 100
        },
        trades: {
            total: metrics.totalTrades,
            winning: metrics.winningTrades,
            losing: metrics.losingTrades,
            winRate: metrics.winRate
        },
        keyMetrics: {
            sharpeRatio: metrics.sharpeRatio,
            calmarRatio: metrics.calmarRatio,
            maxDrawdown: metrics.maxDrawdown,
            profitFactor: metrics.profitFactor
        }
    };
}

/**
 * Generate performance section
 * 
 * @param {Object} metrics - Performance metrics
 * @returns {Object} Performance data
 */
function generatePerformanceSection(metrics) {
    return {
        returns: {
            total: formatPercent(metrics.totalReturn),
            cagr: formatPercent(metrics.cagr),
            best: 'N/A', // Would need daily returns
            worst: 'N/A'
        },
        riskAdjusted: {
            sharpe: formatNumber(metrics.sharpeRatio, 2),
            sortino: formatNumber(metrics.sortinoRatio, 2),
            calmar: formatNumber(metrics.calmarRatio, 2),
            returnToCFVaR: formatNumber(metrics.returnToCFVaR, 2),
            dRatio: formatNumber(metrics.dRatio, 2)
        },
        distribution: {
            mean: formatPercent(metrics.mean),
            median: formatPercent(metrics.median),
            stdDev: formatPercent(metrics.std),
            skewness: formatNumber(metrics.skewness, 2),
            kurtosis: formatNumber(metrics.kurtosis, 2)
        }
    };
}

/**
 * Generate risk section
 * 
 * @param {Object} metrics - Performance metrics
 * @returns {Object} Risk data
 */
function generateRiskSection(metrics) {
    return {
        drawdown: {
            maximum: formatPercent(metrics.maxDrawdown),
            current: formatPercent(metrics.currentDrawdown),
            maxDuration: `${metrics.maxDrawdownDuration} periods`,
            ulcerIndex: formatNumber(metrics.ulcerIndex, 2)
        },
        tradeStats: {
            expectancy: formatNumber(metrics.expectancy, 2),
            avgWin: formatNumber(metrics.avgWin, 2),
            avgLoss: formatNumber(metrics.avgLoss, 2),
            avgRR: formatNumber(metrics.avgRR, 2),
            profitFactor: formatNumber(metrics.profitFactor, 2)
        }
    };
}

/**
 * Generate trade analysis section
 * 
 * @param {Array} trades - Array of trades
 * @returns {Object} Trade analysis
 */
function generateTradeSection(trades) {
    if (!trades || trades.length === 0) {
        return { message: 'No trades to analyze' };
    }

    const winners = trades.filter(t => t.pnl > 0);
    const losers = trades.filter(t => t.pnl < 0);

    return {
        overview: {
            total: trades.length,
            winners: winners.length,
            losers: losers.length,
            breakeven: trades.filter(t => t.pnl === 0).length
        },
        profitability: {
            totalProfit: winners.reduce((sum, t) => sum + t.pnl, 0),
            totalLoss: Math.abs(losers.reduce((sum, t) => sum + t.pnl, 0)),
            largestWin: Math.max(...winners.map(t => t.pnl), 0),
            largestLoss: Math.min(...losers.map(t => t.pnl), 0),
            avgWin: winners.length > 0 ? winners.reduce((sum, t) => sum + t.pnl, 0) / winners.length : 0,
            avgLoss: losers.length > 0 ? Math.abs(losers.reduce((sum, t) => sum + t.pnl, 0) / losers.length) : 0
        },
        holding: {
            avgDuration: trades.reduce((sum, t) => sum + (t.holdingPeriod || 0), 0) / trades.length,
            maxDuration: Math.max(...trades.map(t => t.holdingPeriod || 0)),
            minDuration: Math.min(...trades.map(t => t.holdingPeriod || 0))
        },
        recentTrades: trades.slice(-10).map(t => ({
            date: t.exitDate,
            pnl: formatNumber(t.pnl, 2),
            pnlPercent: formatPercent(t.pnlPercent / 100),
            reason: t.exitReason
        }))
    };
}

/**
 * Generate chart data for visualization
 * 
 * @param {Object} results - Backtest results
 * @returns {Object} Chart data
 */
function generateChartData(results) {
    return {
        equityCurve: {
            labels: results.equity.map((_, i) => i),
            data: results.equity,
            type: 'line'
        },
        drawdown: calculateDrawdownChart(results.equity),
        returns: {
            labels: results.returns?.map((_, i) => i) || [],
            data: results.returns || [],
            type: 'bar'
        },
        monthlyReturns: generateMonthlyReturns(results)
    };
}

/**
 * Calculate drawdown chart data
 * 
 * @param {Array} equity - Equity curve
 * @returns {Object} Drawdown chart data
 */
function calculateDrawdownChart(equity) {
    const drawdowns = [];
    let peak = equity[0];

    for (const value of equity) {
        if (value > peak) peak = value;
        const dd = ((peak - value) / peak) * 100;
        drawdowns.push(-dd); // Negative for visual clarity
    }

    return {
        labels: drawdowns.map((_, i) => i),
        data: drawdowns,
        type: 'area'
    };
}

/**
 * Generate monthly returns breakdown
 * 
 * @param {Object} results - Backtest results
 * @returns {Object} Monthly returns data
 */
function generateMonthlyReturns(results) {
    // Simplified - would need dates for proper implementation
    return {
        labels: ['Month 1', 'Month 2', 'Month 3'], // Placeholder
        data: [5.2, -2.1, 3.8], // Placeholder
        type: 'bar'
    };
}

/**
 * Format report as HTML
 * 
 * @param {Object} report - Report object
 * @returns {string} HTML string
 */
function formatAsHTML(report) {
    return `
<!DOCTYPE html>
<html>
<head>
    <title>Performance Report</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; background: #1a1a1a; color: #fff; }
        .section { margin: 20px 0; padding: 15px; background: #2a2a2a; border-radius: 8px; }
        .metric { display: flex; justify-content: space-between; padding: 5px 0; }
        .metric-label { color: #aaa; }
        .metric-value { font-weight: bold; }
        .positive { color: #10b981; }
        .negative { color: #ef4444; }
        h1, h2 { color: #3b82f6; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 8px; text-align: left; border-bottom: 1px solid #444; }
        th { color: #3b82f6; }
    </style>
</head>
<body>
    <h1>📊 Performance Report</h1>
    <p>Generated: ${report.timestamp}</p>
    
    <div class="section">
        <h2>Summary</h2>
        <div class="metric">
            <span class="metric-label">Period:</span>
            <span class="metric-value">${report.summary.period.start} to ${report.summary.period.end}</span>
        </div>
        <div class="metric">
            <span class="metric-label">Total Return:</span>
            <span class="metric-value ${report.summary.capital.changePercent >= 0 ? 'positive' : 'negative'}">
                ${report.summary.capital.changePercent.toFixed(2)}%
            </span>
        </div>
        <div class="metric">
            <span class="metric-label">Win Rate:</span>
            <span class="metric-value">${report.summary.trades.winRate.toFixed(1)}%</span>
        </div>
        <div class="metric">
            <span class="metric-label">Sharpe Ratio:</span>
            <span class="metric-value">${report.summary.keyMetrics.sharpeRatio.toFixed(2)}</span>
        </div>
    </div>

    <div class="section">
        <h2>Risk-Adjusted Performance</h2>
        ${Object.entries(report.performance.riskAdjusted).map(([key, value]) => `
            <div class="metric">
                <span class="metric-label">${formatLabel(key)}:</span>
                <span class="metric-value">${value}</span>
            </div>
        `).join('')}
    </div>

    <div class="section">
        <h2>Risk Metrics</h2>
        ${Object.entries(report.risk.drawdown).map(([key, value]) => `
            <div class="metric">
                <span class="metric-label">${formatLabel(key)}:</span>
                <span class="metric-value">${value}</span>
            </div>
        `).join('')}
    </div>

    ${report.trades ? `
    <div class="section">
        <h2>Recent Trades</h2>
        <table>
            <thead>
                <tr>
                    <th>Date</th>
                    <th>P&L</th>
                    <th>P&L %</th>
                    <th>Exit Reason</th>
                </tr>
            </thead>
            <tbody>
                ${report.trades.recentTrades.map(t => `
                    <tr>
                        <td>${t.date}</td>
                        <td class="${parseFloat(t.pnl) >= 0 ? 'positive' : 'negative'}">${t.pnl}</td>
                        <td>${t.pnlPercent}</td>
                        <td>${t.reason}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    </div>
    ` : ''}
</body>
</html>
    `;
}

/**
 * Format report as plain text
 * 
 * @param {Object} report - Report object
 * @returns {string} Text string
 */
function formatAsText(report) {
    let text = '=== PERFORMANCE REPORT ===\n\n';
    text += `Generated: ${report.timestamp}\n\n`;
    
    text += '--- SUMMARY ---\n';
    text += `Period: ${report.summary.period.start} to ${report.summary.period.end}\n`;
    text += `Total Return: ${report.summary.capital.changePercent.toFixed(2)}%\n`;
    text += `Win Rate: ${report.summary.trades.winRate.toFixed(1)}%\n`;
    text += `Sharpe Ratio: ${report.summary.keyMetrics.sharpeRatio.toFixed(2)}\n\n`;
    
    text += '--- RISK-ADJUSTED PERFORMANCE ---\n';
    for (const [key, value] of Object.entries(report.performance.riskAdjusted)) {
        text += `${formatLabel(key)}: ${value}\n`;
    }
    
    text += '\n--- RISK METRICS ---\n';
    for (const [key, value] of Object.entries(report.risk.drawdown)) {
        text += `${formatLabel(key)}: ${value}\n`;
    }
    
    return text;
}

/**
 * Utility: Format number
 */
function formatNumber(num, decimals = 2) {
    if (num === null || num === undefined || isNaN(num)) return 'N/A';
    return num.toFixed(decimals);
}

/**
 * Utility: Format percentage
 */
function formatPercent(num) {
    if (num === null || num === undefined || isNaN(num)) return 'N/A';
    return `${(num * 100).toFixed(2)}%`;
}

/**
 * Utility: Format label
 */
function formatLabel(str) {
    return str.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
}

/**
 * Export report to file (browser download)
 * 
 * @param {Object} report - Report object
 * @param {string} filename - Filename
 * @param {string} format - Format ('html', 'json', 'text')
 */
export function exportReport(report, filename, format = 'html') {
    let content, mimeType;
    
    if (format === 'html') {
        content = typeof report === 'string' ? report : formatAsHTML(report);
        mimeType = 'text/html';
    } else if (format === 'json') {
        content = JSON.stringify(report, null, 2);
        mimeType = 'application/json';
    } else {
        content = typeof report === 'string' ? report : formatAsText(report);
        mimeType = 'text/plain';
    }
    
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.${format === 'html' ? 'html' : format === 'json' ? 'json' : 'txt'}`;
    a.click();
    URL.revokeObjectURL(url);
}

/**
 * Generate comparison report for multiple strategies
 * 
 * @param {Array} results - Array of backtest results
 * @returns {Object} Comparison report
 */
export function generateComparisonReport(results) {
    return {
        strategies: results.map((r, i) => ({
            name: r.name || `Strategy ${i + 1}`,
            metrics: {
                totalReturn: r.metrics.totalReturn,
                sharpe: r.metrics.sharpeRatio,
                calmar: r.metrics.calmarRatio,
                maxDrawdown: r.metrics.maxDrawdown,
                winRate: r.metrics.winRate
            }
        })),
        ranking: rankStrategies(results)
    };
}

/**
 * Rank strategies by overall performance
 * 
 * @param {Array} results - Array of backtest results
 * @returns {Array} Ranked strategies
 */
function rankStrategies(results) {
    return results
        .map((r, i) => ({
            index: i,
            name: r.name || `Strategy ${i + 1}`,
            score: r.metrics.overallScore || 0
        }))
        .sort((a, b) => b.score - a.score);
}