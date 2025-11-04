/**
 * Data Aggregator - Multi-source data aggregation with fallback logic
 * 
 * Handles:
 * - Combining data from multiple providers
 * - API failure graceful degradation
 * - Data source prioritization
 * - Data validation and normalization
 * 
 * @module data/cache/dataAggregator
 */

import cacheManager from './cacheManager.js';

/**
 * Data source priorities (lower number = higher priority)
 */
const SOURCE_PRIORITY = {
    primary: 1,
    secondary: 2,
    tertiary: 3,
    fallback: 4
};

/**
 * Rate limiting configuration
 */
class RateLimiter {
    constructor() {
        this.limits = new Map();
    }

    /**
     * Check if API call is allowed
     * 
     * @param {string} apiName - API identifier
     * @param {number} maxCalls - Maximum calls per window
     * @param {number} windowMs - Time window in milliseconds
     * @returns {boolean} True if call is allowed
     */
    checkLimit(apiName, maxCalls, windowMs) {
        const now = Date.now();
        const limit = this.limits.get(apiName) || { calls: [], window: windowMs };

        // Remove old calls outside the window
        limit.calls = limit.calls.filter(time => now - time < windowMs);

        if (limit.calls.length >= maxCalls) {
            return false;
        }

        limit.calls.push(now);
        this.limits.set(apiName, limit);
        return true;
    }

    /**
     * Get time until next call is allowed
     * 
     * @param {string} apiName - API identifier
     * @param {number} windowMs - Time window in milliseconds
     * @returns {number} Milliseconds until next call allowed
     */
    getWaitTime(apiName, windowMs) {
        const limit = this.limits.get(apiName);
        if (!limit || limit.calls.length === 0) return 0;

        const oldestCall = limit.calls[0];
        const waitTime = windowMs - (Date.now() - oldestCall);
        return Math.max(0, waitTime);
    }

    /**
     * Reset rate limits for an API
     * 
     * @param {string} apiName - API identifier
     */
    reset(apiName) {
        this.limits.delete(apiName);
    }
}

/**
 * Data Aggregator class
 */
class DataAggregator {
    constructor() {
        this.rateLimiter = new RateLimiter();
        this.sourceHealth = new Map();
        this.retryConfig = {
            maxRetries: 3,
            initialDelay: 1000,
            maxDelay: 10000,
            backoffMultiplier: 2
        };
    }

