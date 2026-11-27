/** A small per-instance cache for repeatable provider results. */
export class ProviderMemo<Value> {
  private readonly ready = new Map<string, { value: Value; deadline: number }>();
  private readonly pending = new Map<string, Promise<Value>>();

  private readonly capacity: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(capacity: number, ttlMs: number, now = Date.now) {
    this.capacity = capacity;
    this.ttlMs = ttlMs;
    this.now = now;
  }

  get(key: string, load: () => Promise<Value>, cacheable: (value: Value) => boolean = () => true): Promise<Value> {
    const hit = this.ready.get(key);
    if (hit) {
      this.ready.delete(key);
      if (hit.deadline > this.now()) {
        this.ready.set(key, hit);
        return Promise.resolve(hit.value);
      }
    }

    const existing = this.pending.get(key);
    if (existing) return existing;

    const work = Promise.resolve().then(load).then((value) => {
      if (cacheable(value)) {
        if (this.ready.size >= this.capacity) {
          const oldest = this.ready.keys().next().value;
          if (oldest !== undefined) this.ready.delete(oldest);
        }
        this.ready.set(key, { value, deadline: this.now() + this.ttlMs });
      }
      return value;
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, work);
    return work;
  }
}
