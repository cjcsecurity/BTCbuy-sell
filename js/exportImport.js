// Bitcoin Smart HODL Buy Signal - Export/Import Module

/**
 * Generate a date stamp string (YYYY-MM-DD)
 */
function _dateStamp() {
    return new Date().toISOString().slice(0, 10);
}

/**
 * Download a file to the user's machine via a temporary anchor element
 * @param {string} content - File content
 * @param {string} filename - Download filename
 * @param {string} mimeType - MIME type for the Blob
 */
function _downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

/**
 * Collect all dashboard settings and export as a JSON file download
 */
export function exportSettings() {
    const scoring = localStorage.getItem('btc_scoring_settings');
    const alertRules = localStorage.getItem('btc_alert_rules');
    const aiModel = localStorage.getItem('_bsc_m');
    const autoRefreshInterval = localStorage.getItem('btc_auto_refresh_interval');

    const data = {
        _version: 1,
        _exportedAt: new Date().toISOString(),
        scoring: scoring ? JSON.parse(scoring) : {},
        alertRules: alertRules ? JSON.parse(alertRules) : [],
        aiModel: aiModel || null,
        autoRefreshInterval: autoRefreshInterval || null
    };

    _downloadFile(
        JSON.stringify(data, null, 2),
        'btc-dashboard-settings-' + _dateStamp() + '.json',
        'application/json'
    );
}

/**
 * Import settings from a JSON file
 * @param {File} file - File object to read
 * @returns {Promise<Object>} Parsed settings data
 * @throws {Error} If the file format is invalid
 */
export function importSettings(file) {
    return file.text().then(text => {
        const data = JSON.parse(text);

        if (!data._version) {
            throw new Error('Invalid settings file: missing _version');
        }
        if (!data.scoring || typeof data.scoring !== 'object') {
            throw new Error('Invalid settings file: missing scoring object');
        }

        localStorage.setItem('btc_scoring_settings', JSON.stringify(data.scoring));

        if (data.alertRules) {
            localStorage.setItem('btc_alert_rules', JSON.stringify(data.alertRules));
        }
        if (data.aiModel) {
            localStorage.setItem('_bsc_m', data.aiModel);
        }
        if (data.autoRefreshInterval) {
            localStorage.setItem('btc_auto_refresh_interval', data.autoRefreshInterval);
        }

        return data;
    });
}

/**
 * Export score history log as a CSV file download
 * @param {Array} log - Array of score history entries
 */
export function exportScoreHistoryCSV(log) {
    const header = 'Timestamp,Score,Risk Mode,Confidence';
    const rows = log.map(entry =>
        `${entry.timestamp},${entry.score},${entry.aggressiveness},${entry.confidence}`
    );
    const csv = [header, ...rows].join('\n');

    _downloadFile(
        csv,
        'btc-score-history-' + _dateStamp() + '.csv',
        'text/csv'
    );
}

/**
 * Export backtest results as a JSON file download
 * @param {Object} results - Backtest results object
 */
export function exportBacktestResults(results) {
    _downloadFile(
        JSON.stringify(results, null, 2),
        'btc-backtest-' + _dateStamp() + '.json',
        'application/json'
    );
}
