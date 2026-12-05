/**
 * Counts active practice time.
 *
 * Time accrues only between activity marks while running. Each gap between
 * marks counts at most `idleCapMs`, so leaving the app open does not inflate
 * practice time, and nothing accrues while paused.
 */
export const DEFAULT_IDLE_CAP_MS = 30_000;

export class ActiveTimeTracker {
  private last: number | null = null;
  private total = 0;
  private readonly now: () => number;
  private readonly idleCapMs: number;

  constructor(now: () => number = () => performance.now(), idleCapMs = DEFAULT_IDLE_CAP_MS) {
    this.now = now;
    this.idleCapMs = idleCapMs;
  }

  get running(): boolean {
    return this.last !== null;
  }

  /** Begin (or resume) counting from now. */
  start(): void {
    if (this.last === null) this.last = this.now();
  }

  /** Record activity (a key press, playback progress …). Ignored while paused. */
  mark(): void {
    if (this.last === null) return;
    const now = this.now();
    this.total += Math.min(Math.max(0, now - this.last), this.idleCapMs);
    this.last = now;
  }

  /** Stop counting; time until now (capped) is included. */
  pause(): void {
    if (this.last === null) return;
    this.mark();
    this.last = null;
  }

  reset(): void {
    this.last = null;
    this.total = 0;
  }

  /** Total active milliseconds so far (includes the current capped gap when running). */
  get totalMs(): number {
    if (this.last === null) return this.total;
    return this.total + Math.min(Math.max(0, this.now() - this.last), this.idleCapMs);
  }
}
