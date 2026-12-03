// Walk-Forward Optimization Framework
// Prevents overfitting by validating on out-of-sample data

import { runBacktest } from './backtester.js';
import { gridSearchOptimization, bayesianOptimization } from './optimizer.js';
import { debug } from '../utils.js';

/**
 * Run Walk-Forward Optimization
 * 
 * @param {Object} config - WFO configuration
 * @param {Array} historicalData - Complete historical dataset
 * @param {Function} strategyFunction - Strategy function to optimize
 * @returns {Object} WFO results
 */
export async function runWalkForwardOptimization(config, historicalData, strategyFunction) {
    const {
        inSampleDays = 180,
        outSampleDays = 60,
        // Step defaults to the out-of-sample length. A smaller step makes
        // consecutive OOS windows overlap, and chaining their equity then
        // counts the same days (and trades) more than once.
        stepDays = outSampleDays,
        optimizationMethod = 'grid', // 'grid' or 'bayesian'
        parameterGrid = {},
        parameterBounds = {},
        optimizationMetric = 'sharpeRatio',
        backtestConfig = {},
        minDataPoints = 100
    } = config;

    const windows = createWalkForwardWindows(
        historicalData,
        inSampleDays,
        outSampleDays,
        stepDays
    );

    debug(`Created ${windows.length} walk-forward windows`);
    if (stepDays < outSampleDays) {
        debug(`WFO warning: stepDays (${stepDays}) < outSampleDays (${outSampleDays}); out-of-sample windows overlap and combined equity double-counts`);
    }

    const results = {
        windows: [],
        summary: {
            totalWindows: windows.length,
            successfulWindows: 0,
            avgInSampleScore: 0,
            avgOutSampleScore: 0,
            avgDegradation: 0,
            robustCount: 0
        },
        optimalParameters: [],
        combinedEquity: [],
        combinedTrades: []
    };

    let totalInSampleScore = 0;
    let totalOutSampleScore = 0;
    let combinedCapital = backtestConfig.initialCapital || 10000;

    for (let i = 0; i < windows.length; i++) {
        const window = windows[i];
        
        debug(`Processing window ${i + 1}/${windows.length}...`);
        debug(`  In-sample: ${window.inSample.start} to ${window.inSample.end}`);
        debug(`  Out-sample: ${window.outSample.start} to ${window.outSample.end}`);

        try {
            // Step 1: Optimize on in-sample data
            let optimizationResults;
            
            if (optimizationMethod === 'bayesian') {
                optimizationResults = await bayesianOptimization(
                    {
                        parameterBounds,
                        optimizationMetric,
                        backtestConfig,
                        numIterations: 30
                    },
                    window.inSample.data,
                    strategyFunction
                );
            } else {
                optimizationResults = await gridSearchOptimization(
                    {
                        parameterGrid,
                        optimizationMetric,
                        backtestConfig,
                        maxCombinations: 100
                    },
                    window.inSample.data,
                    strategyFunction
                );
            }

            const optimalParams = optimizationResults.bestParameters;
            const inSampleScore = optimizationResults.bestScore;

            // Step 2: Validate on out-of-sample data
            const parameterizedStrategy = (data, currentBar) =>
                strategyFunction(data, currentBar, optimalParams);

            const outSampleResults = await runBacktest(
                { ...backtestConfig, initialCapital: combinedCapital },
                window.outSample.data,
                parameterizedStrategy
            );

            const outSampleScore = outSampleResults.metrics[optimizationMetric] || 0;

            // Step 3: Calculate performance degradation
            const degradation = calculateDegradation(inSampleScore, outSampleScore);
            const isRobust = degradation.acceptable;

            // Update combined equity. finalCapital includes any position
            // force-closed at the end of the window; the last equity point
            // does not. Skip each curve's first point after the first window,
            // since it repeats the previous window's closing capital.
            if (outSampleResults.equity && outSampleResults.equity.length > 0) {
                const curve = results.combinedEquity.length > 0
                    ? outSampleResults.equity.slice(1)
                    : outSampleResults.equity;
                results.combinedEquity.push(...curve);
                combinedCapital = Number.isFinite(outSampleResults.finalCapital)
                    ? outSampleResults.finalCapital
                    : outSampleResults.equity[outSampleResults.equity.length - 1];
                results.combinedTrades.push(...outSampleResults.trades);
            }

            // Store window results
            results.windows.push({
                windowIndex: i,
                inSample: {
                    period: { start: window.inSample.start, end: window.inSample.end },
                    score: inSampleScore,
                    parameters: optimalParams
                },
                outSample: {
                    period: { start: window.outSample.start, end: window.outSample.end },
                    score: outSampleScore,
                    metrics: outSampleResults.metrics,
                    trades: outSampleResults.trades.length
                },
                degradation: degradation,
                isRobust: isRobust,
                optimalParameters: optimalParams
            });

            totalInSampleScore += inSampleScore;
            totalOutSampleScore += outSampleScore;
            
            if (isRobust) {
                results.summary.robustCount++;
                results.optimalParameters.push(optimalParams);
            }
            
            results.summary.successfulWindows++;

        } catch (error) {
            console.error(`Error in window ${i}:`, error);
        }
    }

    // Calculate summary statistics
    if (results.summary.successfulWindows > 0) {
        results.summary.avgInSampleScore = totalInSampleScore / results.summary.successfulWindows;
        results.summary.avgOutSampleScore = totalOutSampleScore / results.summary.successfulWindows;
        // Divide by |IS| so a negative in-sample score doesn't flip the sign,
        // and avoid Infinity/NaN when the in-sample score is zero.
        const isScore = results.summary.avgInSampleScore;
        results.summary.avgDegradation = isScore !== 0
            ? (isScore - results.summary.avgOutSampleScore) / Math.abs(isScore)
            : 0;
    }

    // Find most consistent parameters
    results.mostConsistentParameters = findMostConsistentParameters(results.optimalParameters);
    
    // Calculate final combined metrics
    if (results.summary.successfulWindows > 0) {
        results.combinedMetrics = {
            finalCapital: combinedCapital,
            totalReturn: (combinedCapital - (backtestConfig.initialCapital || 10000)) / 
                        (backtestConfig.initialCapital || 10000),
            totalTrades: results.combinedTrades.length
        };
    }

    return results;
}

