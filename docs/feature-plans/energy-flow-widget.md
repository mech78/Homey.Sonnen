# Feature plan: "Sonnen Energy Flow" — animated energy-flow widget

Status: **Spec agreed, mockup validated** · Mockups: `docs/feature-plans/energy-flow-widget-mockups/`
(`v6-absolute-speed.html` and `v5-dot-size.html` are the approved reference implementations) · 2027-01-01

## 1. Goal

A second Homey dashboard widget for the sonnen app that shows the **live energy flow** between
PV, household, battery and grid — comparable to the my.sonnen.de portal live view and the
"Energiefluss" widget of the other sonnen Homey app, but able to render **multiple concurrent
flows in physically correct directions** (the other app can only invert dots on four independent
spokes and cannot show e.g. battery→household while solar→battery).

Ship **one widget with a style setting** (user picks animation style per placed widget).
Additionally fix the refresh bug of the existing "Sonnen Batterie" stats widget.

## 2. Visual design (validated in mockups)

**Layout — central bus cross, 180°-rotation-symmetric** (final geometry, validated in the v7
readability study, viewBox 420×340):

| node | position | icon (existing app SVG, CSS mask) | ring/label color |
|---|---|---|---|
| Solar | top (210,60) | `solar-battery-4-svgrepo-com.svg` | bright yellow `#e5c100` (dark: `#f6d34a`) — deliberately yellower than the other app's orange |
| Household | left (60,170) | `electricity-home-svgrepo-com.svg` | blue |
| Battery | right (360,170) | `battery.svg` | green |
| Grid | bottom (210,280) | `electric-tower-power-line-svgrepo-com.svg` | grey-blue |

- Node circles r=**57** (v7 readability study, final K preset), **opaque fill** (widget
  background) painted **above** the dot layer; icon, bold value and small label sit **inside**
  the circle: icon center at **node −31** (overlay top = node −41), value baseline **−2**
  (16 px bold), label **+16** (15 px regular); canvas margins 1.75 units; viewBox 420×340,
  widget height "81%". The battery node's label reads "**n % Battery**" (localized), the
  household node's live autarky share renders as a caption **below the household ring**
  (left-aligned to the card edge, x=8, y=244) with a ~5.75-unit gap.
- **Exactly 3 lanes per device**, even 12 px spacing — modeled as **6 edges**:
  - middle lanes are **straight through-lines**: solar↔grid (vertical x=210),
    battery↔household (horizontal y=170)
  - solar→battery (x=222 / battery y=158) and battery↔grid (battery y=182 / grid x=222) on the
    **right outer lanes**; mirrored on the left by solar→household (x=198 / house y=158) and
    grid→household (grid x=198 / house y=182)
  - battery↔grid is **one bidirectional lane** (the allocation model guarantees both directions
    never run simultaneously)
- **Grey idle skeleton** of all 6 lanes always visible (my.sonnen "disabled lanes" style).
- Connectors are **clipped to an inner radius (24 px)** so they run under the circles; combined
  with the opaque circle fill this makes dots genuinely **emerge from / be swallowed by** the
  node circles (never floating over the ring). Verified in mockups.
- Node texts: value (W/kW, locale-formatted) + short label; battery label reads
  "**n % Battery**" (localized SoC + label).
- Own-energy caption under the household ring: "**- % / X % <term>**" — the **live** share of
  the current household consumption supplied by solar and battery, computed from the flow
  allocation (`EnergyFlow.selfSupplyShare`); renders "- %" when there is no measurable
  consumption.
  The daily **Autarkie** deliberately stays out of the widget (a cumulate does not belong in
  a live view) and remains on the household device (`autarky_capability`) and Insights.
- Adaptive font shrink (auto-fit to usable chord width) guards long localized strings;
  overflow indicator during development (`⚠ Text-Fit` warning in mockup).

## 3. Data & flow model

## Source data — the master battery device only

The derived meter devices are NOT required to be paired. The master device is
the only poller and fans its data out anyway:

