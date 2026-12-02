import { AlertEngine, isStale, type AlertEvent, type DisplayedAlert } from '../alerts/engine';
import { LINK_LOST_AFTER_MS, type AlertLevel } from '../alerts/rules';
import { commandReducer, IDLE, type CommandState } from '../commands/commands';
import { DEGRADED_LINK, NORMAL_LINK, SimulatedLink, type Scheduler } from '../link/link';
import { SimulatedAircraft } from '../sim/aircraft';
import { createRng } from '../sim/rng';
import {
  COMMAND_LABELS,
  FAULT_LABELS,
  type CommandId,
  type DownlinkMessage,
  type FaultId,
  type FlightPhase,
  type TelemetryFrame,
  type UplinkMessage,
} from '../sim/types';

/**
 * GroundStation ties everything together, outside of React:
 *  - a simulated aircraft that sends telemetry down a simulated link,
 *  - the ground side that receives it, measures freshness and latency,
 *  - the alert engine, the command flow, and an event log.
 *
 * The UI only reads snapshots and calls actions. Keeping this logic out of React
 * means it can be tested with a fake clock, without a browser.
 */

export interface Clock {
  now(): number;
}

export interface LogEntry {
  id: number;
  at: number;
  kind: 'alert' | 'command' | 'test';
  level?: AlertLevel;
  text: string;
}

export interface StationSnapshot {
  now: number;
  frame: TelemetryFrame | null;
  /** Age of the newest data, from when the aircraft sampled it. Infinity before any data. */
  dataAgeMs: number;
  stale: boolean;
  /** Whether the ground station believes the link is up, judged only from data it receives. */
  linkUp: boolean;
  latencyMs: number;
  framesLost: number;
  framesOutOfOrder: number;
  alerts: DisplayedAlert[];
  masterWarning: boolean;
  masterCaution: boolean;
  command: CommandState;
  log: LogEntry[];
  faults: FaultId[];
  simSpeed: number;
}

export interface StationOptions {
  scheduler: Scheduler;
  clock: Clock;
  seed?: number;
  startPhase?: FlightPhase;
}

const MAX_LOG = 100;

export class GroundStation {
  readonly aircraft: SimulatedAircraft;
  private readonly downlink: SimulatedLink<DownlinkMessage>;
  private readonly uplink: SimulatedLink<UplinkMessage>;
  private readonly engine = new AlertEngine();
  private readonly clock: Clock;

  private frame: TelemetryFrame | null = null;
  private latencyMs = 0;
  private framesLost = 0;
  private framesOutOfOrder = 0;
  private command: CommandState = IDLE;
  private nextRequestId = 1;
  private log: LogEntry[] = [];
  private nextLogId = 1;
  private readonly faults = new Set<FaultId>();
  private simSpeed = 1;

  private listeners = new Set<() => void>();
  private snapshot: StationSnapshot;

  constructor(opts: StationOptions) {
    const seed = opts.seed ?? 7;
    this.clock = opts.clock;
    this.aircraft = new SimulatedAircraft(seed, opts.startPhase ?? 'CRUISE');
    this.downlink = new SimulatedLink(opts.scheduler, createRng(seed + 1), NORMAL_LINK);
    this.uplink = new SimulatedLink(opts.scheduler, createRng(seed + 2), NORMAL_LINK);

    // Ground side: receive telemetry and command replies.
    this.downlink.onReceive((msg) => this.onDownlink(msg));
    // Aircraft side: receive commands and reply over the downlink.
    this.uplink.onReceive((msg) => {
      const result = this.aircraft.handleCommand(msg.command);
      this.downlink.send({ type: 'commandAck', requestId: msg.requestId, command: msg.command, ...result });
    });

    this.snapshot = this.buildSnapshot();
  }

  // ---------- simulation loop ----------

  /** Advance the aircraft by dtMs (times sim speed) and send one telemetry frame. */
  stepAircraft(dtMs: number): void {
    const frame = this.aircraft.step((dtMs / 1000) * this.simSpeed, this.clock.now());
    this.downlink.send({ type: 'telemetry', frame });
  }

  /** Re-evaluate alerts and timeouts on the ground side, then notify the UI. */
  evaluate(): void {
    const now = this.clock.now();
    if (this.frame) {
      const events = this.engine.evaluate(
        { frame: this.frame, dataAgeMs: this.dataAge(now), latencyMs: this.latencyMs },
        now,
      );
      events.forEach((e) => this.logAlert(e));
    }
    this.setCommand(commandReducer(this.command, { type: 'TICK', now }));
    this.emit();
  }

  // ---------- link handling ----------

  private onDownlink(msg: DownlinkMessage): void {
    const now = this.clock.now();
    if (msg.type === 'telemetry') {
      const f = msg.frame;
      const lastSeq = this.frame?.seq ?? 0;
      // Jitter can deliver frames out of order. Never let older data overwrite newer data.
      if (f.seq <= lastSeq) {
        this.framesOutOfOrder += 1;
        return;
      }
      if (lastSeq > 0 && f.seq > lastSeq + 1) this.framesLost += f.seq - lastSeq - 1;
      // Smoothed latency (exponential moving average), measured from the aircraft's sample time.
      const sample = now - f.sampledAt;
      this.latencyMs = this.frame ? this.latencyMs * 0.8 + sample * 0.2 : sample;
      this.frame = f;
    } else {
      this.setCommand(
        commandReducer(this.command, {
          type: 'ACK',
          requestId: msg.requestId,
          accepted: msg.accepted,
          reason: msg.reason,
          now,
        }),
      );
    }
  }