/**
 * Create walk-forward windows
 * 
 * @param {Array} data - Historical data
 * @param {number} inSampleDays - In-sample period length
 * @param {number} outSampleDays - Out-of-sample period length
 * @param {number} stepDays - Step size for rolling window
 * @returns {Array} Array of windows
 */
function createWalkForwardWindows(data, inSampleDays, outSampleDays, stepDays) {
    const windows = [];
    let start = 0;

    while (start + inSampleDays + outSampleDays <= data.length) {
        const inSampleEnd = start + inSampleDays;
        const outSampleEnd = inSampleEnd + outSampleDays;

        windows.push({
            inSample: {
                data: data.slice(start, inSampleEnd),
                start: data[start]?.date,
                end: data[inSampleEnd - 1]?.date,
                length: inSampleDays
            },
            outSample: {
                data: data.slice(inSampleEnd, outSampleEnd),
                start: data[inSampleEnd]?.date,
                end: data[outSampleEnd - 1]?.date,
                length: outSampleDays
            }
        });

        start += stepDays;
    }

    return windows;
}

/**
 * Calculate performance degradation from IS to OOS
 * 
 * @param {number} inSampleScore - In-sample performance
 * @param {number} outSampleScore - Out-of-sample performance
 * @returns {Object} Degradation metrics
 */
function calculateDegradation(inSampleScore, outSampleScore) {
    const absoluteDegradation = inSampleScore - outSampleScore;
    const relativeDegradation = inSampleScore !== 0 
        ? absoluteDegradation / Math.abs(inSampleScore)
        : 0;

    // Consider acceptable if:
    // 1. OOS score is positive
    // 2. Degradation is less than 30%
    // 3. OOS score is at least 60% of IS score
    const acceptable = 
        outSampleScore > 0 &&
        relativeDegradation < 0.3 &&
        outSampleScore >= inSampleScore * 0.6;

    return {
        absolute: absoluteDegradation,
        relative: relativeDegradation,
        percentage: relativeDegradation * 100,
        acceptable: acceptable,
        inSampleScore: inSampleScore,
        outSampleScore: outSampleScore
    };
}

