// Bitcoin Smart HODL Buy Signal - Chart Functions

import { calculateRSIArray, calculateMACDArray, calculateBollingerBandsArray, calculateSMAArray } from './indicators.js';
import { verdictFor } from './scoring.js';
import { formatCurrency } from './utils.js';

// Days shown on the charts. Indicators are computed over the full fetched
// history first so the overlays are fully warmed up across the visible window.
const DISPLAY_DAYS = 60;

/**
 * Left-pad an indicator array with nulls so index i lines up with price i.
 */
export function alignToLength(values, length) {
    if (values.length >= length) return values.slice(values.length - length);
    return [...Array(length - values.length).fill(null), ...values];
}

/**
 * Build aligned chart series from daily [timestamp, price] pairs.
 * Exported for tests.
 */
export function buildChartSeries(priceData, displayDays = DISPLAY_DAYS) {
    const prices = priceData.map(p => p[1]);
    const n = prices.length;
    const start = Math.max(0, n - displayDays);
    const visible = arr => alignToLength(arr, n).slice(start);

    const bb = calculateBollingerBandsArray(prices);

    return {
        labels: priceData.slice(start).map(p => new Date(p[0]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })),
        prices: prices.slice(start),
        bbUpper: visible(bb.upper),
        bbLower: visible(bb.lower),
        sma50: visible(calculateSMAArray(prices, 50)),
        rsi: visible(calculateRSIArray(prices)),
        macdHistogram: visible(calculateMACDArray(prices))
    };
}

/**
 * Update the price chart with indicators
 */
