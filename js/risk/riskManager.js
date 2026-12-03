// Dynamic Risk Management Engine
// ATR-based stops, volatility-adjusted position sizing, drawdown control

import { 
    calculateATR, 
    getATRStopLoss, 
    getATRTakeProfit,
    getVolatilityRegime,
    calculateATRArray,
    cacheATR,
    getCachedATR
} from './atr.js';

/**
 * Dynamic Risk Manager Class
 * Manages all risk-related calculations and constraints
 */
export class DynamicRiskManager {
    constructor(config = {}) {
        this.config = {
            maxDrawdown: config.maxDrawdown || 0.15,           // 15% max drawdown
            riskPerTrade: config.riskPerTrade || 0.02,         // 2% risk per trade
            atrMultiplier: config.atrMultiplier || 2.0,        // 2x ATR for stops
            atrPeriod: config.atrPeriod || 14,                 // 14-period ATR
            minRiskReward: config.minRiskReward || 1.5,        // Minimum 1.5:1 RR
            maxPositionSize: config.maxPositionSize || 0.25,   // Max 25% of capital
            volatilityAdjustment: config.volatilityAdjustment !== false, // Enable by default
            drawdownHalt: config.drawdownHalt !== false        // Enable by default
        };

        this.equityPeak = config.initialCapital || 10000;
        this.currentEquity = this.equityPeak;
        this.tradingHalted = false;
        this.haltReason = null;
    }

    /**
     * Calculate dynamic position size based on ATR and volatility
     * 
     * @param {Object} params - Calculation parameters
     * @returns {Object} Position sizing details
     */
    calculatePositionSize(params) {
        const {
            currentPrice,
            ohlcData,
            signalStrength = 1.0,
            accountSize = this.currentEquity
        } = params;

        // Check if trading is halted
        if (this.tradingHalted) {
            return {
                size: 0,
                reason: this.haltReason,
                allowed: false
            };
        }

        // Calculate ATR
        const atr = calculateATR(ohlcData, this.config.atrPeriod);
        if (!atr) {
            return {
                size: 0,
                reason: 'Insufficient data for ATR calculation',
                allowed: false
            };
        }

        // Calculate stop loss based on ATR
        const stopLoss = getATRStopLoss(
            currentPrice,
            atr,
            this.config.atrMultiplier,
            'long'
        );

        // Calculate risk amount
        const riskAmount = accountSize * this.config.riskPerTrade;
        const riskPerUnit = Math.abs(currentPrice - stopLoss);

        if (riskPerUnit === 0) {
            return {
                size: 0,
                reason: 'Invalid risk calculation',
                allowed: false
            };
        }

        // Base position size
        let positionSize = riskAmount / riskPerUnit;

        // Apply volatility adjustment if enabled
        if (this.config.volatilityAdjustment) {
            const atrArray = calculateATRArray(ohlcData, this.config.atrPeriod);
            const volRegime = getVolatilityRegime(atrArray, atr);
            positionSize *= volRegime.multiplier;
        }

        // Adjust for signal strength
        positionSize *= signalStrength;

        // Apply maximum position size constraint
        const maxSize = (accountSize * this.config.maxPositionSize) / currentPrice;
        positionSize = Math.min(positionSize, maxSize);

        // Calculate take profit
        const takeProfit = getATRTakeProfit(
            currentPrice,
            atr,
            this.config.atrMultiplier * 1.5, // 1.5x for TP
            'long'
        );

        // Calculate actual risk/reward
        const potentialRisk = (currentPrice - stopLoss) * positionSize;
        const potentialReward = (takeProfit - currentPrice) * positionSize;
        const riskReward = potentialReward / potentialRisk;

        // Check minimum RR ratio. TP and SL are both ATR multiples, so R:R is
        // often exactly the minimum; allow for floating-point rounding.
        if (riskReward + 1e-9 < this.config.minRiskReward) {
            return {
                size: 0,
                reason: `Risk/Reward ${riskReward.toFixed(2)} below minimum ${this.config.minRiskReward}`,
                allowed: false,
                riskReward: riskReward
            };
        }

        return {
            size: positionSize,
            stopLoss: stopLoss,
            takeProfit: takeProfit,
            atr: atr,
            riskAmount: potentialRisk,
            potentialReward: potentialReward,
            riskReward: riskReward,
            allowed: true,
            reason: 'Position approved'
        };
    }