/**
 * Find most consistent parameters across windows
 * Uses mode for categorical and median for numerical parameters
 * 
 * @param {Array} parameterSets - Array of parameter objects
 * @returns {Object} Most consistent parameters
 */
function findMostConsistentParameters(parameterSets) {
    if (!parameterSets || parameterSets.length === 0) return {};

    const consistent = {};
    const allKeys = Object.keys(parameterSets[0]);

    for (const key of allKeys) {
        const values = parameterSets.map(p => p[key]);

        if (typeof values[0] === 'number') {
            // Numerical: use median
            const sorted = [...values].sort((a, b) => a - b);
            consistent[key] = sorted[Math.floor(sorted.length / 2)];
        } else {
            // Categorical: use mode (most frequent)
            const frequency = {};
            let maxFreq = 0;
            let mode = values[0];

            for (const val of values) {
                frequency[val] = (frequency[val] || 0) + 1;
                if (frequency[val] > maxFreq) {
                    maxFreq = frequency[val];
                    mode = val;
                }
            }
            consistent[key] = mode;
        }
    }

    return consistent;
}

/**
 * Anchored Walk-Forward Optimization
 * Uses expanding window (all data from start) instead of rolling window
 * 
 * @param {Object} config - Configuration
 * @param {Array} historicalData - Historical data
 * @param {Function} strategyFunction - Strategy function
 * @returns {Object} Anchored WFO results
 */
export async function runAnchoredWalkForward(config, historicalData, strategyFunction) {
    const {
        initialInSampleDays = 180,
        outSampleDays = 60,
        stepDays = 30,
        optimizationMethod = 'grid',
        parameterGrid = {},
        optimizationMetric = 'sharpeRatio',
        backtestConfig = {}
    } = config;

    const windows = [];
    let inSampleEnd = initialInSampleDays;

    // Create anchored windows (expanding from start)
    while (inSampleEnd + outSampleDays <= historicalData.length) {
        const outSampleEnd = inSampleEnd + outSampleDays;

        windows.push({
            inSample: {
                data: historicalData.slice(0, inSampleEnd),
                start: historicalData[0].date,
                end: historicalData[inSampleEnd - 1].date
            },
            outSample: {
                data: historicalData.slice(inSampleEnd, outSampleEnd),
                start: historicalData[inSampleEnd].date,
                end: historicalData[outSampleEnd - 1].date
            }
        });

        inSampleEnd += stepDays;
    }

    // Process similar to regular WFO
    debug(`Running anchored WFO with ${windows.length} windows`);
    
    // Implementation similar to runWalkForwardOptimization
    // but with expanding windows
    
    return {
        type: 'anchored',
        windows: windows,
        message: 'Anchored WFO uses all data from start for each in-sample period'
    };
}

/**
 * Combinatorial Purged Cross-Validation
 * Advanced method that purges embargo periods to prevent look-ahead bias
 * 
 * @param {Object} config - Configuration
 * @param {Array} historicalData - Historical data
 * @param {Function} strategyFunction - Strategy function
 * @returns {Object} CPCV results
 */
export async function combinatorialPurgedCV(config, historicalData, strategyFunction) {
    const {
        numFolds = 5,
        embargoDays = 10, // Days to purge between train/test
        parameters = {},
        backtestConfig = {}
    } = config;

    const foldSize = Math.floor(historicalData.length / numFolds);
    const results = [];

    for (let testFold = 0; testFold < numFolds; testFold++) {
        const testStart = testFold * foldSize;
        const testEnd = Math.min((testFold + 1) * foldSize, historicalData.length);

        // Create train set with embargo
        const trainData = [
            ...historicalData.slice(0, Math.max(0, testStart - embargoDays)),
            ...historicalData.slice(Math.min(testEnd + embargoDays, historicalData.length))
        ];

        const testData = historicalData.slice(testStart, testEnd);

        try {
            const parameterizedStrategy = (data, currentBar) =>
                strategyFunction(data, currentBar, parameters);

            const testResults = await runBacktest(
                backtestConfig,
                testData,
                parameterizedStrategy
            );

            results.push({
                fold: testFold,
                metrics: testResults.metrics,
                testPeriod: {
                    start: testData[0]?.date,
                    end: testData[testData.length - 1]?.date
                }
            });
        } catch (error) {
            console.error(`Error in fold ${testFold}:`, error);
        }
    }

    return {
        foldResults: results,
        avgMetrics: calculateAverageMetrics(results),
        embargoDays
    };
}

