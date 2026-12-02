import { createRng } from './rng';
import {
  AUTOPILOT_PHASES,
  type CommandId,
  type FaultId,
  type FlightPhase,
  type TelemetryFrame,
} from './types';

/**
 * A simple simulated cargo aircraft flying a repeating flight:
 * taxi, takeoff, climb, cruise, descent, approach, landing, then again.
 *
 * It is NOT a flight model. It produces believable, smoothly changing numbers
 * so the ground station display has realistic data to show and fail on.
 * All limits and rates here are illustrative, not taken from any aircraft manual.
 */

interface PhaseSpec {
  phase: FlightPhase;
  durationS: number;
  targetAltFt: number;
  /** Max climb or descent rate in this phase (ft/min). */
  rateFpm: number;
  targetSpeedKt: number;
  targetHeadingDeg: number;
}

export const FLIGHT_PROFILE: readonly PhaseSpec[] = [
  { phase: 'TAXI', durationS: 30, targetAltFt: 0, rateFpm: 0, targetSpeedKt: 12, targetHeadingDeg: 270 },
  { phase: 'TAKEOFF', durationS: 20, targetAltFt: 400, rateFpm: 900, targetSpeedKt: 85, targetHeadingDeg: 270 },
  { phase: 'CLIMB', durationS: 240, targetAltFt: 4500, rateFpm: 1100, targetSpeedKt: 110, targetHeadingDeg: 300 },
  { phase: 'CRUISE', durationS: 180, targetAltFt: 4500, rateFpm: 500, targetSpeedKt: 160, targetHeadingDeg: 45 },
  { phase: 'DESCENT', durationS: 180, targetAltFt: 1500, rateFpm: 1000, targetSpeedKt: 150, targetHeadingDeg: 45 },
  { phase: 'APPROACH', durationS: 90, targetAltFt: 0, rateFpm: 1000, targetSpeedKt: 95, targetHeadingDeg: 90 },
  { phase: 'LANDING', durationS: 30, targetAltFt: 0, rateFpm: 600, targetSpeedKt: 20, targetHeadingDeg: 90 },
];

const CYCLE_S = FLIGHT_PROFILE.reduce((sum, p) => sum + p.durationS, 0);
const START_FUEL_LB = 1200;
const BURN_LB_PER_S = 400 / 3600; // about 400 lb per hour
const LEAK_LB_PER_S = 8;
const TURN_RATE_DEG_S = 3; // standard-rate turn
const BANK_IN_TURN_DEG = 20;

export function phaseStartTime(phase: FlightPhase): number {
  let t = 0;
  for (const p of FLIGHT_PROFILE) {
    if (p.phase === phase) return t;
    t += p.durationS;
  }
  return 0;
}

function phaseAt(profileT: number): PhaseSpec {
  let t = ((profileT % CYCLE_S) + CYCLE_S) % CYCLE_S;
  for (const p of FLIGHT_PROFILE) {
    if (t < p.durationS) return p;
    t -= p.durationS;
  }
  return FLIGHT_PROFILE[FLIGHT_PROFILE.length - 1];
}

/** Smallest signed angle from a to b, in degrees (-180..180]. */
export function angleDiff(a: number, b: number): number {
  return ((b - a + 540) % 360) - 180;
}

export interface CommandResult {
  accepted: boolean;
  reason?: string;
}

export class SimulatedAircraft {
  private readonly rand: () => number;
  private readonly faults = new Set<FaultId>();
  private profileT: number;
  private seq = 0;
  private cycle = 0;

  private alt: number;
  private speed: number;
  private heading: number;
  private vs = 0;
  private roll = 0;
  private xte = 0;
  private fuel = START_FUEL_LB;
  private oil = 78;
  private oilFaultOffset = 0;
  private holding = false;

  constructor(seed = 1, startPhase: FlightPhase = 'CRUISE') {
    this.rand = createRng(seed);
    this.profileT = phaseStartTime(startPhase);
    const spec = phaseAt(this.profileT);
    // Start "already in" the phase so the display is meaningful immediately.
    const startAlt: Record<FlightPhase, number> = {
      TAXI: 0,
      TAKEOFF: 0,
      CLIMB: 400,
      CRUISE: 4500,
      DESCENT: 4500,
      APPROACH: 1500,
      LANDING: 0,
    };
    this.alt = startAlt[startPhase];
    this.speed = spec.targetSpeedKt;
    this.heading = spec.targetHeadingDeg;
  }

  setFault(id: FaultId, on: boolean): void {
    if (on) this.faults.add(id);
    else this.faults.delete(id);
    if (id === 'oilOverheat' && !on) this.oilFaultOffset = 0;
  }

  hasFault(id: FaultId): boolean {
    return this.faults.has(id);
  }

  get phase(): FlightPhase {
    return phaseAt(this.profileT).phase;
  }