export function updatePriceChart(appState) {
    if (!appState.priceData || appState.priceData.length === 0) {
        document.getElementById('price-chart-loading').classList.add('hidden');
        document.getElementById('price-chart-error').classList.remove('hidden');
        return;
    }

    document.getElementById('price-chart-loading').classList.add('hidden');
    document.getElementById('price-chart-error').classList.add('hidden');

    const ctx = document.getElementById('price-chart').getContext('2d');
    const markerTooltip = points => ctx2 => `${ctx2.dataset.label}: score ${points[ctx2.dataIndex].score}`;

    // Prepare data (Bollinger Bands used to be plotted without left-padding,
    // which shifted them 19 days to the left of the price line)
    const series = buildChartSeries(appState.priceData);
    const { labels, prices } = series;
    const bb = { upper: series.bbUpper, lower: series.bbLower };

    // Buy and sell readings from the history log, on the same thresholds as
    // the gauge verdict. Shapes differ (up/down triangle), not just color.
    const buyPoints = [];
    const sellPoints = [];
    (appState.log || []).forEach(entry => {
        const entryDate = new Date(entry.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const index = labels.indexOf(entryDate);
        if (index === -1) return;
        const tone = verdictFor(entry.score).tone;
        if (tone !== 'buy' && tone !== 'sell') return;
        const point = {
            x: index,
            y: Number.isFinite(entry.price) ? entry.price : prices[index],
            score: entry.score
        };
        (tone === 'buy' ? buyPoints : sellPoints).push(point);
    });

    const canvas = document.getElementById('price-chart');
    const first = prices.find(Number.isFinite);
    const last = prices[prices.length - 1];
    canvas.setAttribute('aria-label', Number.isFinite(first) && Number.isFinite(last)
        ? `Bitcoin price over the last ${labels.length} days, from ${formatCurrency(first)} to ${formatCurrency(last)}, with Bollinger Bands and the 50-day average. ${buyPoints.length} buy and ${sellPoints.length} sell readings marked.`
        : 'Bitcoin price chart');

    // Destroy existing chart
    if (appState.charts.priceChart) {
        appState.charts.priceChart.destroy();
    }

    // Create new chart
    appState.charts.priceChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Bollinger Upper',
                    data: bb.upper,
                    borderColor: 'rgba(156, 163, 175, 0.3)',
                    backgroundColor: 'rgba(156, 163, 175, 0.1)',
                    borderWidth: 1,
                    fill: '+1',
                    pointRadius: 0,
                    tension: 0.4
                },
                {
                    label: 'Bollinger Lower',
                    data: bb.lower,
                    borderColor: 'rgba(156, 163, 175, 0.3)',
                    backgroundColor: 'rgba(156, 163, 175, 0.1)',
                    borderWidth: 1,
                    fill: false,
                    pointRadius: 0,
                    tension: 0.4
                },
                {
                    label: 'BTC Price',
                    data: prices,
                    borderColor: 'rgb(59, 130, 246)',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    borderWidth: 2,
                    fill: false,
                    pointRadius: 0,
                    tension: 0 // straight segments: smoothing invented price moves between closes
                },
                {
                    label: '50-Day SMA',
                    data: series.sma50,
                    borderColor: 'rgb(249, 115, 22)',
                    borderWidth: 2,
                    fill: false,
                    pointRadius: 0,
                    tension: 0.4
                },
                {
                    label: 'Buy readings',
                    data: buyPoints.map(p => ({ x: p.x, y: p.y })),
                    backgroundColor: 'rgb(34, 197, 94)',
                    borderColor: 'rgb(17, 24, 39)',
                    pointStyle: 'triangle',
                    pointRadius: 7,
                    pointHoverRadius: 9,
                    showLine: false,
                    type: 'scatter',
                    tooltipLabel: markerTooltip(buyPoints)
                },
                {
                    label: 'Sell readings',
                    data: sellPoints.map(p => ({ x: p.x, y: p.y })),
                    backgroundColor: 'rgb(248, 113, 113)',
                    borderColor: 'rgb(17, 24, 39)',
                    pointStyle: 'triangle',
                    rotation: 180,
                    pointRadius: 7,
                    pointHoverRadius: 9,
                    showLine: false,
                    type: 'scatter',
                    tooltipLabel: markerTooltip(sellPoints)
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: 'rgb(229, 231, 235)',
                        usePointStyle: true,
                        padding: 15
                    }
                },
                tooltip: {
                    enabled: true,
                    backgroundColor: 'rgba(31, 41, 55, 0.9)',
                    titleColor: 'rgb(229, 231, 235)',
                    bodyColor: 'rgb(229, 231, 235)',
                    borderColor: 'rgb(75, 85, 99)',
                    borderWidth: 1,
                    padding: 10,
                    displayColors: true,
                    callbacks: {
                        label: function(context) {
                            if (context.dataset.tooltipLabel) {
                                return context.dataset.tooltipLabel(context);
                            }
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.parsed.y !== null) {
                                label += '$' + context.parsed.y.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                            }
                            return label;
                        }
                    }
                },
                zoom: {
                    zoom: {
                        wheel: {
                            enabled: true
                        },
                        pinch: {
                            enabled: true
                        },
                        mode: 'x'
                    },
                    pan: {
                        enabled: true,
                        mode: 'x'
                    }
                }
            },
            scales: {
                x: {
                    ticks: {
                        color: 'rgb(156, 163, 175)',
                        maxRotation: 45,
                        minRotation: 45
                    },
                    grid: {
                        color: 'rgba(75, 85, 99, 0.3)'
                    }
                },
                y: {
                    ticks: {
                        color: 'rgb(156, 163, 175)',
                        callback: function(value) {
                            return '$' + value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
                        }
                    },
                    grid: {
                        color: 'rgba(75, 85, 99, 0.3)'
                    }
                }
            }
        }
    });
}

/**
 * Update the indicator chart (RSI & MACD)
 */
