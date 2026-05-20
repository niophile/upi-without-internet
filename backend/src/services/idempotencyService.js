class IdempotencyService {
  constructor() {
    this.seen = new Map();
    this.ttlMs = Number(process.env.UPI_MESH_IDEMPOTENCY_TTL_SECONDS ?? 86400) * 1000;
    setInterval(() => this.evictExpired(), 60_000);
  }

  claim(packetHash) {
    if (this.seen.has(packetHash)) {
      return false;
    }
    this.seen.set(packetHash, Date.now());
    return true;
  }

  size() {
    return this.seen.size;
  }

  evictExpired() {
    const cutoff = Date.now() - this.ttlMs;
    for (const [key, timestamp] of this.seen.entries()) {
      if (timestamp < cutoff) {
        this.seen.delete(key);
      }
    }
  }

  clear() {
    this.seen.clear();
  }
}

module.exports = new IdempotencyService();
