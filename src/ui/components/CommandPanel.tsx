import { ACK_TIMEOUT_MS, ARM_TIMEOUT_MS } from '../../commands/commands';
import type { StationSnapshot } from '../../station/groundStation';
import { COMMAND_LABELS, type CommandId } from '../../sim/types';

interface Props {
  s: StationSnapshot;
  onArm(c: CommandId): void;
  onConfirm(): void;
  onCancel(): void;
}

const COMMANDS: CommandId[] = ['HOLD', 'RESUME', 'GO_AROUND'];

/**
 * Commands to the aircraft. Every command is two steps (arm, then confirm within 5 s),
 * and its result is only shown once the aircraft replies.
 */
export function CommandPanel({ s, onArm, onConfirm, onCancel }: Props) {
  const c = s.command;
  const busy = c.kind === 'sent';
  const disabledReason = !s.linkUp ? 'No data link: commands unavailable' : busy ? 'Waiting for aircraft reply' : '';

  return (
    <section className="panel commands" aria-labelledby="cmd-h" data-testid="commands">
      <h2 id="cmd-h">Commands</h2>

      <div className="cmd-buttons">
        {COMMANDS.map((id) => (
          <button
            key={id}
            className={`cmd ${id === 'GO_AROUND' ? 'cmd-critical' : ''}`}
            disabled={!!disabledReason}
            onClick={() => onArm(id)}
            data-testid={`cmd-${id}`}
          >
            {COMMAND_LABELS[id]}
          </button>
        ))}
      </div>

      {disabledReason && (
        <p className="cmd-note" data-testid="cmd-disabled">
          {disabledReason}
        </p>
      )}

      {c.kind === 'armed' && (
        <div className="confirm" role="alertdialog" aria-labelledby="confirm-q" data-testid="confirm">
          <p id="confirm-q">
            Send <strong>{COMMAND_LABELS[c.command].toUpperCase()}</strong> to the aircraft?
            <span className="countdown">
              {' '}
              Auto-cancels in {Math.max(0, Math.ceil((ARM_TIMEOUT_MS - (s.now - c.armedAt)) / 1000))} s
            </span>
          </p>
          <div className="confirm-actions">
            <button className="cmd confirm-yes" onClick={onConfirm} data-testid="confirm-yes">
              Confirm
            </button>
            <button className="cmd" onClick={onCancel} data-testid="confirm-cancel">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="cmd-status" data-testid="cmd-status" aria-live="polite">
        {c.kind === 'sent' && (
          <span className="pending">
            {COMMAND_LABELS[c.command].toUpperCase()} sent · waiting for aircraft (
            {Math.max(0, Math.ceil((ACK_TIMEOUT_MS - (s.now - c.sentAt)) / 1000))} s)
          </span>
        )}
        {c.kind === 'done' && (
          <span className={`result result-${c.result}`}>
            {COMMAND_LABELS[c.command].toUpperCase()}: {c.result.toUpperCase()}
            {c.reason ? ` · ${c.reason}` : ''}
          </span>
        )}
      </div>
    </section>
  );
}