export function updateIndicatorChart(appState) {
    if (!appState.priceData || appState.priceData.length === 0) {
        document.getElementById('indicator-chart-loading').classList.add('hidden');
        document.getElementById('indicator-chart-error').classList.remove('hidden');
        return;
    }

    document.getElementById('indicator-chart-loading').classList.add('hidden');
    document.getElementById('indicator-chart-error').classList.add('hidden');

    const ctx = document.getElementById('indicator-chart').getContext('2d');

    // RSI used to come from 4-day OHLC candles and was stretched across daily
    // labels; both series now come from the same daily closes.
    const series = buildChartSeries(appState.priceData);
    const { labels } = series;
    const rsiArray = series.rsi;
    const macdArray = series.macdHistogram;

    const lastRsi = rsiArray[rsiArray.length - 1];
    const lastMacd = macdArray[macdArray.length - 1];
    document.getElementById('indicator-chart').setAttribute('aria-label',
        `RSI and MACD histogram over the last ${labels.length} days. Latest RSI ${Number.isFinite(lastRsi) ? lastRsi.toFixed(1) : 'unavailable'}; MACD histogram ${Number.isFinite(lastMacd) ? (lastMacd >= 0 ? 'positive' : 'negative') : 'unavailable'}.`);

    // Destroy existing chart
    if (appState.charts.indicatorChart) {
        appState.charts.indicatorChart.destroy();
    }

    // Create new chart
    appState.charts.indicatorChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'RSI',
                    data: rsiArray,
                    borderColor: 'rgb(139, 92, 246)',
                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                    borderWidth: 2,
                    fill: false,
                    pointRadius: 0,
                    tension: 0.4,
                    yAxisID: 'y'
                },
                {
                    label: 'RSI Overbought (70)',
                    data: Array(labels.length).fill(70),
                    borderColor: 'rgba(239, 68, 68, 0.5)',
                    borderWidth: 1,
                    borderDash: [5, 5],
                    fill: false,
                    pointRadius: 0,
                    yAxisID: 'y'
                },
                {
                    label: 'RSI Oversold (30)',
                    data: Array(labels.length).fill(30),
                    borderColor: 'rgba(34, 197, 94, 0.5)',
                    borderWidth: 1,
                    borderDash: [5, 5],
                    fill: false,
                    pointRadius: 0,
                    yAxisID: 'y'
                },
                {
                    label: 'MACD Histogram',
                    data: macdArray,
                    backgroundColor: macdArray.map(val => val >= 0 ? 'rgba(34, 197, 94, 0.6)' : 'rgba(239, 68, 68, 0.6)'),
                    borderColor: macdArray.map(val => val >= 0 ? 'rgb(34, 197, 94)' : 'rgb(239, 68, 68)'),
                    borderWidth: 1,
                    type: 'bar',
                    yAxisID: 'y1'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: 'rgb(229, 231, 235)',
                        usePointStyle: true,
                        padding: 15,
                        filter: function(item) {
                            return !item.text.includes('Overbought') && !item.text.includes('Oversold');
                        }
                    }
                },
                tooltip: {
                    enabled: true,
                    backgroundColor: 'rgba(31, 41, 55, 0.9)',
                    titleColor: 'rgb(229, 231, 235)',
                    bodyColor: 'rgb(229, 231, 235)',
                    borderColor: 'rgb(75, 85, 99)',
                    borderWidth: 1,
                    padding: 10,
                    displayColors: true,
                    callbacks: {
                        label: function(context) {
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.parsed.y !== null) {
                                label += context.parsed.y.toFixed(2);
                            }
                            return label;
                        }
                    }
                },
                zoom: {
                    zoom: {
                        wheel: {
                            enabled: true
                        },
                        pinch: {
                            enabled: true
                        },
                        mode: 'x'
                    },
                    pan: {
                        enabled: true,
                        mode: 'x'
                    }
                }
            },
            scales: {
                x: {
                    ticks: {
                        color: 'rgb(156, 163, 175)',
                        maxRotation: 45,
                        minRotation: 45
                    },
                    grid: {
                        color: 'rgba(75, 85, 99, 0.3)'
                    }
                },
                y: {
                    type: 'linear',
                    position: 'left',
                    min: 0,
                    max: 100,
                    ticks: {
                        color: 'rgb(156, 163, 175)',
                        callback: function(value) {
                            return value;
                        }
                    },
                    grid: {
                        color: 'rgba(75, 85, 99, 0.3)'
                    },
                    title: {
                        display: true,
                        text: 'RSI',
                        color: 'rgb(156, 163, 175)'
                    }
                },
                y1: {
                    type: 'linear',
                    position: 'right',
                    ticks: {
                        color: 'rgb(156, 163, 175)'
                    },
                    grid: {
                        drawOnChartArea: false
                    },
                    title: {
                        display: true,
                        text: 'MACD',
                        color: 'rgb(156, 163, 175)'
                    }
                }
            }
        }
    });
}

/**
 * Update all charts
 */
export function updateCharts(appState) {
    updatePriceChart(appState);
    updateIndicatorChart(appState);
}