    /**
     * Calculate dynamic stop loss for an existing position
     * 
     * @param {Object} position - Position details
     * @param {Array} ohlcData - Current OHLC data
     * @returns {number} New stop loss level
     */
    updateStopLoss(position, ohlcData) {
        const atr = calculateATR(ohlcData, this.config.atrPeriod);
        if (!atr) return position.stopLoss;

        const currentPrice = ohlcData[ohlcData.length - 1][4]; // Close price

        // Calculate new stop based on current ATR
        const newStop = getATRStopLoss(
            currentPrice,
            atr,
            this.config.atrMultiplier,
            position.direction
        );

        // Only move stop in favorable direction (trailing stop)
        if (position.direction === 'long') {
            return Math.max(position.stopLoss, newStop);
        } else {
            return Math.min(position.stopLoss, newStop);
        }
    }

    /**
     * Check drawdown and halt trading if necessary
     * 
     * @param {number} currentEquity - Current account equity
     * @returns {Object} Drawdown status
     */
    checkDrawdown(currentEquity) {
        this.currentEquity = currentEquity;

        // Update peak
        if (currentEquity > this.equityPeak) {
            this.equityPeak = currentEquity;
            
            // Reset halt if equity recovers
            if (this.tradingHalted) {
                this.tradingHalted = false;
                this.haltReason = null;
            }
        }

        // Calculate current drawdown
        const drawdown = (this.equityPeak - currentEquity) / this.equityPeak;

        if (drawdown >= this.config.maxDrawdown && this.config.drawdownHalt) {
            this.tradingHalted = true;
            this.haltReason = `Maximum drawdown ${(drawdown * 100).toFixed(1)}% reached`;

            return {
                action: 'HALT_TRADING',
                drawdown: drawdown,
                message: this.haltReason,
                peak: this.equityPeak,
                current: currentEquity
            };
        }

        return {
            action: 'CONTINUE',
            drawdown: drawdown,
            peak: this.equityPeak,
            current: currentEquity,
            remainingBuffer: this.config.maxDrawdown - drawdown
        };
    }

    /**
     * Calculate Kelly Criterion position size
     * 
     * @param {Object} tradeHistory - Historical trade statistics
     * @returns {number} Kelly percentage
     */
    calculateKellySize(tradeHistory) {
        const { winRate, avgWin, avgLoss } = tradeHistory;

        if (!winRate || !avgWin || !avgLoss || avgLoss === 0) {
            return this.config.riskPerTrade; // Fallback to fixed risk
        }

        const winProb = winRate / 100;
        const loseProb = 1 - winProb;
        const winLossRatio = avgWin / avgLoss;

        // Kelly % = (Win% * WinLossRatio - Lose%) / WinLossRatio
        const kelly = (winProb * winLossRatio - loseProb) / winLossRatio;

        // Use half-Kelly for safety
        const safeKelly = Math.max(0, Math.min(kelly / 2, this.config.riskPerTrade * 2));

        return safeKelly;
    }

    /**
     * Adjust risk based on consecutive losses
     * 
     * @param {number} consecutiveLosses - Number of consecutive losses
     * @returns {number} Adjusted risk percentage
     */
    adjustRiskForStreak(consecutiveLosses) {
        if (consecutiveLosses === 0) {
            return this.config.riskPerTrade;
        }

        // Reduce risk by streakReductionPerLoss for each consecutive loss (up to maxStreakReduction)
        const reduction = Math.min(
            this.config.maxStreakReduction || 0.6,
            consecutiveLosses * (this.config.streakReductionPerLoss || 0.2)
        );
        return this.config.riskPerTrade * (1 - reduction);
    }

    /**
     * Calculate correlation-adjusted position size
     * For managing multiple correlated positions
     * 
     * @param {Array} existingPositions - Current open positions
     * @param {number} correlation - Correlation coefficient (-1 to 1)
     * @returns {number} Adjusted position size multiplier
     */
    adjustForCorrelation(existingPositions, correlation = 0) {
        if (existingPositions.length === 0) return 1.0;

        // Reduce position size based on correlation
        const correlationFactor = Math.abs(correlation);
        const reduction = correlationFactor * (this.config.correlationMaxReduction || 0.5);

        return 1 - reduction;
    }

