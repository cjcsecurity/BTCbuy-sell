/**
 * Cache Manager - IndexedDB-based caching layer for multi-source data
 * 
 * Provides intelligent caching with:
 * - Smart TTL per data source type
 * - Automatic refresh logic
 * - Offline data availability
 * - Storage quota management
 * 
 * @module data/cache/cacheManager
 */

import Dexie from 'https://cdn.jsdelivr.net/npm/dexie@3.2.4/dist/dexie.mjs';
import { debug } from '../../utils.js';

/**
 * TTL configurations (in milliseconds)
 */
const TTL_CONFIG = {
    price: 60 * 1000,          // 1 minute for price data
    onchain: 60 * 60 * 1000,   // 1 hour for on-chain data
    derivatives: 5 * 60 * 1000, // 5 minutes for derivatives
    macro: 24 * 60 * 60 * 1000, // 24 hours for macro data
    sentiment: 15 * 60 * 1000,  // 15 minutes for sentiment
    default: 5 * 60 * 1000      // 5 minutes default
};

/**
 * Maximum storage size (50MB)
 */
const MAX_STORAGE_BYTES = 50 * 1024 * 1024;

/**
 * Cache database using Dexie
 */
class CacheDatabase extends Dexie {
    constructor() {
        super('BTCTradingCache');
        
        this.version(1).stores({
            marketData: '++id, key, category, timestamp, expiresAt',
            features: '++id, timestamp, type',
            metadata: 'key'
        });
    }
}

/**
 * Cache Manager class
 */
class CacheManager {
    constructor() {
        this.db = new CacheDatabase();
        this.hitCount = 0;
        this.missCount = 0;
        this.initialized = false;
    }

    /**
     * Initialize cache and cleanup old data
     */
    async initialize() {
        if (this.initialized) return;

        try {
            await this.db.open();
            await this.cleanupExpired();
            await this.enforceStorageLimit();
            this.initialized = true;
            debug('Cache Manager initialized');
        } catch (error) {
            console.error('Failed to initialize cache:', error);
            throw error;
        }
    }

    /**
     * Get cached data or fetch from source
     * 
     * @param {string} key - Cache key
     * @param {Function} fetchFn - Function to fetch data if cache miss
     * @param {Object} options - Cache options
     * @param {string} options.category - Data category (price, onchain, etc.)
     * @param {number} options.ttl - Custom TTL in milliseconds
     * @returns {Promise<any>} Cached or fresh data
     */
    async getOrFetch(key, fetchFn, options = {}) {
        if (!this.initialized) await this.initialize();

        const { category = 'default', ttl } = options;
        
        // Try to get from cache
        const cached = await this.get(key, category);
        
        if (cached !== null) {
            this.hitCount++;
            return cached;
        }

        // Cache miss - fetch fresh data
        this.missCount++;
        
        try {
            const data = await fetchFn();
            await this.set(key, data, category, ttl);
            return data;
        } catch (error) {
            console.error(`Failed to fetch data for key ${key}:`, error);
            throw error;
        }
    }

    /**
     * Get data from cache
     * 
     * @param {string} key - Cache key
     * @param {string} category - Data category
     * @returns {Promise<any|null>} Cached data or null if not found/expired
     */
    async get(key, category = 'default') {
        try {
            const entry = await this.db.marketData
                .where('key')
                .equals(key)
                .and(item => item.category === category)
                .first();

            if (!entry) return null;

            // Check if expired
            if (entry.expiresAt < Date.now()) {
                await this.db.marketData.delete(entry.id);
                return null;
            }

            return entry.data;
        } catch (error) {
            console.error(`Cache get error for key ${key}:`, error);
            return null;
        }
    }

    /**
     * Set data in cache
     * 
     * @param {string} key - Cache key
     * @param {any} data - Data to cache
     * @param {string} category - Data category
     * @param {number} customTTL - Custom TTL in milliseconds
     */
    async set(key, data, category = 'default', customTTL = null) {
        try {
            const ttl = customTTL || TTL_CONFIG[category] || TTL_CONFIG.default;
            const now = Date.now();

            // Delete existing entry with same key and category
            await this.db.marketData
                .where('key')
                .equals(key)
                .and(item => item.category === category)
                .delete();

            // Add new entry
            await this.db.marketData.add({
                key,
                category,
                data,
                timestamp: now,
                expiresAt: now + ttl,
                size: this.estimateSize(data)
            });

            // Enforce storage limits after each write
            await this.enforceStorageLimit();
        } catch (error) {
            console.error(`Cache set error for key ${key}:`, error);
        }
    }

    /**
     * Invalidate cache entries
     * 
     * @param {string} key - Cache key (optional, invalidates all if not provided)
     * @param {string} category - Data category (optional)
     */
    async invalidate(key = null, category = null) {
        try {
            if (key && category) {
                await this.db.marketData
                    .where('key')
                    .equals(key)
                    .and(item => item.category === category)
                    .delete();
            } else if (key) {
                await this.db.marketData.where('key').equals(key).delete();
            } else if (category) {
                await this.db.marketData.where('category').equals(category).delete();
            } else {
                await this.db.marketData.clear();
            }
        } catch (error) {
            console.error('Cache invalidation error:', error);
        }
    }

