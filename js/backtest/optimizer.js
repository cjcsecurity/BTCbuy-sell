// Parameter Optimization Module
// Grid search and Bayesian optimization for strategy parameters

import { runBacktest } from './backtester.js';
import { debug } from '../utils.js';

/**
 * Run grid search optimization
 * 
 * @param {Object} config - Optimization configuration
 * @param {Array} historicalData - Historical data for backtesting
 * @param {Function} strategyFunction - Strategy function to optimize
 * @returns {Object} Optimization results
 */
export async function gridSearchOptimization(config, historicalData, strategyFunction) {
    const {
        parameterGrid,
        optimizationMetric = 'sharpeRatio',
        backtestConfig = {},
        maxCombinations = 1000
    } = config;

    const results = [];
    const combinations = generateParameterCombinations(parameterGrid);
    
    // Limit combinations to prevent excessive computation
    const limitedCombinations = combinations.slice(0, maxCombinations);
    
    debug(`Running grid search with ${limitedCombinations.length} parameter combinations...`);

    for (let i = 0; i < limitedCombinations.length; i++) {
        const params = limitedCombinations[i];
        
        try {
            // Create strategy with these parameters
            const parameterizedStrategy = (data, currentBar) => 
                strategyFunction(data, currentBar, params);
            
            // Run backtest
            const backtestResults = await runBacktest(
                backtestConfig,
                historicalData,
                parameterizedStrategy
            );

            const score = backtestResults.metrics[optimizationMetric] || 0;

            results.push({
                parameters: params,
                score: score,
                metrics: backtestResults.metrics,
                trades: backtestResults.trades.length,
                finalCapital: backtestResults.finalCapital
            });

            // Progress update
            if ((i + 1) % 10 === 0) {
                debug(`Completed ${i + 1}/${limitedCombinations.length} combinations`);
            }
        } catch (error) {
            console.error(`Error testing parameters ${JSON.stringify(params)}:`, error);
        }
    }

    // Sort by score descending
    results.sort((a, b) => b.score - a.score);

    return {
        bestParameters: results[0]?.parameters || null,
        bestScore: results[0]?.score || 0,
        allResults: results,
        totalCombinations: limitedCombinations.length,
        optimizationMetric
    };
}

/**
 * Generate all parameter combinations from grid
 * 
 * @param {Object} parameterGrid - Grid definition {param1: [values], param2: [values]}
 * @returns {Array} Array of parameter combinations
 */
function generateParameterCombinations(parameterGrid) {
    const keys = Object.keys(parameterGrid);
    const combinations = [];

    function generate(index, current) {
        if (index === keys.length) {
            combinations.push({ ...current });
            return;
        }

        const key = keys[index];
        const values = parameterGrid[key];

        for (const value of values) {
            current[key] = value;
            generate(index + 1, current);
        }
    }

    generate(0, {});
    return combinations;
}

/**
 * Bayesian optimization using simple random search with learning
 * (Simplified version - full Bayesian would require gaussian process library)
 * 
 * @param {Object} config - Optimization configuration
 * @param {Array} historicalData - Historical data
 * @param {Function} strategyFunction - Strategy to optimize
 * @returns {Object} Optimization results
 */
export async function bayesianOptimization(config, historicalData, strategyFunction) {
    const {
        parameterBounds,
        optimizationMetric = 'sharpeRatio',
        backtestConfig = {},
        numIterations = 50,
        explorationFactor = 0.3
    } = config;

    const results = [];
    let bestParams = null;
    let bestScore = -Infinity;

    debug(`Running Bayesian optimization with ${numIterations} iterations...`);

    for (let i = 0; i < numIterations; i++) {
        let params;

        if (i < numIterations * explorationFactor || !bestParams) {
            // Exploration: random sampling
            params = sampleParametersRandomly(parameterBounds);
        } else {
            // Exploitation: sample near best parameters with noise
            params = sampleNearBest(bestParams, parameterBounds, 0.2);
        }

        try {
            const parameterizedStrategy = (data, currentBar) =>
                strategyFunction(data, currentBar, params);

            const backtestResults = await runBacktest(
                backtestConfig,
                historicalData,
                parameterizedStrategy
            );

            const score = backtestResults.metrics[optimizationMetric] || 0;

            results.push({
                parameters: params,
                score: score,
                metrics: backtestResults.metrics,
                iteration: i
            });

            if (score > bestScore) {
                bestScore = score;
                bestParams = { ...params };
                debug(`New best at iteration ${i}: score=${score.toFixed(4)}`);
            }
        } catch (error) {
            console.error(`Error at iteration ${i}:`, error);
        }
    }

    return {
        bestParameters: bestParams,
        bestScore: bestScore,
        allResults: results,
        totalIterations: numIterations,
        optimizationMetric
    };
}

