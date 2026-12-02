import type { CommandId } from '../sim/types';

/**
 * Command flow for consequential pilot commands.
 *
 *   idle --arm--> armed --confirm--> sent --ack--> acknowledged / rejected
 *                  |                   |
 *                  +--5 s, no confirm--+--> idle (auto-cancel)
 *                                      +--3 s, no ack--> timeout
 *
 * Two steps (arm, then confirm) stop a single mis-click from sending a command
 * to an aircraft. A command is never assumed to have worked: the display only
 * says "acknowledged" when the aircraft replies.
 */

export const ARM_TIMEOUT_MS = 5000;
export const ACK_TIMEOUT_MS = 3000;

export type CommandState =
  | { kind: 'idle' }
  | { kind: 'armed'; command: CommandId; armedAt: number }
  | { kind: 'sent'; command: CommandId; requestId: number; sentAt: number }
  | {
      kind: 'done';
      command: CommandId;
      requestId: number;
      result: 'acknowledged' | 'rejected' | 'timeout';
      reason?: string;
      at: number;
    };

export type CommandEvent =
  | { type: 'ARM'; command: CommandId; now: number; linkUp: boolean }
  | { type: 'CONFIRM'; now: number; requestId: number; linkUp: boolean }
  | { type: 'CANCEL' }
  | { type: 'ACK'; requestId: number; accepted: boolean; reason?: string; now: number }
  | { type: 'TICK'; now: number };

export const IDLE: CommandState = { kind: 'idle' };

/** Pure function: given the current state and an event, return the next state. */
export function commandReducer(state: CommandState, event: CommandEvent): CommandState {
  switch (event.type) {
    case 'ARM':
      // Can't start a new command while one is waiting for the aircraft, or with no link.
      if (state.kind === 'sent' || !event.linkUp) return state;
      return { kind: 'armed', command: event.command, armedAt: event.now };

    case 'CONFIRM':
      if (state.kind !== 'armed' || !event.linkUp) return state;
      return { kind: 'sent', command: state.command, requestId: event.requestId, sentAt: event.now };

    case 'CANCEL':
      return state.kind === 'armed' ? IDLE : state;

    case 'ACK':
      // Ignore late or unrelated replies: only the request we're waiting on counts.
      if (state.kind !== 'sent' || event.requestId !== state.requestId) return state;
      return {
        kind: 'done',
        command: state.command,
        requestId: state.requestId,
        result: event.accepted ? 'acknowledged' : 'rejected',
        reason: event.reason,
        at: event.now,
      };

    case 'TICK':
      if (state.kind === 'armed' && event.now - state.armedAt >= ARM_TIMEOUT_MS) return IDLE;
      if (state.kind === 'sent' && event.now - state.sentAt >= ACK_TIMEOUT_MS) {
        return { kind: 'done', command: state.command, requestId: state.requestId, result: 'timeout', at: event.now };
      }
      return state;
  }
}
