import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ACK_TIMEOUT_MS, ARM_TIMEOUT_MS, commandReducer, IDLE, type CommandState } from '../../src/commands/commands';

const armed = (): CommandState => commandReducer(IDLE, { type: 'ARM', command: 'HOLD', now: 0, linkUp: true });

describe('command flow', () => {
  it('REQ-08: needs arm then confirm before anything is sent', () => {
    const a = armed();
    assert.equal(a.kind, 'armed');
    const s = commandReducer(a, { type: 'CONFIRM', now: 100, requestId: 1, linkUp: true });
    assert.deepEqual(s, { kind: 'sent', command: 'HOLD', requestId: 1, sentAt: 100 });
  });

  it('REQ-08: an armed command auto-cancels if not confirmed within 5 s', () => {
    const a = armed();
    assert.equal(commandReducer(a, { type: 'TICK', now: ARM_TIMEOUT_MS - 1 }).kind, 'armed');
    assert.equal(commandReducer(a, { type: 'TICK', now: ARM_TIMEOUT_MS }).kind, 'idle');
  });

  it('REQ-09: reports acknowledged or rejected only when the aircraft replies', () => {
    const s = commandReducer(armed(), { type: 'CONFIRM', now: 0, requestId: 3, linkUp: true });
    const ok = commandReducer(s, { type: 'ACK', requestId: 3, accepted: true, now: 400 });
    assert.equal(ok.kind === 'done' && ok.result, 'acknowledged');
    const no = commandReducer(s, { type: 'ACK', requestId: 3, accepted: false, reason: 'Not holding', now: 400 });
    assert.equal(no.kind === 'done' && no.result, 'rejected');
  });

  it('REQ-09: times out if no reply arrives within 3 s', () => {
    const s = commandReducer(armed(), { type: 'CONFIRM', now: 0, requestId: 1, linkUp: true });
    const t = commandReducer(s, { type: 'TICK', now: ACK_TIMEOUT_MS });
    assert.equal(t.kind === 'done' && t.result, 'timeout');
  });

  it('ignores a reply to a different (old) request', () => {
    const s = commandReducer(armed(), { type: 'CONFIRM', now: 0, requestId: 5, linkUp: true });
    assert.equal(commandReducer(s, { type: 'ACK', requestId: 4, accepted: true, now: 10 }), s);
  });

  it('REQ-10: cannot arm or confirm while the link is down', () => {
    assert.equal(commandReducer(IDLE, { type: 'ARM', command: 'HOLD', now: 0, linkUp: false }), IDLE);
    const a = armed();
    assert.equal(commandReducer(a, { type: 'CONFIRM', now: 1, requestId: 1, linkUp: false }), a);
  });

  it('cannot start a new command while one is waiting for the aircraft', () => {
    const s = commandReducer(armed(), { type: 'CONFIRM', now: 0, requestId: 1, linkUp: true });
    assert.equal(commandReducer(s, { type: 'ARM', command: 'RESUME', now: 1, linkUp: true }), s);
  });
});
