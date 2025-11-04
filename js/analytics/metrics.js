
// Advanced Performance Metrics Module
// Institutional-grade risk-adjusted performance calculations

/**
 * Calculate total return from equity curve
 * 
 * @param {Array} equity - Array of equity values
 * @returns {number} Total return as decimal (e.g., 0.25 = 25%)
 */
export function calculateTotalReturn(equity) {
    if (!equity || equity.length < 2) return 0;
    const initial = equity[0];
    const final = equity[equity.length - 1];
    return (final - initial) / initial;
}

/**
 * Calculate Compound Annual Growth Rate (CAGR)
 * 
 * @param {Array} equity - Array of equity values
 * @param {number} days - Number of days in the period
 * @returns {number} CAGR as decimal
 */
export function calculateCAGR(equity, days) {
    if (!equity || equity.length < 2 || days <= 0) return 0;
    
    const totalReturn = calculateTotalReturn(equity);
    const years = days / 365;
    return Math.pow(1 + totalReturn, 1 / years) - 1;
}

/**
 * Calculate returns array from equity curve
 * 
 * @param {Array} equity - Array of equity values
 * @returns {Array} Array of period returns
 */
export function calculateReturns(equity) {
    if (!equity || equity.length < 2) return [];
    
    const returns = [];
    for (let i = 1; i < equity.length; i++) {
        returns.push((equity[i] - equity[i - 1]) / equity[i - 1]);
    }
    return returns;
}

/**
 * Calculate Sharpe Ratio
 * (Mean Return - Risk Free Rate) / Standard Deviation of Returns
 * 
 * @param {Array} returns - Array of returns
 * @param {number} riskFreeRate - Annual risk-free rate (default: 0.02 = 2%)
 * @param {number} periods - Trading periods per year (default: 365 for daily)
 * @returns {number} Sharpe ratio
 */
export function calculateSharpe(returns, riskFreeRate = 0.02, periods = 365) {
    if (!returns || returns.length === 0) return 0;
    
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const annualizedReturn = avgReturn * periods;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length;
    const volatility = Math.sqrt(variance * periods);
    
    if (volatility === 0) return 0;
    return (annualizedReturn - riskFreeRate) / volatility;
}

/**
 * Calculate Sortino Ratio
 * Uses only downside deviation instead of total volatility
 * 
 * @param {Array} returns - Array of returns
 * @param {number} riskFreeRate - Annual risk-free rate
 * @param {number} periods - Trading periods per year
 * @returns {number} Sortino ratio
 */
export function calculateSortino(returns, riskFreeRate = 0.02, periods = 365) {
    if (!returns || returns.length === 0) return 0;
    
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const annualizedReturn = avgReturn * periods;
    
    // Calculate downside deviation (only negative returns)
    const downsideReturns = returns.filter(r => r < 0);
    if (downsideReturns.length === 0) return annualizedReturn > riskFreeRate ? 999 : 0;
    
    const downsideVariance = downsideReturns.reduce((sum, r) => sum + r * r, 0) / downsideReturns.length;
    const downsideDeviation = Math.sqrt(downsideVariance * periods);
    
    if (downsideDeviation === 0) return 0;
    return (annualizedReturn - riskFreeRate) / downsideDeviation;
}

/**
 * Calculate Maximum Drawdown and related metrics
 * 
 * @param {Array} equity - Array of equity values
 * @returns {Object} {maxDrawdown, maxDrawdownDuration, currentDrawdown}
 */
export function calculateMaxDrawdown(equity) {
    if (!equity || equity.length === 0) {
        return { maxDrawdown: 0, maxDrawdownDuration: 0, currentDrawdown: 0 };
    }
    
    let maxDrawdown = 0;
    let maxDrawdownDuration = 0;
    let peak = equity[0];
    let peakIndex = 0;
    let inDrawdown = false;
    let drawdownStart = 0;
    
    for (let i = 1; i < equity.length; i++) {
        if (equity[i] > peak) {
            peak = equity[i];
            peakIndex = i;
            
            if (inDrawdown) {
                const duration = i - drawdownStart;
                maxDrawdownDuration = Math.max(maxDrawdownDuration, duration);
                inDrawdown = false;
            }
        } else {
            const drawdown = (peak - equity[i]) / peak;
            
            if (drawdown > maxDrawdown) {
                maxDrawdown = drawdown;
            }
            
            if (!inDrawdown && drawdown > 0) {
                inDrawdown = true;
                drawdownStart = peakIndex;
            }
        }
    }
    
    // Calculate current drawdown
    const currentPeak = Math.max(...equity);
    const currentValue = equity[equity.length - 1];
    const currentDrawdown = (currentPeak - currentValue) / currentPeak;
    
    return {
        maxDrawdown,
        maxDrawdownDuration,
        currentDrawdown
    };
}

/**
 * Calculate Calmar Ratio
 * CAGR / Maximum Drawdown
 * 
 * @param {Array} equity - Array of equity values
 * @param {number} days - Number of days in period
 * @returns {number} Calmar ratio
 */
