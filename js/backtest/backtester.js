// Core Backtesting Engine
// Simulates trading strategy on historical data

import { calculateAllMetrics } from '../analytics/metrics.js';

/**
 * Normalise whatever a strategy returns ('BUY', null, { action: 'BUY', ... })
 * into a signal object. Strategies returning a bare string or null used to
 * crash the engine on `signal.action`.
 */
function normalizeSignal(signal) {
    if (!signal) return { action: null };
    if (typeof signal === 'string') return { action: signal.toUpperCase() };
    return signal;
}

/**
 * Backtest a trading strategy on historical data
 *
 * Strategy contract: `strategyFunction(dataSoFar, currentBar)` where
 * `dataSoFar` is every bar up to and including the current one (no
 * look-ahead) and `currentBar` is the bar object
 * `{ date, open, high, low, close, volume, ...indicators }`. It returns
 * 'BUY' | 'SELL' | 'EXIT' | null, or `{ action, stopLoss?, takeProfit? }`.
 * 'SELL' opens a short when flat; use 'EXIT' to close a long without shorting.
 *
 * @param {Object} config - Backtest configuration
 * @param {Array} historicalData - Bar objects (see prepareBacktestData)
 * @param {Function} strategyFunction - Function that generates signals
 * @returns {Object} Backtest results
 */
export async function runBacktest(config, historicalData, strategyFunction) {
    const {
        initialCapital = 10000,
        commission = 0.001, // 0.1% commission
        slippage = 0.0005, // 0.05% slippage
        riskPerTrade = 0.02, // 2% risk per trade
        stopLossATRMultiplier = 2.0,
        takeProfitATRMultiplier = 3.0,
        // Bars skipped before trading. Set to 0 when indicators were
        // precomputed on a longer series (otherwise a 60-day out-of-sample
        // window only trades its last 10 days).
        warmupBars = Math.max(50, 26 + 9) // max(SMA period, MACD slow + signal)
    } = config;

    const results = {
        trades: [],
        equity: [initialCapital],
        positions: [],
        signals: [],
        metadata: {
            startDate: historicalData[0]?.date,
            endDate: historicalData[historicalData.length - 1]?.date,
            totalDays: historicalData.length,
            initialCapital,
            config
        }
    };

    let currentCapital = initialCapital;
    let currentPosition = null;
    let equityCurve = [initialCapital];

    for (let i = 0; i < historicalData.length; i++) {
        const currentBar = historicalData[i];

        // Skip warm-up bars
        if (i < warmupBars) {
            equityCurve.push(currentCapital);
            results.signals.push({ action: null });
            continue;
        }

        // Generate signal for current bar
        const signal = normalizeSignal(await strategyFunction(historicalData.slice(0, i + 1), currentBar));
        results.signals.push(signal);

        // Check if we have an open position
        if (currentPosition) {
            // Check stop loss and take profit
            const { stopLoss, takeProfit } = currentPosition;
            const currentPrice = currentBar.close;

            let exitPrice = null;
            let exitReason = null;

            if (currentPosition.direction === 'long') {
                if (currentPrice <= stopLoss) {
                    exitPrice = stopLoss * (1 - slippage); // Apply slippage
                    exitReason = 'stop_loss';
                } else if (currentPrice >= takeProfit) {
                    exitPrice = takeProfit * (1 - slippage);
                    exitReason = 'take_profit';
                } else if (signal.action === 'SELL' || signal.action === 'EXIT') {
                    exitPrice = currentPrice * (1 - slippage);
                    exitReason = 'signal_exit';
                }
            } else if (currentPosition.direction === 'short') {
                if (currentPrice >= stopLoss) {
                    exitPrice = stopLoss * (1 + slippage);
                    exitReason = 'stop_loss';
                } else if (currentPrice <= takeProfit) {
                    exitPrice = takeProfit * (1 + slippage);
                    exitReason = 'take_profit';
                } else if (signal.action === 'BUY' || signal.action === 'EXIT') {
                    exitPrice = currentPrice * (1 + slippage);
                    exitReason = 'signal_exit';
                }
            }

            // Exit position if triggered
            if (exitPrice) {
                const pnl = calculatePnL(currentPosition, exitPrice, commission);
                currentCapital += pnl;

                results.trades.push({
                    entryDate: currentPosition.entryDate,
                    exitDate: currentBar.date,
                    entryPrice: currentPosition.entryPrice,
                    exitPrice: exitPrice,
                    direction: currentPosition.direction,
                    size: currentPosition.size,
                    pnl: pnl,
                    pnlPercent: (pnl / currentPosition.cost) * 100,
                    exitReason: exitReason,
                    holdingPeriod: i - currentPosition.entryIndex
                });

                currentPosition = null;
            }
        }

        // Enter new position if signal indicates
        if (!currentPosition && (signal.action === 'BUY' || signal.action === 'SELL')) {
            const direction = signal.action === 'BUY' ? 'long' : 'short';
            const entryPrice = direction === 'long'
                ? currentBar.close * (1 + slippage)
                : currentBar.close * (1 - slippage);
            
            // ATR-proxy stop/TP when strategy doesn't provide them
            const atrProxy = stopLossATRMultiplier * 0.02;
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
        }

        // Track only realized capital in equity curve (no unrealized P&L)
        equityCurve.push(currentCapital);
    }

    // Close any remaining open position at the end
    if (currentPosition) {
        const finalBar = historicalData[historicalData.length - 1];
        const exitPrice = finalBar.close * (1 - slippage);
        const pnl = calculatePnL(currentPosition, exitPrice, commission);
        currentCapital += pnl;

        results.trades.push({
            entryDate: currentPosition.entryDate,
            exitDate: finalBar.date,
            entryPrice: currentPosition.entryPrice,
            exitPrice: exitPrice,
            direction: currentPosition.direction,
            size: currentPosition.size,
            pnl: pnl,
            pnlPercent: (pnl / currentPosition.cost) * 100,
            exitReason: 'end_of_data',
            holdingPeriod: historicalData.length - 1 - currentPosition.entryIndex
        });
    }

    results.equity = equityCurve;
    results.finalCapital = currentCapital;
    
    // Calculate returns for metrics
    const returns = [];
    for (let i = 1; i < equityCurve.length; i++) {
        returns.push((equityCurve[i] - equityCurve[i - 1]) / equityCurve[i - 1]);
    }
    results.returns = returns;

    // Calculate performance metrics
    results.metrics = calculateAllMetrics({
        equity: equityCurve,
        trades: results.trades,
        returns: returns,
        benchmarkReturns: null, // Can be added for D-Ratio calculation
        days: historicalData.length
    });

    return results;
}

