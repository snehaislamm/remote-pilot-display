# Remote Pilot Display

A concept ground-station display for a remote pilot supervising an automated aircraft. It shows live telemetry, makes data freshness impossible to miss, raises prioritized alerts, and sends commands with two-step confirmation and real acknowledgement. A built-in test harness injects failures to prove the display reacts correctly.

![Link lost: data marked stale, LINK LOST warning, commands disabled](docs/screenshots/03-link-lost-stale.png)

> Concept project with simulated data. Not affiliated with, or based on any system from, any aircraft manufacturer or operator. All limits are illustrative.

## Why

When an aircraft flies itself and a pilot supervises from the ground, every number on screen has crossed a data link. It can arrive late, out of order, or not at all. The core design rule here is: **the display must never look more certain than the data is.**

## Features

- **Live flight data at 10 Hz:** attitude indicator, airspeed, altitude, vertical speed, heading, fuel, oil temperature, cross-track error.
- **Data freshness:** every value's age is measured from when the aircraft sampled it. After 1 s, values are dimmed, hatched and labelled STALE with their age. After 2 s, LINK LOST is raised.
- **Alerting engine:** warning, caution and advisory levels; debounce; hysteresis; latching until acknowledged; phase-based inhibition; master warning and caution lights.
- **Safe commands:** hold, resume and go-around need arm-then-confirm within 5 s. Results appear only when the aircraft replies (acknowledged, rejected with a reason, or timeout). Commands are disabled while the link is lost.
- **Event log:** alerts, commands and injected faults with UTC timestamps.
- **Test harness:** inject link loss, high latency, autopilot disconnect, oil overheat, fuel leak and track drift. Run the simulation at 1×, 4× or 10×.
- **Accessibility:** colour is never the only signal, new warnings are announced to screen readers, flashing respects reduced motion.

## Quick start

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
```

Open `?start=APPROACH` (or `TAXI`, `CLIMB`, `CRUISE`, `DESCENT`, `LANDING`) to start in a different phase. Cruise is the default.

| Command | What it does |
| --- | --- |
| `npm run build` | Production build into `dist/`, including `dist/standalone.html`, a single file you can open or host anywhere |
| `npm test` | Unit and integration tests (fake clock, no browser) |
| `npm run test:e2e` | Builds, then drives the real app in Chromium. First time: `npx playwright install chromium` |
| `npm run typecheck` | Strict TypeScript check |
| `npm run check` | All of the above |

## How it works

```mermaid
flowchart LR
  subgraph AS["Aircraft side (simulated)"]
    A[SimulatedAircraft<br/>scripted flight + faults]
  end
  subgraph DL["Data link (simulated)"]
    D[Downlink<br/>delay, jitter, loss, outage]
    U[Uplink]
  end
  subgraph GS["Ground station"]
    G[GroundStation<br/>freshness, latency, sequence checks]
    E[AlertEngine<br/>rules, debounce, hysteresis, latching]
    C[Command flow<br/>arm, confirm, ack, timeout]
  end
  UI[React UI<br/>renders snapshots]
  A -- telemetry frames --> D --> G
  G --> E
  G --> C
  C -- commands --> U --> A
  A -- command replies --> D
  G -- snapshot --> UI
  UI -- pilot actions --> G
```

Everything except the UI is plain TypeScript, so it can be tested on a fake clock without a browser. React reads the ground station through `useSyncExternalStore` and re-renders only when a new snapshot is published.

```text
src/
  sim/         simulated aircraft, shared types, seeded random numbers
  link/        simulated data link (delay, jitter, loss, outage)
  alerts/      alert rules and the alert engine
  commands/    command state machine (pure reducer)
  station/     GroundStation: ties it all together, publishes snapshots
  ui/          React components and styles
tests/
  unit/        36 unit and integration tests (node:test)
  e2e/         8 end-to-end browser tests (Playwright)
docs/
  DESIGN.md    problem, use cases, requirements traced to tests, decisions, Figma spec
```

## Testing

- **36 unit and integration tests** run the whole system (aircraft, link, ground station) on a fake clock, so they finish in about a second and give the same result every time.
- **8 end-to-end tests** click through the real app in a browser: link loss, recovery and acknowledgement, command confirm, accept and reject, alert ordering, screen-reader announcements.
- **14 requirements** are each traced to the tests that prove them. See [docs/DESIGN.md](docs/DESIGN.md).

## Design

See [docs/DESIGN.md](docs/DESIGN.md) for the problem framing, use cases, requirements, key decisions, visual language and a Figma spec.

## How I built this

*[Write this section yourself, in your own words. Say what you decided, what tools you used (including any AI coding tools), what you tested, and what you would do next.]*

## License

MIT
