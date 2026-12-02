import type { StationSnapshot } from '../../station/groundStation';
import { FAULT_LABELS, type FaultId } from '../../sim/types';

const FAULTS = Object.keys(FAULT_LABELS) as FaultId[];

/**
 * Test harness: NOT part of the pilot's display.
 * It lets a tester inject failures into the simulated aircraft and link,
 * to check the display reacts the right way. Same idea as fault injection on a test bench.
 */
export function TestHarness({
  s,
  onFault,
  onSpeed,
}: {
  s: StationSnapshot;
  onFault(id: FaultId, on: boolean): void;
  onSpeed(n: number): void;
}) {
  return (
    <aside className="harness" aria-labelledby="harness-h" data-testid="harness">
      <h2 id="harness-h">
        Test harness <span className="harness-note">simulated faults · not part of the pilot display</span>
      </h2>
      <div className="harness-faults">
        {FAULTS.map((id) => {
          const on = s.faults.includes(id);
          return (
            <label key={id} className={`fault ${on ? 'on' : ''}`}>
              <input
                type="checkbox"
                checked={on}
                onChange={(e) => onFault(id, e.target.checked)}
                data-testid={`fault-${id}`}
              />
              {FAULT_LABELS[id]}
            </label>
          );
        })}
      </div>
      <div className="harness-speed" role="group" aria-label="Simulation speed">
        <span>Sim speed</span>
        {[1, 4, 10].map((n) => (
          <button key={n} className={s.simSpeed === n ? 'on' : ''} aria-pressed={s.simSpeed === n} onClick={() => onSpeed(n)}>
            {n}×
          </button>
        ))}
      </div>
    </aside>
  );
}
