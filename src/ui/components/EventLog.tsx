import type { LogEntry } from '../../station/groundStation';
import { utc } from '../format';

/** Time-stamped record of alerts, commands and injected test faults, newest first. */
export function EventLog({ log }: { log: LogEntry[] }) {
  return (
    <section className="panel log" aria-labelledby="log-h">
      <h2 id="log-h">Event log</h2>
      {log.length === 0 ? (
        <p className="muted">No events yet</p>
      ) : (
        <ol className="log-list" data-testid="event-log">
          {log.slice(0, 40).map((e) => (
            <li key={e.id} className={`log-${e.kind} ${e.level ? `log-${e.level}` : ''}`}>
              <time>{utc(e.at)}</time>
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
