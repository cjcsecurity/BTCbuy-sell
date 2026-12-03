// Settings Panel — exposes SCORING_CONFIG and RISK_CONFIG values for user tuning

import { SCORING_CONFIG, RISK_CONFIG, STORAGE_KEYS } from './config.js';

const SETTINGS_KEY = STORAGE_KEYS.SETTINGS;

const DEFAULTS = {
    scoring: JSON.parse(JSON.stringify(SCORING_CONFIG)),
    risk: JSON.parse(JSON.stringify(RISK_CONFIG))
};

const clone = obj => JSON.parse(JSON.stringify(obj));

const SETTING_GROUPS = [
    {
        label: 'Momentum', prefix: 'scoring.momentum',
        fields: [
            { key: 'macdWeight', label: 'MACD Weight', step: 1, min: 0 },
            { key: 'rsiWeight', label: 'RSI Weight', step: 1, min: 0 },
            { key: 'mempoolWeight', label: 'Mempool Weight', step: 1, min: 0 },
            { key: 'rsiCenter', label: 'RSI Center', step: 1, min: 0, max: 100 },
            { key: 'rsiRange', label: 'RSI Range', step: 1, min: 0.1 }
        ]
    },
    {
        label: 'Trend', prefix: 'scoring.trend',
        fields: [
            // (a stale "RSI Weight" field lived here after RSI was removed from
            // the trend score; it always rendered blank and did nothing)
            { key: 'smaRatioWeight', label: 'SMA Weight', step: 1, min: 0 },
            { key: 'bollingerWeight', label: 'BB Weight', step: 1, min: 0 },
            { key: 'smaCenter', label: 'SMA Center', step: 0.01, min: 0 },
            { key: 'smaRange', label: 'SMA Range', step: 0.01, min: 0.001 },
            { key: 'bbCenter', label: 'BB Center', step: 1 },
            { key: 'bbRange', label: 'BB Range', step: 1, min: 0.1 }
        ]
    },
    {
        label: 'Sentiment', prefix: 'scoring.sentiment',
        fields: [
            { key: 'fngWeight', label: 'F&G Weight', step: 1, min: 0 },
            { key: 'fngCenter', label: 'F&G Center', step: 1, min: 0, max: 100 },
            { key: 'fngRange', label: 'F&G Range', step: 1, min: 0.1 },
            { key: 'volumeWeight', label: 'Volume Weight', step: 1, min: 0 },
            { key: 'redditBlendWeight', label: 'Reddit Blend', step: 0.05, min: 0, max: 1 }
        ]
    },
    {
        label: 'On-Chain', prefix: 'scoring.onchain',
        fields: [
            { key: 'activityWeight', label: 'Activity Weight', step: 1, min: 0 },
            { key: 'unconfirmedWeight', label: 'Unconfirmed Wt', step: 1, min: 0 },
            { key: 'feeWeight', label: 'Fee Weight', step: 1, min: 0 }
        ]
    },
    {
        label: 'Risk', prefix: 'risk',
        fields: [
            { key: 'atrMultiplier', label: 'ATR Multiplier', step: 0.1, min: 0.1, max: 10 },
            { key: 'atrPeriod', label: 'ATR Period', step: 1, min: 2, max: 29, integer: true },
            { key: 'riskPerTrade', label: 'Risk/Trade', step: 0.005, min: 0.001, max: 0.2 },
            { key: 'maxPositionSize', label: 'Max Position', step: 0.05, min: 0.01, max: 1 },
            { key: 'maxDrawdown', label: 'Max Drawdown', step: 0.01, min: 0.01, max: 1 },
            { key: 'minRiskReward', label: 'Min R/R', step: 0.1, min: 0, max: 10 }
        ]
    }
];

const FIELD_RULES = new Map(
    SETTING_GROUPS.flatMap(g => g.fields.map(f => [`${g.prefix}.${f.key}`, f]))
);

/**
 * Clamp a numeric setting to its field's allowed range. A zero "range" used
 * to produce Infinity/NaN scores; negative weights inverted sub-scores.
 */
function constrain(path, value) {
    const rule = FIELD_RULES.get(path);
    if (!rule) return value;
    let v = value;
    if (rule.integer) v = Math.round(v);
    if (rule.min !== undefined) v = Math.max(rule.min, v);
    if (rule.max !== undefined) v = Math.min(rule.max, v);
    return v;
}

/**
 * Merge untrusted settings (storage or an imported file) onto the defaults:
 * only known keys, only finite numbers, clamped to each field's range.
 * Merging per group means keys added to the config later keep their defaults
 * (the old shallow merge dropped them for anyone with saved settings).
 */
