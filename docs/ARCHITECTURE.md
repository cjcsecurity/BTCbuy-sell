# Bitcoin Trading System - Institutional-Grade Architecture

## Executive Summary

This document outlines the architectural transformation of the Bitcoin trading application from a basic signal generator into an institutional-grade adaptive trading system. The design addresses 10 critical weaknesses identified in typical retail systems and implements a regime-adaptive paradigm with advanced risk management, walk-forward optimization, and multi-source data integration.

**Target Outcome**: A production-ready trading system capable of adapting to market regimes, managing risk dynamically, and providing institutional-quality performance metrics.

---

## Table of Contents

1. [Current Architecture Assessment](#1-current-architecture-assessment)
2. [Target Architecture Design](#2-target-architecture-design)
3. [Modular Design & File Structure](#3-modular-design--file-structure)
4. [Data Flow Architecture](#4-data-flow-architecture)
5. [Implementation Phases](#5-implementation-phases)
6. [Technology Stack](#6-technology-stack)

---

## 1. Current Architecture Assessment

### 1.1 Current Component Structure

```
BTCbuy-sell/
├── index.html              # UI layer
├── js/
│   ├── app.js             # Application orchestrator
│   ├── api.js             # Data fetching (5 APIs)
│   ├── scoring.js         # Static ensemble scoring
│   ├── indicators.js      # Basic technical indicators
│   ├── charts.js          # Chart.js visualizations
│   ├── ui.js              # UI updates
│   ├── utils.js           # Utility functions
│   ├── ai.js              # OpenRouter AI integration
│   └── config.js          # Static configuration
└── css/styles.css         # Styling
```

### 1.2 Current Data Flow

```mermaid
graph LR
    A[5 API Sources] --> B[api.js]
    B --> C[indicators.js]
    C --> D[scoring.js]
    D --> E[State Object]
    E --> F[ui.js]
    E --> G[charts.js]
    H[ai.js] --> I[OpenRouter]
```

### 1.3 Identified Architectural Limitations

| Weakness | Current Implementation | Impact |
|----------|----------------------|--------|
| **Static Weighting** | Hardcoded weights in [`scoring.js`](../js/scoring.js:10-33) | Cannot adapt to changing market conditions |
| **Limited Indicators** | Only RSI, MACD, Bollinger, SMA | Misses critical market signals |
| **No Regime Detection** | Single strategy for all markets | Poor performance in regime shifts |
| **Basic On-Chain** | Only mempool, tx count, fees | Lacks institutional metrics (SOPR, MVRV, NVT) |
| **Single Timeframe** | Daily data only | Misses multi-timeframe confluence |
| **Hardcoded Thresholds** | Static risk thresholds in [`config.js`](../js/config.js:22-26) | Not responsive to volatility |
| **No Divergence** | No divergence detection logic | Misses reversal signals |
| **Simple Scoring** | Linear weighted sum | Lacks sophisticated signal processing |
| **No Backtesting** | No historical validation | Cannot validate strategy effectiveness |
| **Limited AI** | Only post-hoc analysis | Not integrated into signal generation |

### 1.4 Technical Debt Analysis

**Strengths to Preserve:**
- ✅ Pure client-side architecture (no server required)
- ✅ Modular ES6 structure
- ✅ Real-time multi-source data integration
- ✅ Interactive Chart.js visualizations
- ✅ LocalStorage persistence

**Critical Refactoring Needs:**
- 🔴 Monolithic [`scoring.js`](../js/scoring.js) → Strategy pattern with regime specialization
- 🔴 Static [`config.js`](../js/config.js) → Dynamic configuration system
- 🔴 Basic [`indicators.js`](../js/indicators.js) → Comprehensive technical library
- 🔴 No backtesting → Walk-forward optimization framework

---

## 2. Target Architecture Design

### 2.1 System Architecture Overview

```mermaid
graph TB
    subgraph "Data Layer"
        API[Multi-Source APIs]
        Cache[IndexedDB Cache]
        Historical[Historical Data Store]
    end
    
    subgraph "Feature Engineering"
        Indicators[Technical Indicators]
        OnChain[On-Chain Metrics]
        Macro[Macro Indicators]
        Sentiment[Sentiment Analysis]
    end
    
    subgraph "Intelligence Layer"
        Regime[Regime Detection Engine]
        Strategy[Strategy Portfolio Manager]
        Risk[Dynamic Risk Engine]
        WFO[Walk-Forward Optimizer]
    end
    
    subgraph "Execution & Analytics"
        Signals[Signal Generator]
        Perf[Performance Analytics]
        Viz[Visualization Engine]
    end
    
    API --> Cache
    Cache --> Indicators
    Cache --> OnChain
    Cache --> Macro
    Cache --> Sentiment
    
    Indicators --> Regime
    OnChain --> Regime
    Macro --> Regime
    Sentiment --> Regime
    
    Regime --> Strategy
    Strategy --> Signals
    Signals --> Risk
    Risk --> Perf
    
    Historical --> WFO
    WFO --> Strategy
    
    Signals --> Viz
    Perf --> Viz
```

### 2.2 Core Components Design

#### 2.2.1 Regime Detection Engine (HMM-Based)

**Purpose**: Classify market states to select appropriate trading strategies

**Architecture**:
```javascript
// js/regime/hmm-detector.js
class HMMRegimeDetector {
    constructor(config) {
        this.states = ['BULL_TRENDING', 'BEAR_TRENDING', 'RANGING', 'HIGH_VOLATILITY'];
        this.features = [
            'returns_volatility',    // σ of returns
            'trend_strength',        // ADX
            'volume_profile',        // Volume analysis
            'on_chain_momentum'      // Network activity changes
        ];
        this.hmm = null;             // Hidden Markov Model
        this.currentRegime = null;
        this.confidence = 0;
    }
    
    async detectRegime(marketData) {
        // Feature extraction
        const features = this.extractFeatures(marketData);
        
        // HMM inference
        const regimeProbabilities = this.hmm.predict(features);
        
        // Regime classification with confidence
        const regime = this.classifyRegime(regimeProbabilities);
        
        return {
            regime: regime.state,
            confidence: regime.probability,
            metrics: regime.metrics,
            timestamp: Date.now()
        };
    }
    
    extractFeatures(data) {
        return {
            volatility: this.calculateVolatility(data.prices),
            trendStrength: this.calculateADX(data.ohlc),
            volumeProfile: this.analyzeVolume(data.volume),
            onChainMomentum: this.calculateNetworkMomentum(data.onchain)
        };
    }
}
```

**Key Features**:
- 4-state HMM: Bull Trending, Bear Trending, Ranging, High Volatility
- Multi-feature input: Volatility, ADX, Volume, On-chain
- Confidence scoring for regime transitions
- Persistence to avoid regime whipsawing

#### 2.2.2 Strategy Portfolio Manager

**Purpose**: Manage multiple specialist strategies, each optimized for specific regimes

**Architecture**:
```javascript
// js/strategy/portfolio-manager.js
class StrategyPortfolioManager {
    constructor() {
        this.strategies = {
            BULL_TRENDING: new MomentumBreakoutStrategy(),
            BEAR_TRENDING: new MeanReversionStrategy(),
            RANGING: new BollingerSqueezeStrategy(),
            HIGH_VOLATILITY: new VolatilityAdjustedStrategy()
        };
        this.activeStrategy = null;
        this.performanceTracker = new PerformanceTracker();
    }
    
    selectStrategy(regime) {
        const strategy = this.strategies[regime.regime];
        
        // Blend strategies during regime transitions
        if (regime.confidence < 0.7) {
            return this.blendStrategies(regime);
        }
        
        this.activeStrategy = strategy;
        return strategy;
    }
    
    generateSignal(marketData, regime) {
        const strategy = this.selectStrategy(regime);
        const signal = strategy.execute(marketData);
        
        // Track performance for walk-forward optimization
        this.performanceTracker.record(signal, regime);
        
        return {
            ...signal,
            strategy: strategy.name,
            regime: regime.regime,
            confidence: signal.strength * regime.confidence
        };
    }
    
    blendStrategies(regime) {
        // Weighted blend during uncertain regimes
        const weights = regime.probabilities;
        const signals = Object.entries(this.strategies).map(([name, strategy]) => ({
            signal: strategy.execute(marketData),
            weight: weights[name]
        }));
        
        return this.weightedAverage(signals);
    }
}
```

**Specialist Strategies**:
1. **Momentum Breakout** (Bull Trending): Trend-following with breakout confirmation
2. **Mean Reversion** (Bear Trending): Oversold bounce plays with strict stops
3. **Bollinger Squeeze** (Ranging): Range-bound trading with volatility breakout
4. **Volatility Adjusted** (High Volatility): Position sizing reduction, wider stops

#### 2.2.3 Data Integration Layer

**Purpose**: Unified interface for multi-source data with caching and normalization

**Architecture**:
```javascript
// js/data/integration-layer.js
class DataIntegrationLayer {
    constructor() {
        this.sources = {
            price: new PriceDataSource(),
            onchain: new OnChainDataSource(),
            derivatives: new DerivativesDataSource(),
            macro: new MacroDataSource(),
            sentiment: new SentimentDataSource()
        };
        this.cache = new IndexedDBCache();
        this.rateLimiter = new RateLimiter();
    }
    
    async fetchMultiTimeframe(symbol, timeframes = ['1h', '4h', '1d']) {
        const data = {};
        
        for (const tf of timeframes) {
            data[tf] = await this.cache.getOrFetch(
                `${symbol}_${tf}`,
                () => this.sources.price.fetch(symbol, tf),
                { ttl: this.getTTL(tf) }
            );
        }
        
        return data;
    }
    
    async fetchOnChainMetrics() {
        return {
            glassnode: await this.sources.onchain.fetchGlassnode([
                'SOPR',           // Spent Output Profit Ratio
                'MVRV',           // Market Value to Realized Value
                'NVT',            // Network Value to Transactions
                'active_addresses',
                'exchange_flows'
            ]),
            whalemap: await this.sources.onchain.fetchWhalemap(),
            custom: await this.calculateCustomMetrics()
        };
    }
    
    async fetchDerivativesData() {
        return {
            funding_rates: await this.sources.derivatives.fetchFunding(),
            open_interest: await this.sources.derivatives.fetchOI(),
            options: {
                iv: await this.sources.derivatives.fetchIV(),
                put_call_ratio: await this.sources.derivatives.fetchPCR(),
                max_pain: await this.sources.derivatives.fetchMaxPain()
            }
        };
    }
}
```

**Data Sources to Integrate**:

| Category | Provider | Metrics | Priority |
|----------|----------|---------|----------|
| **On-Chain** | Glassnode | SOPR, MVRV, NVT, Exchange Flows | High |
| **On-Chain** | CryptoQuant | Reserve Risk, Puell Multiple | High |
| **Derivatives** | Binance/Bybit | Funding Rates, Open Interest | High |
| **Derivatives** | Deribit | Options IV, Put/Call Ratio | Medium |
| **Macro** | FRED API | DXY, US10Y, M2 Supply | Medium |
| **Sentiment** | LunarCrush | Social metrics, AltRank | Low |
| **Sentiment** | Twitter API | Tweet sentiment, mentions | Low |

#### 2.2.4 Dynamic Risk Management Engine

**Purpose**: ATR-based stops, volatility-adjusted position sizing, and drawdown control

**Architecture**:
```javascript
// js/risk/dynamic-risk-manager.js
class DynamicRiskManager {
    constructor(config) {
        this.maxDrawdown = config.maxDrawdown || 0.15;
        this.riskPerTrade = config.riskPerTrade || 0.02;
        this.atrMultiplier = config.atrMultiplier || 2.0;
        this.volatilityWindow = 14;
    }
    
    calculatePositionSize(signal, marketData) {
        const accountSize = this.getAccountSize();
        const atr = this.calculateATR(marketData.ohlc);
        const volatilityAdjustment = this.getVolatilityAdjustment(atr);
        
        // Base position size
        const baseSize = accountSize * this.riskPerTrade;
        
        // Adjust for volatility (reduce size in high vol)
        const adjustedSize = baseSize * volatilityAdjustment;
        
        // Adjust for signal confidence
        const finalSize = adjustedSize * signal.confidence;
        
        return {
            size: finalSize,
            stopLoss: this.calculateStopLoss(signal.entry, atr),
            takeProfit: this.calculateTakeProfit(signal.entry, atr, signal.confidence),
            riskRewardRatio: this.calculateRR(signal)
        };
    }
    
    calculateStopLoss(entry, atr) {
        // ATR-based dynamic stop
        return entry - (atr * this.atrMultiplier);
    }
    
    getVolatilityAdjustment(currentATR) {
        const avgATR = this.getHistoricalAvgATR();
        const volatilityRatio = currentATR / avgATR;
        
        // Inverse relationship: higher vol = smaller position
        return Math.min(1, 1 / volatilityRatio);
    }
    
    checkDrawdownLimit(currentEquity) {
        const peak = this.getEquityPeak();
        const drawdown = (peak - currentEquity) / peak;
        
        if (drawdown >= this.maxDrawdown) {
            return {
                action: 'HALT_TRADING',
                message: `Max drawdown ${(drawdown*100).toFixed(1)}% reached`,
                resetRequired: true
            };
        }
        
        return { action: 'CONTINUE' };
    }
}
```

**Risk Features**:
- **ATR-Based Stops**: Dynamic stop-loss using Average True Range
- **Volatility Sizing**: Position size inversely proportional to volatility
- **Drawdown Control**: Automatic trading halt at threshold
- **Risk-Reward Optimization**: Minimum 2:1 RR ratio enforcement
- **Correlation Matrix**: Multi-asset position correlation limits

#### 2.2.5 Walk-Forward Optimization Framework

**Purpose**: Validate strategies on out-of-sample data, prevent overfitting

**Architecture**:
```javascript
// js/backtest/walk-forward-optimizer.js
class WalkForwardOptimizer {
    constructor(config) {
        this.inSamplePeriod = config.inSamplePeriod || 180; // days
        this.outSamplePeriod = config.outSamplePeriod || 60;
        this.stepSize = config.stepSize || 30;
        this.optimizationMetric = config.metric || 'sharpe_ratio';
    }
    
    async runWFO(strategy, historicalData) {
        const windows = this.createWindows(historicalData);
        const results = [];
        
        for (const window of windows) {
            // In-sample optimization
            const optimizedParams = await this.optimize(
                strategy,
                window.inSample,
                this.optimizationMetric
            );
            
            // Out-of-sample testing
            const performance = await this.backtest(
                strategy,
                window.outSample,
                optimizedParams
            );
            
            results.push({
                inSamplePeriod: window.inSample.period,
                outSamplePeriod: window.outSample.period,
                optimizedParams,
                performance,
                degradation: this.calculateDegradation(
                    window.inSample.performance,
                    performance
                )
            });
        }
        
        return this.analyzeWFOResults(results);
    }
    
    createWindows(data) {
        const windows = [];
        let start = 0;
        
        while (start + this.inSamplePeriod + this.outSamplePeriod <= data.length) {
            windows.push({
                inSample: {
                    data: data.slice(start, start + this.inSamplePeriod),
                    period: `${data[start].date} to ${data[start + this.inSamplePeriod - 1].date}`
                },
                outSample: {
                    data: data.slice(
                        start + this.inSamplePeriod,
                        start + this.inSamplePeriod + this.outSamplePeriod
                    ),
                    period: `${data[start + this.inSamplePeriod].date} to ${data[start + this.inSamplePeriod + this.outSamplePeriod - 1].date}`
                }
            });
            
            start += this.stepSize;
        }
        
        return windows;
    }
    
    async optimize(strategy, data, metric) {
        // Grid search or genetic algorithm for parameter optimization
        const paramGrid = strategy.getParameterGrid();
        let bestParams = null;
        let bestScore = -Infinity;
        
        for (const params of paramGrid) {
            const results = await this.backtest(strategy, data, params);
            const score = results.metrics[metric];
            
            if (score > bestScore) {
                bestScore = score;
                bestParams = params;
            }
        }
        
        return bestParams;
    }
    
    calculateDegradation(inSamplePerf, outSamplePerf) {
        // Measure performance degradation from IS to OOS
        const sharpeRatio = inSamplePerf.sharpe / outSamplePerf.sharpe;
        const returnRatio = inSamplePerf.totalReturn / outSamplePerf.totalReturn;
        
        return {
            sharpeRatio,
            returnRatio,
            acceptable: sharpeRatio > 0.7 && returnRatio > 0.6
        };
    }
}
```

**WFO Process**:
1. **Window Creation**: Rolling 180-day IS, 60-day OOS windows
2. **Parameter Optimization**: Grid search on IS data
3. **OOS Validation**: Test optimized params on OOS data
4. **Degradation Analysis**: Measure IS→OOS performance drop
5. **Robustness Check**: Accept if degradation < 30%

#### 2.2.6 Advanced Performance Analytics

**Purpose**: Institutional-quality risk-adjusted performance metrics

**Architecture**:
```javascript
// js/analytics/performance-analytics.js
class PerformanceAnalytics {
    constructor() {
        this.trades = [];
        this.equity = [];
        this.drawdowns = [];
    }
    
    calculateMetrics() {
        return {
            // Return Metrics
            totalReturn: this.calculateTotalReturn(),
            cagr: this.calculateCAGR(),
            
            // Risk Metrics
            sharpeRatio: this.calculateSharpe(),
            sortinoRatio: this.calculateSortino(),
            calmarRatio: this.calculateCalmar(),
            
            // Advanced Risk Metrics
            returnToCFVaR: this.calculateReturnToCFVaR(),
            dRatio: this.calculateDRatio(),
            ulcerIndex: this.calculateUlcerIndex(),
            
            // Trade Statistics
            winRate: this.calculateWinRate(),
            profitFactor: this.calculateProfitFactor(),
            avgRR: this.calculateAvgRiskReward(),
            
            // Drawdown Analysis
            maxDrawdown: this.calculateMaxDrawdown(),
            avgDrawdown: this.calculateAvgDrawdown(),
            drawdownDuration: this.calculateDrawdownDuration(),
            
            // Distribution Analysis
            expectancy: this.calculateExpectancy(),
            skewness: this.calculateSkewness(),
            kurtosis: this.calculateKurtosis()
        };
    }
    
    calculateCalmar() {
        // Calmar Ratio = CAGR / Max Drawdown
        const cagr = this.calculateCAGR();
        const maxDD = this.calculateMaxDrawdown();
        return cagr / Math.abs(maxDD);
    }
    
    calculateReturnToCFVaR() {
        // Return to Conditional-Flow-at-Risk Value
        const avgReturn = this.calculateAvgReturn();
        const cfVar = this.calculateCFVaR(0.05); // 5% threshold
        return avgReturn / Math.abs(cfVar);
    }
    
    calculateDRatio() {
        // D-Ratio: Downside deviation / Average return
        const returns = this.getReturns();
        const avgReturn = returns.reduce((a, b) => a + b) / returns.length;
        
        const downsideReturns = returns.filter(r => r < 0);
        const downsideDeviation = Math.sqrt(
            downsideReturns.reduce((sum, r) => sum + r * r, 0) / downsideReturns.length
        );
        
        return downsideDeviation / avgReturn;
    }
    
    calculateCFVaR(alpha) {
        // Conditional Flow-at-Risk Value
        const returns = this.getReturns().sort((a, b) => a - b);
        const cutoff = Math.floor(returns.length * alpha);
        const tailReturns = returns.slice(0, cutoff);
        
        return tailReturns.reduce((a, b) => a + b) / tailReturns.length;
    }
    
    generateReport() {
        const metrics = this.calculateMetrics();
        
        return {
            summary: {
                totalReturn: `${(metrics.totalReturn * 100).toFixed(2)}%`,
                sharpe: metrics.sharpeRatio.toFixed(2),
                calmar: metrics.calmarRatio.toFixed(2),
                maxDD: `${(metrics.maxDrawdown * 100).toFixed(2)}%`
            },
            detailed: metrics,
            charts: {
                equityCurve: this.generateEquityCurve(),
                drawdownChart: this.generateDrawdownChart(),
                returnDistribution: this.generateReturnDistribution()
            }
        };
    }
}
```

**Key Metrics**:
- **Calmar Ratio**: Risk-adjusted return (CAGR / Max DD)
- **Return-to-CF-VaR**: Tail risk measurement
- **D-Ratio**: Downside deviation analysis
- **Ulcer Index**: Drawdown pain measurement
- **Distribution Analysis**: Skewness, kurtosis, fat tails

---

## 3. Modular Design & File Structure

### 3.1 Proposed File Structure

```
BTCbuy-sell/
├── index.html
├── package.json                    # Dependencies
├── docs/
│   ├── ARCHITECTURE.md            # This document
│   └── API_DOCS.md                # API documentation
├── js/
│   ├── core/
│   │   ├── app.js                 # Main orchestrator
│   │   ├── state-manager.js       # Centralized state
│   │   └── event-bus.js           # Event system
│   │
│   ├── data/
│   │   ├── integration-layer.js   # Unified data interface
│   │   ├── sources/
│   │   │   ├── price-source.js    # OHLCV data
│   │   │   ├── onchain-source.js  # Glassnode, CryptoQuant
│   │   │   ├── derivatives-source.js # Funding, OI, Options
│   │   │   ├── macro-source.js    # DXY, rates, M2
│   │   │   └── sentiment-source.js # Social, news
│   │   ├── cache/
│   │   │   └── indexeddb-cache.js # Browser-based caching
│   │   └── transformers/
│   │       ├── normalizer.js      # Data normalization
│   │       └── aggregator.js      # Multi-timeframe aggregation
│   │
│   ├── features/
│   │   ├── technical/
│   │   │   ├── indicators.js      # Enhanced indicators
│   │   │   ├── oscillators.js     # RSI, Stoch, Williams %R
│   │   │   ├── trend.js           # ADX, Ichimoku, Supertrend
│   │   │   ├── volatility.js      # ATR, Keltner, Donchian
│   │   │   └── volume.js          # OBV, VWAP, Volume Profile
│   │   ├── onchain/
│   │   │   ├── glassnode.js       # SOPR, MVRV, NVT
│   │   │   ├── whalemap.js        # Whale activity
│   │   │   └── custom-metrics.js  # Proprietary indicators
│   │   ├── derivatives/
│   │   │   ├── funding.js         # Funding rate analysis
│   │   │   ├── oi-analysis.js     # Open Interest
│   │   │   └── options.js         # IV, PCR, Max Pain
│   │   ├── macro/
│   │   │   └── correlations.js    # Macro correlations
│   │   └── sentiment/
│   │       ├── social.js          # Twitter, Reddit
│   │       └── news.js            # News sentiment
│   │
│   ├── regime/
│   │   ├── hmm-detector.js        # HMM regime detection
│   │   ├── feature-extractor.js   # Regime features
│   │   ├── regime-classifier.js   # Classification logic
│   │   └── models/
│   │       └── hmm-model.js       # HMM implementation
│   │
│   ├── strategy/
│   │   ├── portfolio-manager.js   # Strategy orchestration
│   │   ├── base-strategy.js       # Abstract strategy class
│   │   ├── strategies/
│   │   │   ├── momentum-breakout.js
│   │   │   ├── mean-reversion.js
│   │   │   ├── bollinger-squeeze.js
│   │   │   └── volatility-adjusted.js
│   │   ├── signal-generator.js    # Unified signal generation
│   │   └── confluence.js          # Multi-indicator confluence
│   │
│   ├── risk/
│   │   ├── dynamic-risk-manager.js # Main risk engine
│   │   ├── position-sizer.js      # Volatility-adjusted sizing
│   │   ├── stop-calculator.js     # ATR-based stops
│   │   ├── drawdown-manager.js    # Drawdown control
│   │   └── correlation-matrix.js  # Multi-asset correlation
│   │
│   ├── backtest/
│   │   ├── walk-forward-optimizer.js # WFO framework
│   │   ├── backtester.js          # Core backtesting engine
│   │   ├── parameter-optimizer.js # Grid/genetic optimization
│   │   └── monte-carlo.js         # Monte Carlo simulation
│   │
│   ├── analytics/
│   │   ├── performance-analytics.js # Advanced metrics
│   │   ├── trade-analyzer.js      # Trade statistics
│   │   ├── risk-metrics.js        # Risk calculations
│   │   └── report-generator.js    # PDF/HTML reports
│   │
│   ├── ml/
│   │   ├── model-manager.js       # ML model orchestration
│   │   ├── models/
│   │   │   ├── lstm-predictor.js  # Price prediction
│   │   │   ├── rf-classifier.js   # Pattern recognition
│   │   │   └── ensemble.js        # Model ensemble
│   │   └── training/
│   │       └── trainer.js         # Model training pipeline
│   │
│   ├── ui/
│   │   ├── components/
│   │   │   ├── dashboard.js       # Main dashboard
│   │   │   ├── charts.js          # Chart components
│   │   │   ├── regime-display.js  # Regime visualization
│   │   │   └── analytics-panel.js # Analytics display
│   │   └── utils/
│   │       └── formatters.js      # UI formatters
│   │
│   ├── config/
│   │   ├── dynamic-config.js      # Runtime configuration
│   │   ├── api-config.js          # API endpoints
│   │   ├── strategy-config.js     # Strategy parameters
│   │   └── risk-config.js         # Risk parameters
│   │
│   └── utils/
│       ├── math.js                # Mathematical utilities
│       ├── statistics.js          # Statistical functions
│       ├── validation.js          # Data validation
│       └── logger.js              # Logging system
│
└── tests/
    ├── unit/
    ├── integration/
    └── backtest/
```

### 3.2 Module Interfaces & Dependencies

#### Core Module Dependencies

```mermaid
graph TB
    App[app.js] --> State[state-manager.js]
    App --> EventBus[event-bus.js]
    
    State --> Integration[integration-layer.js]
    Integration --> Sources[Data Sources]
    Integration --> Cache[indexeddb-cache.js]
    
    Sources --> Features[Feature Engineering]
    Features --> Regime[hmm-detector.js]
    
    Regime --> Strategy[portfolio-manager.js]
    Strategy --> Risk[dynamic-risk-manager.js]
    
    Strategy --> Backtest[walk-forward-optimizer.js]
    Backtest --> Analytics[performance-analytics.js]
    
    Analytics --> UI[UI Components]
    Risk --> UI
```

#### Key Interface Contracts

**1. Data Source Interface**:
```typescript
interface IDataSource {
    fetch(symbol: string, timeframe: string, options?: FetchOptions): Promise<MarketData>;
    validate(data: any): ValidationResult;
    normalize(data: any): NormalizedData;
}
```

**2. Strategy Interface**:
```typescript
interface IStrategy {
    name: string;
    execute(marketData: MarketData): Signal;
    getParameterGrid(): ParameterGrid;
    optimize(data: HistoricalData, metric: string): OptimizedParams;
}
```

**3. Signal Interface**:
```typescript
interface Signal {
    action: 'BUY' | 'SELL' | 'HOLD';
    strength: number;         // 0-1
    confidence: number;       // 0-1
    entry: number;
    targets: number[];
    metadata: {
        strategy: string;
        regime: string;
        indicators: object;
    };
}
```

---

## 4. Data Flow Architecture

### 4.1 Data Transformation Pipeline

```mermaid
graph LR
    A[Raw APIs] --> B[Integration Layer]
    B --> C[Cache Layer]
    C --> D[Normalization]
    D --> E[Feature Engineering]
    E --> F[Regime Detection]
    F --> G[Strategy Selection]
    G --> H[Signal Generation]
    H --> I[Risk Management]
    I --> J[Execution]
    J --> K[Performance Tracking]
```

### 4.2 Real-Time Data Flow

**Phase 1: Data Collection** (Every 1-5 minutes)
```javascript
// Scheduled data refresh
const dataFlow = async () => {
    // 1. Fetch multi-source data in parallel
    const [price, onchain, derivatives, macro, sentiment] = await Promise.all([
        dataLayer.fetchMultiTimeframe('BTC', ['1h', '4h', '1d']),
        dataLayer.fetchOnChainMetrics(),
        dataLayer.fetchDerivativesData(),
        dataLayer.fetchMacroIndicators(),
        dataLayer.fetchSentimentData()
    ]);
    
    // 2. Cache with TTL
    await cache.store({ price, onchain, derivatives, macro, sentiment });
    
    // 3. Normalize and validate
    const normalized = normalizer.process({ price, onchain, derivatives, macro, sentiment });
    
    return normalized;
};
```

**Phase 2: Feature Engineering** (On data update)
```javascript
const featureFlow = async (data) => {
    // 1. Calculate technical indicators (all timeframes)
    const technical = {
        '1h': technicalEngine.calculate(data.price['1h']),
        '4h': technicalEngine.calculate(data.price['4h']),
        '1d': technicalEngine.calculate(data.price['1d'])
    };
    
    // 2. Process on-chain metrics
    const onchainFeatures = onchainEngine.process(data.onchain);
    
    // 3. Derivatives analysis
    const derivativesFeatures = derivativesEngine.analyze(data.derivatives);
    
    // 4. Macro correlations
    const macroFeatures = macroEngine.correlate(data.macro, data.price);
    
    // 5. Sentiment scoring
    const sentimentFeatures = sentimentEngine.score(data.sentiment);
    
    return { technical, onchainFeatures, derivativesFeatures, macroFeatures, sentimentFeatures };
};
```

**Phase 3: Intelligence Processing** (On feature update)
```javascript
const intelligenceFlow = async (features) => {
    // 1. Detect market regime
    const regime = await regimeDetector.detectRegime(features);
    
    // 2. Select appropriate strategy
    const strategy = strategyManager.selectStrategy(regime);
    
    // 3. Generate signal
    const signal = await strategy.execute(features);
    
    // 4. Apply risk management
    const position = riskManager.calculatePositionSize(signal, features);
    
    return { regime, signal, position };
};
```

### 4.3 Caching Strategy

**IndexedDB Schema**:
```javascript
const cacheSchema = {
    stores: {
        marketData: {
            keyPath: 'id',
            indexes: ['symbol', 'timeframe', 'timestamp'],
            ttl: {
                '1m': 60,      // 1 minute
                '5m': 300,     // 5 minutes
                '1h': 3600,    // 1 hour
                '1d': 86400    // 1 day
            }
        },
        features: {
            keyPath: 'timestamp',
            indexes: ['regime', 'strategy'],
            ttl: 3600
        },
        backtestResults: {
            keyPath: 'id',
            indexes: ['strategy', 'date'],
            ttl: 604800  // 1 week
        }
    }
};
```

---

## 5. Implementation Phases

### Phase 1: Foundation & Risk Management (Weeks 1-3)

**Objectives**:
- ✅ Walk-forward optimization framework
- ✅ Advanced performance metrics
- ✅ Dynamic risk management

**Deliverables**:
1. **WFO Framework** ([`js/backtest/walk-forward-optimizer.js`](js/backtest/walk-forward-optimizer.js))
   - Rolling window backtesting
   - Parameter optimization
   - OOS validation
   
2. **Performance Analytics** ([`js/analytics/performance-analytics.js`](js/analytics/performance-analytics.js))
   - Calmar ratio calculation
   - Return-to-CF-VaR
   - D-Ratio implementation
   - Report generation
   
3. **Dynamic Risk Manager** ([`js/risk/dynamic-risk-manager.js`](js/risk/dynamic-risk-manager.js))
   - ATR-based stop loss
   - Volatility-adjusted position sizing
   - Drawdown control

**Success Criteria**:
- WFO runs successfully on historical data
- Performance metrics match industry standards
- Risk limits prevent excessive drawdowns

### Phase 2: Data Integration & Features (Weeks 4-6)

> **Status: Planned — stub modules removed, to be re-implemented in a future release.**
> The deliverables listed below (Glassnode/CryptoQuant on-chain integration, derivatives data sources, macro correlations, sentiment modules, and the full multi-source feature engineering pipeline) have not been implemented. Placeholder stub files that previously existed in `js/data/`, `js/features/onchain/`, `js/features/derivatives/`, `js/features/macro/`, and `js/features/sentiment/` were removed to keep the codebase free of non-functional dead code. These integrations remain part of the long-term roadmap.

**Objectives**:
- ⬜ Multi-source data integration
- ⬜ Comprehensive feature engineering
- ⬜ Caching implementation

**Deliverables**:
1. **Data Integration Layer** ([`js/data/integration-layer.js`](js/data/integration-layer.js))
   - API connectors for 5+ new sources
   - IndexedDB caching
   - Rate limiting
   
2. **Enhanced Indicators** ([`js/features/technical/`](js/features/technical/))
   - 20+ technical indicators
   - Multi-timeframe support
   - Divergence detection
   
3. **On-Chain Module** ([`js/features/onchain/`](js/features/onchain/))
   - Glassnode integration
   - SOPR, MVRV, NVT calculations
   - Whale tracking

**Success Criteria**:
- All data sources integrated and cached
- Feature library expanded 5x
- Multi-timeframe analysis operational

### Phase 3: Regime Detection & Strategies (Weeks 7-9)

> **Status: Planned — not yet implemented.**

**Objectives**:
- ⬜ HMM regime detection
- ⬜ Specialist strategies per regime
- ⬜ Strategy portfolio management

**Deliverables**:
1. **HMM Regime Detector** ([`js/regime/hmm-detector.js`](js/regime/hmm-detector.js))
   - 4-state HMM implementation
   - Feature extraction
   - Confidence scoring
   
2. **Strategy Portfolio** ([`js/strategy/`](js/strategy/))
   - Base strategy class
   - 4 specialist strategies
   - Strategy blending logic
   
3. **Signal Generator** ([`js/strategy/signal-generator.js`](js/strategy/signal-generator.js))
   - Multi-indicator confluence
   - Signal strength calculation
   - Metadata enrichment

**Success Criteria**:
- Regime detection accuracy >70%
- Each strategy optimized for its regime
- Signal quality improves vs baseline

### Phase 4: Advanced Intelligence (Weeks 10-12)

> **Status: Planned — not yet implemented.**

**Objectives**:
- ⬜ Full HMM training pipeline
- ⬜ NLP sentiment analysis
- ⬜ Complete system integration

**Deliverables**:
1. **ML Pipeline** ([`js/ml/`](js/ml/))
   - LSTM price predictor
   - Random Forest classifier
   - Model ensemble
   
2. **Sentiment Engine** ([`js/features/sentiment/`](js/features/sentiment/))
   - Twitter sentiment analysis
   - News NLP processing
   - Social metrics aggregation
   
3. **Full System Integration**
   - End-to-end testing
   - Performance optimization
   - Documentation completion

**Success Criteria**:
- ML models improve signal accuracy >10%
- Sentiment adds predictive value
- System processes data in <30 seconds
- Full backtesting shows positive alpha

### Recent Implementation Notes (Current Release)

The following improvements were made to the existing Phase 1 codebase:

**Advanced Settings Panel** (`js/settings.js`): A user-facing Settings modal was added that exposes `SCORING_CONFIG` (indicator weights for RSI, MACD, Bollinger, volume, on-chain, sentiment, and AI) and `RISK_CONFIG` (max portfolio risk %, stop-loss %, take-profit %, max drawdown %) for direct in-browser tuning. Values are persisted to `localStorage` and applied at runtime without requiring a code change.

**Centralized Configuration** (`js/config.js`): All scoring weights and risk thresholds that were previously scattered across `scoring.js` and other modules have been consolidated into `SCORING_CONFIG` and `RISK_CONFIG` objects in `config.js`. This is the single source of truth read by both the scoring engine and the settings panel.

**Bug Fixes**:
- *RSI Wilder's smoothing*: The RSI calculation in `js/indicators.js` was corrected to use Wilder's exponential moving average (smoothing factor `1/period`) instead of a simple average, bringing it in line with the standard definition.
- *Backtester math*: Division-by-zero and floating-point edge cases in the backtester's return and drawdown calculations were resolved.
- *CoinGecko OHLC*: The OHLC data parser in `js/api.js` was fixed to correctly map CoinGecko's array field order (`[timestamp, open, high, low, close]`), which had previously caused misaligned candlestick data.

### Implementation Timeline

```mermaid
gantt
    title Implementation Phases
    dateFormat YYYY-MM-DD
    section Phase 1
    WFO Framework           :2025-01-01, 7d
    Performance Analytics   :2025-01-08, 7d
    Dynamic Risk Management :2025-01-15, 7d
    
    section Phase 2
    Data Integration       :2025-01-22, 7d
    Feature Engineering    :2025-01-29, 7d
    Caching Layer         :2025-02-05, 7d
    
    section Phase 3
    HMM Regime Detection  :2025-02-12, 7d
    Strategy Development  :2025-02-19, 7d
    Portfolio Management  :2025-02-26, 7d
    
    section Phase 4
    ML Pipeline           :2025-03-05, 7d
    Sentiment Analysis    :2025-03-12, 7d
    System Integration    :2025-03-19, 7d
```

---

## 6. Technology Stack

### 6.1 Core Dependencies (package.json)

```json
{
  "name": "btc-institutional-trading-system",
  "version": "2.0.0",
  "type": "module",
  "dependencies": {
    "@tensorflow/tfjs": "^4.17.0",
    "@tensorflow/tfjs-node": "^4.17.0",
    "chart.js": "^4.4.0",
    "chartjs-plugin-zoom": "^2.0.1",
    "dexie": "^3.2.4",
    "axios": "^1.6.5",
    "lodash-es": "^4.17.21",
    "date-fns": "^3.0.6",
    "decimal.js": "^10.4.3",
    "compromise": "^14.11.0",
    "sentiment": "^5.0.2"
  },
  "devDependencies": {
    "vite": "^5.0.11",
    "vitest": "^1.2.0",
    "@vitest/ui": "^1.2.0",
    "eslint": "^8.56.0",
    "prettier": "^3.1.1",
    "typescript": "^5.3.3"
  }
}
```

### 6.2 External APIs & Providers

| Service | Purpose | Cost | API Docs |
|---------|---------|------|----------|
| **Glassnode** | On-chain metrics | $39-799/mo | [docs](https://docs.glassnode.com) |
| **CryptoQuant** | On-chain data | $49-999/mo | [docs](https://docs.cryptoquant.com) |
| **Binance** | Derivatives data | Free (rate limited) | [docs](https://binance-docs.github.io) |
| **Deribit** | Options data | Free (rate limited) | [docs](https://docs.deribit.com) |
| **FRED** | Macro indicators | Free | [docs](https://fred.stlouisfed.org/docs/api) |
| **LunarCrush** | Social metrics | $49-999/mo | [docs](https://lunarcrush.com/developers) |
| **Twitter API** | Sentiment | $100-5000/mo | [docs](https://developer.twitter.com/en/docs) |

### 6.3 Libraries & Frameworks

**Data Processing**:
- **TensorFlow.js**: ML model training and inference
- **Decimal.js**: Precise financial calculations
- **Lodash**: Utility functions
- **Date-fns**: Date manipulation

**Storage**:
- **Dexie.js**: IndexedDB wrapper for caching
- **LocalStorage**: User preferences

**Charting**:
- **Chart.js**: Base charting library
- **Chartjs-plugin-zoom**: Interactive zooming

**NLP & Sentiment**:
- **Compromise**: Natural language processing
- **Sentiment**: Sentiment analysis

**Testing**:
- **Vitest**: Unit and integration testing
- **Vitest UI**: Test visualization

### 6.4 Build & Development Tools

**Build System**:
```javascript
// vite.config.js
import { defineConfig } from 'vite';

export default defineConfig({
    build: {
        target: 'es2020',
        rollupOptions: {
            output: {
                manualChunks: {
                    'vendor': ['chart.js', 'dexie'],
                    'ml': ['@tensorflow/tfjs'],
                    'strategy': ['./js/strategy/**'],
                    'data': ['./js/data/**']
                }
            }
        }
    },
    optimizeDeps: {
        include: ['@tensorflow/tfjs', 'chart.js']
    }
});
```

**ESLint Configuration**:
```javascript
// .eslintrc.js
module.exports = {
    env: {
        browser: true,
        es2021: true
    },
    extends: ['eslint:recommended'],
    parserOptions: {
        ecmaVersion: 2021,
        sourceType: 'module'
    },
    rules: {
        'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        'prefer-const': 'error'
    }
};
```

---

## 7. Migration Strategy

### 7.1 Backward Compatibility

**Preserve Existing Functionality**:
- Keep current [`scoring.js`](../js/scoring.js) as fallback
- Maintain existing UI components
- Gradual feature flag rollout

**Feature Flags**:
```javascript
const FEATURES = {
    REGIME_DETECTION: true,
    ADVANCED_RISK: true,
    ML_PREDICTIONS: false,  // Gradual rollout
    WFO_BACKTEST: true
};
```

### 7.2 Data Migration

**LocalStorage → IndexedDB**:
```javascript
// Migration script
async function migrateStorage() {
    const oldLog = localStorage.getItem('btcBuySignalLog');
    if (oldLog) {
        const cache = new IndexedDBCache();
        await cache.store('historical_signals', JSON.parse(oldLog));
        localStorage.removeItem('btcBuySignalLog'); // Clean up
    }
}
```

### 7.3 Testing Strategy

**Test Pyramid**:
```
        /\
       /  \  E2E Tests (5%)
      /____\  
     /      \ Integration Tests (15%)
    /________\
   /          \ Unit Tests (80%)
  /____________\
```

**Unit Tests** ([`tests/unit/`](tests/unit/)):
- Individual indicator calculations
- Risk calculations
- Utility functions

**Integration Tests** ([`tests/integration/`](tests/integration/)):
- Data pipeline flow
- Strategy execution
- Cache operations

**Backtest Tests** ([`tests/backtest/`](tests/backtest/)):
- WFO validation
- Strategy performance
- Risk metrics accuracy

---

## 8. Performance Considerations

### 8.1 Optimization Targets

| Metric | Target | Current | Strategy |
|--------|--------|---------|----------|
| Data Refresh | <30s | ~15s | Parallel API calls, caching |
| Regime Detection | <5s | N/A | Pre-computed features, HMM optimization |
| Signal Generation | <2s | <1s | Efficient indicator calculation |
| UI Render | <100ms | <50ms | Virtual scrolling, lazy loading |
| Cache Hit Rate | >80% | N/A | Smart TTL, prefetching |

### 8.2 Code Splitting Strategy

**Lazy Load Modules**:
```javascript
// Dynamic imports for heavy modules
const loadML = () => import('./js/ml/model-manager.js');
const loadBacktest = () => import('./js/backtest/walk-forward-optimizer.js');

// Load on demand
if (userWantsBacktest) {
    const { WalkForwardOptimizer } = await loadBacktest();
}
```

### 8.3 Memory Management

**Cache Size Limits**:
- Max 100MB IndexedDB storage
- Auto-cleanup of old data (>30 days)
- Compression for historical data

---

## 9. Security Considerations

### 9.1 API Key Management

**Secure Storage**:
```javascript
// Encrypt API keys in localStorage
class SecureStorage {
    static encrypt(value, key) {
        // Use Web Crypto API
        return crypto.subtle.encrypt(algorithm, key, value);
    }
    
    static async storeAPIKey(key) {
        const encrypted = await this.encrypt(key, this.getMasterKey());
        localStorage.setItem('enc_api_key', encrypted);
    }
}
```

### 9.2 Data Validation

**Input Sanitization**:
```javascript
class DataValidator {
    static validatePrice(price) {
        if (typeof price !== 'number' || price <= 0 || price > 1000000) {
            throw new ValidationError('Invalid price data');
        }
        return true;
    }
    
    static sanitizeAPIResponse(data) {
        // Remove malicious code, validate schema
        return sanitized;
    }
}
```

---

## 10. Monitoring & Observability

### 10.1 Logging System

```javascript
// js/utils/logger.js
class Logger {
    static levels = {
        ERROR: 0,
        WARN: 1,
        INFO: 2,
        DEBUG: 3
    };
    
    static log(level, message, context = {}) {
        const entry = {
            timestamp: Date.now(),
            level,
            message,
            context,
            stackTrace: level === 'ERROR' ? new Error().stack : null
        };
        
        this.persist(entry);
        this.send(entry); // Optional: Send to monitoring service
    }
}
```

### 10.2 Performance Monitoring

**Key Metrics to Track**:
- API response times
- Indicator calculation duration
- Cache hit/miss rates
- Signal generation latency
- Memory usage
- Error rates

---

## 11. Documentation Requirements

### 11.1 Developer Documentation

- **Architecture diagrams** (this document)
- **API documentation** (JSDoc comments)
- **Setup guide** (README.md)
- **Contributing guidelines** (CONTRIBUTING.md)

### 11.2 User Documentation

- **Trading strategy explanations**
- **Risk management guide**
- **Interpretation of metrics**
- **Troubleshooting guide**

---

## Conclusion

This architecture transforms the Bitcoin trading application from a basic signal generator into an institutional-grade adaptive trading system by addressing all 10 critical weaknesses:

✅ **Adaptive Weighting** - HMM regime detection with specialist strategies  
✅ **Indicator Diversity** - 50+ technical, on-chain, derivatives, macro indicators  
✅ **Regime Detection** - 4-state HMM with confidence scoring  
✅ **Advanced On-Chain** - SOPR, MVRV, NVT, whale tracking  
✅ **Multi-Timeframe** - 1h, 4h, 1d confluence analysis  
✅ **Dynamic Thresholds** - ATR-based, volatility-adjusted parameters  
✅ **Divergence Detection** - Price/indicator divergence module  
✅ **Advanced Scoring** - Regime-specific strategies, confluence logic  
✅ **Backtesting Framework** - Walk-forward optimization with OOS validation  
✅ **Full AI Integration** - ML models, sentiment analysis, ensemble predictions  

**Next Steps**:
1. Review and approve architecture design
2. Begin Phase 1 implementation (WFO, metrics, risk)
3. Iterative development with continuous testing
4. Progressive feature rollout with monitoring

The modular design enables phased implementation while maintaining backward compatibility, allowing the system to evolve incrementally toward institutional quality.