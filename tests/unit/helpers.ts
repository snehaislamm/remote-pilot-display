import type { Scheduler } from '../../src/link/link';
import { GroundStation } from '../../src/station/groundStation';
import type { FlightPhase, TelemetryFrame } from '../../src/sim/types';

/** A fake clock + timer queue, so tests control time exactly instead of waiting. */
export class FakeScheduler implements Scheduler {
  time = 0;
  private queue: Array<{ at: number; order: number; fn: () => void }> = [];
  private order = 0;

  setTimeout(fn: () => void, ms: number): unknown {
    this.queue.push({ at: this.time + ms, order: this.order++, fn });
    return undefined;
  }

  /** Move time forward, running every timer that falls due, in time order. */
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      this.queue.sort((a, b) => a.at - b.at || a.order - b.order);
      const next = this.queue[0];
      if (!next || next.at > end) break;
      this.queue.shift();
      this.time = next.at;
      next.fn();
    }
    this.time = end;
  }
}

export function makeStation(startPhase: FlightPhase = 'CRUISE', seed = 7) {
  const sched = new FakeScheduler();
  const station = new GroundStation({ scheduler: sched, clock: { now: () => sched.time }, seed, startPhase });
  /** Run the whole system for `ms` of simulated time, in 100 ms ticks (the real app's rate). */
  const run = (ms: number, tick = 100) => {
    for (let t = 0; t < ms; t += tick) {
      station.stepAircraft(tick);
      sched.advance(tick);
      station.evaluate();
    }
  };
  return { sched, station, run };
}

/** A normal cruise frame; override fields per test. */
export function frame(overrides: Partial<TelemetryFrame> = {}): TelemetryFrame {
  return {
    seq: 1,
    sampledAt: 0,
    phase: 'CRUISE',
    altitudeFt: 4500,
    airspeedKt: 160,
    headingDeg: 45,
    verticalSpeedFpm: 0,
    pitchDeg: 2,
    rollDeg: 0,
    crossTrackNm: 0,
    fuelLb: 1000,
    oilTempC: 78,
    autopilot: { engaged: true, mode: 'ALT HOLD' },
    holding: false,
    ...overrides,
  };
}
