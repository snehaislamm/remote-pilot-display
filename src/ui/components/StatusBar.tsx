import type { StationSnapshot } from '../../station/groundStation';
import { AUTOPILOT_PHASES } from '../../sim/types';
import { age, utc } from '../format';

interface Props {
  s: StationSnapshot;
  onMasterWarning(): void;
  onMasterCaution(): void;
}

/** Top bar: what the aircraft is doing, whether the link is healthy, and the master alert lights. */
export function StatusBar({ s, onMasterWarning, onMasterCaution }: Props) {
  const f = s.frame;
  const apExpected = f ? AUTOPILOT_PHASES.includes(f.phase) : false;
  const apClass = !f ? 'neutral' : f.autopilot.engaged ? 'ok' : apExpected ? 'warning' : 'neutral';
  const linkClass = !s.linkUp ? 'warning' : s.stale ? 'caution' : 'ok';
  const linkText = !f ? 'WAITING' : !s.linkUp ? 'LOST' : s.stale ? 'STALE' : 'OK';

  return (
    <header className="status-bar">
      <div className="ident">
        <span className="ident-name">Remote Pilot Display</span>
        <span className="ident-sub">SIM-01 · simulated aircraft</span>
      </div>

      <div className="annunciator neutral" data-testid="phase">
        <span className="ann-label">PHASE</span>
        <span className="ann-value">{f?.phase ?? '---'}</span>
      </div>

      <div className={`annunciator ${apClass}`} data-testid="autopilot">
        <span className="ann-label">AUTOPILOT</span>
        <span className="ann-value">{f ? f.autopilot.mode : '---'}</span>
      </div>

      <div className={`annunciator ${linkClass}`} data-testid="link">
        <span className="ann-label">DATA LINK</span>
        <span className="ann-value">
          {linkText}
          <span className="ann-detail">
            {' '}
            {s.linkUp ? `${s.latencyMs} ms` : '-- ms'} · age {age(s.dataAgeMs)} · lost {s.framesLost}
          </span>
        </span>
      </div>

      <div className="masters">
        <button
          className={`master master-warning ${s.masterWarning ? 'on' : ''}`}
          onClick={onMasterWarning}
          aria-pressed={s.masterWarning}
          data-testid="master-warning"
          title="Acknowledge all warnings"
        >
          MASTER
          <br />
          WARNING
        </button>
        <button
          className={`master master-caution ${s.masterCaution ? 'on' : ''}`}
          onClick={onMasterCaution}
          aria-pressed={s.masterCaution}
          data-testid="master-caution"
          title="Acknowledge all cautions"
        >
          MASTER
          <br />
          CAUTION
        </button>
      </div>

      <div className="clock" aria-label="UTC time">
        {utc(s.now)}
      </div>
    </header>
  );
}
