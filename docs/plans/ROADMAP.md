# BTCbuy-sell Implementation Roadmap

**Last updated:** 2026-04-13
**Version:** 1.0

---

## 1. Executive Summary

### Current State

BTCbuy-sell is a pure client-side vanilla JavaScript dashboard that generates Bitcoin buy/sell signals using an ML-inspired ensemble scoring system. The application currently:

- Pulls data from **5 free API sources** (CoinGecko, Alternative.me, Mempool.space, CoinPaprika, Blockchain.com)
- Runs a **4-factor scoring model** (Momentum, Trend, Sentiment, On-Chain) producing a 0-100 score with confidence levels
- Provides interactive Chart.js visualizations with Bollinger Bands, SMA, RSI, and MACD
- Supports three risk profiles (Conservative, Balanced, Aggressive)
- Requires no backend or build step -- runs entirely in the browser via ES6 modules
- Has a Phase 2 data layer already built but not fully wired into scoring (IndexedDB caching, multi-timeframe price API, derivatives/macro/sentiment/on-chain feature modules)

### Vision

Transform the dashboard into a **semi-institutional grade signal system** with:

- Multi-asset coverage (BTC, ETH, SOL)
- Multi-timeframe confluence scoring
- Derivatives-aware signal generation (funding rates, open interest, liquidation cascades)
- Advanced on-chain metrics (MVRV, SOPR, exchange reserves)
- Walk-forward validated backtesting
- Regime-adaptive scoring that adjusts weights to market conditions
- PWA-capable mobile experience with alerts

The system remains pure client-side. No backend is planned. All API keys are stored in `localStorage`.

---

## 2. Phase Overview

### Phase 0: Foundation

**Goal:** Fix critical bugs, make scoring configurable, clean up dead stubs, improve security and error handling, polish the UI.

**Scope:**
- Add debug logger and replace raw `console.log` calls
- Centralize scoring config and make weights editable via a settings panel
- Fix ATR/risk manager stub code
- Sanitize API key storage
- UI polish (loading states, error feedback, responsive tweaks)

**Reference:** [`docs/superpowers/plans/2026-04-13-holistic-improvements.md`](../superpowers/plans/2026-04-13-holistic-improvements.md)
**Status:** Planned
**Estimated effort:** 1-2 weeks

---

### Phase 1: Scoring Accuracy

**Goal:** Fix known scoring bugs and wire the existing Phase 2 infrastructure into the live scoring pipeline.

**Scope:**
- Fix coefficient-of-variation look-ahead bias (CV computed on future data)
- Fix RSI double-counting between Momentum and Trend sub-models
- Tune sigmoid sensitivity so scores actually spread across the 0-100 range
- Wire `FEATURE_WEIGHTS` from `config.js` into `scoring.js` (currently ignored)
- Connect volatility regime detection to scoring weight adjustment
- Add whipsaw prevention (hysteresis / cooldown between signal flips)
- Add missing technical indicators: ADX, StochRSI, VWAP, OBV

**Reference:** `docs/plans/scoring-accuracy-improvements.md` (to be created)
**Dependencies:** Phase 0 bug fixes should land first
**Estimated effort:** 1-2 weeks

---

### Phase 2: Data Expansion

**Goal:** Activate the Phase 2 data modules that are built but not yet feeding the scoring system, and add derivatives-aware scoring.

**Scope:**
- Activate Binance Futures integration (funding rate, open interest, long/short ratio)
- Build a derivatives scoring sub-model with squeeze detection and liquidation cascade warnings
- Implement multi-timeframe confluence scoring (1h, 4h, 1d agreement amplifies signal)
- Add divergence detection (RSI/MACD divergence vs price)
- Activate on-chain enhancements: MVRV Z-Score, exchange net flows, SOPR via Glassnode API
- Wire macro features (DXY, yields, SPX correlation) into scoring when FRED key is available

**Dependencies:** Phase 1 scoring fixes (the plumbing must be correct before adding more signals)
**Estimated effort:** 1-2 weeks

---

### Phase 3: UX & Features

**Goal:** Make the dashboard usable as a daily workflow tool rather than a manual-refresh prototype.

**Scope:**
- Auto-refresh system with configurable interval and visual countdown
- Price/score alerts with browser Notification API
- Score trend sparkline (mini chart showing last N scores)
- Export/import settings and historical data (JSON)
- Candlestick chart option (OHLC via Chart.js financial plugin)
- Backtest equity curve visualization

**Reference:** `docs/plans/new-features.md` (to be created)
**Dependencies:** Can start in parallel with Phase 2 (no scoring dependency)
**Estimated effort:** 2-3 weeks

---

### Phase 4: Platform Expansion

**Goal:** Expand beyond single-asset BTC tracking into a multi-asset portfolio tool.

**Scope:**
- Multi-asset support (ETH, SOL) with per-asset scoring
- Portfolio tracker with cost-basis entry and P&L calculation
- PWA support (service worker, manifest, offline-capable)
- Correlation dashboard (BTC vs ETH vs SOL vs SPX)
- Social sentiment widget (LunarCrush integration per asset)

**Dependencies:** Phase 3 core features (UI patterns established, export/import working)
**Estimated effort:** 2-3 weeks

---

### Phase 5: Architecture & Quality (ongoing)

**Goal:** Pay down tech debt and harden the system for reliability.

