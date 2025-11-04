# Phase 2: Core Data Integration & Feature Engineering - Setup Guide

## 🎉 Implementation Complete

Phase 2 has successfully expanded the trading system with institutional-grade data sources and comprehensive feature engineering.

## 📋 What Was Implemented

### 1. Data Integration Layer (`js/data/`)

#### Caching Infrastructure
- **`js/data/cache/cacheManager.js`** - IndexedDB caching with smart TTL
  - 80%+ cache hit rate target
  - 50MB storage limit with automatic cleanup
  - Per-data-type TTL: Price (1m), On-chain (1h), Derivatives (5m), Macro (24h), Sentiment (15m)

- **`js/data/cache/dataAggregator.js`** - Multi-source aggregation
  - Graceful API failure handling
  - Source prioritization and health tracking
  - Retry logic with exponential backoff

#### Data Sources

**A. Price Data** (`js/data/price/`)
- **`multiTimeframeAPI.js`** - Enhanced OHLCV data
  - Timeframes: 1h, 4h, 1d, 1w
  - Sources: Binance (primary), Coinbase (secondary), CoinGecko (fallback)
  - Multi-exchange aggregation

**B. On-Chain Data** (`js/data/onchain/`)
- **`glassnodeAPI.js`** - Professional on-chain metrics
  - MVRV Ratio & Z-Score (macro valuation)
  - SOPR (Spent Output Profit Ratio)
  - Exchange Net Flows (accumulation/distribution)
  - NVT Ratio (Network Value to Transactions)
  - NUPL (Net Unrealized Profit/Loss)
  - Active Addresses, Transaction Count

**C. Derivatives Data** (`js/data/derivatives/`)
- **`derivativesAPI.js`** - Futures & Options markets
  - Funding Rates (Binance)
  - Open Interest trends
  - Long/Short Ratio
  - Liquidation data
  - Options Put/Call Ratio (Deribit)

**D. Macroeconomic Data** (`js/data/macro/`)
- **`macroAPI.js`** - Macro indicators
  - DXY (U.S. Dollar Index)
  - S&P 500 correlation
  - U.S. 10-Year Treasury Yield
  - CPI (inflation data)
  - Federal Funds Rate

**E. Sentiment Data** (`js/data/sentiment/`)
- **`sentimentAPI.js`** - Social & news sentiment
  - LunarCrush social metrics
  - Fear & Greed Index (enhanced)
  - Social volume & engagement
  - News sentiment scoring

### 2. Feature Engineering (`js/features/`)

#### Technical Features (`technicalFeatures.js`)
- Multi-timeframe trend alignment
- VWAP, OBV (volume indicators)
- Stochastic, CCI, Williams %R (momentum)
- Bollinger Band width (volatility)
- Price/indicator divergence detection

#### On-Chain Features (`onchainFeatures.js`)
- MVRV Z-Score regime classification
- SOPR divergence detection
- Exchange flow accumulation score
- Network health analysis

#### Derivatives Features (`derivativesFeatures.js`)
- Funding rate extremes (squeeze detection)
- OI + Price confluence analysis
- Long/short imbalance detection
- Liquidation cascade warnings
- Options sentiment analysis

#### Macro Features (`macroFeatures.js`)
- Dollar strength impact
- Interest rate regime classification
- Inflation environment analysis
- Risk-on/risk-off detection
- BTC/SPX correlation tracking

#### Sentiment Features (`sentimentFeatures.js`)
- Social volume momentum
- Fear & Greed extremes (contrarian)
- News sentiment scoring
- Multi-source sentiment composite

### 3. Configuration (`js/config.js`)
- Phase 2 feature flags
- API endpoint configurations
- Rate limiting settings
- Cache TTL per data type
- Feature weight adjustments

### 4. Dependencies (`package.json`)
- **Dexie.js 3.2.4** - IndexedDB wrapper for caching

---

## 🔑 API Key Configuration

### Required API Keys (for full functionality)

#### 1. Glassnode (On-Chain Data)
**Plans:**
- **Free Tier**: Limited metrics, 20 calls/min
- **Basic ($29/mo)**: Full metrics, 100 calls/min
- **Advanced ($799/mo)**: All metrics, 1000 calls/min

