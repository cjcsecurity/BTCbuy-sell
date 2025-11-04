// Bitcoin Smart HODL Buy Signal - Chart Functions

import { calculateRSIArray, calculateMACDArray, calculateBollingerBandsArray, calculateSMAArray } from './indicators.js';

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
    
    // Prepare data
    const labels = appState.priceData.map(p => new Date(p[0]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    const prices = appState.priceData.map(p => p[1]);
    
    // Calculate indicators
    const bb = calculateBollingerBandsArray(prices);
    const sma = calculateSMAArray(prices, 50);
    
    // Prepare buy/sell signal markers
    const signalPoints = [];
    if (appState.log && appState.log.length > 0) {
        appState.log.forEach(entry => {
            const entryDate = new Date(entry.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            const index = labels.indexOf(entryDate);
            if (index !== -1 && entry.score >= 50) {
                signalPoints.push({
                    x: index,
                    y: prices[index],
                    score: entry.score
                });
            }
        });
    }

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
                    tension: 0.4
                },
                {
                    label: '50-Day SMA',
                    data: [...Array(prices.length - sma.length).fill(null), ...sma],
                    borderColor: 'rgb(249, 115, 22)',
                    borderWidth: 2,
                    fill: false,
                    pointRadius: 0,
                    tension: 0.4
                },
                {
                    label: 'Buy Signals',
                    data: signalPoints.map(p => ({ x: p.x, y: p.y })),
                    backgroundColor: signalPoints.map(p => p.score >= 70 ? 'rgb(34, 197, 94)' : 'rgb(234, 179, 8)'),
                    borderColor: signalPoints.map(p => p.score >= 70 ? 'rgb(34, 197, 94)' : 'rgb(234, 179, 8)'),
                    pointRadius: 6,
                    pointHoverRadius: 8,
                    showLine: false,
                    type: 'scatter'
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
                            if (context.dataset.label === 'Buy Signals') {
                                const point = signalPoints[context.dataIndex];
                                return `${context.dataset.label}: Score ${point.score}`;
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
    if (!appState.priceData || appState.priceData.length === 0 || !appState.ohlcData || appState.ohlcData.length === 0) {
        document.getElementById('indicator-chart-loading').classList.add('hidden');
        document.getElementById('indicator-chart-error').classList.remove('hidden');
        return;
    }

    document.getElementById('indicator-chart-loading').classList.add('hidden');
    document.getElementById('indicator-chart-error').classList.add('hidden');

    const ctx = document.getElementById('indicator-chart').getContext('2d');
    
    // Prepare data
    const labels = appState.priceData.map(p => new Date(p[0]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    const prices = appState.priceData.map(p => p[1]);
    
    // Calculate indicators
    const rsiArray = calculateRSIArray(appState.ohlcData);
    const macdArray = calculateMACDArray(prices);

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
                    data: [...Array(labels.length - rsiArray.length).fill(null), ...rsiArray],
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
                    data: [...Array(labels.length - macdArray.length).fill(null), ...macdArray],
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