import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AlertEngine } from '../../src/alerts/engine';
import { LINK_LOST_AFTER_MS } from '../../src/alerts/rules';
import { frame } from './helpers';

const fresh = { dataAgeMs: 150, latencyMs: 150 };
const ids = (e: AlertEngine) => e.displayed().map((a) => a.id);

describe('alert engine', () => {
  it('REQ-04: waits for the condition to persist before raising (debounce)', () => {
    const e = new AlertEngine();
    const low = frame({ fuelLb: 250 });
    e.evaluate({ frame: low, ...fresh }, 0);
    e.evaluate({ frame: low, ...fresh }, 900);
    assert.deepEqual(ids(e), [], 'not yet: only 0.9 s');
    e.evaluate({ frame: low, ...fresh }, 1000);
    assert.deepEqual(ids(e), ['LOW_FUEL']);
  });

  it('REQ-04: a single noisy sample does not raise an alert', () => {
    const e = new AlertEngine();
    e.evaluate({ frame: frame({ fuelLb: 250 }), ...fresh }, 0);
    e.evaluate({ frame: frame({ fuelLb: 900 }), ...fresh }, 500);
    e.evaluate({ frame: frame({ fuelLb: 900 }), ...fresh }, 2000);
    assert.deepEqual(ids(e), []);
  });

  it('REQ-05: hysteresis stops a value near the limit from flickering', () => {
    const e = new AlertEngine();
    e.evaluate({ frame: frame({ crossTrackNm: 0.6 }), ...fresh }, 0);
    e.evaluate({ frame: frame({ crossTrackNm: 0.6 }), ...fresh }, 1000);
    assert.deepEqual(ids(e), ['OFF_TRACK']);
    // 0.4 nm is below the raise limit (0.5) but above the clear limit (0.3): stays raised.
    e.evaluate({ frame: frame({ crossTrackNm: 0.4 }), ...fresh }, 1100);
    assert.equal(e.displayed()[0].cleared, false);
    e.evaluate({ frame: frame({ crossTrackNm: 0.25 }), ...fresh }, 1200);
    assert.equal(e.displayed()[0].cleared, true);
  });

  it('REQ-06: a caution that clears before acknowledgement stays listed until acknowledged', () => {
    const e = new AlertEngine();
    e.evaluate({ frame: frame({ fuelLb: 250 }), ...fresh }, 0);
    e.evaluate({ frame: frame({ fuelLb: 250 }), ...fresh }, 1000);
    e.evaluate({ frame: frame({ fuelLb: 900 }), ...fresh }, 1100);
    assert.deepEqual(e.displayed().map((a) => [a.id, a.cleared]), [['LOW_FUEL', true]]);
    assert.equal(e.masterOn('caution'), true);
    e.acknowledge('LOW_FUEL', 1200);
    assert.deepEqual(ids(e), []);
    assert.equal(e.masterOn('caution'), false);
  });

  it('REQ-06: an acknowledged alert stays listed while active, but the master light goes out', () => {
    const e = new AlertEngine();
    const apOff = frame({ autopilot: { engaged: false, mode: 'OFF' } });
    e.evaluate({ frame: apOff, ...fresh }, 0);
    assert.equal(e.masterOn('warning'), true);
    e.acknowledgeLevel('warning', 100);
    assert.equal(e.masterOn('warning'), false);
    assert.deepEqual(ids(e), ['AP_DISCONNECT']);
    e.evaluate({ frame: frame(), ...fresh }, 200);
    assert.deepEqual(ids(e), [], 'acknowledged + cleared = gone');
  });

  it('advisories need no acknowledgement and disappear when they clear', () => {
    const e = new AlertEngine();
    e.evaluate({ frame: frame(), dataAgeMs: 150, latencyMs: 900 }, 0);
    e.evaluate({ frame: frame(), dataAgeMs: 150, latencyMs: 900 }, 2000);
    assert.deepEqual(ids(e), ['LINK_DEGRADED']);
    e.evaluate({ frame: frame(), dataAgeMs: 150, latencyMs: 300 }, 2100);
    assert.deepEqual(ids(e), []);
  });

  it('REQ-03: orders alerts warning > caution > advisory, newest first within a level', () => {
    const e = new AlertEngine();
    let f = frame({ fuelLb: 250 });
    e.evaluate({ frame: f, dataAgeMs: 150, latencyMs: 900 }, 0);
    e.evaluate({ frame: f, dataAgeMs: 150, latencyMs: 900 }, 2000); // LOW_FUEL + LINK_DEGRADED
    f = frame({ fuelLb: 250, crossTrackNm: 0.7 });
    e.evaluate({ frame: f, dataAgeMs: 150, latencyMs: 900 }, 2100);
    e.evaluate({ frame: f, dataAgeMs: 150, latencyMs: 900 }, 3100); // OFF_TRACK (newer caution)
    f = frame({ fuelLb: 250, crossTrackNm: 0.7, autopilot: { engaged: false, mode: 'OFF' } });
    e.evaluate({ frame: f, dataAgeMs: 150, latencyMs: 900 }, 3200); // AP_DISCONNECT
    assert.deepEqual(ids(e), ['AP_DISCONNECT', 'OFF_TRACK', 'LOW_FUEL', 'LINK_DEGRADED']);
  });

  it('REQ-02: raises LINK LOST when data is older than the limit', () => {
    const e = new AlertEngine();
    e.evaluate({ frame: frame(), dataAgeMs: LINK_LOST_AFTER_MS - 1, latencyMs: 150 }, 0);
    assert.deepEqual(ids(e), []);
    e.evaluate({ frame: frame(), dataAgeMs: LINK_LOST_AFTER_MS + 1, latencyMs: 150 }, 100);
    assert.deepEqual(ids(e), ['LINK_LOST']);
  });

  it('REQ-01: never raises or clears alerts from stale data (judgement is frozen)', () => {
    const e = new AlertEngine();
    const hot = frame({ oilTempC: 120 });
    e.evaluate({ frame: hot, dataAgeMs: 1500, latencyMs: 150 }, 0);
    e.evaluate({ frame: hot, dataAgeMs: 1500, latencyMs: 150 }, 5000);
    assert.deepEqual(ids(e), [], 'stale hot reading must not raise');

    e.evaluate({ frame: hot, ...fresh }, 6000);
    e.evaluate({ frame: hot, ...fresh }, 7000);
    assert.ok(ids(e).includes('OIL_TEMP_HIGH'));
    const cool = frame({ oilTempC: 70 });
    e.evaluate({ frame: cool, dataAgeMs: 1500, latencyMs: 150 }, 8000);
    assert.equal(e.displayed()[0].cleared, false, 'stale cool reading must not clear');
  });

  it('REQ-13: inhibits OFF TRACK during taxi, takeoff and landing', () => {
    const e = new AlertEngine();
    const f = frame({ phase: 'TAXI', crossTrackNm: 2 });
    e.evaluate({ frame: f, ...fresh }, 0);
    e.evaluate({ frame: f, ...fresh }, 5000);
    assert.deepEqual(ids(e), []);
  });

  it('REQ-07: autopilot off is a warning only in phases where it should be on', () => {
    const e = new AlertEngine();
    e.evaluate({ frame: frame({ phase: 'TAXI', autopilot: { engaged: false, mode: 'OFF' } }), ...fresh }, 0);
    assert.deepEqual(ids(e), []);
    e.evaluate({ frame: frame({ phase: 'CRUISE', autopilot: { engaged: false, mode: 'OFF' } }), ...fresh }, 100);
    assert.deepEqual(e.displayed().map((a) => [a.id, a.level]), [['AP_DISCONNECT', 'warning']]);
  });

  it('hides the OIL TEMP caution while the OIL TEMP HIGH warning is active', () => {
    const e = new AlertEngine();
    const hot = frame({ oilTempC: 115 });
    e.evaluate({ frame: hot, ...fresh }, 0);
    e.evaluate({ frame: hot, ...fresh }, 1000);
    assert.deepEqual(ids(e), ['OIL_TEMP_HIGH']);
  });
});
