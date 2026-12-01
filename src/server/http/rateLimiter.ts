const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

type HitResult = { ok: true } | { ok: false; scope: 'ip' | 'global'; retryAfterSec: number };

/** Janela deslizante em memória: limite por chave (IP) por hora e limite global por dia. */
export class RateLimiter {
  private perKey = new Map<string, number[]>();
  private global: number[] = [];
  private now: () => number;

  constructor(private o: { perKeyPerHour: number; globalPerDay: number; now?: () => number }) {
    this.now = o.now ?? Date.now;
  }

  hit(key: string): HitResult {
    const t = this.now();
    this.global = this.global.filter((x) => t - x < DAY);
    const mine = (this.perKey.get(key) ?? []).filter((x) => t - x < HOUR);
    this.perKey.set(key, mine);

    if (mine.length >= this.o.perKeyPerHour) {
      return { ok: false, scope: 'ip', retryAfterSec: Math.max(1, Math.ceil((mine[0] + HOUR - t) / 1000)) };
    }
    if (this.global.length >= this.o.globalPerDay) {
      return { ok: false, scope: 'global', retryAfterSec: Math.max(1, Math.ceil((this.global[0] + DAY - t) / 1000)) };
    }
    mine.push(t);
    this.global.push(t);
    if (this.perKey.size > 10_000) this.prune(t);
    return { ok: true };
  }

  private prune(t: number) {
    for (const [k, v] of this.perKey) if (v.every((x) => t - x >= HOUR)) this.perKey.delete(k);
  }
}