/**
 * Calculate position size based on risk management
 * 
 * @param {number} capital - Available capital
 * @param {number} entryPrice - Entry price
 * @param {number} stopLoss - Stop loss price
 * @param {number} riskPerTrade - Risk per trade as decimal (e.g., 0.02 = 2%)
 * @returns {number} Position size in units
 */
function calculatePositionSize(capital, entryPrice, stopLoss, riskPerTrade) {
    const riskAmount = capital * riskPerTrade;
    const riskPerUnit = Math.abs(entryPrice - stopLoss);
    
    if (riskPerUnit === 0) return 0;
    
    const size = riskAmount / riskPerUnit;
    
    // Ensure we don't use more than available capital
    const maxSize = (capital * 0.95) / entryPrice; // Use max 95% of capital
    
    return Math.min(size, maxSize);
}

/**
 * Calculate realized P&L for a closed position
 * 
 * @param {Object} position - Position object
 * @param {number} exitPrice - Exit price
 * @param {number} commission - Commission rate
 * @returns {number} Realized P&L
 */
function calculatePnL(position, exitPrice, commission) {
    const { entryPrice, size, direction } = position;
    
    let grossPnL;
    if (direction === 'long') {
        grossPnL = (exitPrice - entryPrice) * size;
    } else {
        grossPnL = (entryPrice - exitPrice) * size;
    }
    
    // Subtract commissions (entry + exit)
    const totalCommission = (entryPrice * size * commission) + (exitPrice * size * commission);
    
    return grossPnL - totalCommission;
}

/**
 * Calculate unrealized P&L for an open position
 * 
 * @param {Object} position - Position object
 * @param {number} currentPrice - Current market price
 * @returns {number} Unrealized P&L
 */
function calculateUnrealizedPnL(position, currentPrice) {
    const { entryPrice, size, direction } = position;
    
    if (direction === 'long') {
        return (currentPrice - entryPrice) * size;
    } else {
        return (entryPrice - currentPrice) * size;
    }
}

/**
 * Create a simple buy-and-hold benchmark
 * 
 * @param {Array} historicalData - Historical price data
 * @param {number} initialCapital - Starting capital
 * @returns {Object} Benchmark results
 */
export function createBenchmark(historicalData, initialCapital = 10000) {
    if (!historicalData || historicalData.length === 0) {
        return { equity: [initialCapital], returns: [] };
    }

    const startPrice = historicalData[0].close;
    const shares = initialCapital / startPrice;
    
    const equity = historicalData.map(bar => bar.close * shares);
    const returns = [];
    
    for (let i = 1; i < equity.length; i++) {
        returns.push((equity[i] - equity[i - 1]) / equity[i - 1]);
    }

    return {
        equity,
        returns,
        finalValue: equity[equity.length - 1],
        totalReturn: (equity[equity.length - 1] - initialCapital) / initialCapital
    };
}