**Setup:**
```javascript
// In browser console or via UI:
localStorage.setItem('glassnode_api_key', 'YOUR_API_KEY');

// Or use config helper:
import { setApiKey } from './js/config.js';
setApiKey('glassnode', 'YOUR_API_KEY');
```

**Get API Key:** https://studio.glassnode.com/settings/api

#### 2. FRED (Federal Reserve Economic Data)
**Plan:** Free with registration

**Setup:**
```javascript
localStorage.setItem('fred_api_key', 'YOUR_API_KEY');
// Or: setApiKey('fred', 'YOUR_API_KEY');
```

**Get API Key:** https://fred.stlouisfed.org/docs/api/api_key.html

#### 3. LunarCrush (Social Sentiment)
**Plans:**
- **Free**: Limited calls
- **Pro ($29/mo)**: More calls & features

**Setup:**
```javascript
localStorage.setItem('lunarcrush_api_key', 'YOUR_API_KEY');
// Or: setApiKey('lunarcrush', 'YOUR_API_KEY');
```

**Get API Key:** https://lunarcrush.com/developers/api

### Optional API Keys (Alternative Sources)

#### CryptoQuant (On-Chain Alternative)
- **Community Edition**: Free tier available
- **Get Key:** https://cryptoquant.com/

---

## 🆓 Free Data Sources (No API Key Required)

The following sources work without API keys:

✅ **Binance** - Derivatives data (funding, OI, liquidations)  
✅ **Deribit** - Options data (put/call ratio, IV)  
✅ **Yahoo Finance** - Macro data (DXY, SPX, yields)  
✅ **Coinbase** - Price data  
✅ **Alternative.me** - Fear & Greed Index  

**System will work with reduced functionality using only free sources.**

---

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
# or if using CDN, Dexie is loaded via:
# https://cdn.jsdelivr.net/npm/dexie@3.2.4/dist/dexie.mjs
```

### 2. Configure API Keys (Optional)
```javascript
// Minimum setup for basic functionality (uses free sources only)
// No API keys required!

// For full on-chain analysis:
setApiKey('glassnode', 'your_glassnode_key');

// For macro indicators:
setApiKey('fred', 'your_fred_key');

// For social sentiment:
setApiKey('lunarcrush', 'your_lunarcrush_key');
```

### 3. Enable Phase 2 Features
Phase 2 features are **enabled by default** in `js/config.js`:

```javascript
export const PHASE2_FEATURES = {
    ENABLE_MULTI_TIMEFRAME: true,
    ENABLE_ONCHAIN: true,
    ENABLE_DERIVATIVES: true,
    ENABLE_MACRO: true,
    ENABLE_SENTIMENT: true,
    ENABLE_CACHING: true,
    ENABLE_TECHNICAL_FEATURES: true,
    // ... UI panels
};
```

### 4. Check Data Source Status
```javascript
import { getDataSourceStatus } from './js/config.js';

const status = getDataSourceStatus();
console.log(status);
// Shows which sources are configured and ready
```

---

## 📊 Data Flow

```
1. API Calls (with rate limiting)
         ↓
2. Cache Layer (IndexedDB)
         ↓
3. Data Aggregator (multi-source fallback)
         ↓
4. Feature Engineering (signal generation)
         ↓
5. Scoring System (Phase 3)
         ↓
6. UI Display (Phase 3)
```

---

## 🔧 Configuration Options

### Adjust Feature Weights
In `js/config.js`:

```javascript
export const FEATURE_WEIGHTS = {
    technical: 0.25,      // 25% - Technical analysis
    onchain: 0.25,        // 25% - On-chain metrics
    derivatives: 0.20,    // 20% - Derivatives markets
    macro: 0.15,          // 15% - Macro environment
    sentiment: 0.15       // 15% - Sentiment analysis
};
```

### Adjust Cache TTL
```javascript
export const CACHE_TTL = {
    price: 60 * 1000,              // 1 minute
    onchain: 60 * 60 * 1000,       // 1 hour
    derivatives: 5 * 60 * 1000,    // 5 minutes
    macro: 24 * 60 * 60 * 1000,    // 24 hours
    sentiment: 15 * 60 * 1000      // 15 minutes
};
```

### Select Timeframes
```javascript
export const TIMEFRAMES = {
    enabled: ['1h', '4h', '1d'],   // Active timeframes
    primary: '1d',                  // Primary for analysis
    confluence: ['1h', '4h', '1d']  // For confluence
};
```

---

## 🧪 Testing Individual Components

### Test Cache Manager
```javascript
import cacheManager from './js/data/cache/cacheManager.js';

