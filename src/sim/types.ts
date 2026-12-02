// Shared data types for the simulated aircraft and the ground station.

export type FlightPhase =
  | 'TAXI'
  | 'TAKEOFF'
  | 'CLIMB'
  | 'CRUISE'
  | 'DESCENT'
  | 'APPROACH'
  | 'LANDING';

/** Phases in which the autopilot is expected to be flying the aircraft. */
export const AUTOPILOT_PHASES: readonly FlightPhase[] = ['CLIMB', 'CRUISE', 'DESCENT', 'APPROACH'];

/** One telemetry sample, as the aircraft would send it down the data link. */
export interface TelemetryFrame {
  /** Increases by 1 for every frame the aircraft sends. Used to spot lost and out-of-order frames. */
  seq: number;
  /** When the aircraft sampled this data (ms). Data age is measured from here, not from arrival. */
  sampledAt: number;
  phase: FlightPhase;
  altitudeFt: number;
  airspeedKt: number;
  headingDeg: number;
  verticalSpeedFpm: number;
  pitchDeg: number;
  rollDeg: number;
  /** Cross-track error: how far the aircraft is from its planned route, in nautical miles. */
  crossTrackNm: number;
  fuelLb: number;
  oilTempC: number;
  autopilot: { engaged: boolean; mode: string };
  holding: boolean;
}

/** Faults a tester can inject through the test harness. */
export type FaultId =
  | 'linkLoss'
  | 'highLatency'
  | 'autopilotDisconnect'
  | 'oilOverheat'
  | 'fuelLeak'
  | 'trackDrift';

export const FAULT_LABELS: Record<FaultId, string> = {
  linkLoss: 'Data link loss',
  highLatency: 'High link latency (1.2 s)',
  autopilotDisconnect: 'Autopilot disconnect',
  oilOverheat: 'Engine oil overheating',
  fuelLeak: 'Fuel leak',
  trackDrift: 'Drift off planned track',
};

/** Commands the remote pilot can send to the aircraft. */
export type CommandId = 'HOLD' | 'RESUME' | 'GO_AROUND';

export const COMMAND_LABELS: Record<CommandId, string> = {
  HOLD: 'Enter hold',
  RESUME: 'Resume route',
  GO_AROUND: 'Go around',
};

/** Messages that travel aircraft -> ground. */
export type DownlinkMessage =
  | { type: 'telemetry'; frame: TelemetryFrame }
  | { type: 'commandAck'; requestId: number; command: CommandId; accepted: boolean; reason?: string };

/** Messages that travel ground -> aircraft. */
export type UplinkMessage = { type: 'command'; requestId: number; command: CommandId };
