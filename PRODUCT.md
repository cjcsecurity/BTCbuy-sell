# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Hobbyist Bitcoin investors who find the dashboard on its public GitHub Pages deployment (or fork and host their own). They are not professional traders and the author is not there to explain anything, so the page has to make sense on its own.

Their job is to decide **when to buy and when to sell** Bitcoin. Entries and exits matter equally. They check in deliberately on a laptop or desktop, typically once a day or once a week, and read the current signal and the reasons behind it before acting.

## Product Purpose

Turn several free public market and network data sources into one 0–100 buy/sell score with a clear verdict, and show the evidence behind it. A visitor should leave a check-in knowing three things: what the signal is, how strongly the inputs agree, and whether this kind of signal has held up historically.

Success: a visitor can explain why today's score is what it is, and judge how much to trust it, without leaving the page.

## Positioning

- Runs entirely in the browser: no account, no backend, no build step, no tracking. Visitors can read the source and host their own copy.
- Multi-factor and explainable. The score combines four sub-scores (Momentum, Trend, Sentiment, On-Chain), each traceable to visible indicators and to the five data sources.
- Checks its own strategy. A walk-forward backtest on two years of daily data reports out-of-sample results next to buy-and-hold, so the signal's track record is visible rather than asserted.

## Operating Context

- Arrival: a public GitHub Pages link, or a local static server for people who fork it. ES modules don't load over `file://`.
- Session: a desktop check-in. Load the page, read the score and verdict, scan the sub-scores and charts, and optionally run the backtest or AI analysis. Then leave.
- Data: CoinGecko, Alternative.me (Fear & Greed), Mempool.space, CoinPaprika and Blockchain.com. All are free and rate-limited, so manual refresh has a 30-second cooldown.
- Optional AI analysis uses the visitor's own OpenRouter API key, which is stored only in that browser.
- Optional: price alerts with browser notifications, auto-refresh, and settings export/import.

## Capabilities and Constraints

- Composite score 0–100, plus a verdict, a confidence level and a risk mode (Conservative / Balanced / Aggressive). Suggested stop-loss and take-profit come from ATR.
- Indicators: RSI, MACD, Bollinger Bands, 50-day SMA, volume, mempool congestion, network activity, Fear & Greed.
- Charts: price with bands, SMA and signal markers; RSI/MACD; zoom and pan (Chart.js).
- Walk-forward backtest (mean-reversion, long-only). It reports out-of-sample trades and return versus buy-and-hold.
- Advanced settings for scoring ranges and weights; a score history log with CSV export.
- Constraints:
  - Vanilla JS ES modules served statically, with no bundler.
  - Tailwind loaded from its play CDN.
  - A CSP meta tag allowlists every external host.
  - Everything must still work when one data source is down: it degrades per source.
- Open decision: the product name. The page title says "Bitcoin Smart HODL Buy Signal Dashboard"; the README says "Bitcoin Buy-Sell Signal Dashboard".

## Brand Commitments

- Not financial advice: the product is educational and informational, and every surface that shows a signal keeps that disclaimer reachable.
- MIT licensed and open source.

## Evidence on Hand

- Live market data and live backtest results, computed in the browser at view time. Quote no fixed numbers from them.
- There are no testimonials, user counts, accuracy rates, track-record claims or press. Do not invent any of them, and never claim predictive accuracy or guaranteed returns.

## Product Principles

1. **Show the reasoning, not just the verdict.** Every score is traceable to its sub-scores, indicators and sources.
2. **Buy and sell are equal citizens.** Neither direction is framed as the default or the hopeful one.
3. **Honest about uncertainty.** Confidence, data-source health and the disclaimer are part of the signal, not fine print.
4. **Self-explanatory for a newcomer.** Every metric has a plain-language explanation on the page.
5. **Zero setup.** It works on first load with no account. Optional features (AI, alerts) add value but never block the core read.

## Accessibility & Inclusion

No product-specific standard has been confirmed. Working floor (inferred from the public audience, not confirmed): WCAG 2.1 AA contrast, full keyboard access including tooltip explanations, visible focus, and respect for reduced motion. Signals must never be conveyed by color alone.
