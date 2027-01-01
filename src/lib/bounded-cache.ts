// 分开限制条目与总容量。读取不延长 TTL，淘汰最久未使用的条目。
export class BoundedCache<T> {
  private entries = new Map<
    string,
    { value: T; until: number; size: number }
  >();
  private bytes = 0;
  constructor(
    private limit: number,
    private capacity = Infinity
  ) {}
  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.until <= Date.now()) {
      this.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }
  delete(key: string) {
    this.bytes -= this.entries.get(key)?.size ?? 0;
    this.entries.delete(key);
  }
  set(key: string, value: T, ttl: number, size = 1) {
    this.delete(key);
    if (!(ttl > 0) || size > this.capacity || this.limit <= 0) return;
    const now = Date.now();
    for (const [k, e] of this.entries) if (e.until <= now) this.delete(k);
    while (
      this.entries.size >= this.limit ||
      this.bytes + size > this.capacity
    ) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) return;
      this.delete(oldest);
    }
    this.entries.set(key, { value, until: now + ttl, size });
    this.bytes += size;
  }
  clear() {
    this.entries.clear();
    this.bytes = 0;
  }
}
