import { AUTOPILOT_PHASES, type FlightPhase, type TelemetryFrame } from '../sim/types';

/**
 * Alert levels, highest priority first. This mirrors the usual cockpit convention:
 *  - warning:  immediate action needed (red)
 *  - caution:  action needed soon (amber)
 *  - advisory: awareness only (cyan)
 */
export type AlertLevel = 'warning' | 'caution' | 'advisory';
export const LEVEL_PRIORITY: Record<AlertLevel, number> = { warning: 0, caution: 1, advisory: 2 };

/** Timing limits for data freshness. */
export const STALE_AFTER_MS = 1000; // values older than this are shown as STALE
export const LINK_LOST_AFTER_MS = 2000; // no data for this long raises LINK LOST

/** What a rule can look at when deciding whether to raise or clear. */
export interface RuleContext {
  frame: TelemetryFrame;
  /** Age of the newest data, measured from when the aircraft sampled it. */
  dataAgeMs: number;
  /** Measured one-way link latency (smoothed), ms. */
  latencyMs: number;
}

export interface AlertRule {
  id: string;
  level: AlertLevel;
  /** Short, uppercase message, as shown in the alert list. */
  message: string;
  /** What the pilot should know or do. Shown under the message. */
  guidance: string;
  /** Condition that raises the alert. */
  raiseWhen(ctx: RuleContext): boolean;
  /**
   * Condition that clears it. Kept separate from raiseWhen so we can add hysteresis:
   * a value hovering near a limit should not make the alert flicker on and off.
   */
  clearWhen(ctx: RuleContext): boolean;
  /** The raise condition must hold this long before the alert appears (debounce). */
  persistMs: number;
  /** Phases where this alert would be a nuisance and is suppressed. */
  inhibitedIn?: FlightPhase[];
  /**
   * Link rules are evaluated even when telemetry is stale.
   * All other rules are frozen while data is stale, because judging old data is misleading.
   */
  evaluateWhenStale?: boolean;
  /** Hide this alert while a more severe alert about the same thing is showing. */
  supersededBy?: string;
}

// Illustrative limits for the demo. Not taken from any aircraft flight manual.
export const LIMITS = {
  oilCautionC: 100,
  oilCautionClearC: 97,
  oilWarningC: 110,
  oilWarningClearC: 106,
  fuelCautionLb: 300,
  fuelCautionClearLb: 320,
  crossTrackCautionNm: 0.5,
  crossTrackClearNm: 0.3,
  latencyAdvisoryMs: 800,
  latencyAdvisoryClearMs: 600,
} as const;

export const RULES: readonly AlertRule[] = [
  {
    id: 'LINK_LOST',
    level: 'warning',
    message: 'LINK LOST',
    guidance: 'No data from aircraft. Displayed values are frozen. Aircraft follows its lost-link plan.',
    raiseWhen: (c) => c.dataAgeMs > LINK_LOST_AFTER_MS,
    clearWhen: (c) => c.dataAgeMs <= STALE_AFTER_MS,
    persistMs: 0,
    evaluateWhenStale: true,
  },
  {
    id: 'AP_DISCONNECT',
    level: 'warning',
    message: 'AUTOPILOT DISCONNECT',
    guidance: 'Autopilot disengaged unexpectedly. Check aircraft state and take manual control.',
    raiseWhen: (c) => AUTOPILOT_PHASES.includes(c.frame.phase) && !c.frame.autopilot.engaged,
    clearWhen: (c) => c.frame.autopilot.engaged || !AUTOPILOT_PHASES.includes(c.frame.phase),
    persistMs: 0,
  },
  {
    id: 'OIL_TEMP_HIGH',
    level: 'warning',
    message: 'OIL TEMP HIGH',
    guidance: `Oil above ${LIMITS.oilWarningC} °C. Reduce power and plan to land.`,
    raiseWhen: (c) => c.frame.oilTempC > LIMITS.oilWarningC,
    clearWhen: (c) => c.frame.oilTempC < LIMITS.oilWarningClearC,
    persistMs: 1000,
  },
  {
    id: 'OIL_TEMP',
    level: 'caution',
    message: 'OIL TEMP',
    guidance: `Oil above ${LIMITS.oilCautionC} °C. Monitor the trend.`,
    raiseWhen: (c) => c.frame.oilTempC > LIMITS.oilCautionC,
    clearWhen: (c) => c.frame.oilTempC < LIMITS.oilCautionClearC,
    persistMs: 1000,
    supersededBy: 'OIL_TEMP_HIGH',
  },
  {
    id: 'LOW_FUEL',
    level: 'caution',
    message: 'LOW FUEL',
    guidance: `Fuel below ${LIMITS.fuelCautionLb} lb. Check for a leak and the nearest suitable airport.`,
    raiseWhen: (c) => c.frame.fuelLb < LIMITS.fuelCautionLb,
    clearWhen: (c) => c.frame.fuelLb > LIMITS.fuelCautionClearLb,
    persistMs: 1000,
  },
  {
    id: 'OFF_TRACK',
    level: 'caution',
    message: 'OFF TRACK',
    guidance: `More than ${LIMITS.crossTrackCautionNm} nm from the planned route.`,
    raiseWhen: (c) => Math.abs(c.frame.crossTrackNm) > LIMITS.crossTrackCautionNm,
    clearWhen: (c) => Math.abs(c.frame.crossTrackNm) < LIMITS.crossTrackClearNm,
    persistMs: 1000,
    inhibitedIn: ['TAXI', 'TAKEOFF', 'LANDING'],
  },
  {
    id: 'LINK_DEGRADED',
    level: 'advisory',
    message: 'LINK LATENCY HIGH',
    guidance: 'Data is arriving late. Expect delayed command responses.',
    raiseWhen: (c) => c.latencyMs > LIMITS.latencyAdvisoryMs,
    clearWhen: (c) => c.latencyMs < LIMITS.latencyAdvisoryClearMs,
    persistMs: 2000,
    evaluateWhenStale: true,
  },
];
