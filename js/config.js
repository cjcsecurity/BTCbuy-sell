// Bitcoin Smart HODL Buy Signal - Configuration

export const API_ENDPOINTS = {
    // 120 daily closes: the 60-day chart window plus 50 days of warm-up, so the
    // SMA50 overlay spans the whole chart and MACD's EMAs have settled
    COINGECKO_MARKET_CHART: 'https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=120&interval=daily',
    FEAR_AND_GREED: 'https://api.alternative.me/fng/?limit=1',
    // CoinGecko's free OHLC endpoint returns 4-DAY candles for days > 30, so we
    // request 30 days of 4-hour candles and aggregate them into daily bars.
    COINGECKO_OHLC: 'https://api.coingecko.com/api/v3/coins/bitcoin/ohlc?vs_currency=usd&days=30',
    MEMPOOL_FEES: 'https://mempool.space/api/v1/fees/recommended',
    MEMPOOL_STATS: 'https://mempool.space/api/mempool',
    COINPAPRIKA_TICKER: 'https://api.coinpaprika.com/v1/tickers/btc-bitcoin',
    // blockchain.info/q/24hrtransactioncount started returning 0; the stats
    // endpoint carries the same 24h count as `n_tx`.
    BLOCKCHAIN_STATS: 'https://api.blockchain.info/stats',
    BLOCKCHAIN_UNCONFIRMED: 'https://blockchain.info/q/unconfirmedcount?cors=true',
    OPENROUTER: 'https://openrouter.ai/api/v1/chat/completions',
    OPENROUTER_MODELS: 'https://openrouter.ai/api/v1/models'
};

/**
 * Mempool congestion mapping: mempool vsize (MvB) -> 0-100 where 100 = empty.
 * A mempool of CENTER_MB scores 50; RANGE_MB controls how quickly it falls off.
 */
export const MEMPOOL_CONGESTION = {
    centerMB: 50,
    rangeMB: 20
};

export const RISK_DESCRIPTIONS = {
    Conservative: 'Scores 15% lower, and weak readings are marked down further. Buy signals come later, sell signals sooner.',
    Balanced: 'Scores shown as calculated.',
    Aggressive: 'Scores 15% higher. Buy signals come sooner, sell signals later.'
};

export const RISK_THRESHOLDS = {
    Conservative: { min: 70, multiplier: 0.85 },
    Balanced: { min: 50, multiplier: 1.0 },
    Aggressive: { min: 35, multiplier: 1.15 }
};

/**
 * Scoring weights and thresholds — read by scoring.js
 * All magic numbers centralized here for transparency and UI configurability
 */
export const SCORING_CONFIG = {
    momentum: {
        macdWeight: 10,
        rsiWeight: 8,
        mempoolWeight: 7,
        rsiCenter: 30,
        rsiRange: 10          // was 20 — steeper sigmoid for better RSI extreme differentiation
    },
    trend: {
        smaRatioWeight: 13,   // was 10 — absorbed weight from removed RSI
        smaCenter: 0.95,
        smaRange: 0.1,
        bollingerWeight: 12,  // was 10 — absorbed remaining RSI weight
        bbCenter: 20,
        bbRange: 30
        // rsiWeight removed — RSI now only in momentum to prevent double-counting
    },
    sentiment: {
        fngWeight: 20,
        fngCenter: 25,
        fngRange: 30,
        volumeWeight: 5,
        volumeNormalizer: 30000000000,
        // Reddit sentiment (Camoufox-fed, see scripts/fetch_sentiment.mjs).
        // Blend weight is applied within the sentiment sub-score: 0 disables
        // Reddit input entirely, 1.0 replaces F&G+volume with Reddit alone.
        // Default 0.15 keeps Reddit a minor influence on the 0-25 sentiment slot.
        redditBlendWeight: 0.15
    },
    onchain: {
        activityWeight: 10,
        activityNormalizer: 400000,
        unconfirmedWeight: 8,
        unconfirmedRange: 50000,
        feeWeight: 7,
        feeRange: 50
    }
};

