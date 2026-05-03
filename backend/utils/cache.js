class CacheManager {
  constructor(ttl = 30 * 60 * 1000) {
    this.cache = new Map();
    this.ttl = ttl;
  }

  generateKey(...parts) {
    return parts.filter(Boolean).join("-");
  }

  get(key) {
    const cached = this.cache.get(key);

    if (!cached) {
      return null;
    }

    const ttl = cached.ttl || this.ttl;
    if (Date.now() - cached.timestamp < ttl) {
      return cached.data;
    }

    return null;
  }

  getStale(key) {
    const cached = this.cache.get(key);
    return cached ? cached.data : null;
  }

  has(key) {
    return this.get(key) !== null;
  }

  set(key, data, customTtl = null) {
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl: customTtl || this.ttl,
    });
  }

  delete(key) {
    this.cache.delete(key);
  }

  clear() {
    this.cache.clear();
  }

  stats() {
    return {
      size: this.cache.size,
      ttl: this.ttl,
      entries: Array.from(this.cache.keys()),
    };
  }

  cleanup() {
    let removed = 0;
    const now = Date.now();

    for (const [key, value] of this.cache.entries()) {
      const ttl = value.ttl || this.ttl;
      if (now - value.timestamp >= ttl) {
        this.cache.delete(key);
        removed++;
      }
    }

    return removed;
  }
}

export default CacheManager;