export function sanitizeSettings(input) {
    const result = clone(DEFAULTS);
    if (!input || typeof input !== 'object') return result;

    const scoring = input.scoring && typeof input.scoring === 'object' ? input.scoring : {};
    for (const [group, defaults] of Object.entries(result.scoring)) {
        const values = scoring[group];
        if (!values || typeof values !== 'object') continue;
        for (const key of Object.keys(defaults)) {
            const v = Number(values[key]);
            if (values[key] !== null && values[key] !== '' && Number.isFinite(v)) {
                defaults[key] = constrain(`scoring.${group}.${key}`, v);
            }
        }
    }

    const risk = input.risk && typeof input.risk === 'object' ? input.risk : {};
    for (const key of Object.keys(result.risk)) {
        if (typeof result.risk[key] === 'boolean') {
            if (typeof risk[key] === 'boolean') result.risk[key] = risk[key];
            continue;
        }
        const v = Number(risk[key]);
        if (risk[key] !== null && risk[key] !== '' && risk[key] !== undefined && Number.isFinite(v)) {
            result.risk[key] = constrain(`risk.${key}`, v);
        }
    }

    return result;
}

export function loadSettings() {
    try {
        const stored = localStorage.getItem(SETTINGS_KEY);
        if (stored) return sanitizeSettings(JSON.parse(stored));
    } catch { /* fall through */ }
    return clone(DEFAULTS);
}

export function saveSettings(settings) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
}

export function resetSettings() {
    localStorage.removeItem(SETTINGS_KEY);
    return clone(DEFAULTS);
}

export function applySettings(settings) {
    if (settings.scoring) {
        for (const [group, values] of Object.entries(settings.scoring)) {
            if (SCORING_CONFIG[group]) {
                Object.assign(SCORING_CONFIG[group], values);
            }
        }
    }
    if (settings.risk) {
        Object.assign(RISK_CONFIG, settings.risk);
    }
}

function getSettingValue(settings, prefix, key) {
    const path = prefix.split('.');
    if (path[0] === 'scoring') return settings.scoring[path[1]][key];
    return settings.risk[key];
}

function setSettingValue(settings, prefix, key, value) {
    const path = prefix.split('.');
    if (path[0] === 'scoring') {
        settings.scoring[path[1]][key] = value;
    } else {
        settings.risk[key] = value;
    }
}

export function initSettingsPanel(onApply) {
    const container = document.getElementById('settings-panel-content');
    if (!container) return;

    const settings = loadSettings();
    container.replaceChildren();

    const grid = document.createElement('div');
    // Five columns inside the 2/3-width panel left ~150px per group, so
    // inputs spilled out of their cards.
    grid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4';

    for (const group of SETTING_GROUPS) {
        const card = document.createElement('fieldset');
        card.className = 'bg-gray-700 p-3 rounded-lg';

        const title = document.createElement('legend');
        title.className = 'text-sm font-semibold text-white mb-2 float-left w-full';
        title.textContent = group.label;
        card.appendChild(title);

        // The floated legend sat beside the first row; this clears it.
        const fields = document.createElement('div');
        fields.className = 'clear-both';
        card.appendChild(fields);

        for (const field of group.fields) {
            const value = getSettingValue(settings, group.prefix, field.key);
            const inputId = `setting-${group.prefix.replace(/\./g, '-')}-${field.key}`;
            const row = document.createElement('div');
            row.className = 'flex justify-between items-center gap-2 mb-1';

            const label = document.createElement('label');
            label.className = 'text-xs text-gray-300';
            label.htmlFor = inputId;
            label.textContent = field.label;

            const input = document.createElement('input');
            input.type = 'number';
            input.id = inputId;
            input.value = value;
            input.step = field.step;
            if (field.min !== undefined) input.min = field.min;
            if (field.max !== undefined) input.max = field.max;
            input.dataset.group = group.prefix;
            input.dataset.key = field.key;
            input.className = 'w-20 px-2 py-1 bg-gray-600 border border-gray-500 rounded text-white text-xs text-right';

            row.appendChild(label);
            row.appendChild(input);
            fields.appendChild(row);
        }

        grid.appendChild(card);
    }

    container.appendChild(grid);

    const btnRow = document.createElement('div');
    btnRow.className = 'flex items-center gap-2 mt-4';

    const status = document.createElement('span');
    status.className = 'text-xs text-gray-400 ml-2';
    status.setAttribute('role', 'status');

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.textContent = 'Apply';
    applyBtn.className = 'px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-md text-sm font-semibold transition';
    applyBtn.addEventListener('click', () => {
        const current = loadSettings();
        container.querySelectorAll('input[data-group]').forEach(inp => {
            const val = parseFloat(inp.value);
            if (!isNaN(val)) {
                setSettingValue(current, inp.dataset.group, inp.dataset.key, val);
            }
        });
        const clean = sanitizeSettings(current);
        saveSettings(clean);
        applySettings(clean);
        // Show any clamped values back to the user
        container.querySelectorAll('input[data-group]').forEach(inp => {
            inp.value = getSettingValue(clean, inp.dataset.group, inp.dataset.key);
        });
        status.textContent = 'Settings applied.';
        if (onApply) onApply();
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = 'Reset to Defaults';
    resetBtn.className = 'px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-md text-sm font-semibold transition';
    resetBtn.addEventListener('click', () => {
        const defaults = resetSettings();
        applySettings(defaults);
        initSettingsPanel(onApply);
        if (onApply) onApply();
    });

    btnRow.appendChild(applyBtn);
    btnRow.appendChild(resetBtn);
    btnRow.appendChild(status);
    container.appendChild(btnRow);
}