    /**
     * Fetch data from multiple sources with fallback
     * 
     * @param {Array} sources - Array of source configurations
     * @param {Object} options - Aggregation options
     * @returns {Promise<Object>} Aggregated data
     */
    async fetchWithFallback(sources, options = {}) {
        const {
            strategy = 'first-success', // 'first-success', 'all', 'merge'
            timeout = 10000,
            cacheKey = null,
            cacheCategory = 'default'
        } = options;

        // Sort sources by priority and health
        const sortedSources = this.prioritizeSources(sources);

        const results = {
            data: null,
            source: null,
            errors: [],
            metadata: {
                attemptedSources: [],
                successfulSource: null,
                totalAttempts: 0
            }
        };

        if (strategy === 'first-success') {
            // Try sources in order until one succeeds
            for (const source of sortedSources) {
                results.metadata.attemptedSources.push(source.name);
                results.metadata.totalAttempts++;

                try {
                    const data = await this.fetchFromSource(source, timeout);
                    results.data = data;
                    results.source = source.name;
                    results.metadata.successfulSource = source.name;
                    
                    // Update source health
                    this.updateSourceHealth(source.name, true);
                    
                    // Cache if key provided
                    if (cacheKey) {
                        await cacheManager.set(cacheKey, data, cacheCategory);
                    }
                    
                    return results;
                } catch (error) {
                    results.errors.push({
                        source: source.name,
                        error: error.message
                    });
                    this.updateSourceHealth(source.name, false);
                }
            }

            // All sources failed - try cache as last resort
            if (cacheKey) {
                const cached = await cacheManager.get(cacheKey, cacheCategory);
                if (cached) {
                    results.data = cached;
                    results.source = 'cache';
                    results.metadata.successfulSource = 'cache';
                    return results;
                }
            }

            throw new Error('All data sources failed: ' + JSON.stringify(results.errors));

        } else if (strategy === 'all') {
            // Fetch from all sources in parallel
            const promises = sortedSources.map(async source => {
                try {
                    const data = await this.fetchFromSource(source, timeout);
                    this.updateSourceHealth(source.name, true);
                    return { source: source.name, data, success: true };
                } catch (error) {
                    this.updateSourceHealth(source.name, false);
                    return { source: source.name, error: error.message, success: false };
                }
            });

            const settled = await Promise.allSettled(promises);
            const successful = settled
                .filter(r => r.status === 'fulfilled' && r.value.success)
                .map(r => r.value);

            if (successful.length === 0) {
                throw new Error('All parallel sources failed');
            }

            results.data = successful;
            results.source = 'multiple';
            results.metadata.successfulSource = successful.map(s => s.source).join(', ');
            return results;

        } else if (strategy === 'merge') {
            // Fetch from all and merge results
            const promises = sortedSources.map(source => 
                this.fetchFromSource(source, timeout).catch(err => null)
            );

            const allData = await Promise.all(promises);
            const validData = allData.filter(d => d !== null);

            if (validData.length === 0) {
                throw new Error('No valid data from any source');
            }

            results.data = this.mergeData(validData);
            results.source = 'merged';
            return results;
        }

        throw new Error(`Unknown strategy: ${strategy}`);
    }

    /**
     * Fetch from a single source with retry logic
     * 
     * @param {Object} source - Source configuration
     * @param {number} timeout - Timeout in milliseconds
     * @returns {Promise<any>} Fetched data
     */
    async fetchFromSource(source, timeout) {
        const { name, fetchFn, rateLimit } = source;

        // Check rate limit
        if (rateLimit) {
            const { maxCalls, windowMs } = rateLimit;
            if (!this.rateLimiter.checkLimit(name, maxCalls, windowMs)) {
                const waitTime = this.rateLimiter.getWaitTime(name, windowMs);
                throw new Error(`Rate limit exceeded for ${name}. Wait ${waitTime}ms`);
            }
        }

        // Retry logic with exponential backoff
        let lastError;
        for (let attempt = 0; attempt < this.retryConfig.maxRetries; attempt++) {
            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), timeout);

                const data = await Promise.race([
                    fetchFn({ signal: controller.signal }),
                    new Promise((_, reject) => 
                        setTimeout(() => reject(new Error('Timeout')), timeout)
                    )
                ]);