export function calculateCalmar(equity, days) {
    const cagr = calculateCAGR(equity, days);
    const { maxDrawdown } = calculateMaxDrawdown(equity);
    
    if (maxDrawdown === 0) return cagr > 0 ? 999 : 0;
    return cagr / maxDrawdown;
}

/**
 * Calculate Cornish-Fisher Value at Risk (CF-VaR)
 * Adjusts for skewness and kurtosis in return distribution
 * 
 * @param {Array} returns - Array of returns
 * @param {number} alpha - Confidence level (default: 0.05 for 95% VaR)
 * @returns {number} CF-VaR value
 */
export function calculateCFVaR(returns, alpha = 0.05) {
    if (!returns || returns.length < 30) return 0; // Need sufficient data
    
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    const std = Math.sqrt(variance);
    
    // Calculate skewness and kurtosis
    const skewness = returns.reduce((sum, r) => sum + Math.pow((r - mean) / std, 3), 0) / returns.length;
    const kurtosis = returns.reduce((sum, r) => sum + Math.pow((r - mean) / std, 4), 0) / returns.length - 3;
    
    // Z-score for given alpha (using approximation for 5% = -1.645)
    const z = -1.645; // For 95% confidence
    
    // Cornish-Fisher adjustment
    const cfZ = z + (1/6) * (z*z - 1) * skewness + 
                (1/24) * (z*z*z - 3*z) * kurtosis - 
                (1/36) * (2*z*z*z - 5*z) * skewness * skewness;
    
    return mean + cfZ * std;
}

/**
 * Calculate Return-to-CF-VaR Ratio
 * Mean Return / |CF-VaR|
 * 
 * @param {Array} returns - Array of returns
 * @param {number} alpha - Confidence level
 * @returns {number} Return-to-CF-VaR ratio
 */
export function calculateReturnToCFVaR(returns, alpha = 0.05) {
    if (!returns || returns.length === 0) return 0;
    
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const cfVar = calculateCFVaR(returns, alpha);
    
    if (cfVar === 0) return 0;
    return avgReturn / Math.abs(cfVar);
}

/**
 * Calculate D-Ratio
 * Strategy Return-to-VaR / Buy-and-Hold Return-to-VaR
 * Measures strategy performance vs benchmark
 * 
 * @param {Array} strategyReturns - Strategy returns
 * @param {Array} benchmarkReturns - Benchmark (buy-and-hold) returns
 * @returns {number} D-Ratio
 */
export function calculateDRatio(strategyReturns, benchmarkReturns) {
    if (!strategyReturns || !benchmarkReturns || strategyReturns.length === 0 || benchmarkReturns.length === 0) {
        return 0;
    }
    
    const strategyRatio = calculateReturnToCFVaR(strategyReturns);
    const benchmarkRatio = calculateReturnToCFVaR(benchmarkReturns);
    
    if (benchmarkRatio === 0) return 0;
    return strategyRatio / benchmarkRatio;
}

/**
 * Calculate Ulcer Index
 * Measures depth and duration of drawdowns (pain metric)
 * 
 * @param {Array} equity - Array of equity values
 * @returns {number} Ulcer index
 */
export function calculateUlcerIndex(equity) {
    if (!equity || equity.length === 0) return 0;
    
    let runningMax = equity[0];
    let squaredDrawdowns = 0;
    
    for (let i = 0; i < equity.length; i++) {
        runningMax = Math.max(runningMax, equity[i]);
        const drawdown = ((runningMax - equity[i]) / runningMax) * 100;
        squaredDrawdowns += drawdown * drawdown;
    }
    
    return Math.sqrt(squaredDrawdowns / equity.length);
}

/**
 * Calculate trade statistics from trade array
 * 
 * @param {Array} trades - Array of trade objects {entry, exit, pnl, direction}
 * @returns {Object} Trade statistics
 */
export function calculateTradeStats(trades) {
    if (!trades || trades.length === 0) {
        return {
            totalTrades: 0,
            winningTrades: 0,
            losingTrades: 0,
            winRate: 0,
            avgWin: 0,
            avgLoss: 0,
            profitFactor: 0,
            avgRR: 0,
            expectancy: 0
        };
    }
    
    const winningTrades = trades.filter(t => t.pnl > 0);
    const losingTrades = trades.filter(t => t.pnl < 0);
    
    const totalWins = winningTrades.reduce((sum, t) => sum + t.pnl, 0);
    const totalLosses = Math.abs(losingTrades.reduce((sum, t) => sum + t.pnl, 0));
    
    const avgWin = winningTrades.length > 0 ? totalWins / winningTrades.length : 0;
    const avgLoss = losingTrades.length > 0 ? totalLosses / losingTrades.length : 0;
    
    const profitFactor = totalLosses > 0 ? totalWins / totalLosses : (totalWins > 0 ? 999 : 0);
    const winRate = trades.length > 0 ? (winningTrades.length / trades.length) * 100 : 0;
    
    // Average Risk/Reward
    const avgRR = avgLoss > 0 ? avgWin / avgLoss : 0;
    
    // Expectancy (average $ per trade)
    const expectancy = trades.reduce((sum, t) => sum + t.pnl, 0) / trades.length;
    
    return {
        totalTrades: trades.length,
        winningTrades: winningTrades.length,
        losingTrades: losingTrades.length,
        winRate,
        avgWin,
        avgLoss,
        profitFactor,
        avgRR,
        expectancy
    };
}