/**
 * Prepare historical data with indicators for backtesting
 * 
 * @param {Array} ohlcData - Raw OHLC data
 * @param {Object} indicators - Indicator calculation functions
 * @returns {Array} Prepared data with indicators
 */
export function prepareBacktestData(ohlcData, indicators = {}) {
    const prepared = [];
    
    for (let i = 0; i < ohlcData.length; i++) {
        const bar = {
            date: ohlcData[i][0],
            open: ohlcData[i][1],
            high: ohlcData[i][2],
            low: ohlcData[i][3],
            close: ohlcData[i][4],
            volume: ohlcData[i][5] || 0
        };

        // Calculate indicators for this bar
        const dataUpToNow = ohlcData.slice(0, i + 1);
        
        for (const [name, calculationFunc] of Object.entries(indicators)) {
            try {
                bar[name] = calculationFunc(dataUpToNow);
            } catch (e) {
                bar[name] = null;
            }
        }

        prepared.push(bar);
    }

    return prepared;
}

/**
 * Run monte carlo simulation on backtest results
 * 
 * @param {Array} trades - Array of completed trades
 * @param {number} numSimulations - Number of simulations to run
 * @param {number} initialCapital - Starting capital
 * @returns {Object} Monte Carlo results
 */
export function runMonteCarloSimulation(trades, numSimulations = 1000, initialCapital = 10000) {
    if (!trades || trades.length === 0) {
        return { simulations: [], statistics: {} };
    }

    const simulations = [];
    
    for (let sim = 0; sim < numSimulations; sim++) {
        let capital = initialCapital;
        const equityCurve = [capital];
        
        // Randomly sample trades with replacement
        const numTrades = trades.length;
        for (let i = 0; i < numTrades; i++) {
            const randomTrade = trades[Math.floor(Math.random() * trades.length)];
            capital += randomTrade.pnl;
            equityCurve.push(capital);
        }
        
        simulations.push({
            equity: equityCurve,
            finalCapital: capital,
            return: (capital - initialCapital) / initialCapital
        });
    }

    // Calculate statistics
    const returns = simulations.map(s => s.return);
    const finalCapitals = simulations.map(s => s.finalCapital);
    
    returns.sort((a, b) => a - b);
    finalCapitals.sort((a, b) => a - b);

    const statistics = {
        meanReturn: returns.reduce((a, b) => a + b, 0) / returns.length,
        medianReturn: returns[Math.floor(returns.length / 2)],
        var95: returns[Math.floor(returns.length * 0.05)], // 5th percentile
        var99: returns[Math.floor(returns.length * 0.01)], // 1st percentile
        bestCase: returns[returns.length - 1],
        worstCase: returns[0],
        probabilityOfProfit: returns.filter(r => r > 0).length / returns.length
    };

    return { simulations, statistics };
}

/**
 * Export backtest results to JSON
 * 
 * @param {Object} results - Backtest results
 * @returns {string} JSON string
 */
export function exportResults(results) {
    return JSON.stringify(results, null, 2);
}

/**
 * Save backtest results to localStorage
 * 
 * @param {string} name - Name for this backtest
 * @param {Object} results - Backtest results
 */
export function saveBacktestResults(name, results) {
    try {
        const key = `backtest_${name}_${Date.now()}`;
        localStorage.setItem(key, JSON.stringify({
            name,
            timestamp: Date.now(),
            results
        }));
        
        // Update index of saved backtests
        const index = JSON.parse(localStorage.getItem('backtest_index') || '[]');
        index.push({ key, name, timestamp: Date.now() });
        localStorage.setItem('backtest_index', JSON.stringify(index));
        
        return key;
    } catch (e) {
        console.error('Failed to save backtest results:', e);
        return null;
    }
}

/**
 * Load saved backtest results from localStorage
 * 
 * @param {string} key - Storage key
 * @returns {Object|null} Backtest results or null
 */
export function loadBacktestResults(key) {
    try {
        const data = localStorage.getItem(key);
        return data ? JSON.parse(data) : null;
    } catch (e) {
        console.error('Failed to load backtest results:', e);
        return null;
    }
}

/**
 * Get list of saved backtests
 * 
 * @returns {Array} List of saved backtest metadata
 */
export function getSavedBacktests() {
    try {
        return JSON.parse(localStorage.getItem('backtest_index') || '[]');
    } catch (e) {
        console.error('Failed to get saved backtests:', e);
        return [];
    }
}