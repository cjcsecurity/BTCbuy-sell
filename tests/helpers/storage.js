// Minimal in-memory localStorage for running browser modules under Node.
// Import this before any module that touches localStorage.

class MemoryStorage {
    constructor() { this.map = new Map(); }
    get length() { return this.map.size; }
    key(i) { return [...this.map.keys()][i] ?? null; }
    getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
    setItem(k, v) { this.map.set(k, String(v)); }
    removeItem(k) { this.map.delete(k); }
    clear() { this.map.clear(); }
}

globalThis.localStorage = new MemoryStorage();

export function resetStorage() {
    globalThis.localStorage.clear();
}
