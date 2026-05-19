// Bitcoin Smart HODL Buy Signal - Alert Manager

/**
 * AlertManager handles user-defined alert rules for price, score, RSI,
 * and Fear & Greed thresholds.  It persists rules and history to
 * localStorage and fires browser notifications + an audible beep
 * when a crossing condition is met.
 */
class AlertManager {
    constructor() {
        /** @type {{ id: string, type: 'score'|'price'|'rsi'|'fng', direction: 'above'|'below', threshold: number, enabled: boolean, triggered: boolean }[]} */
        this.rules = [];

        /** @type {{ message: string, timestamp: string }[]} */
        this.history = [];

        /** @type {boolean} */
        this.notificationsGranted = false;
    }

    /**
     * Load persisted rules / history and request notification permission.
     */
    init() {
        try {
            const savedRules = localStorage.getItem('btc_alert_rules');
            if (savedRules) this.rules = JSON.parse(savedRules);
        } catch { /* ignore corrupt data */ }

        try {
            const savedHistory = localStorage.getItem('btc_alert_history');
            if (savedHistory) this.history = JSON.parse(savedHistory);
        } catch { /* ignore corrupt data */ }

        if (typeof Notification !== 'undefined') {
            if (Notification.permission === 'granted') {
                this.notificationsGranted = true;
            } else if (Notification.permission === 'default') {
                Notification.requestPermission().then((perm) => {
                    this.notificationsGranted = perm === 'granted';
                });
            }
        }
    }

    /**
     * Add a new alert rule.
     * @param {{ type: 'score'|'price'|'rsi'|'fng', direction: 'above'|'below', threshold: number }} param0
     */
    addRule({ type, direction, threshold }) {
        const rule = {
            id: Date.now().toString(36),
            type,
            direction,
            threshold,
            enabled: true,
            triggered: false,
        };
        this.rules.push(rule);
        this._persist();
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
     * Evaluate all enabled, non-triggered rules against current app state.
     * @param {object} appState - Live dashboard state
     */
    evaluate(appState) {
        const valueMap = {
            score: appState.score?.final,
            price: appState.indicators?.btcPrice,
            rsi: appState.indicators?.rsi,
            fng: appState.indicators?.fearAndGreed,
        };

        for (const rule of this.rules) {
            if (!rule.enabled || rule.triggered) continue;

            const value = valueMap[rule.type];
            if (value == null) continue;

            const crossed =
                rule.direction === 'above'
                    ? value >= rule.threshold
                    : value <= rule.threshold;

            if (crossed) {
                rule.triggered = true;

                const label = rule.type.charAt(0).toUpperCase() + rule.type.slice(1);
                const message = `${label} crossed ${rule.direction} ${rule.threshold} (current: ${value})`;

                this._fire(message);

                this.history.unshift({
                    message,
                    timestamp: new Date().toISOString(),
                });

                // Cap history at 50 entries
                if (this.history.length > 50) {
                    this.history.length = 50;
                }
            }
        }

        this._persist();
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
            new Notification('BTC Dashboard Alert', {
                body: message,
                icon: undefined,
            });
        }
        this._beep();
    }

    /**
     * Play a short 440 Hz beep via the Web Audio API.
     */
    _beep() {
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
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
        localStorage.setItem('btc_alert_rules', JSON.stringify(this.rules));
        localStorage.setItem('btc_alert_history', JSON.stringify(this.history));
    }
}

export default new AlertManager();
