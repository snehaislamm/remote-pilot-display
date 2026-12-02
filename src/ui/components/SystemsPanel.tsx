import { LIMITS } from '../../alerts/rules';
import type { StationSnapshot } from '../../station/groundStation';

interface Mark {
  at: number;
  level: 'caution' | 'warning';
}

/** A horizontal gauge with limit marks. The fill turns amber/red when past a limit. */
function Gauge(props: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  marks: Mark[];
  /** Which side of the marks is bad: 'above' (oil temp) or 'below' (fuel). */
  badWhen: 'above' | 'below';
  testId: string;
  decimals?: number;
}) {
  const { value, min, max, marks, badWhen } = props;
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));
  const breached = marks.filter((m) => (badWhen === 'above' ? value > m.at : value < m.at)).map((m) => m.level);
  const state = breached.includes('warning') ? 'warning' : breached.includes('caution') ? 'caution' : 'ok';
  return (
    <div className={`gauge gauge-${state}`} data-testid={props.testId} data-state={state}>
      <div className="gauge-head">
        <span className="gauge-label">{props.label}</span>
        <span className="gauge-value">
          {value.toFixed(props.decimals ?? 0)} <span className="gauge-unit">{props.unit}</span>
        </span>
      </div>
      <div className="gauge-track" role="meter" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-label={props.label}>
        <div className="gauge-fill" style={{ width: `${pct(value)}%` }} />
        {marks.map((m) => (
          <div key={m.at} className={`gauge-mark mark-${m.level}`} style={{ left: `${pct(m.at)}%` }} />
        ))}
      </div>
    </div>
  );
}

/** Cross-track error: a centred bar. Left of centre = left of the route. */
function CrossTrack({ nm }: { nm: number }) {
  const range = 1;
  const pos = 50 + (Math.max(-range, Math.min(range, nm)) / range) * 50;
  const off = Math.abs(nm) > LIMITS.crossTrackCautionNm;
  return (
    <div className={`gauge xtk ${off ? 'gauge-caution' : 'gauge-ok'}`} data-testid="crosstrack">
      <div className="gauge-head">
        <span className="gauge-label">CROSS-TRACK</span>
        <span className="gauge-value">
          {Math.abs(nm).toFixed(2)} <span className="gauge-unit">nm {nm < 0 ? 'L' : nm > 0 ? 'R' : ''}</span>
        </span>
      </div>
      <div className="gauge-track xtk-track" aria-hidden="true">
        <div className="xtk-limit" style={{ left: `${50 - (LIMITS.crossTrackCautionNm / range) * 50}%` }} />
        <div className="xtk-limit" style={{ left: `${50 + (LIMITS.crossTrackCautionNm / range) * 50}%` }} />
        <div className="xtk-center" />
        <div className="xtk-pointer" style={{ left: `${pos}%` }} />
      </div>
    </div>
  );
}

export function SystemsPanel({ s }: { s: StationSnapshot }) {
  const f = s.frame;
  return (
    <section className={`panel systems ${s.stale ? 'stale' : ''}`} aria-labelledby="sys-h" data-stale={s.stale}>
      <h2 id="sys-h">Systems &amp; route</h2>
      {!f ? (
        <p className="muted">No data</p>
      ) : (
        <>
          <Gauge
            label="FUEL"
            value={f.fuelLb}
            unit="lb"
            min={0}
            max={1400}
            marks={[{ at: LIMITS.fuelCautionLb, level: 'caution' }]}
            badWhen="below"
            testId="fuel"
          />
          <Gauge
            label="OIL TEMP"
            value={f.oilTempC}
            unit="°C"
            min={40}
            max={130}
            marks={[
              { at: LIMITS.oilCautionC, level: 'caution' },
              { at: LIMITS.oilWarningC, level: 'warning' },
            ]}
            badWhen="above"
            testId="oil"
            decimals={1}
          />
          <CrossTrack nm={f.crossTrackNm} />
          <p className="limits-note">Limits are illustrative, not from any aircraft manual.</p>
        </>
      )}
    </section>
  );
}