/**
 * Calculate return distribution statistics
 * 
 * @param {Array} returns - Array of returns
 * @returns {Object} Distribution statistics
 */
export function calculateDistributionStats(returns) {
    if (!returns || returns.length === 0) {
        return { mean: 0, median: 0, std: 0, skewness: 0, kurtosis: 0 };
    }
    
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const sorted = [...returns].sort((a, b) => a - b);
    const median = returns.length % 2 === 0 
        ? (sorted[returns.length / 2 - 1] + sorted[returns.length / 2]) / 2
        : sorted[Math.floor(returns.length / 2)];
    
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    const std = Math.sqrt(variance);
    
    const skewness = std > 0 
        ? returns.reduce((sum, r) => sum + Math.pow((r - mean) / std, 3), 0) / returns.length
        : 0;
    
    const kurtosis = std > 0
        ? returns.reduce((sum, r) => sum + Math.pow((r - mean) / std, 4), 0) / returns.length - 3
        : 0;
    
    return { mean, median, std, skewness, kurtosis };
}

/**
 * Calculate comprehensive performance metrics
 * 
 * @param {Object} backtestResults - Results from backtest {equity, trades, returns, benchmarkReturns, days}
 * @returns {Object} Complete metrics object
 */
export function calculateAllMetrics(backtestResults) {
    const { equity, trades, returns, benchmarkReturns, days } = backtestResults;
    
    // Return metrics
    const totalReturn = calculateTotalReturn(equity);
    const cagr = calculateCAGR(equity, days);
    
    // Risk-adjusted metrics
    const sharpe = calculateSharpe(returns);
    const sortino = calculateSortino(returns);
    const calmar = calculateCalmar(equity, days);
    
    // Advanced risk metrics
    const returnToCFVaR = calculateReturnToCFVaR(returns);
    const dRatio = benchmarkReturns ? calculateDRatio(returns, benchmarkReturns) : 0;
    const ulcerIndex = calculateUlcerIndex(equity);
    
    // Drawdown analysis
    const drawdownMetrics = calculateMaxDrawdown(equity);
    
    // Trade statistics
    const tradeStats = calculateTradeStats(trades);
    
    // Distribution analysis
    const distributionStats = calculateDistributionStats(returns);
    
    return {
        // Returns
        totalReturn,
        cagr,
        
        // Risk-Adjusted Returns
        sharpeRatio: sharpe,
        sortinoRatio: sortino,
        calmarRatio: calmar,
        
        // Advanced Risk Metrics
        returnToCFVaR,
        dRatio,
        ulcerIndex,
        
        // Drawdown
        maxDrawdown: drawdownMetrics.maxDrawdown,
        maxDrawdownDuration: drawdownMetrics.maxDrawdownDuration,
        currentDrawdown: drawdownMetrics.currentDrawdown,
        
        // Trade Stats
        ...tradeStats,
        
        // Distribution
        ...distributionStats,
        
        // Summary scores (0-100)
        overallScore: calculateOverallScore({
            sharpe,
            calmar,
            winRate: tradeStats.winRate,
            maxDrawdown: drawdownMetrics.maxDrawdown
        })
    };
}

/**
 * Calculate overall performance score (0-100)
 * Weighted combination of key metrics
 * 
 * @param {Object} metrics - Key metrics {sharpe, calmar, winRate, maxDrawdown}
 * @returns {number} Score from 0-100
 */
function calculateOverallScore(metrics) {
    const { sharpe, calmar, winRate, maxDrawdown } = metrics;
    
    // Normalize metrics to 0-100 scale
    const sharpeScore = Math.min(100, Math.max(0, (sharpe + 2) * 25)); // -2 to 2 -> 0 to 100
    const calmarScore = Math.min(100, Math.max(0, calmar * 20)); // 0 to 5 -> 0 to 100
    const winRateScore = winRate; // Already 0-100
    const drawdownScore = Math.min(100, (1 - maxDrawdown) * 100); // Lower DD = higher score
    
    // Weighted average (can adjust weights)
    const weights = { sharpe: 0.3, calmar: 0.3, winRate: 0.2, drawdown: 0.2 };
    
    return (
        sharpeScore * weights.sharpe +
        calmarScore * weights.calmar +
        winRateScore * weights.winRate +
        drawdownScore * weights.drawdown
    );
}