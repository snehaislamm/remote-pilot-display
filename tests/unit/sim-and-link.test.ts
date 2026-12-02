import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SimulatedLink } from '../../src/link/link';
import { SimulatedAircraft } from '../../src/sim/aircraft';
import { FakeScheduler } from './helpers';

describe('simulated aircraft', () => {
  it('is deterministic: the same seed gives the same flight', () => {
    const a = new SimulatedAircraft(42);
    const b = new SimulatedAircraft(42);
    for (let i = 0; i < 50; i++) assert.deepEqual(a.step(0.1, i * 100), b.step(0.1, i * 100));
  });

  it('accepts HOLD in cruise but not on the ground', () => {
    assert.equal(new SimulatedAircraft(1, 'CRUISE').handleCommand('HOLD').accepted, true);
    assert.equal(new SimulatedAircraft(1, 'TAXI').handleCommand('HOLD').accepted, false);
  });

  it('accepts GO AROUND only on approach or landing', () => {
    assert.equal(new SimulatedAircraft(1, 'CRUISE').handleCommand('GO_AROUND').accepted, false);
    const ac = new SimulatedAircraft(1, 'APPROACH');
    assert.equal(ac.handleCommand('GO_AROUND').accepted, true);
    assert.equal(ac.step(0.1, 0).phase, 'CLIMB');
  });

  it('a fuel leak drains fuel far faster than normal burn', () => {
    const normal = new SimulatedAircraft(1);
    const leaking = new SimulatedAircraft(1);
    leaking.setFault('fuelLeak', true);
    let n = normal.step(0, 0);
    let l = leaking.step(0, 0);
    for (let i = 1; i <= 100; i++) {
      n = normal.step(0.1, i * 100);
      l = leaking.step(0.1, i * 100);
    }
    assert.ok(n.fuelLb - l.fuelLb >= 70, `10 s of leak should cost ~80 lb, got ${n.fuelLb - l.fuelLb}`);
  });

  it('autopilot disconnect fault turns the autopilot off in cruise', () => {
    const ac = new SimulatedAircraft(1);
    ac.setFault('autopilotDisconnect', true);
    assert.deepEqual(ac.step(0.1, 0).autopilot, { engaged: false, mode: 'OFF' });
  });
});

describe('simulated link', () => {
  const noRandom = () => 0.5;

  it('delivers after the configured delay', () => {
    const s = new FakeScheduler();
    const link = new SimulatedLink<string>(s, noRandom, { baseLatencyMs: 100, jitterMs: 0, lossRate: 0, down: false });
    const got: string[] = [];
    link.onReceive((m) => got.push(m));
    link.send('a');
    s.advance(99);
    assert.deepEqual(got, []);
    s.advance(1);
    assert.deepEqual(got, ['a']);
  });

  it('drops everything while down, including messages already in flight', () => {
    const s = new FakeScheduler();
    const link = new SimulatedLink<string>(s, noRandom, { baseLatencyMs: 100, jitterMs: 0, lossRate: 0, down: false });
    const got: string[] = [];
    link.onReceive((m) => got.push(m));
    link.send('in-flight');
    link.config.down = true;
    assert.equal(link.send('blocked'), false);
    s.advance(500);
    assert.deepEqual(got, []);
  });
});
