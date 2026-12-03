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
    let arrowChar, rgb, label;

    if (diff > 3) {
        arrowChar = '\u2191';
        rgb = '34, 197, 94';
        label = 'Score trending up';
    } else if (diff < -3) {
        arrowChar = '\u2193';
        rgb = '239, 68, 68';
        label = 'Score trending down';
    } else {
        arrowChar = '\u2192';
        rgb = '234, 179, 8';
        label = 'Score flat';
    }

    const color = `rgb(${rgb})`;
    arrow.textContent = arrowChar;
    arrow.style.color = color;
    arrow.setAttribute('aria-label', label);
    arrow.title = label;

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
                // was `color + '33'`, i.e. "rgb(...)33" — an invalid CSS colour
                backgroundColor: `rgba(${rgb}, 0.2)`,
                borderWidth: 2,
                pointRadius: 0,
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            // responsive: the canvas is CSS-stretched to full width, so a fixed
            // 200px bitmap rendered blurry
            responsive: true,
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
