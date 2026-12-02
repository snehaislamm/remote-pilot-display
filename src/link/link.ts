/**
 * A simulated radio/satellite data link between the aircraft and the ground station.
 *
 * Real systems would use a network connection (for example a WebSocket to a ground server).
 * This class imitates what makes a real link hard: delay, jitter (variable delay, which
 * can reorder messages), random loss, and total outage.
 */

export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
}

export interface LinkConfig {
  /** Typical one-way delay in ms. */
  baseLatencyMs: number;
  /** Extra random delay, 0..jitterMs. Big jitter can reorder messages. */
  jitterMs: number;
  /** Probability (0..1) that any single message is lost. */
  lossRate: number;
  /** When true, nothing gets through (link outage). */
  down: boolean;
}

export const NORMAL_LINK: LinkConfig = { baseLatencyMs: 120, jitterMs: 60, lossRate: 0.01, down: false };
export const DEGRADED_LINK: LinkConfig = { baseLatencyMs: 1200, jitterMs: 200, lossRate: 0.05, down: false };

export class SimulatedLink<T> {
  private listeners: Array<(msg: T) => void> = [];
  config: LinkConfig;

  constructor(
    private readonly scheduler: Scheduler,
    private readonly rand: () => number,
    config: LinkConfig = NORMAL_LINK,
  ) {
    this.config = { ...config };
  }

  onReceive(listener: (msg: T) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  /** Returns false if the message was dropped. */
  send(msg: T): boolean {
    const { down, lossRate, baseLatencyMs, jitterMs } = this.config;
    if (down) return false;
    if (this.rand() < lossRate) return false;
    const delay = baseLatencyMs + this.rand() * jitterMs;
    this.scheduler.setTimeout(() => {
      // A message already in flight is lost if the link goes down before it lands.
      if (this.config.down) return;
      for (const l of this.listeners) l(msg);
    }, delay);
    return true;
  }
}