**Scope:**
- State management refactor: pub/sub event bus replacing direct DOM manipulation
- Unit test coverage for scoring, indicators, and utility modules
- Build step introduction (esbuild or Vite for bundling, tree-shaking, minification)
- Data quality indicators (staleness badges, source health dashboard)
- API key security improvements (encryption at rest in `localStorage`, key validation on entry)
- Backtesting engine fixes:
  - Block bootstrap for realistic return sampling
  - Anchored walk-forward optimization replacing expanding window
  - Proper Bayesian optimizer replacing grid search

**Dependencies:** No hard prerequisite -- items can be pulled in alongside any phase
**Estimated effort:** Ongoing

---

## 3. Dependency Graph

```
Phase 0: Foundation
    |
    v
Phase 1: Scoring Accuracy
    |
    v
Phase 2: Data Expansion ----+
    |                        |
    v                        |  (parallel)
Phase 4: Platform Expansion  |
                             |
Phase 3: UX & Features <----+

Phase 5: Architecture & Quality
    (runs alongside any phase)
```

**Critical path:** Phase 0 -> Phase 1 -> Phase 2 -> Phase 4

Phase 3 can begin as soon as Phase 1 is underway because UX features are independent of scoring pipeline changes. Phase 5 items are pulled in opportunistically.

**Key dependency details:**
- Scoring accuracy (Phase 1) must precede data expansion (Phase 2) because adding more signals to a broken scoring pipeline amplifies errors.
- Multi-asset support (Phase 4) depends on both Phase 2 (data infrastructure generalized beyond BTC) and Phase 3 (UI patterns for multi-panel display).
- Backtesting validation is needed before and after Phase 1 and Phase 2 to confirm scoring changes improve accuracy rather than regress it.

---

## 4. Risk Register

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| **API rate limits** (Binance 1200/min, CoinGecko 10-30/min, Glassnode free 20/min) | Data gaps, degraded signals | High | IndexedDB caching with per-source TTL already built; respect rate limits in code; degrade gracefully to cached data |
| **Glassnode free tier limits** (restricted metrics, low call rate) | Missing MVRV, SOPR, exchange flow data | High | Design on-chain scoring to work without Glassnode; use CryptoQuant community tier as fallback; mock data for development |
| **Browser storage limits** (IndexedDB ~50MB typical, localStorage ~5-10MB) | Data loss, cache eviction | Medium | Cache manager already enforces 50MB cap with LRU eviction; monitor usage in UI; warn user when approaching limits |
| **No backend = no server-side caching or key protection** | API keys visible in DevTools; no shared cache; CORS restrictions | Medium | Accept as architectural constraint; document clearly; encrypt keys in localStorage; consider Cloudflare Worker proxy in future |
| **Scoring regressions from Phase 1/2 changes** | New scoring worse than current despite being "more correct" | High | Run backtests before and after every scoring change; keep old scoring as fallback; A/B comparison in UI |
| **Phase 2 data sources require API keys user may not have** | Features built but non-functional | Medium | Every data source has mock-data fallback; system works with free sources only; clearly surface which sources are active vs degraded |
| **Scope creep in Phase 4** (multi-asset, portfolio, PWA) | Phases drag out, core scoring never stabilizes | Medium | Phase 4 is explicitly gated on Phase 3 completion; keep multi-asset as a clean abstraction layer, not a rewrite |
| **No test coverage today** | Regressions go undetected; refactoring is risky | High | Phase 5 test coverage runs in parallel; prioritize scoring and indicator tests first since those are the highest-risk modules |

---

## 5. Success Metrics

| Metric | Current Estimate | Target | How to Measure |
|--------|-----------------|--------|----------------|
| **Signal directional accuracy** | ~55% | >65% | Walk-forward backtest on 2-year BTC daily data |
| **False signal reduction** | Baseline (Phase 0) | 40% reduction | Count signal flips within 48h window; compare pre/post Phase 1+2 |
| **Multi-TF confluence hit rate** | N/A (single timeframe) | >70% of strong signals confirmed by 2+ timeframes | Log confluence scores, measure confirmation rate |
| **User workflow** | Manual refresh, no alerts | Auto-refresh + alerts + export eliminate manual steps | Qualitative: user no longer needs to click "Calculate" repeatedly |
| **Test coverage** | 0% | >80% for scoring, indicators, utils | Istanbul/c8 coverage report |
| **Cache hit rate** | N/A | >80% of data requests served from cache | Cache manager stats (already instrumented) |
| **Data source uptime** | Unmeasured | >95% effective availability (cache + live) | Source health tracking in data aggregator |

---

## 6. Quick Reference: Plan Files

| Document | Description |
|----------|-------------|
| [`docs/superpowers/plans/2026-04-13-holistic-improvements.md`](../superpowers/plans/2026-04-13-holistic-improvements.md) | Phase 0: Bug fixes, debug logger, scoring config UI, security hardening, UI polish |
| `docs/plans/scoring-accuracy-improvements.md` | Phase 1: CV look-ahead fix, RSI dedup, sigmoid tuning, missing indicators (planned) |
| `docs/plans/new-features.md` | Phase 3: Auto-refresh, alerts, sparklines, export, candlestick charts (planned) |
| [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md) | Full architectural vision: regime-adaptive scoring, walk-forward optimization, modular design |
| [`docs/PHASE2_SETUP.md`](../PHASE2_SETUP.md) | Phase 2 data layer setup: API keys, data sources, feature engineering modules, caching |

*Files marked "(planned)" have not been created yet. They will be written as their respective phases begin.*
