// Bitcoin Smart HODL Buy Signal - Score Sparkline

let sparklineChart = null;

/**
 * Update the score sparkline chart and trend arrow
 * @param {Array} log - Array of log entries with .score property (newest first)
 */
export function updateSparkline(log) {
    const canvas = document.getElementById('score-sparkline');
    const arrow = document.getElementById('score-trend-arrow');
    if (!canvas || !arrow) return;

    const scores = log.slice(0, 10).map(e => e.score).reverse();

    if (scores.length < 2) {
        arrow.textContent = '--';
        return;
    }

    const diff = scores[scores.length - 1] - scores[0];
    let arrowChar, color;

    if (diff > 3) {
        arrowChar = '\u2191';
        color = 'rgb(34, 197, 94)';
    } else if (diff < -3) {
        arrowChar = '\u2193';
        color = 'rgb(239, 68, 68)';
    } else {
        arrowChar = '\u2192';
        color = 'rgb(234, 179, 8)';
    }

    arrow.textContent = arrowChar;
    arrow.style.color = color;

    if (sparklineChart) {
        sparklineChart.destroy();
    }

    sparklineChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels: scores.map((_, i) => i),
            datasets: [{
                data: scores,
                borderColor: color,
                backgroundColor: color + '33',
                borderWidth: 2,
                pointRadius: 0,
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: false,
            maintainAspectRatio: false,
            animation: { duration: 300 },
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: {
                x: { display: false },
                y: { display: false, min: 0, max: 100 }
            }
        }
    });
}