    /**
     * Clean up expired entries
     */
    async cleanupExpired() {
        try {
            const now = Date.now();
            const expired = await this.db.marketData
                .where('expiresAt')
                .below(now)
                .count();

            if (expired > 0) {
                await this.db.marketData
                    .where('expiresAt')
                    .below(now)
                    .delete();
                debug(`Cleaned up ${expired} expired cache entries`);
            }
        } catch (error) {
            console.error('Cache cleanup error:', error);
        }
    }

    /**
     * Enforce storage limit by removing oldest entries
     */
    async enforceStorageLimit() {
        try {
            const totalSize = await this.getTotalSize();
            
            if (totalSize > MAX_STORAGE_BYTES) {
                console.warn(`Cache size (${(totalSize / 1024 / 1024).toFixed(2)}MB) exceeds limit, cleaning up...`);
                
                // Get entries sorted by timestamp (oldest first)
                const entries = await this.db.marketData
                    .orderBy('timestamp')
                    .toArray();

                let currentSize = totalSize;
                const toDelete = [];

                for (const entry of entries) {
                    if (currentSize <= MAX_STORAGE_BYTES * 0.8) break; // Keep at 80% of limit
                    
                    toDelete.push(entry.id);
                    currentSize -= (entry.size || 0);
                }

                if (toDelete.length > 0) {
                    await this.db.marketData.bulkDelete(toDelete);
                    debug(`Deleted ${toDelete.length} old entries to enforce storage limit`);
                }
            }
        } catch (error) {
            console.error('Storage limit enforcement error:', error);
        }
    }

    /**
     * Get total cache size
     * 
     * @returns {Promise<number>} Total size in bytes
     */
    async getTotalSize() {
        try {
            const entries = await this.db.marketData.toArray();
            return entries.reduce((total, entry) => total + (entry.size || 0), 0);
        } catch (error) {
            console.error('Get total size error:', error);
            return 0;
        }
    }

    /**
     * Estimate object size in bytes
     * 
     * @param {any} obj - Object to estimate
     * @returns {number} Estimated size in bytes
     */
    estimateSize(obj) {
        const str = JSON.stringify(obj);
        return new Blob([str]).size;
    }

    /**
     * Get cache statistics
     * 
     * @returns {Promise<Object>} Cache statistics
     */
    async getStats() {
        try {
            const totalEntries = await this.db.marketData.count();
            const totalSize = await this.getTotalSize();
            const hitRate = this.hitCount + this.missCount > 0
                ? (this.hitCount / (this.hitCount + this.missCount)) * 100
                : 0;

            const categories = await this.db.marketData.toArray();
            const categoryCounts = categories.reduce((acc, entry) => {
                acc[entry.category] = (acc[entry.category] || 0) + 1;
                return acc;
            }, {});

            return {
                totalEntries,
                totalSize,
                totalSizeMB: (totalSize / 1024 / 1024).toFixed(2),
                hitCount: this.hitCount,
                missCount: this.missCount,
                hitRate: hitRate.toFixed(1),
                categoryCounts,
                storageUsage: ((totalSize / MAX_STORAGE_BYTES) * 100).toFixed(1)
            };
        } catch (error) {
            console.error('Get stats error:', error);
            return null;
        }
    }

    /**
     * Reset cache statistics
     */
    resetStats() {
        this.hitCount = 0;
        this.missCount = 0;
    }

    /**
     * Clear all cache data
     */
    async clearAll() {
        try {
            await this.db.marketData.clear();
            await this.db.features.clear();
            this.resetStats();
            debug('Cache cleared');
        } catch (error) {
            console.error('Cache clear error:', error);
        }
    }

    /**
     * Store feature data
     * 
     * @param {string} type - Feature type
     * @param {any} data - Feature data
     */
    async storeFeature(type, data) {
        try {
            await this.db.features.add({
                type,
                data,
                timestamp: Date.now()
            });
        } catch (error) {
            console.error(`Feature storage error for type ${type}:`, error);
        }
    }

    /**
     * Get recent feature data
     * 
     * @param {string} type - Feature type
     * @param {number} limit - Maximum number of entries to return
     * @returns {Promise<Array>} Feature data array
     */
    async getFeatures(type, limit = 100) {
        try {
            return await this.db.features
                .where('type')
                .equals(type)
                .reverse()
                .limit(limit)
                .toArray();
        } catch (error) {
            console.error(`Feature retrieval error for type ${type}:`, error);
            return [];
        }
    }

    /**
     * Store metadata
     * 
     * @param {string} key - Metadata key
     * @param {any} value - Metadata value
     */
    async setMetadata(key, value) {
        try {
            await this.db.metadata.put({ key, value, timestamp: Date.now() });
        } catch (error) {
            console.error(`Metadata set error for key ${key}:`, error);
        }
    }

    /**
     * Get metadata
     * 
     * @param {string} key - Metadata key
     * @returns {Promise<any>} Metadata value
     */
    async getMetadata(key) {
        try {
            const entry = await this.db.metadata.get(key);
            return entry ? entry.value : null;
        } catch (error) {
            console.error(`Metadata get error for key ${key}:`, error);
            return null;
        }
    }
}

// Create singleton instance
const cacheManager = new CacheManager();

export default cacheManager;
export { CacheManager, TTL_CONFIG };