| value | source |
|---|---|
| production / consumption / grid import / grid export | app-level snapshot of the master's `sonnenBatterieUpdate` fan-out (`domain/BatteryFlowSnapshot.ts`, cached in `app.ts`; the fan-out fires on every poll **including the immediate read on device startup**) |
| battery discharge / charge | master device state (`from_battery_capability` / `to_battery_capability`) |
| SoC | master device state (`measure_battery`) |

No direct battery API polling in the widget APIs — they only read the bus
caches and the master device state.

**Cascading allocation model** (user-approved) — new pure domain module
`domain/EnergyFlow.ts` (+ `tests/EnergyFlow.test.ts`):

- household is fed by **solar → battery → grid** (in that priority)
- battery is charged by **solar first, then grid**
- surplus after household + battery goes **to grid**
- output: per-edge flows, at most 3 concurrent (e.g. solar→house + solar→bat + solar→grid, or
  solar→house + grid→bat, or solar→house + battery→house + battery→grid)
- flows below **threshold** (widget setting, default **10 W**, adjustable — battery has ~30 W
  self-consumption; user will visually tune, may raise to ~35 W) are dropped; UI fades in/out

**Animation limits (for absolute speed style):**

- inverter max power from `GET /api/v2/site/limits` (`IC_InverterMaxPower_w`) — prefer the
  master battery device's **already cached site limits** (EMS/`sonnenLimitsUpdate` pattern) so
  the widget API does no network I/O of its own
- **No configured PV peak exists in the API** (verified live 2027-01-01: `/api/v2/configurations`
  exposes no PV-related key, `/api/v2/inverter` only returns live measurements) — **all edges
  (solar, battery, grid) scale against the inverter max**, one single reference
- **hardcoded fallback 4600 W** when limits are unavailable (user-approved) — widget still works

## 4. Animation (widget setting "style")

Shared stream engine (port from mockup v5/v6): global dot spacing + shared phase origin, all
lanes start phase-aligned at the circle boundary, fade-in/out ramps (12 px) hidden under the
circle fills, rAF loop, dot pool per lane ≥ stream slots.

- **Style "speed" (v6, absolute)**: `v = 10 + 95·min(1, power/reference)` px/s;
  reference = the single inverter max (see §3).
- **Style "size" (v5)**: equal speed 42 px/s; dot radius `1.6 + 3.4·√share` (share vs strongest
  active flow, area ≈ share).
- Global **speed multiplier** setting: dropdown **0.5× / 1× / 1.5× / 2×**, default 1×.
- Refresh: `setInterval` every 30 s via `Homey.api` (30 s also used by stats widget).

## 5. Deliverables

| file | content |
|---|---|
| `widgets/sonnen-energy-flow/widget.compose.json` | name ("Sonnen Energiefluss"/"Sonnen Energy Flow"/…), height **"81%"** (aspect-ratio: final canvas 420×340 — proportions hold on phone/tablet/orientation changes), settings all dropdowns (style, threshold 5/10/20/35/50 W default 10, speed multiplier 0.5×/1×/1.5×/2×), api `GET /energy-flow-widget-data` |
| `widgets/sonnen-energy-flow/api.ts` | returns node values (incl. nullable grid export), allocated per-edge flows, inverter-max reference (from the app-level `sonnenLimitsUpdate` bus cache, fallback 4600 W) |
| `widgets/sonnen-energy-flow/public/index.html` | SVG renderer, ports mockup v5/v6 logic (geometry table §2, stream engine §4, chord-based auto-fit, i18n); node icons as %-positioned CSS-mask overlays over the SVG |
| `widgets/sonnen-energy-flow/public/*.svg` | the 4 node icons copied from existing widget assets |
| `widgets/sonnen-energy-flow/preview-{light,dark}.png` | dedicated App Store previews per §1.10 (1024×1024 transparent, simplified shapes, no text) — generator: `docs/feature-plans/energy-flow-widget-mockups/generate-widget-previews.py` |
| `domain/EnergyFlow.ts` + `tests/EnergyFlow.test.ts` | allocation + speed mapping, jest cases: day surplus (3 flows), evening discharge, night import, TOU grid charge, discharge split (3 flows), full export, threshold edges, export capping, conflict resolution, fallback limits, clamps |
| `locales/{en,nl,de,da,sv}.json` | new keys: node labels, autarky line, widget name/description, settings labels — identical key sets in all 5 files |
| `widgets/sonnen-batterie/public/index.html` | **bugfix**: replace one-shot `setTimeout` with `setInterval` (30 s) so the stats widget refreshes continuously |

