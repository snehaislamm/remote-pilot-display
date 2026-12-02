import {
  LEVEL_PRIORITY,
  RULES,
  STALE_AFTER_MS,
  type AlertLevel,
  type AlertRule,
  type RuleContext,
} from './rules';

/**
 * The alert engine turns raw telemetry into a prioritized list of alerts.
 *
 * Each rule moves through a small state machine:
 *
 *   inactive --raise--> pending --(held for persistMs)--> active --clear--> cleared --ack--> inactive
 *                         |                                 |
 *                         +--condition gone--> inactive     +--ack--> active (acknowledged) --clear--> inactive
 *
 * Why the extra states:
 *  - pending:  debounce, so a single noisy sample doesn't raise an alert.
 *  - cleared:  a warning or caution that cleared before anyone saw it stays listed (dimmed)
 *              until acknowledged, so the pilot never misses that something happened.
 * Advisories need no acknowledgement and disappear as soon as they clear.
 */

type Status = 'inactive' | 'pending' | 'active' | 'cleared';

interface RuleState {
  rule: AlertRule;
  status: Status;
  pendingSince: number;
  raisedAt: number;
  acknowledged: boolean;
}

export interface DisplayedAlert {
  id: string;
  level: AlertLevel;
  message: string;
  guidance: string;
  raisedAt: number;
  acknowledged: boolean;
  /** Condition has gone away but the alert has not been acknowledged yet. */
  cleared: boolean;
}

export type AlertEvent =
  | { kind: 'raised'; id: string; level: AlertLevel; message: string; at: number }
  | { kind: 'cleared'; id: string; level: AlertLevel; message: string; at: number }
  | { kind: 'acknowledged'; id: string; level: AlertLevel; message: string; at: number };

export function isStale(dataAgeMs: number): boolean {
  return dataAgeMs > STALE_AFTER_MS;
}

export class AlertEngine {
  private readonly states: RuleState[];

  constructor(rules: readonly AlertRule[] = RULES) {
    this.states = rules.map((rule) => ({ rule, status: 'inactive', pendingSince: 0, raisedAt: 0, acknowledged: false }));
  }

  /** Run every rule against the latest data. Returns what changed, for the event log. */
  evaluate(ctx: RuleContext, now: number): AlertEvent[] {
    const events: AlertEvent[] = [];
    const stale = isStale(ctx.dataAgeMs);

    for (const s of this.states) {
      const { rule } = s;
      // Freeze judgement on old data: neither raise nor clear from stale values.
      if (stale && !rule.evaluateWhenStale) continue;

      const inhibited = rule.inhibitedIn?.includes(ctx.frame.phase) ?? false;
      const raise = !inhibited && rule.raiseWhen(ctx);
      const ev = (kind: AlertEvent['kind']): AlertEvent => ({
        kind,
        id: rule.id,
        level: rule.level,
        message: rule.message,
        at: now,
      });

      switch (s.status) {
        case 'inactive':
          if (raise) {
            s.status = 'pending';
            s.pendingSince = now;
          }
          break;
        case 'pending':
          if (!raise) s.status = 'inactive';
          break;
        case 'active':
          if (rule.clearWhen(ctx)) {
            events.push(ev('cleared'));
            const needsAck = rule.level !== 'advisory' && !s.acknowledged;
            s.status = needsAck ? 'cleared' : 'inactive';
          }
          break;
        case 'cleared':
          if (raise) {
            s.status = 'active';
            s.raisedAt = now;
            s.acknowledged = false;
            events.push(ev('raised'));
          }
          break;
      }

      // A pending alert becomes active once its condition has held long enough.
      if (s.status === 'pending' && now - s.pendingSince >= rule.persistMs) {
        s.status = 'active';
        s.raisedAt = now;
        s.acknowledged = false;
        events.push(ev('raised'));
      }
    }
    return events;
  }

  /** Pilot acknowledges one alert. */
  acknowledge(id: string, now: number): AlertEvent | null {
    const s = this.states.find((x) => x.rule.id === id);
    if (!s) return null;
    if (s.status === 'active' && !s.acknowledged) {
      s.acknowledged = true;
    } else if (s.status === 'cleared') {
      s.status = 'inactive';
    } else {
      return null;
    }
    return { kind: 'acknowledged', id, level: s.rule.level, message: s.rule.message, at: now };
  }

  /** Pilot presses MASTER WARNING or MASTER CAUTION: acknowledges every alert of that level. */
  acknowledgeLevel(level: AlertLevel, now: number): AlertEvent[] {
    return this.states
      .filter((s) => s.rule.level === level)
      .map((s) => this.acknowledge(s.rule.id, now))
      .filter((e): e is AlertEvent => e !== null);
  }

  /** Alerts to show, most important first: by level, then newest first. */
  displayed(): DisplayedAlert[] {
    const shown = this.states.filter((s) => s.status === 'active' || s.status === 'cleared');
    const activeIds = new Set(this.states.filter((s) => s.status === 'active').map((s) => s.rule.id));
    return shown
      .filter((s) => !(s.rule.supersededBy && activeIds.has(s.rule.supersededBy)))
      .sort(
        (a, b) =>
          LEVEL_PRIORITY[a.rule.level] - LEVEL_PRIORITY[b.rule.level] || b.raisedAt - a.raisedAt,
      )
      .map((s) => ({
        id: s.rule.id,
        level: s.rule.level,
        message: s.rule.message,
        guidance: s.rule.guidance,
        raisedAt: s.raisedAt,
        acknowledged: s.acknowledged,
        cleared: s.status === 'cleared',
      }));
  }

  /** True while any alert of this level is waiting for acknowledgement (drives the master lights). */
  masterOn(level: 'warning' | 'caution'): boolean {
    return this.displayed().some((a) => a.level === level && !a.acknowledged);
  }
}
