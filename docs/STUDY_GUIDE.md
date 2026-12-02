# Study guide: know this project before you show it

Read this before Dec 2, with the code open beside it. Goal: explain any file, and walk through what happens when something fails, without looking.

## The 30-second pitch

> I built a concept ground-station display for a remote pilot supervising an automated aircraft. A simulated aircraft streams telemetry over a simulated data link with delay, jitter and dropouts. The display's core rule is that it never looks more certain than the data is: every value shows its age, old data is visibly marked stale, and alerts aren't raised or cleared from stale data. It has a prioritized alerting engine, two-step commands that only show success when the aircraft replies, and a test harness that injects faults. It's covered by 36 unit and integration tests on a fake clock and 8 browser tests, traced to 14 requirements.

## Files, in plain words

| File | What it does | One thing to remember |
| --- | --- | --- |
| `src/sim/types.ts` | Shapes of the data: a telemetry frame, faults, commands, link messages | Each frame has a `seq` number and a `sampledAt` time |
| `src/sim/aircraft.ts` | A scripted flight: taxi to landing, then repeat. Smooth numbers, fault switches | Not a flight model; limits are illustrative |
| `src/sim/rng.ts` | Seeded random numbers | Same seed = same flight = repeatable tests |
| `src/link/link.ts` | Fake radio link: delay, jitter, random loss, outage | Messages already in flight are lost if the link drops |
| `src/alerts/rules.ts` | Each alert: level, message, raise and clear conditions, debounce, inhibited phases | Raise and clear thresholds differ (hysteresis) |
| `src/alerts/engine.ts` | Runs the rules; state machine per alert; ordering; acknowledgement | inactive → pending → active → cleared → (ack) → inactive |
| `src/commands/commands.ts` | Command flow as a pure reducer | idle → armed → sent → acknowledged / rejected / timeout |
| `src/station/groundStation.ts` | Glues it together; measures latency and freshness; logs; publishes snapshots | It judges the link only from data it receives |
| `src/ui/useGroundStation.ts` | Creates the station and runs it at 10 Hz | `useSyncExternalStore` connects plain TS to React |
| `src/ui/components/*` | The panels: status bar, flight, alerts, systems, commands, log, test harness | Each is a small component that renders the snapshot |
| `tests/unit/*` | Logic tests on a fake clock | Fast, exact timing, no waiting |
| `tests/e2e/display.e2e.mjs` | Clicks through the real app in Chromium | Tests what a user actually sees |

## Walk through one failure: the link drops

1. The tester ticks **Data link loss**. The link's `down` flag turns on; frames in flight are dropped.
2. The aircraft keeps flying and sending, but nothing arrives.
3. Every 100 ms the ground station computes data age = now − last frame's `sampledAt`.
4. **After 1 s:** the snapshot's `stale` is true. Flight and systems panels dim, get an amber hatch, and show "STALE · 1.4 s old". Frame-based alert rules stop evaluating.
5. **After 2 s:** the LINK LOST rule fires (it is allowed to run on stale data). It's a warning: red row, MASTER WARNING flashes, the screen reader announces it, and the event log records it.
6. The ground station now judges `linkUp = false`, so command buttons are disabled with "No data link: commands unavailable".
7. The tester unticks the fault. Fresh frames arrive, data age drops, panels return to normal.
8. LINK LOST clears but stays listed as **CLEARED** until the pilot acknowledges it, because a pilot looking away must still learn it happened.

## Likely questions, answered in your words

**"Why measure age from the sample time, not arrival?"**
> A frame that took 1.2 seconds to arrive is already 1.2 seconds old. If I timed from arrival, slow data would look fresh. In a real system you'd need the aircraft and ground clocks synchronized; here they share one.

**"Why not raise alerts from the last known values when data is stale?"**
> Because I don't know if they're still true. If the last oil reading was high but it's 3 seconds old, it might have recovered. So I freeze those alerts and let LINK LOST explain why the data can't be trusted.

**"What's hysteresis and why use it?"**
> Different thresholds to raise and clear. Off-track raises above 0.5 nm but only clears below 0.3. Otherwise a value hovering at 0.5 would make the alert flicker, and flickering alerts get ignored.

**"Why debounce?"**
> One noisy sample shouldn't raise an alert. Most rules need the condition to hold for 1 second first. Link loss and autopilot disconnect are immediate, because waiting would be worse.

**"Why two-step commands?"**
> Sending a command to an aircraft should never be one mis-click. Arm, then confirm within 5 seconds, or it cancels itself. And I never show success until the aircraft replies. If no reply arrives within 3 seconds, it shows a timeout instead of hanging.

**"How do you handle out-of-order data?"**
> Every frame has a sequence number. If frame 41 arrives after 42, it's thrown away and counted. Gaps are counted as lost frames, shown in the status bar.

**"How did you test it?"**
> Two levels. The logic is plain TypeScript, so I run the whole system on a fake clock: 36 tests that check exact timings, like LINK LOST at 2 seconds, not 1.9. Then 8 Playwright tests click through the real app in a browser. Each of the 14 requirements maps to the tests that prove it.

**"Why keep the logic out of React?"**
> So it can be tested without a browser and without real time passing. React only renders snapshots. Swapping the simulated link for a real WebSocket would only change the link layer.

**"What would you do next?"**
> Replace the simulated link with a WebSocket server, add a moving map with the planned route, test the layout with actual pilots, and add alert sound with a mute policy.

**"What's simplified or wrong about it?"**
> The flight is scripted, not a flight model. Limits are made up. One aircraft only. And it hasn't been through any human-factors testing or certification process, which is exactly the part I'd want to learn at Reliable.

## Practice

- [ ] Run it (`npm run dev`) and inject each fault once. Say out loud what you see and why.
- [ ] Read `engine.ts` and draw its state machine from memory.
- [ ] Read `commands.ts` and draw the command flow from memory.
- [ ] Break something on purpose (change `STALE_AFTER_MS` to 3000) and watch which tests fail.
- [ ] Write the "How I built this" section of the README in your own words.