### Decisions locked in for the build phase

- **Branch**: `feature/v3.1.0-energy-flow-widget`, forked from `main` @ 9bb205f (v3.0.0 merged)
- **Devices**: ~~first-device-per-driver convention~~ — **superseded during the build**: both
  widgets now read exclusively from the master battery device (device state + the app-level
  `sonnenBatterieUpdate` snapshot cache, see §3); the meter devices are no longer required
- **Limits**: read from the master battery device's cached site limits
- **Settings**: all dropdowns (style / threshold / speed multiplier)
- **Version & changelog**: bump `.homeycompose/app.json` to 3.1.0 + 5-language changelog entry as
  the last commit before merge (drafted then, not at branch start)
- **Docs**: copy this plan into `docs/feature-plans/energy-flow-widget.md`; top-level README gets
  the new widget section (screenshots provided by the user after on-device testing)
- **SDK notes**: widget settings are read via `Homey.getSettings()` in the frontend and work like
  device settings; widget requires app compatibility ≥ 12.3.0 (already exceeded — app needs
  13.6.0+); `homey app run` shows a refresh button for `public/` changes (Docker, Homey 2023+)

## 6. Localization labels (start values, verify fit in mockup)

| key | de | en | nl | da | sv |
|---|---|---|---|---|---|
| solar | Erzeugung | Production | Productie | Produktion | Produktion |
| household | Verbrauch | Consumption | Verbruik | Forbrug | Förbrukning |
| battery | Batterie | Battery | Batterij | Batteri | Batteri |
| grid | Netz | Grid | Net | Net | Nät |
| autarky | Autarkie | Self-supply | Autarkie | Selvforsyning | Egenförsörjning |

(The caption reuses the household device's autarky titles verbatim — it is the **same
quantity** as the daily `autarky_capability`, `100 × (1 − grid import / consumption)`,
computed instantaneously from the grid import instead of energy-integrated over the day.
The live view makes the time basis implicit, so no second term is invented. Battery
coverage counts as grid-independent on both sides regardless of how the battery was
charged. The en autarky title was renamed "Selfsupply" → "Self-supply" (spelling fix)
in v3.1.2.)

No charging-state words needed (SoC % only).

## 7. Acceptance criteria

1. All scenarios of the mockup render correctly with live data: day surplus (3 yellow flows),
   evening (battery→household), night (grid→household), TOU grid charge (+household),
   discharge split, full-battery export; battery↔grid lane flips direction.
2. Dots never render above a ring; they emerge from / disappear under node circles.
3. Streams are continuous (no holes) with uniform spacing — pool size ≥ stream slots.
4. Style setting switches between v6-speed and v5-size without code duplication.
5. Threshold/speed settings take effect; missing devices degrade gracefully (node shows "–",
   others keep working); missing limits fall back to 4600 W.
6. `npm run lint` → 0 errors; `npm test` green; `homey app validate --level publish` passes;
   regenerated `app.json` committed with compose changes.
7. All user-facing strings present in all 5 locales; no text overflows at base size after
   auto-fit check (long-locale worst cases verified, e.g. "100 %" + sv/en labels).

## 8. Implementation order

1. Copy this plan into `docs/feature-plans/energy-flow-widget.md` (first commit on the branch)
2. `domain/EnergyFlow.ts` + tests (allocation, speed/size mapping, fallback)
3. Widget API (`api.ts`) reading device states + cached limits
4. Widget frontend: port mockup v5/v6 renderer as pure SVG (icons inline), wire settings
   (`Homey.getSettings()`) + 30 s interval + i18n via `Homey.__`/`data-i18n`
5. Compose file, previews, locales; regenerate `app.json`
6. Stats widget refresh bugfix
7. Lint / test / `homey app validate --level publish` / on-device check via `homey app run`
8. On-device visual pass (all 5 locales, dark/light, real scenarios) → screenshots for README
9. Version bump to 3.1.0 + changelog entry (5 languages) → PR to `main`