  private dataAge(now: number): number {
    return this.frame ? now - this.frame.sampledAt : Infinity;
  }

  /** The ground station can't see the fault switches; it judges the link only by data arriving. */
  private linkUp(now: number): boolean {
    return this.dataAge(now) <= LINK_LOST_AFTER_MS;
  }

  // ---------- pilot actions ----------

  armCommand(command: CommandId): void {
    const now = this.clock.now();
    this.setCommand(commandReducer(this.command, { type: 'ARM', command, now, linkUp: this.linkUp(now) }));
    this.emit();
  }

  confirmCommand(): void {
    const now = this.clock.now();
    const before = this.command;
    const requestId = this.nextRequestId;
    this.setCommand(commandReducer(this.command, { type: 'CONFIRM', now, requestId, linkUp: this.linkUp(now) }));
    if (before.kind === 'armed' && this.command.kind === 'sent') {
      this.nextRequestId += 1;
      this.uplink.send({ type: 'command', requestId, command: this.command.command });
    }
    this.emit();
  }

  cancelCommand(): void {
    this.setCommand(commandReducer(this.command, { type: 'CANCEL' }));
    this.emit();
  }

  acknowledge(alertId: string): void {
    const e = this.engine.acknowledge(alertId, this.clock.now());
    if (e) this.logAlert(e);
    this.emit();
  }

  acknowledgeLevel(level: 'warning' | 'caution'): void {
    this.engine.acknowledgeLevel(level, this.clock.now()).forEach((e) => this.logAlert(e));
    this.emit();
  }

  // ---------- test harness ----------

  setFault(id: FaultId, on: boolean): void {
    if (on) this.faults.add(id);
    else this.faults.delete(id);
    if (id === 'linkLoss') {
      this.downlink.config.down = on;
      this.uplink.config.down = on;
    } else if (id === 'highLatency') {
      const cfg = on ? DEGRADED_LINK : NORMAL_LINK;
      this.downlink.config = { ...cfg, down: this.downlink.config.down };
      this.uplink.config = { ...cfg, down: this.uplink.config.down };
    } else {
      this.aircraft.setFault(id, on);
    }
    this.addLog({ kind: 'test', text: `TEST: ${FAULT_LABELS[id]} ${on ? 'injected' : 'removed'}` });
    this.emit();
  }

  setSimSpeed(speed: number): void {
    this.simSpeed = speed;
    this.emit();
  }

  // ---------- logging and snapshots ----------

  private setCommand(next: CommandState): void {
    const prev = this.command;
    this.command = next;
    if (prev === next) return;
    const label = (c: CommandId) => COMMAND_LABELS[c].toUpperCase();
    if (next.kind === 'armed' && prev.kind !== 'armed') this.addLog({ kind: 'command', text: `${label(next.command)} armed` });
    if (next.kind === 'idle' && prev.kind === 'armed') this.addLog({ kind: 'command', text: `${label(prev.command)} cancelled` });
    if (next.kind === 'sent') this.addLog({ kind: 'command', text: `${label(next.command)} sent (#${next.requestId})` });
    if (next.kind === 'done') {
      const why = next.reason ? `: ${next.reason}` : '';
      this.addLog({ kind: 'command', text: `${label(next.command)} ${next.result.toUpperCase()}${why}` });
    }
  }

  private logAlert(e: AlertEvent): void {
    const verb = { raised: 'raised', cleared: 'cleared', acknowledged: 'acknowledged' }[e.kind];
    this.addLog({ kind: 'alert', level: e.level, text: `${e.message} ${verb}` });
  }

  private addLog(entry: Omit<LogEntry, 'id' | 'at'>): void {
    this.log = [{ ...entry, id: this.nextLogId++, at: this.clock.now() }, ...this.log].slice(0, MAX_LOG);
  }

  private buildSnapshot(): StationSnapshot {
    const now = this.clock.now();
    const dataAgeMs = this.dataAge(now);
    return {
      now,
      frame: this.frame,
      dataAgeMs,
      stale: this.frame === null || isStale(dataAgeMs),
      linkUp: this.linkUp(now),
      latencyMs: Math.round(this.latencyMs),
      framesLost: this.framesLost,
      framesOutOfOrder: this.framesOutOfOrder,
      alerts: this.engine.displayed(),
      masterWarning: this.engine.masterOn('warning'),
      masterCaution: this.engine.masterOn('caution'),
      command: this.command,
      log: this.log,
      faults: [...this.faults],
      simSpeed: this.simSpeed,
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    this.listeners.forEach((l) => l());
  }

  // useSyncExternalStore-compatible API
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): StationSnapshot => this.snapshot;
}
