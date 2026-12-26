# Feature plan: standalone sonnenBatterie EMS control device (full mirror surface)

Status: **POC verified on-device** · Branch: `feature/v3.0.0-ems-standalone-poc` ·
Experiments 2026-11-09/10, verification 2026-12-25

## 1. What the EMS device is

A second, minimal device class (`sonnenbatterie_ems`, driver id `sonnenEmsControl`,
class `battery`) that carries the **complete home-battery surface** — Homey Energy
target power control plus a full mirror of the battery's monitoring capabilities —
while `energy.excludedByDefault` (Homey v13.6.0+) keeps it out of the Energy tab at
pairing time. The paired master battery device stays byte-identical to the 2.x
experience and remains the only Energy-registered battery; the EMS device is a pure
bus follower that never polls the battery for monitoring.

| capability | source |
|---|---|
| `target_power` | written by flows / EMS apps / manual slider; range re-set to the real site limits |
| `target_power_mode` | `homey` / `manual` / `self_consumption` / `module_extension` / `time_of_use` / `optimization` — mirrors all sonnen operating modes |
| `measure_battery` | SoC mirror via `sonnenBatterieUpdate` fan-out |
| `measure_power` | mirror, master conventions (positive = charging) |
| `battery_charging_state` | mirror (`charging` / `discharging` / `idle`) |
| `meter_power.charged` / `.discharged` | mirror of the master's cumulative kWh meters |

**Manifest energy block:** `homeBattery: true`, `batteries: ["INTERNAL"]`,
`meterPowerImportedCapability` / `meterPowerExportedCapability` (master parity) plus
`excludedByDefault: true`.

**Device card UI:** the SoC battery tile (`measure_battery`) and both energy-meter
tiles are hidden via `uiComponent: null` in `capabilitiesOptions`, leaving the
control surface (target power slider, mode dropdown) plus power and charging state.
The two energy meters additionally carry distinct capability-options titles
("Charged/Discharged Energy" in all 5 languages) because tile hiding is not honored
on every Homey (see section 5) — they stay distinguishable in the Energy tab,
Insights and flows either way.

**Bus usage:** the master device is the only poller. The EMS device subscribes to
`sonnenControlUpdate` (raw operating mode), `sonnenLimitsUpdate` (resolved power
limits, TTL-cached site limits + `IC_InverterMaxPower_w` fallback) and
`sonnenBatterieUpdate` (the shared fan-out the derived meter devices use). After its
own control writes the EMS device emits `sonnenControlApplied`, which nudges the
master into an immediate `loadLatestState()` — mode display and follower mirrors
follow within seconds instead of waiting for the next poll cycle
(`BatteryPullInterval`, default 30 s).

## 2. How this option became possible (experiment history)

### The 2026-11-09/10 Energy enrollment experiments (branch `feature/v3.0.0-separate-ems-poc`)

Staged on-device deploys (one commit per stage) established empirically:

1. **Energy tab membership is evaluated once, at device pairing time**, based on the
   classification surface the device is paired with (`homeBattery: true` + meter
   configuration on a `battery`-class device ⇒ home battery role).
2. **Runtime capability additions never re-trigger the evaluation** — a migrated
   device can carry the complete surface invisibly.
3. **Membership cannot be revoked**: the undocumented per-device keys
   `energy_exclude` / `energy_cumulative_include` are system-managed; app-side
   `setSettings()` writes persist other keys but never these. The user UI toggle
   changes only aggregate sums, never tab membership.
4. Therefore any tracked capability (`measure_power`, `meter_power.*`, `homeBattery`)
   was, at the time, an **unconditional product commitment**: every fresh pairing
   enrolled a second battery tile that neither the app nor the user could remove.

Stage record: 1 `measure_battery` → 2 +`measure_power` → 3a/b programmatic
`energy_exclude` (does not strike) → 4 `energy.cumulative` (drops out of sums) →
5/5b full master parity (fresh pairing **enrolled** as a second battery tile,
"EMS-Steuerung", irrevocable).

**Consequence then:** ship *solution A* — control + SoC mirror only, no tracked
Energy surface (`feature/v3.0.0-separate-ems-poc`).

### What changed: v2.10.0 (Dec 2026)

The v2.10.0 release added the manifest-level `energy.excludedByDefault` flag
(Homey v13.6.0+) for the household derived device — a **pairing-time default
exclusion that works**, on exactly the mechanism the November experiments had
searched for in vain. That unblocked the "standalone EMS" variant the November plan
had explicitly reserved for later: *full tracked surface, but excluded by default*.

## 3. Verified on-device (2026-12-25, firmware v13.6.0)

| Aspect | Result |
|---|---|
| Pairing | Completes via the shared discovery flow (IP prefilled, app-global token). Note: the *first* pairing attempt after a fresh `homey app install` stalled after device selection — the new driver needed an app reload (`homey app run`) to register. Not related to the energy surface; known driver-registration quirk. |
| Energy tab | EMS device **absent** — `excludedByDefault` on a `battery`-class driver with the full home-battery surface works. Master stays the single registered battery. |
| Mirrors | SoC, power, charging state and both kWh meters update in sync with the master. |
| Control | Slider + mode selector work; honest write-back (implied `homey` mode switch on slider drag, setpoint reset on leaving `homey`). |
| Master sync | With `sonnenControlApplied` the master's mode display follows in ~1–3 s instead of up to 30 s; the immediate refresh also re-fans-out, so the follower mirrors update at the same time. |
| Validation | `homey app validate --level publish` accepts the battery-class driver with the full surface + `excludedByDefault`. |

## 3b. Energy membership on firmware v13.6.0 — the decisive update (2026-12-25 experiments)

