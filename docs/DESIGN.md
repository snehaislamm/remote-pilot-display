# Design notes

## The problem

An automated cargo aircraft flies itself. A remote pilot on the ground supervises it and steps in when something goes wrong. The remote pilot sees the aircraft only through a data link, and that changes the display problem:

1. **The data can be late, missing or out of order.** In a cockpit, the instruments are wired to the aircraft. On the ground, every number has crossed a radio or satellite link first.
2. **Commands take time to arrive and can fail.** A button press is a request, not an action.
3. **Most of the time nothing happens.** The display must stay calm in normal flight and get the pilot's attention fast when it matters.

The core rule behind every decision here: **the display must never look more certain than the data is.**

## Users and use cases

| User | Goal |
| --- | --- |
| Remote pilot | Supervise the flight, notice problems early, and command the aircraft when needed |
| Test engineer | Inject failures and check the display reacts correctly |

| # | Use case |
| --- | --- |
| UC-1 | Monitor a normal flight at a glance: phase, autopilot mode, flight data, link health |
| UC-2 | Notice and understand an alert, then acknowledge it |
| UC-3 | Recognize that data has stopped arriving, and not act on frozen values |
| UC-4 | Send a command (hold, resume, go around) safely and see whether the aircraft accepted it |
| UC-5 | Review what happened, and when, in the event log |
| UC-6 | (Test engineer) Inject a fault and verify the display's response |

## Requirements and where they are tested

| ID | Requirement | Tests |
| --- | --- | --- |
| REQ-01 | Every value's age is measured from when the aircraft sampled it. Data older than 1.0 s is shown as STALE: dimmed, hatched, with its age. Alerts are never raised or cleared from stale data. | `alerts.test` (stale freezes judgement), `station.test` (link loss), e2e link loss |
| REQ-02 | No new data for 2.0 s raises a LINK LOST warning. | `alerts.test`, `station.test`, e2e |
| REQ-03 | Alerts are ordered warning > caution > advisory, newest first within a level. | `alerts.test`, e2e |
| REQ-04 | An alert's condition must persist (debounce) before the alert appears. | `alerts.test` |
| REQ-05 | Alerts clear at a different threshold than they raise (hysteresis), so they don't flicker. | `alerts.test` |
| REQ-06 | A warning or caution that clears before acknowledgement stays listed as CLEARED until acknowledged. Master lights stay on until acknowledged. | `alerts.test`, `station.test`, e2e |
| REQ-07 | Autopilot off is a warning only in phases where it should be engaged. | `alerts.test`, e2e |
| REQ-08 | Commands need two steps: arm, then confirm within 5 s, or they auto-cancel. | `commands.test`, `station.test`, e2e |
| REQ-09 | A command's result is shown only when the aircraft replies: acknowledged, rejected (with reason), or timed out after 3 s. | `commands.test`, `station.test`, e2e |
| REQ-10 | Commands are unavailable while the ground station judges the link lost. | `commands.test`, `station.test`, e2e |
| REQ-11 | Colour is never the only signal: every alert states its level in words. | e2e |
| REQ-12 | New warnings and cautions are announced to screen readers. | e2e |
| REQ-13 | Alerts that would be a nuisance in a phase are inhibited (OFF TRACK during taxi, takeoff, landing). | `alerts.test` |
| REQ-14 | Alerts, commands and injected faults are logged with UTC timestamps. | `station.test`, e2e |

## Key decisions

**Data age, not arrival time.** Age is measured from the aircraft's sample time. A frame that took 1.2 s to arrive is already 1.2 s old when it lands. (In a real system the two clocks must be synchronized; here they share one clock.)

**Frozen judgement on stale data.** If the last oil temperature received was high, but it's 3 seconds old, the system doesn't know whether it's still high. So frame-based alerts neither raise nor clear while data is stale. The link alert takes over and tells the pilot why.

**The ground station only trusts what it receives.** It can't see the test harness switches. It decides "link lost" purely from data age, the way a real ground station would.

**Out-of-order frames are discarded.** Jitter can deliver frame 41 after frame 42. Each frame has a sequence number, and older frames never overwrite newer ones. Gaps are counted as lost frames.

**Latched alerts.** A 2-second fault that clears on its own still happened. It stays listed as CLEARED until a person acknowledges it, so nothing is missed while the pilot looks elsewhere.

**Two-step commands with real acknowledgement.** Arm-then-confirm prevents a single mis-click. The display says ACKNOWLEDGED only after the aircraft replies, and shows the reason when it rejects.

**The test harness is visibly separate.** It has a dashed, hatched border and a label saying it is not part of the pilot display.

**Logic outside React.** The simulator, link, alert engine, command flow and ground station are plain TypeScript. They are tested on a fake clock, so tests are fast, exact and repeatable. React only renders snapshots.

## Visual language

| Meaning | Colour | Also shown by |
| --- | --- | --- |
| Warning: act now | Red `#ff4d4f` | Word WARNING, flashing MASTER WARNING |
| Caution: act soon | Amber `#ffb020` | Word CAUTION, flashing MASTER CAUTION |
| Advisory: awareness | Cyan `#4cc9f0` | Word ADVISORY |
| Engaged / normal | Green `#3ddc84` | Text (e.g. autopilot mode) |
| Stale data | Grey, dimmed | Amber hatch + STALE badge with age |

- Dark theme, as is usual for cockpit and control-room displays.
- Monospaced, tabular numbers, so values don't jump sideways as they change.
- Flashing respects the system's reduced-motion setting.

## Figma spec (to recreate the design)

- **Frame:** Desktop 1366 × 900, 12 px outer padding, 12 px gaps.
- **Grid:** 3 columns (1.15fr / 1.25fr / 1fr). Row 1: Flight, Alerts, Systems. Row 2: Commands, then Event log spanning 2 columns. Test harness full width below.
- **Tokens:** background `#0a0e13`, panel `#121923`, raised `#18212d`, border `#263244`, text `#dbe3ee`, muted `#8796ab`, plus the 4 status colours above. Radius 8 px for panels, 6 px for controls.
- **Type:** system sans for labels (section titles 12 px, uppercase, +0.1em tracking); monospace for values (readouts 22 px bold, alert messages 16 px bold).
- **Components:** Annunciator (label + value, 4 states), Master button (off / on), Readout, Gauge (with limit marks; ok / caution / warning), Alert row (3 levels × active / acknowledged / cleared), Command button (normal / critical / disabled), Confirm box, Log row.

## Limitations

- The aircraft is a simple scripted simulation, not a flight model. All limits are illustrative.
- The link is simulated in the browser. A real system would use a network connection, such as a WebSocket, and would need clock synchronization between aircraft and ground.
- No map, no route editing, single aircraft only.
- Not reviewed against any certification standard or human-factors study.