/**
 * Calculate average metrics across folds
 * 
 * @param {Array} results - Fold results
 * @returns {Object} Average metrics
 */
function calculateAverageMetrics(results) {
    if (results.length === 0) return {};

    const metricKeys = Object.keys(results[0].metrics);
    const avgMetrics = {};

    for (const key of metricKeys) {
        const values = results.map(r => r.metrics[key]).filter(v => v !== null && v !== undefined);
        avgMetrics[key] = values.reduce((a, b) => a + b, 0) / values.length;
    }

    return avgMetrics;
}

/**
 * Visualize WFO results
 * Generate data for charts
 * 
 * @param {Object} wfoResults - WFO results object
 * @returns {Object} Chart data
 */
export function generateWFOChartData(wfoResults) {
    return {
        degradationChart: {
            labels: wfoResults.windows.map((w, i) => `Window ${i + 1}`),
            inSample: wfoResults.windows.map(w => w.inSample.score),
            outSample: wfoResults.windows.map(w => w.outSample.score)
        },
        equityCurve: {
            data: wfoResults.combinedEquity,
            labels: wfoResults.combinedEquity.map((_, i) => i)
        },
        robustnessChart: {
            robust: wfoResults.summary.robustCount,
            notRobust: wfoResults.summary.totalWindows - wfoResults.summary.robustCount
        },
        parameterStability: analyzeParameterStability(wfoResults.windows)
    };
}

/**
 * Analyze parameter stability across windows
 * 
 * @param {Array} windows - WFO windows
 * @returns {Object} Stability analysis
 */
function analyzeParameterStability(windows) {
    const stability = {};
    
    if (windows.length === 0) return stability;

    const paramKeys = Object.keys(windows[0].optimalParameters || {});

    for (const key of paramKeys) {
        const values = windows.map(w => w.optimalParameters[key]);
        const uniqueValues = [...new Set(values)];
        
        stability[key] = {
            uniqueCount: uniqueValues.length,
            stability: 1 - (uniqueValues.length / values.length), // 1 = perfectly stable
            values: values
        };
    }

    return stability;
}

/**
 * Save WFO results to localStorage
 * 
 * @param {string} name - Name for this WFO run
 * @param {Object} results - WFO results
 */
export function saveWFOResults(name, results) {
    try {
        const key = `wfo_${name}_${Date.now()}`;
        localStorage.setItem(key, JSON.stringify({
            name,
            timestamp: Date.now(),
            results
        }));
        
        const index = JSON.parse(localStorage.getItem('wfo_index') || '[]');
        index.push({ key, name, timestamp: Date.now() });
        localStorage.setItem('wfo_index', JSON.stringify(index));
        
        return key;
    } catch (e) {
        console.error('Failed to save WFO results:', e);
        return null;
    }
}

/**
 * Load WFO results from localStorage
 * 
 * @param {string} key - Storage key
 * @returns {Object|null} WFO results
 */
export function loadWFOResults(key) {
    try {
        const data = localStorage.getItem(key);
        return data ? JSON.parse(data) : null;
    } catch (e) {
        console.error('Failed to load WFO results:', e);
        return null;
    }
}

/**
 * Get list of saved WFO runs
 * 
 * @returns {Array} List of saved WFO metadata
 */
export function getSavedWFORuns() {
    try {
        return JSON.parse(localStorage.getItem('wfo_index') || '[]');
    } catch (e) {
        console.error('Failed to get saved WFO runs:', e);
        return [];
    }
}