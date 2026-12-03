// Bitcoin Smart HODL Buy Signal - Export/Import Module

import { STORAGE_KEYS } from './config.js';
import { readJSON } from './utils.js';
import { sanitizeSettings, loadSettings, saveSettings } from './settings.js';
import { sanitizeRules } from './alerts.js';

const EXPORT_VERSION = 2;
const VALID_REFRESH_MS = new Set([0, 60000, 300000, 900000, 1800000]);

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
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoking synchronously can cancel the download in some browsers
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Build the settings export payload. The API key is deliberately excluded.
 */
export function buildSettingsExport() {
    const autoRefresh = parseInt(localStorage.getItem(STORAGE_KEYS.AUTO_REFRESH), 10);
    return {
        _version: EXPORT_VERSION,
        _exportedAt: new Date().toISOString(),
        // v1 exported localStorage 'btc_scoring_settings', a key nothing ever
        // wrote to, so every export had empty settings. Settings live under
        // STORAGE_KEYS.SETTINGS.
        settings: loadSettings(),
        alertRules: sanitizeRules(readJSON(STORAGE_KEYS.ALERT_RULES, [])),
        aiModel: localStorage.getItem(STORAGE_KEYS.AI_MODEL) || null,
        autoRefreshInterval: Number.isFinite(autoRefresh) ? autoRefresh : null
    };
}

/**
 * Collect all dashboard settings and export as a JSON file download
 */
export function exportSettings() {
    _downloadFile(
        JSON.stringify(buildSettingsExport(), null, 2),
        'btc-dashboard-settings-' + _dateStamp() + '.json',
        'application/json'
    );
}

/**
 * Validate an imported settings payload and write it to storage.
 * Accepts v2 files and v1 files (whose `scoring` block was always empty).
 *
 * @param {Object} data - Parsed JSON
 * @returns {{ settings: Object, alertRules: Array|null, aiModel: string|null, autoRefreshInterval: number|null }}
 * @throws {Error} If the payload is not a settings export
 */
export function applySettingsImport(data) {
    if (!data || typeof data !== 'object' || !data._version) {
        throw new Error('Invalid settings file: missing _version');
    }

    let rawSettings;
    if (data.settings && typeof data.settings === 'object') {
        rawSettings = data.settings;
    } else if (data.scoring && typeof data.scoring === 'object') {
        rawSettings = { scoring: data.scoring, risk: data.risk };
    } else {
        throw new Error('Invalid settings file: missing settings');
    }

    const settings = sanitizeSettings(rawSettings);
    saveSettings(settings);

    let alertRules = null;
    if (Array.isArray(data.alertRules)) {
        alertRules = sanitizeRules(data.alertRules);
        localStorage.setItem(STORAGE_KEYS.ALERT_RULES, JSON.stringify(alertRules));
    }

    let aiModel = null;
    if (typeof data.aiModel === 'string' && /^[\w.\-]+\/[\w.:\-]+$/.test(data.aiModel)) {
        aiModel = data.aiModel;
        localStorage.setItem(STORAGE_KEYS.AI_MODEL, aiModel);
    }

    let autoRefreshInterval = null;
    const interval = Number(data.autoRefreshInterval);
    if (data.autoRefreshInterval !== null && VALID_REFRESH_MS.has(interval)) {
        autoRefreshInterval = interval;
        localStorage.setItem(STORAGE_KEYS.AUTO_REFRESH, String(interval));
    }

    return { settings, alertRules, aiModel, autoRefreshInterval };
}

/**
 * Import settings from a JSON file
 * @param {File} file - File object to read
 * @returns {Promise<Object>} What was applied (see applySettingsImport)
 * @throws {Error} If the file format is invalid
 */
export async function importSettings(file) {
    const text = await file.text();
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('Invalid settings file: not valid JSON');
    }
    return applySettingsImport(data);
}

/**
 * Quote a CSV field when it contains a separator, quote or newline.
 * Also neutralises spreadsheet formula injection (=, +, -, @ prefixes).
 */
function csvField(value) {
    if (value === null || value === undefined) return '';
    let s = String(value);
    if (typeof value === 'string' && /^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Build CSV text for the score history log.
 */
export function buildScoreHistoryCSV(log) {
    const header = 'Timestamp,Score,Risk Mode,Confidence,BTC Price';
    const rows = (log || []).map(entry => [
        entry.timestamp,
        entry.score,
        entry.aggressiveness,
        entry.confidence,
        Number.isFinite(entry.price) ? entry.price.toFixed(2) : ''
    ].map(csvField).join(','));
    return [header, ...rows].join('\n');
}

/**
 * Export score history log as a CSV file download
 * @param {Array} log - Array of score history entries
 */
export function exportScoreHistoryCSV(log) {
    _downloadFile(
        buildScoreHistoryCSV(log),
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
