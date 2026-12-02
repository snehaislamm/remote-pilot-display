import { useEffect, useState, useSyncExternalStore } from 'react';
import { GroundStation } from '../station/groundStation';
import type { FlightPhase } from '../sim/types';

const TICK_MS = 100; // 10 Hz: telemetry rate and display refresh rate

const PHASES: FlightPhase[] = ['TAXI', 'TAKEOFF', 'CLIMB', 'CRUISE', 'DESCENT', 'APPROACH', 'LANDING'];

function startPhaseFromUrl(): FlightPhase {
  const p = new URLSearchParams(window.location.search).get('start')?.toUpperCase();
  return PHASES.includes(p as FlightPhase) ? (p as FlightPhase) : 'CRUISE';
}

/**
 * Creates one GroundStation for the page and drives it at 10 Hz.
 * React reads it through useSyncExternalStore, so components re-render only
 * when the station publishes a new snapshot.
 */
export function useGroundStation() {
  const [station] = useState(
    () =>
      new GroundStation({
        scheduler: window,
        clock: { now: () => Date.now() },
        startPhase: startPhaseFromUrl(),
      }),
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      station.stepAircraft(TICK_MS);
      station.evaluate();
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [station]);

  const snapshot = useSyncExternalStore(station.subscribe, station.getSnapshot);
  return { station, snapshot };
}