/**
 * Sample parameters randomly within bounds
 * 
 * @param {Object} bounds - Parameter bounds {param: {min, max, type}}
 * @returns {Object} Random parameters
 */
function sampleParametersRandomly(bounds) {
    const params = {};

    for (const [key, config] of Object.entries(bounds)) {
        if (config.type === 'int') {
            params[key] = Math.floor(Math.random() * (config.max - config.min + 1)) + config.min;
        } else if (config.type === 'float') {
            params[key] = Math.random() * (config.max - config.min) + config.min;
        } else if (config.type === 'choice') {
            params[key] = config.values[Math.floor(Math.random() * config.values.length)];
        }
    }

    return params;
}

/**
 * Sample parameters near best with gaussian noise
 * 
 * @param {Object} bestParams - Current best parameters
 * @param {Object} bounds - Parameter bounds
 * @param {number} noiseFactor - Amount of noise to add (0-1)
 * @returns {Object} New parameters
 */
function sampleNearBest(bestParams, bounds, noiseFactor = 0.2) {
    const params = {};

    for (const [key, config] of Object.entries(bounds)) {
        if (config.type === 'int') {
            const range = config.max - config.min;
            const noise = Math.floor((Math.random() - 0.5) * 2 * range * noiseFactor);
            params[key] = Math.max(config.min, Math.min(config.max, bestParams[key] + noise));
        } else if (config.type === 'float') {
            const range = config.max - config.min;
            const noise = (Math.random() - 0.5) * 2 * range * noiseFactor;
            params[key] = Math.max(config.min, Math.min(config.max, bestParams[key] + noise));
        } else if (config.type === 'choice') {
            // 80% keep same, 20% random
            if (Math.random() > 0.2) {
                params[key] = bestParams[key];
            } else {
                params[key] = config.values[Math.floor(Math.random() * config.values.length)];
            }
        }
    }

    return params;
}

/**
 * Optimize with regularization to prevent overfitting
 * Penalizes complex strategies (more trades, more indicators)
 * 
 * @param {Object} config - Configuration
 * @param {Array} historicalData - Historical data
 * @param {Function} strategyFunction - Strategy function
 * @returns {Object} Optimization results
 */
export async function optimizeWithRegularization(config, historicalData, strategyFunction) {
    const {
        parameterGrid,
        optimizationMetric = 'sharpeRatio',
        backtestConfig = {},
        complexityPenalty = 0.1,
        maxTrades = 100
    } = config;

    const results = [];
    const combinations = generateParameterCombinations(parameterGrid);

    for (const params of combinations) {
        try {
            const parameterizedStrategy = (data, currentBar) =>
                strategyFunction(data, currentBar, params);

            const backtestResults = await runBacktest(
                backtestConfig,
                historicalData,
                parameterizedStrategy
            );

            const baseScore = backtestResults.metrics[optimizationMetric] || 0;
            
            // Calculate complexity penalty
            const numTrades = backtestResults.trades.length;
            const tradeComplexity = numTrades / maxTrades; // Normalized 0-1
            
            // Regularized score: base score minus complexity penalty
            const regularizedScore = baseScore - (complexityPenalty * tradeComplexity);

            results.push({
                parameters: params,
                baseScore: baseScore,
                regularizedScore: regularizedScore,
                numTrades: numTrades,
                metrics: backtestResults.metrics
            });
        } catch (error) {
            console.error('Optimization error:', error);
        }
    }

    results.sort((a, b) => b.regularizedScore - a.regularizedScore);

    return {
        bestParameters: results[0]?.parameters || null,
        bestScore: results[0]?.regularizedScore || 0,
        allResults: results,
        complexityPenalty
    };
}

/**
 * Cross-validation for parameter stability
 * Splits data into K folds and validates parameters
 * 
 * @param {Object} config - Configuration
 * @param {Array} historicalData - Historical data
 * @param {Function} strategyFunction - Strategy function
 * @returns {Object} Cross-validation results
 */