                clearTimeout(timeoutId);
                return data;

            } catch (error) {
                lastError = error;
                
                if (attempt < this.retryConfig.maxRetries - 1) {
                    const delay = Math.min(
                        this.retryConfig.initialDelay * Math.pow(this.retryConfig.backoffMultiplier, attempt),
                        this.retryConfig.maxDelay
                    );
                    await new Promise(resolve => setTimeout(resolve, delay));
                }
            }
        }

        throw lastError;
    }

    /**
     * Prioritize sources based on priority and health
     * 
     * @param {Array} sources - Source configurations
     * @returns {Array} Sorted sources
     */
    prioritizeSources(sources) {
        return sources.sort((a, b) => {
            const healthA = this.sourceHealth.get(a.name) || { successRate: 1 };
            const healthB = this.sourceHealth.get(b.name) || { successRate: 1 };

            const priorityA = a.priority || SOURCE_PRIORITY.primary;
            const priorityB = b.priority || SOURCE_PRIORITY.primary;

            // First sort by priority, then by health
            if (priorityA !== priorityB) {
                return priorityA - priorityB;
            }
            return healthB.successRate - healthA.successRate;
        });
    }

    /**
     * Update source health metrics
     * 
     * @param {string} sourceName - Source name
     * @param {boolean} success - Whether the fetch was successful
     */
    updateSourceHealth(sourceName, success) {
        const health = this.sourceHealth.get(sourceName) || {
            attempts: 0,
            successes: 0,
            failures: 0,
            successRate: 1,
            lastAttempt: null,
            lastSuccess: null
        };

        health.attempts++;
        if (success) {
            health.successes++;
            health.lastSuccess = Date.now();
        } else {
            health.failures++;
        }
        health.successRate = health.successes / health.attempts;
        health.lastAttempt = Date.now();

        this.sourceHealth.set(sourceName, health);
    }

    /**
     * Get health status of all sources
     * 
     * @returns {Object} Health status
     */
    getHealthStatus() {
        const status = {};
        for (const [name, health] of this.sourceHealth.entries()) {
            status[name] = {
                successRate: (health.successRate * 100).toFixed(1) + '%',
                attempts: health.attempts,
                successes: health.successes,
                failures: health.failures,
                lastAttempt: health.lastAttempt ? new Date(health.lastAttempt).toISOString() : null,
                lastSuccess: health.lastSuccess ? new Date(health.lastSuccess).toISOString() : null
            };
        }
        return status;
    }

    /**
     * Merge data from multiple sources
     * 
     * @param {Array} dataArray - Array of data objects
     * @returns {Object} Merged data
     */
    mergeData(dataArray) {
        if (dataArray.length === 0) return null;
        if (dataArray.length === 1) return dataArray[0];

        // Simple merge - can be customized based on data structure
        const merged = {};
        for (const data of dataArray) {
            Object.assign(merged, data);
        }
        return merged;
    }

    /**
     * Validate data against schema
     * 
     * @param {any} data - Data to validate
     * @param {Object} schema - Validation schema
     * @returns {Object} Validation result
     */
    validateData(data, schema) {
        const errors = [];

        if (schema.required) {
            for (const field of schema.required) {
                if (!(field in data) || data[field] === null || data[field] === undefined) {
                    errors.push(`Missing required field: ${field}`);
                }
            }
        }

        if (schema.types) {
            for (const [field, expectedType] of Object.entries(schema.types)) {
                if (field in data && typeof data[field] !== expectedType) {
                    errors.push(`Invalid type for ${field}: expected ${expectedType}, got ${typeof data[field]}`);
                }
            }
        }

        if (schema.ranges) {
            for (const [field, range] of Object.entries(schema.ranges)) {
                if (field in data) {
                    const value = data[field];
                    if (range.min !== undefined && value < range.min) {
                        errors.push(`${field} below minimum: ${value} < ${range.min}`);
                    }
                    if (range.max !== undefined && value > range.max) {
                        errors.push(`${field} above maximum: ${value} > ${range.max}`);
                    }
                }
            }
        }

        return {
            valid: errors.length === 0,
            errors
        };
    }

    /**
     * Normalize data to standard format
     * 
     * @param {any} data - Data to normalize
     * @param {Object} mapping - Field mapping configuration
     * @returns {Object} Normalized data
     */
    normalizeData(data, mapping) {
        const normalized = {};

        for (const [targetField, sourceField] of Object.entries(mapping)) {
            if (typeof sourceField === 'function') {
                normalized[targetField] = sourceField(data);
            } else if (typeof sourceField === 'string') {
                // Support nested paths like 'price.usd'
                const value = sourceField.split('.').reduce((obj, key) => obj?.[key], data);
                normalized[targetField] = value;
            } else {
                normalized[targetField] = sourceField;
            }
        }

        return normalized;
    }

    /**
     * Reset all health metrics
     */
    resetHealth() {
        this.sourceHealth.clear();
    }

    /**
     * Reset rate limiter
     */
    resetRateLimits() {
        this.rateLimiter = new RateLimiter();
    }
}

// Create singleton instance
const dataAggregator = new DataAggregator();

export default dataAggregator;
export { DataAggregator, RateLimiter, SOURCE_PRIORITY };