    /**
     * Get comprehensive risk assessment for a trade
     * 
     * @param {Object} tradeParams - Trade parameters
     * @returns {Object} Complete risk assessment
     */
    assessTrade(tradeParams) {
        const {
            currentPrice,
            ohlcData,
            signalStrength,
            accountSize,
            existingPositions = [],
            tradeHistory = {}
        } = tradeParams;

        // Calculate base position size
        const positionCalc = this.calculatePositionSize({
            currentPrice,
            ohlcData,
            signalStrength,
            accountSize
        });

        if (!positionCalc.allowed) {
            return positionCalc;
        }

        // Check drawdown
        const drawdownStatus = this.checkDrawdown(accountSize);
        if (drawdownStatus.action === 'HALT_TRADING') {
            return {
                ...positionCalc,
                size: 0,
                allowed: false,
                reason: drawdownStatus.message
            };
        }

        // Apply Kelly sizing if history available
        if (tradeHistory.winRate) {
            const kellySize = this.calculateKellySize(tradeHistory);
            positionCalc.kellyAdjustment = kellySize / this.config.riskPerTrade;
        }

        // Adjust for correlation if multiple positions
        if (existingPositions.length > 0) {
            const correlationAdj = this.adjustForCorrelation(existingPositions, 0.5);
            positionCalc.correlationAdjustment = correlationAdj;
            positionCalc.size *= correlationAdj;
        }

        // Calculate total exposure
        const totalExposure = existingPositions.reduce((sum, pos) => 
            sum + (pos.size * pos.entryPrice), 0);
        const newExposure = positionCalc.size * currentPrice;
        const totalExposurePercent = (totalExposure + newExposure) / accountSize;

        positionCalc.exposure = {
            current: totalExposure,
            new: newExposure,
            total: totalExposure + newExposure,
            percentage: totalExposurePercent * 100
        };

        // Final checks
        if (totalExposurePercent > (this.config.maxTotalExposure || 0.5)) {
            return {
                ...positionCalc,
                size: 0,
                allowed: false,
                reason: `Total exposure would exceed ${((this.config.maxTotalExposure || 0.5) * 100).toFixed(0)}% of capital`
            };
        }

        return positionCalc;
    }

    /**
     * Export risk metrics
     * 
     * @returns {Object} Current risk metrics
     */
    getRiskMetrics() {
        return {
            config: this.config,
            currentState: {
                equityPeak: this.equityPeak,
                currentEquity: this.currentEquity,
                currentDrawdown: (this.equityPeak - this.currentEquity) / this.equityPeak,
                tradingHalted: this.tradingHalted,
                haltReason: this.haltReason
            }
        };
    }

    /**
     * Reset risk manager (e.g., after halt recovery)
     * 
     * @param {number} newEquity - New equity level
     */
    reset(newEquity) {
        this.equityPeak = newEquity;
        this.currentEquity = newEquity;
        this.tradingHalted = false;
        this.haltReason = null;
    }

    /**
     * Update configuration
     * 
     * @param {Object} newConfig - New configuration values
     */
    updateConfig(newConfig) {
        this.config = { ...this.config, ...newConfig };
    }
}

/**
 * Calculate position size for multiple timeframe analysis
 * 
 * @param {Object} mtfData - Multi-timeframe data {timeframe: ohlc}
 * @param {number} currentPrice - Current price
 * @param {number} accountSize - Account size
 * @returns {Object} MTF position sizing
 */
export function calculateMTFPositionSize(mtfData, currentPrice, accountSize) {
    const timeframes = Object.keys(mtfData);
    const atrValues = {};
    const volRegimes = {};

    // Calculate ATR for each timeframe
    for (const tf of timeframes) {
        const atr = calculateATR(mtfData[tf], 14);
        const atrArray = calculateATRArray(mtfData[tf], 14);
        
        atrValues[tf] = atr;
        volRegimes[tf] = getVolatilityRegime(atrArray, atr);
    }

    // Use highest timeframe ATR for stop loss (more reliable)
    const htfATR = atrValues['1d'] || atrValues['4h'] || atrValues['1h'];
    
    // Average volatility multiplier across timeframes
    const avgMultiplier = Object.values(volRegimes)
        .reduce((sum, regime) => sum + regime.multiplier, 0) / timeframes.length;

    const stopLoss = getATRStopLoss(currentPrice, htfATR, 2.0, 'long');
    const riskPerUnit = Math.abs(currentPrice - stopLoss);
    const baseSize = (accountSize * 0.02) / riskPerUnit;

    return {
        size: baseSize * avgMultiplier,
        stopLoss: stopLoss,
        atrValues: atrValues,
        volRegimes: volRegimes,
        avgVolatilityMultiplier: avgMultiplier
    };
}

/**
 * Create default risk manager instance
 * 
 * @param {Object} config - Configuration
 * @returns {DynamicRiskManager} Risk manager instance
 */
export function createRiskManager(config = {}) {
    return new DynamicRiskManager(config);
}