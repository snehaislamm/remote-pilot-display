import type { StationSnapshot } from '../../station/groundStation';
import { age, pad3, signed } from '../format';

/** Attitude indicator: the horizon moves with pitch and roll; the aircraft symbol stays fixed. */
function AttitudeIndicator({ pitch, roll }: { pitch: number; roll: number }) {
  const pxPerDeg = 4;
  const ladder = [-20, -15, -10, -5, 5, 10, 15, 20];
  return (
    <svg viewBox="-110 -110 220 220" className="adi" role="img" aria-label={`Pitch ${pitch} degrees, roll ${roll} degrees`}>
      <defs>
        <clipPath id="adi-clip">
          <circle r="100" />
        </clipPath>
      </defs>
      <g clipPath="url(#adi-clip)">
        <g transform={`rotate(${-roll}) translate(0 ${pitch * pxPerDeg})`}>
          <rect x="-300" y="-600" width="600" height="600" className="adi-sky" />
          <rect x="-300" y="0" width="600" height="600" className="adi-ground" />
          <line x1="-300" x2="300" y1="0" y2="0" className="adi-horizon" />
          {ladder.map((d) => (
            <g key={d}>
              <line x1={-18} x2={18} y1={-d * pxPerDeg} y2={-d * pxPerDeg} className="adi-ladder" />
              <text x={24} y={-d * pxPerDeg + 3} className="adi-ladder-text">
                {Math.abs(d)}
              </text>
            </g>
          ))}
        </g>
      </g>
      <circle r="100" className="adi-rim" />
      {/* Fixed aircraft symbol */}
      <path d="M-50 0 H-14 L-6 8 M50 0 H14 L6 8" className="adi-aircraft" />
      <circle r="3" className="adi-aircraft-dot" />
      {/* Roll pointer */}
      <g transform={`rotate(${-roll})`}>
        <path d="M0 -98 L-6 -86 H6 Z" className="adi-roll-pointer" />
      </g>
      <path d="M0 -104 L-5 -112 H5 Z" className="adi-roll-index" />
    </svg>
  );
}

function Readout(props: { label: string; value: string; unit: string; testId: string }) {
  return (
    <div className="readout" data-testid={props.testId}>
      <span className="readout-label">{props.label}</span>
      <span className="readout-value">{props.value}</span>
      <span className="readout-unit">{props.unit}</span>
    </div>
  );
}

/**
 * Primary flight data. When data is stale, the whole panel is visibly marked:
 * values dim, a hatch pattern covers them, and a badge shows how old they are.
 * Old numbers must never look current.
 */
export function FlightData({ s }: { s: StationSnapshot }) {
  const f = s.frame;
  return (
    <section
      className={`panel flight-data ${s.stale ? 'stale' : ''}`}
      aria-labelledby="flight-h"
      data-testid="flight-data"
      data-stale={s.stale}
    >
      <h2 id="flight-h">
        Flight
        {s.stale && f && (
          <span className="stale-badge" data-testid="stale-badge">
            STALE · {age(s.dataAgeMs)} old
          </span>
        )}
      </h2>
      {!f ? (
        <p className="muted">Waiting for first data from aircraft…</p>
      ) : (
        <div className="flight-grid">
          <AttitudeIndicator pitch={f.pitchDeg} roll={f.rollDeg} />
          <div className="readouts">
            <Readout label="AIRSPEED" value={f.airspeedKt.toFixed(0)} unit="kt" testId="airspeed" />
            <Readout label="ALTITUDE" value={f.altitudeFt.toLocaleString('en-US')} unit="ft" testId="altitude" />
            <Readout label="VERT SPEED" value={signed(f.verticalSpeedFpm)} unit="fpm" testId="vs" />
            <Readout label="HEADING" value={pad3(f.headingDeg)} unit="°" testId="heading" />
          </div>
        </div>
      )}
    </section>
  );
}