// Every localStorage key the app writes, in one place so export/import and
// the modules that own each key cannot drift apart.
export const STORAGE_KEYS = {
    LOG: 'btcBuySignalLog',
    API_KEY: '_bsc_t',
    AI_MODEL: '_bsc_m',
    SETTINGS: 'btc_user_settings',
    ALERT_RULES: 'btc_alert_rules',
    ALERT_HISTORY: 'btc_alert_history',
    AUTO_REFRESH: 'btc_auto_refresh_interval',
    RISK_MODE: 'btc_risk_mode'
};

// Fallback models in case the OpenRouter model list cannot be fetched.
// IDs verified against https://openrouter.ai/api/v1/models (2026-12).
export const FALLBACK_AI_MODELS = [
    { id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet 5.5', provider: 'Anthropic', recommended: true },
    { id: 'openai/gpt-5.6-terra', name: 'GPT-5.6 Terra', provider: 'Openai' },
    { id: 'google/gemini-3.8-flash', name: 'Gemini 3.8 Flash', provider: 'Google' },
    { id: 'deepseek/deepseek-v4-pro', name: 'DeepSeek V4 Pro', provider: 'Deepseek' }
];

// Default recommended model (the previous default, claude-3.5-sonnet, was
// retired from OpenRouter, which made AI analysis fail out of the box).
export const DEFAULT_AI_MODEL = 'anthropic/claude-sonnet-5.5';

// ====== PHASE 1: INSTITUTIONAL-GRADE FEATURES ======

/**
 * Feature flags for Phase 1 implementation
 * Enable/disable advanced features independently
 */
export const FEATURES = {
    // Walk-Forward Optimization
    ENABLE_WFO: true,                    // Enable walk-forward backtesting
    ENABLE_ADVANCED_METRICS: true,       // Enable institutional metrics (Calmar, CF-VaR, D-Ratio)
    ENABLE_DYNAMIC_RISK: true,           // Enable ATR-based dynamic risk management
    
    // Backtesting features
    ENABLE_MONTE_CARLO: true,            // Enable Monte Carlo simulation
    ENABLE_PARAMETER_OPT: true,          // Enable parameter optimization
    
    // UI features
    SHOW_BACKTEST_PANEL: true,           // Show backtesting UI panel
    SHOW_ADVANCED_METRICS: true,         // Display advanced metrics in UI
    SHOW_RISK_PARAMS: true               // Show current risk parameters
};

/**
 * Walk-Forward Optimization Configuration
 */
export const WFO_CONFIG = {
    inSampleDays: 180,                   // 6 months in-sample period
    outSampleDays: 60,                   // 2 months out-of-sample validation
    stepDays: 30,                        // 1 month step size
    optimizationMethod: 'grid',          // 'grid' or 'bayesian'
    optimizationMetric: 'sharpeRatio',   // Metric to optimize
    minDataPoints: 100                   // Minimum data required
};

/**
 * Dynamic Risk Management Configuration
 */
export const RISK_CONFIG = {
    maxDrawdown: 0.15,                   // 15% maximum drawdown before halt
    riskPerTrade: 0.02,                  // 2% risk per trade
    atrMultiplier: 2.0,                  // 2x ATR for stop loss
    atrPeriod: 14,                       // 14-period ATR
    minRiskReward: 1.5,                  // Minimum 1.5:1 risk/reward
    maxPositionSize: 0.25,               // Maximum 25% of capital per position
    volatilityAdjustment: true,          // Enable volatility-based sizing
    drawdownHalt: true,                  // Halt trading at max drawdown
    // Volatility regime thresholds (ATR ratio to historical average)
    volExtremeThreshold: 1.5,
    volHighThreshold: 1.2,
    volLowThreshold: 0.8,
    volExtremeMultiplier: 0.5,
    volHighMultiplier: 0.7,
    volNormalMultiplier: 1.0,
    volLowMultiplier: 1.2,
    // Streak and correlation adjustments
    streakReductionPerLoss: 0.2,
    maxStreakReduction: 0.6,
    correlationMaxReduction: 0.5,
    maxTotalExposure: 0.5
};

/**
 * Backtesting Configuration
 */
export const BACKTEST_CONFIG = {
    initialCapital: 10000,               // Starting capital for backtests
    commission: 0.001,                   // 0.1% commission per trade
    slippage: 0.0005,                    // 0.05% slippage
    positionSize: 0.1,                   // 10% of capital per trade (if not using dynamic sizing)
    stopLossATRMultiplier: 2.0,          // ATR multiplier for stops
    takeProfitATRMultiplier: 3.0         // ATR multiplier for targets
};

/**
 * Parameter Optimization Grids
 * Define parameter ranges for optimization
 */
export const PARAMETER_GRIDS = {
    // RSI parameters
    rsi: {
        period: [10, 14, 20],
        oversold: [20, 25, 30],
        overbought: [70, 75, 80]
    },
    
    // MACD parameters
    macd: {
        fast: [8, 12, 16],
        slow: [21, 26, 30],
        signal: [7, 9, 11]
    },
    
    // Bollinger Bands
    bollinger: {
        period: [15, 20, 25],
        stdDev: [1.5, 2.0, 2.5]
    },
    
    // Moving averages
    sma: {
        short: [20, 50, 100],
        long: [100, 150, 200]
    }
};

/**
 * Advanced Metrics Configuration
 */
export const METRICS_CONFIG = {
    riskFreeRate: 0.02,                  // 2% annual risk-free rate
    tradingPeriodsPerYear: 365,          // Daily trading
    cfVarAlpha: 0.05,                    // 5% for CF-VaR (95% confidence)
    reportFormat: 'object'               // 'object', 'html', or 'text'
};

/**
 * Storage Keys for Phase 1
 */
export const PHASE1_STORAGE_KEYS = {
    WFO_RESULTS: 'wfo_results',
    BACKTEST_RESULTS: 'backtest_results',
    OPTIMIZATION_RESULTS: 'optimization_results',
    ATR_CACHE: 'atr_cache',
    RISK_STATE: 'risk_manager_state'
};

// ====== PHASE 2: DATA INTEGRATION & FEATURE ENGINEERING ======

// Phase 2 feature flags — stubs removed, kept commented for future re-add
// export const PHASE2_FEATURES = {
//     ENABLE_MULTI_TIMEFRAME: true,
//     ENABLE_ONCHAIN: true,
//     ENABLE_DERIVATIVES: true,
//     ENABLE_MACRO: true,
//     ENABLE_SENTIMENT: true,
//     ENABLE_CACHING: true,
//     ENABLE_TECHNICAL_FEATURES: true,
//     SHOW_ONCHAIN_PANEL: true,
//     SHOW_DERIVATIVES_PANEL: true,
//     SHOW_MACRO_PANEL: true,
//     SHOW_SENTIMENT_PANEL: true
// };

/**
 * Data Source Configuration
 */
export const DATA_SOURCES = {
    // On-Chain Data
    glassnode: {
        enabled: true,
        apiKey: null, // Set via UI or localStorage: 'glassnode_api_key'
        baseUrl: 'https://api.glassnode.com/v1/metrics',
        tier: 'free', // 'free', 'basic', 'advanced'
        rateLimit: { maxCalls: 20, windowMs: 60000 }, // 20 calls per minute (free tier)
        priority: 1
    },
    
    cryptoquant: {
        enabled: false, // Alternative/backup for Glassnode
        apiKey: null,
        baseUrl: 'https://api.cryptoquant.com/v1',
        rateLimit: { maxCalls: 10, windowMs: 60000 },
        priority: 2
    },
    
    // Derivatives Data
    binance: {
        enabled: true,
        baseUrl: 'https://fapi.binance.com/fapi/v1',
        rateLimit: { maxCalls: 20, windowMs: 60000 },
        priority: 1
    },
    
    deribit: {
        enabled: true,
        baseUrl: 'https://www.deribit.com/api/v2/public',
        rateLimit: { maxCalls: 10, windowMs: 60000 },
        priority: 2
    },
    
    // Macro Data
    fred: {
        enabled: true,
        apiKey: null, // Set via UI or localStorage: 'fred_api_key'
        baseUrl: 'https://api.stlouisfed.org/fred/series/observations',
        rateLimit: { maxCalls: 120, windowMs: 60000 }, // 120 calls per minute
        priority: 1
    },
    
    yahooFinance: {
        enabled: true,
        baseUrl: 'https://query1.finance.yahoo.com/v8/finance/chart',
        rateLimit: { maxCalls: 60, windowMs: 60000 },
        priority: 1
    },
    
    // Sentiment Data
    lunarcrush: {
        enabled: true,
        apiKey: null, // Set via UI or localStorage: 'lunarcrush_api_key'
        baseUrl: 'https://api.lunarcrush.com/v2',
        tier: 'free',
        rateLimit: { maxCalls: 10, windowMs: 60000 },
        priority: 1
    },
    
    // Price Data
    coingecko: {
        enabled: true, // Keep existing source
        baseUrl: 'https://api.coingecko.com/api/v3',
        rateLimit: { maxCalls: 10, windowMs: 60000 },
        priority: 3
    },
    
    coinbase: {
        enabled: true,
        baseUrl: 'https://api.exchange.coinbase.com',
        rateLimit: { maxCalls: 10, windowMs: 60000 },
        priority: 2
    }
};

/**
 * Cache TTL Configuration (in milliseconds)
 */
export const CACHE_TTL = {
    price: 60 * 1000,              // 1 minute
    priceMultiTF: 60 * 1000,       // 1 minute
    onchain: 60 * 60 * 1000,       // 1 hour
    derivatives: 5 * 60 * 1000,    // 5 minutes
    macro: 24 * 60 * 60 * 1000,    // 24 hours
    sentiment: 15 * 60 * 1000,     // 15 minutes
    features: 60 * 1000,           // 1 minute
    default: 5 * 60 * 1000         // 5 minutes
};

/**
 * Multi-Timeframe Configuration
 */
export const TIMEFRAMES = {
    enabled: ['1h', '4h', '1d'],   // Active timeframes
    all: ['1m', '5m', '15m', '1h', '4h', '1d', '1w'],
    primary: '1d',                  // Primary timeframe for analysis
    confluence: ['1h', '4h', '1d']  // Timeframes for confluence analysis
};

/**
 * Feature Weights Configuration
 * Adjust these to fine-tune signal generation
 */
export const FEATURE_WEIGHTS = {
    technical: 0.25,      // Technical analysis weight (25%)
    onchain: 0.25,        // On-chain metrics weight (25%)
    derivatives: 0.20,    // Derivatives markets weight (20%)
    macro: 0.15,          // Macro environment weight (15%)
    sentiment: 0.15       // Sentiment analysis weight (15%)
};

/**
 * Storage Keys for Phase 2
 */
export const PHASE2_STORAGE_KEYS = {
    GLASSNODE_API_KEY: 'glassnode_api_key',
    FRED_API_KEY: 'fred_api_key',
    LUNARCRUSH_API_KEY: 'lunarcrush_api_key',
    CACHE_STATS: 'cache_stats',
    DATA_SOURCE_HEALTH: 'data_source_health',
    FEATURE_CACHE: 'feature_cache'
};

/**
 * API Key Management
 */
export function getApiKey(source) {
    const keyMap = {
        glassnode: PHASE2_STORAGE_KEYS.GLASSNODE_API_KEY,
        fred: PHASE2_STORAGE_KEYS.FRED_API_KEY,
        lunarcrush: PHASE2_STORAGE_KEYS.LUNARCRUSH_API_KEY
    };
    
    const storageKey = keyMap[source];
    return storageKey ? localStorage.getItem(storageKey) : null;
}

export function setApiKey(source, apiKey) {
    const keyMap = {
        glassnode: PHASE2_STORAGE_KEYS.GLASSNODE_API_KEY,
        fred: PHASE2_STORAGE_KEYS.FRED_API_KEY,
        lunarcrush: PHASE2_STORAGE_KEYS.LUNARCRUSH_API_KEY
    };
    
    const storageKey = keyMap[source];
    if (storageKey) {
        localStorage.setItem(storageKey, apiKey);
        return true;
    }
    return false;
}

/**
 * Free Tier API Providers (No API key required)
 */
export const FREE_APIS = {
    binance: true,
    deribit: true,
    yahooFinance: true,
    coinbase: true,
    fearGreed: true  // Alternative.me Fear & Greed Index
};

/**
 * Get data source status
 */
export function getDataSourceStatus() {
    const status = {};
    
    for (const [name, config] of Object.entries(DATA_SOURCES)) {
        const requiresKey = !FREE_APIS[name];
        const hasKey = requiresKey ? getApiKey(name) !== null : true;
        
        status[name] = {
            enabled: config.enabled,
            configured: hasKey,
            requiresKey,
            priority: config.priority
        };
    }
    
    return status;
}