export async function crossValidateParameters(config, historicalData, strategyFunction) {
    const {
        parameters,
        numFolds = 5,
        optimizationMetric = 'sharpeRatio',
        backtestConfig = {}
    } = config;

    const foldSize = Math.floor(historicalData.length / numFolds);
    const foldResults = [];

    for (let i = 0; i < numFolds; i++) {
        const testStart = (i + 1) * foldSize;  // test always comes AFTER training
        const testEnd = Math.min((i + 2) * foldSize, historicalData.length);

        if (testStart >= historicalData.length || testEnd > historicalData.length) break;

        // Expanding window: training = all data from start up to testStart
        const trainData = historicalData.slice(0, testStart);
        const testData = historicalData.slice(testStart, testEnd);

        try {
            const parameterizedStrategy = (data, currentBar) =>
                strategyFunction(data, currentBar, parameters);

            // Test on this fold
            const backtestResults = await runBacktest(
                backtestConfig,
                testData,
                parameterizedStrategy
            );

            foldResults.push({
                fold: i,
                score: backtestResults.metrics[optimizationMetric] || 0,
                metrics: backtestResults.metrics,
                testPeriod: {
                    start: testData[0]?.date,
                    end: testData[testData.length - 1]?.date
                }
            });
        } catch (error) {
            console.error(`Error in fold ${i}:`, error);
        }
    }

    // Calculate statistics across folds
    const scores = foldResults.map(f => f.score);
    const meanScore = scores.reduce((a, b) => a + b, 0) / scores.length;
    const variance = scores.reduce((sum, s) => sum + Math.pow(s - meanScore, 2), 0) / scores.length;
    const stdDev = Math.sqrt(variance);

    return {
        foldResults,
        meanScore,
        stdDev,
        minScore: Math.min(...scores),
        maxScore: Math.max(...scores),
        stability: 1 - (stdDev / Math.abs(meanScore)) // Higher = more stable
    };
}

/**
 * Optimize multiple metrics simultaneously (multi-objective)
 * Returns pareto-optimal solutions
 * 
 * @param {Object} config - Configuration
 * @param {Array} historicalData - Historical data
 * @param {Function} strategyFunction - Strategy function
 * @returns {Object} Multi-objective results
 */
export async function multiObjectiveOptimization(config, historicalData, strategyFunction) {
    const {
        parameterGrid,
        objectives = ['sharpeRatio', 'calmarRatio', 'winRate'],
        backtestConfig = {}
    } = config;

    const results = [];
    const combinations = generateParameterCombinations(parameterGrid);

    for (const params of combinations) {
        try {
            const parameterizedStrategy = (data, currentBar) =>
                strategyFunction(data, currentBar, params);

            const backtestResults = await runBacktest(
                backtestConfig,
                historicalData,
                parameterizedStrategy
            );

            const scores = {};
            for (const objective of objectives) {
                scores[objective] = backtestResults.metrics[objective] || 0;
            }

            results.push({
                parameters: params,
                scores: scores,
                metrics: backtestResults.metrics
            });
        } catch (error) {
            console.error('Multi-objective optimization error:', error);
        }
    }

    // Find pareto-optimal solutions
    const paretoFront = findParetoOptimal(results, objectives);

    return {
        paretoOptimal: paretoFront,
        allResults: results,
        objectives
    };
}

/**
 * Find pareto-optimal solutions
 * A solution is pareto-optimal if no other solution is better in all objectives
 * 
 * @param {Array} results - All results
 * @param {Array} objectives - Objective names
 * @returns {Array} Pareto-optimal results
 */
function findParetoOptimal(results, objectives) {
    const paretoFront = [];

    for (const candidate of results) {
        let isDominated = false;

        for (const other of results) {
            if (candidate === other) continue;

            // Check if other dominates candidate
            let betterInAll = true;
            let betterInSome = false;

            for (const obj of objectives) {
                if (other.scores[obj] <= candidate.scores[obj]) {
                    betterInAll = false;
                }
                if (other.scores[obj] > candidate.scores[obj]) {
                    betterInSome = true;
                }
            }

            if (betterInAll && betterInSome) {
                isDominated = true;
                break;
            }
        }

        if (!isDominated) {
            paretoFront.push(candidate);
        }
    }

    return paretoFront;
}

/**
 * Save optimization results to localStorage
 * 
 * @param {string} name - Name for optimization run
 * @param {Object} results - Optimization results
 */
export function saveOptimizationResults(name, results) {
    try {
        const key = `optimization_${name}_${Date.now()}`;
        localStorage.setItem(key, JSON.stringify({
            name,
            timestamp: Date.now(),
            results
        }));
        
        // Update index
        const index = JSON.parse(localStorage.getItem('optimization_index') || '[]');
        index.push({ key, name, timestamp: Date.now() });
        localStorage.setItem('optimization_index', JSON.stringify(index));
        
        return key;
    } catch (e) {
        console.error('Failed to save optimization results:', e);
        return null;
    }
}

/**
 * Get list of saved optimizations
 * 
 * @returns {Array} List of saved optimization metadata
 */
export function getSavedOptimizations() {
    try {
        return JSON.parse(localStorage.getItem('optimization_index') || '[]');
    } catch (e) {
        console.error('Failed to get saved optimizations:', e);
        return [];
    }
}