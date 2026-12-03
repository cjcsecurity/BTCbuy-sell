// Bitcoin Smart HODL Buy Signal - Alert Manager

import { STORAGE_KEYS } from './config.js';
import { readJSON } from './utils.js';

const RULE_TYPES = ['score', 'price', 'rsi', 'fng'];
const DIRECTIONS = ['above', 'below'];
const TYPE_LABELS = { score: 'Score', price: 'Price', rsi: 'RSI', fng: 'Fear & Greed' };
const MAX_HISTORY = 50;

/**
 * Drop anything that is not a well-formed rule (corrupt storage, hand-edited
 * or imported files).
 */
export function sanitizeRules(rules) {
    if (!Array.isArray(rules)) return [];
    return rules
        .filter(r => r && RULE_TYPES.includes(r.type) && DIRECTIONS.includes(r.direction)
            && Number.isFinite(Number(r.threshold)))
        .map(r => ({
            id: String(r.id || makeId()),
            type: r.type,
            direction: r.direction,
            threshold: Number(r.threshold),
            enabled: r.enabled !== false,
            triggered: Boolean(r.triggered)
        }));
}

function makeId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function formatValue(type, value) {
    if (type === 'price') return `$${Math.round(value).toLocaleString('en-US')}`;
    if (type === 'rsi') return value.toFixed(1);
    return String(Math.round(value));
}

/**
 * Describe a rule for display, e.g. "RSI < 30".
 */
export function describeRule(rule) {
    const symbol = rule.direction === 'above' ? '>' : '<';
    return `${TYPE_LABELS[rule.type] || rule.type} ${symbol} ${formatValue(rule.type, rule.threshold)}`;
}

/**
 * AlertManager handles user-defined alert rules for price, score, RSI,
 * and Fear & Greed thresholds. It persists rules and history to
 * localStorage and fires browser notifications + an audible beep
 * when a condition becomes true.
 *
 * A rule fires once when its condition becomes true, then re-arms itself
 * once the value moves back across the threshold. (Previously a rule fired
 * once and stayed silent forever unless toggled off and on.)
 */
class AlertManager {
    constructor() {
        /** @type {{ id: string, type: 'score'|'price'|'rsi'|'fng', direction: 'above'|'below', threshold: number, enabled: boolean, triggered: boolean }[]} */
        this.rules = [];

        /** @type {{ message: string, timestamp: string }[]} */
        this.history = [];

        /** @type {AudioContext|null} */
        this.audioCtx = null;
    }

    /**
     * Load persisted rules and history.
     */
    init() {
        this.reload();
    }

    /**
     * Re-read rules and history from storage (e.g. after a settings import).
     */
    reload() {
        this.rules = sanitizeRules(readJSON(STORAGE_KEYS.ALERT_RULES, []));
        const history = readJSON(STORAGE_KEYS.ALERT_HISTORY, []);
        this.history = Array.isArray(history) ? history.slice(0, MAX_HISTORY) : [];
    }

    get notificationsGranted() {
        return typeof Notification !== 'undefined' && Notification.permission === 'granted';
    }

    /**
     * Ask for notification permission. Browsers ignore or penalise requests
     * that are not triggered by a user gesture, so this is called when the
     * user adds a rule rather than on page load.
     */
    requestNotificationPermission() {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
            Notification.requestPermission().catch(() => { /* ignored */ });
        }
    }

    /**
     * Add a new alert rule.
     * @param {{ type: 'score'|'price'|'rsi'|'fng', direction: 'above'|'below', threshold: number }} param0
     * @returns {boolean} true if the rule was valid and added
     */
    addRule({ type, direction, threshold }) {
        const [rule] = sanitizeRules([{ id: makeId(), type, direction, threshold, enabled: true, triggered: false }]);
        if (!rule) return false;
        this.rules.push(rule);
        this._persist();
        this.requestNotificationPermission();
        return true;
    }

    /**
     * Remove a rule by id.
     * @param {string} id
     */
    removeRule(id) {
        this.rules = this.rules.filter((r) => r.id !== id);
        this._persist();
    }

    /**
     * Toggle a rule's enabled state and reset its triggered flag.
     * @param {string} id
     */
    toggleRule(id) {
        const rule = this.rules.find((r) => r.id === id);
        if (rule) {
            rule.enabled = !rule.enabled;
            rule.triggered = false;
            this._persist();
        }
    }

    /**
     * Evaluate all enabled rules against current app state.
     * @param {object} appState - Live dashboard state
     * @returns {string[]} messages for the alerts that fired
     */
    evaluate(appState) {
        const valueMap = {
            score: appState.score?.final,
            price: appState.indicators?.btcPrice,
            rsi: appState.indicators?.rsi,
            fng: appState.indicators?.fearAndGreed,
        };

        const fired = [];

        for (const rule of this.rules) {
            if (!rule.enabled) continue;

            const value = valueMap[rule.type];
            if (!Number.isFinite(value)) continue;

            const conditionMet =
                rule.direction === 'above'
                    ? value >= rule.threshold
                    : value <= rule.threshold;

            if (!conditionMet) {
                rule.triggered = false; // re-arm
                continue;
            }

            if (rule.triggered) continue;
            rule.triggered = true;

            const message = `${describeRule(rule)} — now ${formatValue(rule.type, value)}`;
            fired.push(message);
            this._fire(message);

            this.history.unshift({
                message,
                timestamp: new Date().toISOString(),
            });
        }

        if (this.history.length > MAX_HISTORY) {
            this.history.length = MAX_HISTORY;
        }

        this._persist();
        return fired;
    }

    /**
     * Reset all rules' triggered flag so they can fire again.
     */
    resetTriggered() {
        for (const rule of this.rules) {
            rule.triggered = false;
        }
        this._persist();
    }

    /**
     * Fire a browser notification and play an audible beep.
     * @param {string} message
     */
    _fire(message) {
        if (this.notificationsGranted) {
            try {
                new Notification('BTC Dashboard Alert', { body: message });
            } catch { /* some mobile browsers only allow notifications from a service worker */ }
        }
        this._beep();
    }

    /**
     * Play a short 440 Hz beep via the Web Audio API. One AudioContext is
     * reused: browsers cap how many can exist, and the old code leaked one
     * per alert.
     */
    _beep() {
        try {
            const AudioCtor = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtor) return;
            if (!this.audioCtx) this.audioCtx = new AudioCtor();
            const ctx = this.audioCtx;
            if (ctx.state === 'suspended') ctx.resume();

            const oscillator = ctx.createOscillator();
            const gain = ctx.createGain();

            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(440, ctx.currentTime);
            gain.gain.setValueAtTime(0.3, ctx.currentTime);

            oscillator.connect(gain);
            gain.connect(ctx.destination);

            oscillator.start();
            oscillator.stop(ctx.currentTime + 0.2);
        } catch { /* AudioContext not available */ }
    }

    /**
     * Persist rules and history to localStorage.
     */
    _persist() {
        try {
            localStorage.setItem(STORAGE_KEYS.ALERT_RULES, JSON.stringify(this.rules));
            localStorage.setItem(STORAGE_KEYS.ALERT_HISTORY, JSON.stringify(this.history));
        } catch { /* storage full or unavailable */ }
    }
}

export { AlertManager };
export default new AlertManager();