The November findings were re-tested on Homey firmware v13.6.0, with a decisive
correction in one direction and a rehabilitation in the other:

| Writer | FW pre-13.6.0 (Nov 10) | FW 13.6.0 (Dec 25) |
|---|---|---|
| App SDK `setSettings({ energy_exclude })` | ineffective on tiles | **still ineffective** — see below |
| Manual toggle (device settings dialog) | sums only | **works, both directions** |
| Manifest `excludedByDefault` | — | pairing-time default, works |

Evidence from the Dec 25 experiment (debug API hook in the app):

- `device.getSettings().energy_exclude` reads `undefined` on both the master and
  the EMS device, although the platform-side devices manager reports the value
  (e.g. `true`/`false`) — **system-managed keys are invisible to the app's
  settings view**.
- `device.setSettings({ energy_exclude })` from the app does **not** change the
  effective value: after the write, the platform-side value still reflected the
  user's manual toggle, not the app's write. The write lands in a shadow layer
  (or is dropped) and never reaches the energy classification.
- The manual toggle in the device's advanced settings dialog works in **both
  directions** (removing the master battery from the Energy tab, adding the EMS
  device to it) — membership is no longer immutable for the *user*, but it
  remains **inaccessible to the app**.

Consequences:

- The registration swap ("EMS device as the Energy battery, master as
  poller-only") is available to the **user** via two toggles in the device
  settings dialog — no re-pairing required on v13.6.0.
- It is **not** programmatically reachable from the app. Any product shape that
  requires app-driven membership changes (e.g. auto-swap on operating mode
  change) is therefore off the table; the sanctioned levers are the
  pairing-time manifest default and the user's manual override.
- `excludedByDefault` keeps its role as the **declarative pairing-time default**:
  correct state from the first second, zero interaction, and the only lever the
  app has at all.
- Known trade-offs of the manual swap: the EMS device's Insights history starts
  fresh, and deleting the EMS device un-registers the battery until the master
  is toggled back in.
- Diagnostic note for future tests: a temporary app-API debug hook must (a)
  declare its route in the manifest `api` section (routes are manifest-declared,
  not convention-derived from method names) and (b) read request arguments from
  `body`, not from the destructured handler argument.

## 4. Platform learnings worth keeping

- `excludedByDefault` works on `battery`-class drivers with `homeBattery` + meter
  configuration (previously only proven on a `cumulative` meter device).
- Publish validation requires `energy.batteries: ["INTERNAL"]` as soon as
  `measure_battery` is used on a `battery`-class driver; the "zero energy object"
  state does not exist for SoC-bearing battery devices.
- `setEnergy()` pins a device's energy config forever: manifest energy changes stop
  applying after the first runtime override.
- Energy-tab classification on `battery`-class devices triggers on `homeBattery: true`
  + meter configuration; `measure_battery` alone is untracked. *(Updated
  2026-12-25: on v13.6.0 the user can additionally change membership at runtime
  via the device settings toggle; app-side writes remain ineffective — see
  section 3b.)*
- Homey Energy has **no autonomous battery optimizer**: `target_power` writers are
  flows (an automatic "Set target power" action card is generated per device),
  EMS apps, or the app's own capability logic. Dynamic prices feed
  flow triggers; they do not drive the battery directly.
- EMS integration reality check (2026-11-10 research): control compatibility in
  this ecosystem gates on capabilities (`target_power` + state of charge), not on
  device class — a control companion device is a viable integration shape.
- Known display boundary: when the battery leaves Manual externally (e.g. via the
  sonnen app), the bus sync corrects `target_power_mode`, but the stored
  `target_power` keeps its last value until the next Homey-control entry resets
  it; the stale value is never re-applied (the mode-only entry starts from idle).
- A freshly added driver requires an app reload before its pairing flow works
  reliably (observed 2026-12-25).

## 5. Open items

- Energy sums: confirm the grid/household/battery totals are unchanged with the EMS
  device paired (expected clean, but the stage-4 cumulative sums behavior from the
  November experiments deserves a re-check).
- Firmware < v13.6.0: the toggle-based runtime membership changes and the
  programmatic path are unverified there; the pairing-time
  `excludedByDefault` remains the only declarative lever (and is ignored below
  v13.6.0).
- Optional product shape: an explicit "register the EMS device as the Energy
  battery" action (per section 3b's design rule) if the swapped registration is
  offered to users.
- Homey Pro (2019), verified 2026-12-26: `uiComponent: null` in
  `capabilitiesOptions` is ignored — the device card keeps all 7 capability
  tiles, so the two energy meters remain visible but distinguishable via their
  capability-options titles. Tile hiding is only honored on newer hardware
  (verified on a Pro 2023). Still untested there: whether the `target_power`
  slider re-ranging via partial `setCapabilityOptions` writes reaches the
  built-in slider (where the v3.0.0-poc branch needed a dedicated fix for its
  capability twins).
- Graduation decision: promote the EMS device from POC to release (the 3.0.0
  changelog entry already exists in all 5 languages; remaining work is a final
  driver-name and changelog wording review; `sonnenEmsControl` id is final).

## 6. Relation to the sibling PoC branches

- `feature/v3.0.0-master-ems-toggle` — opt-in capability twins on the master device
  (setting-gated, two-value `homey`/`device` controller model). The "no second
  device" alternative; safest UX, most invasive Homey-side mechanism.
- `feature/v3.0.0-poc` — the historical proving ground (Nov 7–9) whose domain
  classes were ported into both successors.
- The two approaches are not mutually exclusive: ③ for users who do not want a
  second device, ④ for the clean separation of control and Energy accounting.