  /** Handle a command that arrived over the uplink. Returns whether the aircraft accepted it. */
  handleCommand(command: CommandId): CommandResult {
    const phase = this.phase;
    switch (command) {
      case 'HOLD':
        if (phase !== 'CRUISE') return { accepted: false, reason: 'Hold only available in cruise' };
        if (this.holding) return { accepted: false, reason: 'Already holding' };
        this.holding = true;
        return { accepted: true };
      case 'RESUME':
        if (!this.holding) return { accepted: false, reason: 'Not holding' };
        this.holding = false;
        return { accepted: true };
      case 'GO_AROUND':
        if (phase !== 'APPROACH' && phase !== 'LANDING') {
          return { accepted: false, reason: 'Go-around only available on approach or landing' };
        }
        this.profileT = phaseStartTime('CLIMB') + this.cycle * CYCLE_S;
        return { accepted: true };
    }
  }

  /** Advance the simulation by dtS seconds and return a telemetry frame sampled at nowMs. */
  step(dtS: number, nowMs: number): TelemetryFrame {
    if (!this.holding) {
      const before = Math.floor(this.profileT / CYCLE_S);
      this.profileT += dtS;
      const after = Math.floor(this.profileT / CYCLE_S);
      if (after !== before) {
        this.cycle = after;
        this.fuel = START_FUEL_LB; // refuelled for the next flight
      }
    }
    const spec = phaseAt(this.profileT);

    // Altitude: move toward the phase target, limited to the phase's climb/descent rate.
    const maxStep = (spec.rateFpm / 60) * dtS;
    const altErr = spec.targetAltFt - this.alt;
    const altStep = Math.max(-maxStep, Math.min(maxStep, altErr));
    // Takeoff: stay on the ground until rotation speed.
    const onRunway = spec.phase === 'TAKEOFF' && this.speed < 70;
    const newAlt = onRunway ? 0 : this.alt + altStep;
    this.vs = dtS > 0 ? ((newAlt - this.alt) / dtS) * 60 : 0;
    this.alt = Math.max(0, newAlt);

    // Speed: first-order lag toward target (time constant 8 s), plus a little noise in flight.
    const tau = 8;
    this.speed += (spec.targetSpeedKt - this.speed) * Math.min(1, dtS / tau);
    if (this.alt > 50) this.speed += (this.rand() - 0.5) * 0.4;

    // Heading: standard-rate turn toward the target; continuous turn while holding.
    const targetHeading = this.holding ? this.heading + 90 : spec.targetHeadingDeg;
    const hErr = angleDiff(this.heading, targetHeading);
    const turn = Math.max(-TURN_RATE_DEG_S * dtS, Math.min(TURN_RATE_DEG_S * dtS, hErr));
    this.heading = (this.heading + turn + 360) % 360;
    const targetRoll = Math.abs(hErr) > 1 && this.alt > 50 ? Math.sign(hErr) * BANK_IN_TURN_DEG : 0;
    this.roll += (targetRoll - this.roll) * Math.min(1, dtS / 1.5);

    // Cross-track error: small mean-reverting wander, or a steady drift when that fault is on.
    this.xte += -this.xte * Math.min(1, dtS / 20) + (this.rand() - 0.5) * 0.01;
    if (this.faults.has('trackDrift')) this.xte += 0.02 * dtS;

    // Fuel: normal burn while moving, plus the leak fault.
    if (spec.phase !== 'TAXI' || this.speed > 5) this.fuel -= BURN_LB_PER_S * dtS;
    if (this.faults.has('fuelLeak')) this.fuel -= LEAK_LB_PER_S * dtS;
    this.fuel = Math.max(0, this.fuel);

    // Oil temperature: hotter under high power (takeoff, climb), slow to change.
    const oilTarget = spec.phase === 'TAKEOFF' || spec.phase === 'CLIMB' ? 88 : 78;
    this.oil += (oilTarget - this.oil) * Math.min(1, dtS / 30);
    if (this.faults.has('oilOverheat')) this.oilFaultOffset += 0.6 * dtS;

    const apExpected = AUTOPILOT_PHASES.includes(spec.phase);
    const apEngaged = apExpected && !this.faults.has('autopilotDisconnect');
    const apMode = !apEngaged
      ? 'OFF'
      : this.holding
        ? 'HOLD'
        : ({ CLIMB: 'CLB', CRUISE: 'ALT HOLD', DESCENT: 'DES', APPROACH: 'APPR' } as Record<string, string>)[
            spec.phase
          ] ?? 'OFF';

    const tasFtS = Math.max(this.speed, 1) * 1.688;
    const pitch = this.alt > 0 ? (Math.atan(this.vs / 60 / tasFtS) * 180) / Math.PI + 2 : 0;

    this.seq += 1;
    return {
      seq: this.seq,
      sampledAt: nowMs,
      phase: spec.phase,
      altitudeFt: Math.round(this.alt),
      airspeedKt: Math.round(this.speed * 10) / 10,
      headingDeg: Math.round(this.heading) % 360,
      verticalSpeedFpm: Math.round(this.vs / 10) * 10,
      pitchDeg: Math.round(pitch * 10) / 10,
      rollDeg: Math.round(this.roll * 10) / 10,
      crossTrackNm: Math.round(this.xte * 100) / 100,
      fuelLb: Math.round(this.fuel),
      oilTempC: Math.round((this.oil + this.oilFaultOffset) * 10) / 10,
      autopilot: { engaged: apEngaged, mode: apMode },
      holding: this.holding,
    };
  }
}
