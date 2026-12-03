// Bitcoin Smart HODL Buy Signal - Auto Refresh Manager

import { STORAGE_KEYS } from './config.js';

const STORAGE_KEY = STORAGE_KEYS.AUTO_REFRESH;
const MIN_REFRESH_GAP = 30000; // 30s minimum between refreshes

/**
 * Manages automatic data refresh on a configurable interval.
 * Supports pause/resume on tab visibility changes and
 * provides tick callbacks for UI countdown display.
 */
class AutoRefreshManager {
    constructor() {
        this.intervalMs = 0;
        this.remainingMs = 0;
        this.tickTimer = null;
        this.paused = false;
        this.onRefresh = null;
        this.onTick = null;
        this.lastRefreshTime = 0;
    }

    /**
     * Initialize the manager with callbacks.
     * @param {Function} refreshFn - Called when a refresh is due (fetchData)
     * @param {Function} tickFn - Called every second with { remainingMs, totalMs, paused }
     */
    init(refreshFn, tickFn) {
        this.onRefresh = refreshFn;
        this.onTick = tickFn;

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.pause();
            } else {
                this.resume();
            }
        });
    }

    /**
     * Start auto-refresh with the given interval.
     * @param {number} ms - Interval in milliseconds (e.g. 60000 for 1 min)
     */
    start(ms) {
        this.intervalMs = ms;
        this.remainingMs = ms;
        localStorage.setItem(STORAGE_KEY, String(ms));

        this._clearTicker();
        this.paused = false;
        this._startTicker();
    }

    /**
     * Stop auto-refresh entirely.
     */
    stop() {
        this._clearTicker();
        this.intervalMs = 0;
        this.remainingMs = 0;
        this.paused = false;
        localStorage.setItem(STORAGE_KEY, '0');

        if (this.onTick) {
            this.onTick({ remainingMs: 0, totalMs: 0, paused: false });
        }
    }

    /**
     * Pause the countdown (e.g. when tab is hidden).
     */
    pause() {
        this.paused = true;
        this._clearTicker();
    }

    /**
     * Resume the countdown from where it left off.
     */
    resume() {
        if (this.intervalMs > 0) {
            this.paused = false;
            this._startTicker();
        }
    }

    /**
     * Note that a refresh just happened through another path (manual
     * refresh button), so the countdown restarts instead of firing again
     * a few seconds later.
     */
    markRefreshed() {
        this.lastRefreshTime = Date.now();
        if (this.intervalMs > 0) this.remainingMs = this.intervalMs;
    }

    /**
     * Execute a refresh if enough time has passed since the last one.
     * Resets the countdown afterwards.
     * @private
     */
    _doRefresh() {
        const now = Date.now();
        if (now - this.lastRefreshTime >= MIN_REFRESH_GAP) {
            this.lastRefreshTime = now;
            if (this.onRefresh) {
                this.onRefresh();
            }
        }
        this.remainingMs = this.intervalMs;
    }

    /**
     * Start the 1-second ticker interval.
     * @private
     */
    _startTicker() {
        this._clearTicker();
        this.tickTimer = setInterval(() => {
            this.remainingMs -= 1000;

            if (this.onTick) {
                this.onTick({
                    remainingMs: this.remainingMs,
                    totalMs: this.intervalMs,
                    paused: this.paused
                });
            }

            if (this.remainingMs <= 0) {
                this._doRefresh();
            }
        }, 1000);
    }

    /**
     * Clear the ticker interval if running.
     * @private
     */
    _clearTicker() {
        if (this.tickTimer !== null) {
            clearInterval(this.tickTimer);
            this.tickTimer = null;
        }
    }
}

export default new AutoRefreshManager();
