# 📊 Bitcoin Buy-Sell Signal Dashboard

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![GitHub Stars](https://img.shields.io/github/stars/yourusername/BTCbuy-sell?style=social)
![Status](https://img.shields.io/badge/status-active-success.svg)

<!-- 🌐 **[Live Demo](https://yourusername.github.io/BTCbuy-sell)** -->

A sophisticated, pure client-side web application that leverages ML-inspired ensemble scoring to provide data-driven Bitcoin accumulation signals. Built for investors following a "buy the dip" strategy with multi-source market intelligence and advanced technical analysis.

## 🎯 Key Value Proposition

**AI-Inspired Trading Signals** powered by a multi-factor ensemble model that combines momentum, trend, sentiment, and on-chain metrics to generate actionable buy/sell scores (0-100) with confidence levels.

---

## 📑 Table of Contents

- [Features](#-features)
- [Quick Start Guide](#-quick-start-guide)
- [GitHub Pages Deployment](#-github-pages-deployment)
- [Usage Instructions](#-usage-instructions)
- [Technical Details](#-technical-details)
- [Scoring System Explanation](#-scoring-system-explanation)
- [Technical Indicators Deep Dive](#-technical-indicators-deep-dive)
- [Interface Components](#-interface-components)
- [Limitations & Disclaimers](#-limitations--disclaimers)
- [Contributing](#-contributing)
- [Future Enhancements](#-future-enhancements)
- [License](#-license)

---

## ✨ Features

### 🤖 ML-Inspired Ensemble Scoring System
- **4 Sub-Model Architecture**: Momentum, Trend, Sentiment, and On-Chain analysis
- **Risk-Adjusted Scoring**: Conservative, Balanced, and Aggressive modes
- **Confidence Tracking**: Real-time confidence levels based on data availability and signal agreement
- **Dynamic Thresholds**: Adaptive scoring based on risk tolerance settings

### 📡 5 Real-Time Data Sources
- 🪙 **CoinGecko** - Price history and OHLC data
- 😨 **Alternative.me** - Crypto Fear & Greed Index
- ⛓️ **Mempool.space** - On-chain metrics and network fees
- 📈 **CoinPaprika** - 24h volume and market data
- 🔗 **Blockchain.com** - Network statistics and transaction data

### 📊 Advanced Technical Indicators
- **MACD** (Moving Average Convergence Divergence) - Momentum signals
- **RSI** (Relative Strength Index) - Overbought/oversold conditions
- **Bollinger Bands** - Volatility and price extremes
- **50-Day SMA** - Trend identification
- **Volume Analysis** - Market participation metrics
- **Mempool Pressure** - Network congestion tracking

### 📉 Interactive Chart.js Visualizations
- **Price Chart** with Bollinger Bands, SMA, and buy signal markers
- **Indicator Chart** with RSI and MACD histogram
- **Zoom & Pan** capabilities for detailed analysis
- **Tooltips** with detailed data points
- **Reset Zoom** functionality

### 🤖 Optional AI Analysis (OpenRouter Integration)
- **AI-Powered Recommendations**: Get intelligent trading insights using advanced language models
- **No Setup Required**: App works fully without AI features
- **Your API Key**: Bring your own OpenRouter API key for AI analysis
- **Local Storage Only**: API key kept in this browser and sent only to OpenRouter (base64-encoded, not encrypted — use a key with a spending limit)
- **Pay-As-You-Go**: Only pay for AI requests you make through OpenRouter

### ⚙️ Risk Controls
- **Conservative Mode** - Higher thresholds for capital preservation (0.85x multiplier, 70+ threshold)
- **Balanced Mode** - Standard risk/reward balance (1.0x multiplier, 50+ threshold)
- **Aggressive Mode** - Maximum opportunity capture (1.15x multiplier, 35+ threshold)

### 📜 History Tracking
- Last 10 calculations logged with timestamps
- Score history with risk profile and confidence levels
- LocalStorage persistence across sessions

### 🎨 Modern Dark-Themed UI
- Responsive card-based layout
- Mobile-optimized design
- Real-time data source status badges
- Visual score gauge with color-coded signals

---

## 🚀 Quick Start Guide

### Prerequisites
- Modern web browser (Chrome, Firefox, Safari, Edge)
- Internet connection (for API access)
- Any static file server (Python 3 or Node.js work). No build step and no backend.

### Installation

**Option 1: Clone Repository**
```bash
# Clone repository
git clone https://github.com/yourusername/BTCbuy-sell.git

# Navigate to directory
cd BTCbuy-sell
```

**Option 2: Download ZIP**
- Click the "Code" button on GitHub
- Select "Download ZIP"
- Extract the files to your preferred location

### Running Locally

The app loads its code as ES modules, which browsers refuse to load from
`file://`. Opening `index.html` by double-clicking shows an empty dashboard;
serve the folder over HTTP instead.

**macOS / Linux**
```bash
npm start            # = python3 -m http.server 8000
# or: npm run start:node   (uses npx http-server)
```

**Windows**
```bash
start-app.bat        # starts http-server on port 3000 and opens the browser
```

Then open `http://localhost:8000` (or `:3000` for the batch script).

### Running Tests

```bash
npm test             # Node 22+, no dependencies to install
```

Unit tests in `tests/` cover the indicators, scoring and whipsaw filter,
chart alignment, the backtest engine and walk-forward optimisation, alerts,
settings validation, export/import and AI response parsing.

---

## 🌐 GitHub Pages Deployment

Deploy your own instance of this dashboard to GitHub Pages for free hosting:

### Setup Instructions

1. **Fork or Clone the Repository**
   - Fork this repository to your GitHub account, or
   - Push your local copy to a new GitHub repository

2. **Enable GitHub Pages**
   - Go to your repository on GitHub
   - Click **Settings** → **Pages** (in the left sidebar)
   - Under **Source**, select **Deploy from a branch**
   - Select the **main** branch (or **master** if that's your default)
   - Select **/ (root)** as the folder
   - Click **Save**

3. **Access Your Live Site**
   - Your site will be available at:
     ```
     https://yourusername.github.io/BTCbuy-sell
     ```
   - Replace `yourusername` with your actual GitHub username
   - Replace `BTCbuy-sell` with your repository name if different

4. **Deployment Notes**
   - Changes may take 1-5 minutes to appear after pushing to GitHub
   - Check the **Actions** tab to monitor deployment status
   - The site updates automatically when you push changes to the main branch

### Custom Domain (Optional)

To use a custom domain:
1. Add a `CNAME` file to the repository root with your domain
2. Configure DNS settings with your domain provider
3. Follow [GitHub's custom domain guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site)

---

## 📖 Usage Instructions

### 🔑 Optional: OpenRouter AI Integration

The dashboard includes **optional** AI-powered trading analysis. The app works fully without this feature.

**To enable AI analysis (optional):**

1. Get an API key from [openrouter.ai/keys](https://openrouter.ai/keys)
   - OpenRouter offers pay-as-you-go pricing
   - You only pay for the AI requests you make
2. Enter your API key in the dashboard settings
3. Your key is saved locally in browser localStorage
4. Click "Get AI Analysis" to receive AI-powered recommendations

**API Key Features:**
- 🔒 **Local Storage**: Saved in this browser's localStorage and sent only to OpenRouter. It is base64-encoded, not encrypted, so anything that can run script on the page or read your browser profile can read it. Use a key with a spending limit.
- 🔄 **Persistence**: Only enter once, automatically loaded on subsequent visits
- ✏️ **Editable**: "Change Key" replaces it, "Remove" deletes it
- ✅ **Status Indicator**: Green checkmark shows when key is saved
- ❌ **Completely Optional**: Dashboard works fully without AI features
- 🧠 **Default model**: `anthropic/claude-sonnet-5.5`; the model list is fetched live from OpenRouter

### Refreshing Data
1. Click the **"Refresh"** button to fetch latest data from all 5 APIs
2. The button is disabled while fetching and for 30 seconds after, to stay inside free-tier rate limits
3. Watch data source status badges update in real-time

### Walk-Forward Backtest
"Run Backtest" fetches ~2 years of daily candles (Coinbase, falling back to
CoinGecko daily closes, then Binance), then tunes a long-only RSI + Bollinger
mean-reversion strategy on each in-sample window and tests it on the
following, non-overlapping out-of-sample window. Results show in-sample vs
out-of-sample Sharpe, robustness, and the combined out-of-sample return next
to buy-and-hold over the same span.

### Adjusting Risk Tolerance
1. Select **Conservative**, **Balanced**, or **Aggressive** mode
2. Score automatically recalculates based on new thresholds
3. Review updated confidence level and sub-scores

### Interpreting the Signal Score
The verdict uses one symmetric scale (see `verdictFor` in `js/scoring.js`):

- **65 or higher: Buy**
- **55–64: Lean Buy**
- **46–54: Hold**
- **36–45: Lean Sell**
- **35 or lower: Sell**

A Buy or Sell reading becomes a confirmed signal only after 3 fresh readings in a row; the line under the verdict shows progress ("Buy signal confirming: 1 of 3 readings"). Each sub-score is shown out of 25, with the strongest and weakest factor named underneath.

### Using the Charts

#### Price Chart
- **Zoom**: Mouse wheel or pinch gesture
- **Pan**: Click and drag
- **Tooltips**: Hover over data points
- **Reset**: Click "Reset Zoom" button
- **Buy Signals**: Green/yellow markers show historical buy signals

#### Indicator Chart
- **RSI Line**: Purple line (0-100 scale)
- **Threshold Lines**: Red (70) overbought, Green (30) oversold
- **MACD Histogram**: Green (bullish) / Red (bearish) bars
- **Zoom/Pan**: Same as price chart

### Understanding Sub-Scores

Each displayed on the gauge card (0-25 points each):

- **Momentum (0-25)**: Short-term signals (MACD, RSI, mempool)
- **Trend (0-25)**: Medium-term signals (SMA, Bollinger)
- **Sentiment (0-25)**: Market psychology (Fear & Greed, volume)
- **On-Chain (0-25)**: Blockchain metrics (network activity, fees)

### Reading Confidence Level
- **80-100%**: High confidence - All sources available, signals aligned
- **60-79%**: Moderate confidence - Most sources available or mixed signals
- **0-59%**: Low confidence - Limited data or conflicting signals

---

## 🔧 Technical Details

### Technologies Used
- **HTML5** - Semantic structure
- **CSS3** - Custom styling with dark theme
- **JavaScript (ES6+)** - Core application logic
- **Tailwind CSS** (CDN) - Utility-first styling framework
- **Chart.js v4.4.0** - Interactive charting library
- **Chart.js Zoom Plugin v2.0.1** - Zoom and pan functionality
- **Google Fonts** - Inter font family

### Architecture
- **Pure Client-Side Application**: No backend server required
- **Static HTML/CSS/JS**: Deployable to any static hosting (GitHub Pages, Netlify, Vercel, etc.)
- **Browser-Based Processing**: All calculations performed in the browser
- **LocalStorage Persistence**: Settings and history saved locally
- **Direct API Calls**: APIs called directly from browser (CORS-enabled endpoints)

### API Endpoints & Data Sources

#### CoinGecko API
- **Market Chart**: `https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?days=120&interval=daily`
  - Returns: 120 daily closes used for price, SMA50, RSI(14), MACD and Bollinger Bands
- **OHLC Data**: `https://api.coingecko.com/api/v3/coins/bitcoin/ohlc?days=30`
  - Returns: 4-hour candles, aggregated into daily candles for ATR and the volatility regime
  - (For `days` > 30 the free endpoint returns 4-day candles, which is why it is not used for RSI)
- [Documentation](https://www.coingecko.com/en/api)

#### Alternative.me API
- **Fear & Greed Index**: `https://api.alternative.me/fng/?limit=1`
  - Returns: Current crypto market sentiment (0-100)
- [Documentation](https://alternative.me/crypto/fear-and-greed-index/)

#### Mempool.space API
- **Fees**: `https://mempool.space/api/v1/fees/recommended`
  - Returns: Current network fee rates
- **Stats**: `https://mempool.space/api/mempool`
  - Returns: Mempool size and congestion metrics
- [Documentation](https://mempool.space/docs/api)

#### CoinPaprika API
- **Ticker**: `https://api.coinpaprika.com/v1/tickers/btc-bitcoin`
  - Returns: 24h volume and market data
- [Documentation](https://api.coinpaprika.com/)

#### Blockchain.com API
- **Stats**: `https://api.blockchain.info/stats`
  - Returns: 24h network transaction count (`n_tx`). The older `/q/24hrtransactioncount` endpoint now returns 0.
- **Unconfirmed Count**: `https://blockchain.info/q/unconfirmedcount`
  - Returns: Current unconfirmed transaction count
- [Documentation](https://www.blockchain.com/api)

### API Usage & Authentication

**Free Public APIs**
All market data APIs (CoinGecko, Alternative.me, Mempool.space, CoinPaprika, Blockchain.com) are **free tier** with **no authentication required**. Rate limits may apply to individual endpoints.

**OpenRouter AI (Optional)**
- **Requires**: User-provided API key (stored locally in browser)
- **Cost**: Pay-as-you-go pricing through OpenRouter
- **Usage**: Optional AI analysis feature only
- **Core App**: Works completely without OpenRouter/AI features

---

## 🧮 Scoring System Explanation

### How the 0-100 Score Works

The dashboard uses a **weighted ensemble approach** that combines four sub-models:

1. **Data Collection**: Fetch from 5 APIs simultaneously
2. **Sub-Score Calculation**: Each model produces 0-25 points
3. **Ensemble Aggregation**: Weighted average of the factor groups that have data: technical (momentum + trend) 25%, on-chain 25%, sentiment 15%, rescaled to 0-100. Derivatives (20%) and macro (15%) are reserved weights with no data source yet, so they are left out rather than counted as zero (counting them as zero used to cap the score at 65). A factor whose sources all failed is left out the same way.
4. **Risk Adjustment**: Apply multiplier based on risk tolerance
5. **Threshold Penalty**: Reduce score if below minimum threshold
6. **Final Score**: Capped at 100, displayed with confidence level

### Score Range Meanings

| Range | Label | Interpretation |
|-------|-------|----------------|
| 0-35 | Sell | Inputs lean strongly against buying |
| 36-45 | Lean Sell | Mixed, tilting toward sell |
| 46-54 | Hold | Mixed signals |
| 55-64 | Lean Buy | Mixed, tilting toward buy |
| 65-100 | Buy | Inputs lean strongly toward buying |

If price data (CoinGecko) is unavailable the gauge shows **No signal** instead of a score. Other failed sources are listed under the gauge and their tiles show `--`.

### Risk Tolerance Effects

**Conservative Mode (0.85x multiplier)**
- Minimum threshold: 70 points
- Penalty if raw score < 70
- Best for: Capital preservation, lower risk appetite

**Balanced Mode (1.0x multiplier)**
- Minimum threshold: 50 points
- Standard scoring, no penalty above 50
- Best for: Moderate risk tolerance

**Aggressive Mode (1.15x multiplier)**
- Minimum threshold: 35 points
- Amplified signals, lower entry barriers
- Best for: Maximum opportunity capture, higher risk tolerance

### Sub-Score Weights & Calculations

#### Momentum Score (0-25)
```
- MACD Histogram: 10 points (sigmoid normalization)
- RSI Oversold Bonus: 8 points (inverse sigmoid, target 30)
- Mempool Congestion: 7 points (lower = better)
```

#### Trend Score (0-25)
```
- Price vs SMA50: 13 points (below SMA = opportunity)
- Bollinger Position: 12 points (lower band = buy signal)
(RSI was removed from Trend so it is not counted twice)
```

#### Sentiment Score (0-25)
```
- Fear & Greed: 20 points (extreme fear = buy)
- Volume Spike: 5 points (unusual volume = opportunity)
```

#### On-Chain Score (0-25)
```
- Network Activity: 10 points (healthy network = bullish)
- Unconfirmed Tx: 8 points (lower = less congestion)
- Fee Rate: 7 points (lower = better for accumulation)
```

### Confidence Level Formula

**Availability Component (60%)**
```
(Active Data Sources / Total Sources) × 60
```

**Agreement Component (40%)**
```
Based on standard deviation of sub-scores:
- Low variance (aligned signals) = higher confidence
- High variance (conflicting signals) = lower confidence
```

---

## 📊 Technical Indicators Deep Dive

### MACD (Moving Average Convergence Divergence)
- **Fast EMA**: 12-period
- **Slow EMA**: 26-period
- **Signal Line**: 9-period EMA of MACD
- **Histogram**: MACD - Signal (displayed in charts)
- **Bullish Signal**: Positive histogram (green bars)
- **Bearish Signal**: Negative histogram (red bars)

### RSI (Relative Strength Index)
- **Period**: 14 days
- **Range**: 0-100
- **Oversold**: Below 30 (buy opportunity)
- **Overbought**: Above 70 (potential sell)
- **Calculation**: Based on average gains vs average losses

### Bollinger Bands
- **Period**: 20 days
- **Standard Deviation**: 2σ
- **Components**: Upper band, Middle (SMA), Lower band
- **Position Indicator**:
  - Lower (0-20%): Strong buy signal
  - Mid (20-80%): Neutral
  - Upper (80-100%): Caution

### 50-Day Simple Moving Average
- **Calculation**: Average closing price over 50 days
- **Usage**: Trend identification
- **Signal**: Price below SMA = accumulation opportunity

### Volume Analysis
- **Source**: 24h trading volume from CoinPaprika
- **Normalization**: Scaled to 0-100 based on typical ranges
- **Interpretation**: High volume + low price = potential reversal

### Mempool Pressure
- **Source**: Mempool.space vsize data
- **Normalization**: MB size inverted (low = good)
- **Interpretation**: Low congestion = good time to accumulate

---

## 🖼️ Interface Components

### Main Dashboard
- **Gauge Column**: Central buy signal score with visual ring indicator
- **Sub-Scores Panel**: Four model scores and confidence level
- **Refresh Button**: Manual data update (60s cooldown)

### Risk Controls Panel
- **Three-Button Selector**: Conservative / Balanced / Aggressive
- **Description Text**: Dynamic explanation of selected mode

### Data Source Status
- **Badge System**: Green (✓) active, Red (✗) failed
- **Real-Time Updates**: Status changes reflect API availability

### Indicator Cards Grid
- **9 Metric Cards**: Price, SMA, F&G, RSI, MACD, Bollinger, Mempool, Network, Volume
- **Color-Coded Values**: Dynamic styling based on values
- **Responsive Layout**: 1-3 columns based on screen size

### Chart Section
- **Price Chart**: 60 days of price data with technical overlays
- **Indicator Chart**: Dual-axis RSI and MACD visualization
- **Loading States**: Skeleton screens during data fetch

### Calculation History
- **Last 10 Entries**: Timestamped score log
- **Metadata Display**: Score, risk mode, confidence percentage
- **Persistent Storage**: LocalStorage backup

---

## ⚠️ Limitations & Disclaimers

### Financial Disclaimer
**⚠️ NOT FINANCIAL ADVICE**

This dashboard is provided **for educational and informational purposes only**. It is NOT:
- Financial, investment, or trading advice
- A guarantee of future returns
- A recommendation to buy or sell Bitcoin
- Suitable as the sole basis for investment decisions

### Important Considerations

**Past Performance ≠ Future Results**
- Historical data and indicators do not guarantee future outcomes
- Cryptocurrency markets are highly volatile and unpredictable
- All investments carry risk, including total loss of capital

**API Rate Limits**
- Free tier APIs have usage restrictions
- Excessive requests may result in temporary blocks
- 60-second refresh cooldown implemented to prevent abuse

**Data Accuracy Depends on API Availability**
- Scores require active data sources for accuracy
- Check confidence levels before making decisions
- API outages will affect score calculations

**Technical Limitations**
- Pure client-side application with browser-based processing
- No backend data persistence or user accounts
- Browser localStorage clears if cache is cleared
- Some browsers may have CORS restrictions with file:// protocol

**Risk Factors**
- Regulatory changes can impact Bitcoin value
- Security risks in cryptocurrency storage
- Market manipulation and extreme volatility
- Technical failures and exchange issues

### Recommended Use
✅ **DO:**
- Use as one of multiple research tools
- Understand the underlying indicators
- Apply your own risk management
- Research thoroughly before investing
- Consult financial professionals

❌ **DON'T:**
- Rely solely on this tool for decisions
- Invest more than you can afford to lose
- Ignore other market factors
- Trust blindly in automated scores
- Trade based on emotions

---

## 🤝 Contributing

We welcome contributions from the community! Here's how you can help:

### How to Contribute

1. **Fork the Repository**
   - Click the "Fork" button at the top right of the repository page

2. **Create a Feature Branch**
   ```bash
   git checkout -b feature/your-feature-name
   ```

3. **Make Your Changes**
   - Write clean, well-documented code
   - Follow existing code style and conventions
   - Test your changes thoroughly

4. **Commit Your Changes**
   ```bash
   git add .
   git commit -m "Add: Brief description of your changes"
   ```

5. **Push to Your Fork**
   ```bash
   git push origin feature/your-feature-name
   ```

6. **Submit a Pull Request**
   - Go to the original repository
   - Click "New Pull Request"
   - Provide a clear description of your changes

### Contribution Guidelines

- **Code Quality**: Ensure your code is clean and well-documented
- **Testing**: Test all changes locally before submitting
- **Commits**: Use clear, descriptive commit messages
- **Documentation**: Update README if you add new features
- **Issues**: Check existing issues before creating new ones

### Areas for Contribution

- 🐛 Bug fixes and error handling improvements
- ✨ New features and enhancements
- 📚 Documentation improvements
- 🎨 UI/UX improvements
- 🧪 Additional technical indicators
- 🌐 Internationalization/translations
- ♿ Accessibility improvements

---

## 🐛 Issues and Feature Requests

### Reporting Issues

Found a bug? Please help us improve by reporting it:

1. **Check Existing Issues**: Search to see if it's already reported
2. **Create New Issue**: Use the GitHub Issues tab
3. **Provide Details**:
   - Clear description of the issue
   - Steps to reproduce
   - Expected vs actual behavior
   - Browser and OS information
   - Screenshots if applicable

### Feature Requests

Have an idea for a new feature?

1. **Open a Feature Request**: Use GitHub Issues with "Feature Request" label
2. **Describe the Feature**: What should it do and why is it useful?
3. **Use Cases**: Provide examples of how it would be used
4. **Discussion**: Be open to feedback and discussion

---

## 🔮 Future Enhancements

### Potential Features
- **Backtesting Framework**: Historical performance analysis of signals
- **Real-Time WebSocket Updates**: Live data streaming instead of polling
- **Additional Data Sources**: Integration with more APIs (Glassnode, CryptoQuant)
- **User Customization**: 
  - Adjustable indicator parameters
  - Custom weight configuration for sub-models
  - Personalized alert thresholds
- **Advanced Charts**:
  - Candlestick patterns
  - Volume profile
  - Multiple timeframe analysis
- **Portfolio Integration**: Track actual positions and P&L
- **Machine Learning Enhancement**: True ML model training on historical data
- **Social Sentiment**: Twitter/Reddit sentiment analysis
- **Mobile App**: Native iOS/Android applications
- **Alert System**: Email/SMS notifications for signals
- **Multi-Asset Support**: Extend to ETH, altcoins

### Community Ideas
- Open to suggestions via GitHub Issues
- Vote on features you'd like to see
- Contribute implementations via pull requests

---

## 📄 License

This project is licensed under the **MIT License** - see the [`LICENSE`](LICENSE) file for details.

### MIT License Summary

```
Copyright (c) 2025 Bitcoin Buy-Sell Dashboard

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 🙏 Credits & Acknowledgments

### API Providers
- **CoinGecko** - Comprehensive cryptocurrency data
- **Alternative.me** - Fear & Greed Index
- **Mempool.space** - Bitcoin network statistics
- **CoinPaprika** - Market data and volume metrics
- **Blockchain.com** - On-chain analytics
- **OpenRouter** - AI model access (optional feature)

### Technology Stack
- **Tailwind CSS** - Utility-first CSS framework
- **Chart.js** - Beautiful, responsive charts
- **Google Fonts** - Inter typeface
- **MDN Web Docs** - JavaScript reference and standards

### Inspiration
- Traditional technical analysis methodologies
- Modern ensemble machine learning approaches
- Quantitative finance principles
- Open-source cryptocurrency tools community

---

## 📞 Support & Contact

### Getting Help
1. Check this README for detailed documentation
2. Review the inline code comments in [`index.html`](index.html)
3. Open an issue on GitHub for bugs or questions
4. Check existing issues for common problems

### Useful Resources
- [Bitcoin Whitepaper](https://bitcoin.org/bitcoin.pdf)
- [Technical Analysis Guide](https://www.investopedia.com/technical-analysis-4689657)
- [Chart.js Documentation](https://www.chartjs.org/docs/latest/)
- [Tailwind CSS Docs](https://tailwindcss.com/docs)
- [GitHub Pages Documentation](https://docs.github.com/en/pages)

---

**Built with ❤️ for the Bitcoin community**

*Remember: Do your own research (DYOR), invest responsibly, and never invest more than you can afford to lose.*