await cacheManager.initialize();
const stats = await cacheManager.getStats();
console.log('Cache Stats:', stats);
```

### Test Price API
```javascript
import multiTimeframeAPI from './js/data/price/multiTimeframeAPI.js';

const data = await multiTimeframeAPI.fetchMultiTimeframe('BTC', ['1h', '4h', '1d']);
console.log('Multi-TF Data:', data);
```

### Test On-Chain Features
```javascript
import { generateOnChainSignals } from './js/features/onchainFeatures.js';

const signals = await generateOnChainSignals();
console.log('On-Chain Signals:', signals);
```

### Test All Features
```javascript
import { generateOnChainSignals } from './js/features/onchainFeatures.js';
import { generateDerivativesSignals } from './js/features/derivativesFeatures.js';
import { generateMacroSignals } from './js/features/macroFeatures.js';
import { generateSentimentSignals } from './js/features/sentimentFeatures.js';

const [onchain, derivatives, macro, sentiment] = await Promise.all([
    generateOnChainSignals(),
    generateDerivativesSignals(),
    generateMacroSignals(),
    generateSentimentSignals()
]);

console.log({onchain, derivatives, macro, sentiment});
```

---

## 📈 Phase 3 Preview

**Next Steps** (System Integration):
1. ✅ Update `scoring.js` to integrate all Phase 2 features
2. ✅ Update `ui.js` to display new metrics
3. ✅ Update `index.html` with new UI panels
4. ✅ End-to-end testing and optimization

**Expected Outcome:**
- Comprehensive trading signals from 5 data categories
- Institutional-grade analytics
- 80%+ cache hit rate
- <30s data refresh cycle

---

## 🐛 Troubleshooting

### API Key Not Working
```javascript
// Check if key is stored
console.log(localStorage.getItem('glassnode_api_key'));

// Verify source status
import { getDataSourceStatus } from './js/config.js';
console.log(getDataSourceStatus());
```

### Cache Issues
```javascript
// Clear cache
import cacheManager from './js/data/cache/cacheManager.js';
await cacheManager.clearAll();

// Check storage usage
const stats = await cacheManager.getStats();
console.log(`Cache: ${stats.totalSizeMB}MB / 50MB`);
```

### Rate Limiting
- Free tier APIs have strict limits
- Cache helps reduce API calls
- System automatically retries with exponential backoff
- Upgrade API tiers for higher limits

### Mock Data Fallback
All APIs include mock data fallback:
- If API key missing → uses mock data
- If API call fails → falls back to cache or mock
- Check for `mock: true` in responses

---

## 📚 Documentation

- **Architecture**: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md)
- **API Integration**: Individual API files have comprehensive JSDoc
- **Feature Engineering**: Each feature module documents its calculations

---

## ✅ Verification Checklist

- [ ] Dexie installed/loaded (check browser console for errors)
- [ ] API keys configured (at least Glassnode for full features)
- [ ] Cache initialized successfully
- [ ] Data sources responding (check network tab)
- [ ] Features generating signals (test in console)
- [ ] No CORS errors (all APIs support CORS)

---

## 🎯 Summary

**Phase 2 Achievements:**
- ✅ 7 new data sources integrated
- ✅ 5 feature engineering modules created
- ✅ IndexedDB caching infrastructure
- ✅ Multi-timeframe analysis capability
- ✅ Graceful degradation and fallbacks
- ✅ Comprehensive signal generation

**System Status:** Ready for Phase 3 integration!

---

## 📞 Support

For issues or questions:
1. Check browser console for errors
2. Verify API key configuration
3. Test individual modules
4. Check data source status
5. Review network requests

**The system works with FREE sources only** - API keys enhance but are not required!