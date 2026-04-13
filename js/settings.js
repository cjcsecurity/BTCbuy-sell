// Settings Panel — exposes SCORING_CONFIG and RISK_CONFIG values for user tuning

import { SCORING_CONFIG, RISK_CONFIG } from './config.js';

const SETTINGS_KEY = 'btc_user_settings';

const DEFAULTS = {
    scoring: JSON.parse(JSON.stringify(SCORING_CONFIG)),
    risk: JSON.parse(JSON.stringify(RISK_CONFIG))
};

export function loadSettings() {
    try {
        const stored = localStorage.getItem(SETTINGS_KEY);
        if (stored) {
            const parsed = JSON.parse(stored);
            return {
                scoring: { ...DEFAULTS.scoring, ...parsed.scoring },
                risk: { ...DEFAULTS.risk, ...parsed.risk }
            };
        }
    } catch { /* fall through */ }
    return JSON.parse(JSON.stringify(DEFAULTS));
}

export function saveSettings(settings) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function resetSettings() {
    localStorage.removeItem(SETTINGS_KEY);
    return JSON.parse(JSON.stringify(DEFAULTS));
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

const SETTING_GROUPS = [
    {
        label: 'Momentum', prefix: 'scoring.momentum',
        fields: [
            { key: 'macdWeight', label: 'MACD Weight', step: 1 },
            { key: 'rsiWeight', label: 'RSI Weight', step: 1 },
            { key: 'mempoolWeight', label: 'Mempool Weight', step: 1 },
            { key: 'rsiCenter', label: 'RSI Center', step: 1 },
            { key: 'rsiRange', label: 'RSI Range', step: 1 }
        ]
    },
    {
        label: 'Trend', prefix: 'scoring.trend',
        fields: [
            { key: 'smaRatioWeight', label: 'SMA Weight', step: 1 },
            { key: 'bollingerWeight', label: 'BB Weight', step: 1 },
            { key: 'rsiWeight', label: 'RSI Weight', step: 1 },
            { key: 'smaCenter', label: 'SMA Center', step: 0.01 },
            { key: 'bbCenter', label: 'BB Center', step: 1 }
        ]
    },
    {
        label: 'Sentiment', prefix: 'scoring.sentiment',
        fields: [
            { key: 'fngWeight', label: 'F&G Weight', step: 1 },
            { key: 'fngCenter', label: 'F&G Center', step: 1 },
            { key: 'volumeWeight', label: 'Volume Weight', step: 1 }
        ]
    },
    {
        label: 'On-Chain', prefix: 'scoring.onchain',
        fields: [
            { key: 'activityWeight', label: 'Activity Weight', step: 1 },
            { key: 'unconfirmedWeight', label: 'Unconfirmed Wt', step: 1 },
            { key: 'feeWeight', label: 'Fee Weight', step: 1 }
        ]
    },
    {
        label: 'Risk', prefix: 'risk',
        fields: [
            { key: 'atrMultiplier', label: 'ATR Multiplier', step: 0.1 },
            { key: 'atrPeriod', label: 'ATR Period', step: 1 },
            { key: 'riskPerTrade', label: 'Risk/Trade', step: 0.005 },
            { key: 'maxPositionSize', label: 'Max Position %', step: 0.05 },
            { key: 'maxDrawdown', label: 'Max Drawdown', step: 0.01 },
            { key: 'minRiskReward', label: 'Min R/R', step: 0.1 }
        ]
    }
];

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
    grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

    for (const group of SETTING_GROUPS) {
        const card = document.createElement('div');
        card.className = 'bg-gray-700 p-3 rounded-lg';

        const title = document.createElement('h4');
        title.className = 'text-sm font-semibold text-white mb-2';
        title.textContent = group.label;
        card.appendChild(title);

        for (const field of group.fields) {
            const value = getSettingValue(settings, group.prefix, field.key);
            const row = document.createElement('div');
            row.className = 'flex justify-between items-center mb-1';

            const label = document.createElement('label');
            label.className = 'text-xs text-gray-400';
            label.textContent = field.label;

            const input = document.createElement('input');
            input.type = 'number';
            input.value = value;
            input.step = field.step;
            input.dataset.group = group.prefix;
            input.dataset.key = field.key;
            input.className = 'w-20 px-2 py-1 bg-gray-600 border border-gray-500 rounded text-white text-xs text-right';

            row.appendChild(label);
            row.appendChild(input);
            card.appendChild(row);
        }

        grid.appendChild(card);
    }

    container.appendChild(grid);

    const btnRow = document.createElement('div');
    btnRow.className = 'flex gap-2 mt-4';

    const applyBtn = document.createElement('button');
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
        saveSettings(current);
        applySettings(current);
        if (onApply) onApply();
    });

    const resetBtn = document.createElement('button');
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
    container.appendChild(btnRow);
}
