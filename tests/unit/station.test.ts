import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeStation } from './helpers';

/** Integration tests: aircraft + link + ground station together, on a fake clock. */
describe('ground station (integration)', () => {
  it('shows fresh data within a second of starting', () => {
    const { station, run } = makeStation();
    run(1000);
    const s = station.getSnapshot();
    assert.ok(s.frame, 'has data');
    assert.equal(s.stale, false);
    assert.equal(s.linkUp, true);
    assert.ok(s.latencyMs > 50 && s.latencyMs < 300, `latency ${s.latencyMs}`);
  });

  it('REQ-01 + REQ-02: on link loss, data goes STALE after 1 s and LINK LOST raises after 2 s', () => {
    const { station, run } = makeStation();
    run(1000);
    station.setFault('linkLoss', true);
    run(1200);
    let s = station.getSnapshot();
    assert.equal(s.stale, true);
    assert.ok(!s.alerts.some((a) => a.id === 'LINK_LOST'), 'not yet lost at ~1.3 s');
    run(1000);
    s = station.getSnapshot();
    assert.equal(s.alerts[0].id, 'LINK_LOST');
    assert.equal(s.masterWarning, true);
    assert.equal(s.linkUp, false);
  });

  it('REQ-06: after the link recovers, LINK LOST stays listed as cleared until acknowledged', () => {
    const { station, run } = makeStation();
    run(1000);
    station.setFault('linkLoss', true);
    run(3000);
    station.setFault('linkLoss', false);
    run(1000);
    let s = station.getSnapshot();
    assert.equal(s.stale, false);
    assert.deepEqual(s.alerts.map((a) => [a.id, a.cleared]), [['LINK_LOST', true]]);
    station.acknowledge('LINK_LOST');
    s = station.getSnapshot();
    assert.equal(s.alerts.length, 0);
    assert.ok(s.log.some((e) => e.text === 'LINK LOST acknowledged'), 'REQ-14: logged');
  });

  it('REQ-10: commands cannot be armed while the station sees the link as lost', () => {
    const { station, run } = makeStation();
    run(1000);
    station.setFault('linkLoss', true);
    run(2500);
    station.armCommand('HOLD');
    assert.equal(station.getSnapshot().command.kind, 'idle');
  });

  it('REQ-08 + REQ-09: HOLD in cruise is sent, acknowledged by the aircraft, and logged', () => {
    const { station, run } = makeStation();
    run(1000);
    station.armCommand('HOLD');
    station.confirmCommand();
    assert.equal(station.getSnapshot().command.kind, 'sent');
    run(1000);
    const s = station.getSnapshot();
    assert.equal(s.command.kind === 'done' && s.command.result, 'acknowledged');
    assert.equal(s.frame?.holding, true);
    assert.equal(s.frame?.autopilot.mode, 'HOLD');
    const texts = s.log.map((e) => e.text);
    assert.ok(texts.includes('ENTER HOLD sent (#1)') && texts.includes('ENTER HOLD ACKNOWLEDGED'));
  });

  it('REQ-09: the aircraft can reject a command, with a reason', () => {
    const { station, run } = makeStation();
    run(1000);
    station.armCommand('GO_AROUND');
    station.confirmCommand();
    run(1000);
    const c = station.getSnapshot().command;
    assert.equal(c.kind === 'done' && c.result, 'rejected');
    assert.match(c.kind === 'done' ? (c.reason ?? '') : '', /approach/);
  });

  it('REQ-09: a command sent just before the link drops times out instead of hanging', () => {
    const { station, run } = makeStation();
    run(1000);
    station.armCommand('HOLD');
    station.confirmCommand();
    station.setFault('linkLoss', true);
    run(3500);
    const c = station.getSnapshot().command;
    assert.equal(c.kind === 'done' && c.result, 'timeout');
  });

  it('never lets an older frame overwrite a newer one when jitter reorders them', () => {
    const { station, run } = makeStation();
    station.setFault('highLatency', true); // 200 ms jitter > 100 ms frame interval: reordering happens
    let lastSeq = 0;
    for (let i = 0; i < 100; i++) {
      run(100);
      const seq = station.getSnapshot().frame?.seq ?? 0;
      assert.ok(seq >= lastSeq, 'sequence never goes backwards');
      lastSeq = seq;
    }
    assert.ok(station.getSnapshot().framesOutOfOrder > 0, 'some frames arrived out of order and were discarded');
  });

  it('high latency raises the LINK LATENCY HIGH advisory and makes data stale', () => {
    const { station, run } = makeStation();
    run(1000);
    station.setFault('highLatency', true);
    run(6000);
    const s = station.getSnapshot();
    assert.ok(s.alerts.some((a) => a.id === 'LINK_DEGRADED' && a.level === 'advisory'));
    assert.equal(s.stale, true);
  });

  it('injected autopilot disconnect raises a warning within one tick of the data arriving', () => {
    const { station, run } = makeStation();
    run(1000);
    station.setFault('autopilotDisconnect', true);
    run(500);
    assert.equal(station.getSnapshot().alerts[0]?.id, 'AP_DISCONNECT');
  });
});
