import { useEffect, useRef, useState } from 'react';
import type { DisplayedAlert } from '../../alerts/engine';
import { utc } from '../format';

const LEVEL_WORD = { warning: 'WARNING', caution: 'CAUTION', advisory: 'ADVISORY' } as const;

/**
 * The alert list, most important first. Colour is never the only signal:
 * every row also says its level in words, and warnings and cautions have an ACK button.
 */
export function AlertPanel({ alerts, onAck }: { alerts: DisplayedAlert[]; onAck(id: string): void }) {
  // Screen-reader announcement for newly raised warnings and cautions.
  const seen = useRef(new Set<string>());
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    const fresh = alerts.filter(
      (a) => a.level !== 'advisory' && !a.cleared && !seen.current.has(`${a.id}@${a.raisedAt}`),
    );
    fresh.forEach((a) => seen.current.add(`${a.id}@${a.raisedAt}`));
    if (fresh.length) setAnnouncement(fresh.map((a) => `${LEVEL_WORD[a.level]}: ${a.message}`).join('. '));
  }, [alerts]);

  return (
    <section className="panel alerts" aria-labelledby="alerts-h" data-testid="alerts">
      <h2 id="alerts-h">
        Alerts <span className="count">{alerts.length || ''}</span>
      </h2>
      <div className="sr-only" aria-live="assertive" role="status">
        {announcement}
      </div>
      {alerts.length === 0 ? (
        <p className="muted all-clear">No active alerts</p>
      ) : (
        <ul className="alert-list">
          {alerts.map((a) => (
            <li
              key={a.id}
              className={`alert alert-${a.level} ${a.acknowledged ? 'acked' : ''} ${a.cleared ? 'cleared' : ''}`}
              data-testid={`alert-${a.id}`}
            >
              <div className="alert-main">
                <span className="alert-level">{LEVEL_WORD[a.level]}</span>
                <span className="alert-message">{a.message}</span>
                {a.cleared && <span className="alert-state">CLEARED</span>}
                <span className="alert-time">{utc(a.raisedAt)}</span>
              </div>
              <div className="alert-guidance">{a.guidance}</div>
              {a.level !== 'advisory' && !a.acknowledged && (
                <button className="ack" onClick={() => onAck(a.id)} aria-label={`Acknowledge ${a.message}`}>
                  ACK
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
