# Feature plan: "Sonnen Energiefluss" — animated energy-flow widget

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

**Layout — central bus cross, 180°-rotation-symmetric** (mockup `index.html`, viewBox 420×352):

| node | position | icon (existing app SVG, CSS mask) | ring/label color |
|---|---|---|---|
| Solar | top (210,52) | `solar-battery-4-svgrepo-com.svg` | bright yellow `#e5c100` (dark: `#f6d34a`) — deliberately yellower than the other app's orange |
| Household | left (52,170) | `electricity-home-svgrepo-com.svg` | blue |
| Battery | right (368,170) | `battery.svg` | green |
| Grid | bottom (210,288) | `electric-tower-power-line-svgrepo-com.svg` | grey-blue |

- Node circles r=40, **opaque fill** (widget background) painted **above** the dot layer; icon,
  bold value and small label sit **inside** the circle (value y+11, label y+26).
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
- Node texts: value (W/kW, locale-formatted) + short label; battery shows only **SoC %**
  (direction of dots conveys charging/discharging — user decision, no "Lädt/Entlädt" text).
- Autarky line at bottom center: e.g. "100 % Eigenstrom" (from existing `autarky` capability).
- Adaptive font shrink (auto-fit to usable chord width) guards long localized strings;
  overflow indicator during development (`⚠ Text-Fit` warning in mockup).

## 3. Data & flow model

**Source data — device capabilities only, no direct battery API polling in the widget API**
(same convention as the existing stats widget: first device of each driver):

| value | capability |
|---|---|
| production | `production_current_capability` |
| consumption | `consumption_current_capability` |
| grid import / export | `grid_consumption_current_capability` / `grid_feed_in_current_capability` |
| battery discharge / charge | `from_battery_capability` / `to_battery_capability` |
| SoC | `measure_battery` |
| autarky | existing autarky capability (`Autarkie`) |

**Cascading allocation model** (user-approved) — new pure domain module
`lib/EnergyFlow.ts` (+ `tests/EnergyFlow.test.ts`):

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
circle fills, `setInterval`-free rAF loop, dot pool per lane ≥ stream slots.

- **Style "speed" (v6, absolute)**: `v = 10 + 95·min(1, power/reference)` px/s;
  reference = inverter max (battery/grid edges) / PV peak (solar edges).
- **Style "size" (v5)**: equal speed 42 px/s; dot radius `1.6 + 3.4·√share` (share vs strongest
  active flow, area ≈ share).
- Global **speed multiplier** setting (0.3–2.5×, default 1).
- Refresh: `setInterval` every 30 s via `Homey.api` (30 s also used by stats widget).

## 5. Deliverables

| file | content |
|---|---|
| `widgets/sonnen-energiefluss/widget.compose.json` | name ("Sonnen Energiefluss"/"Sonnen Energy Flow"/…), height **"84%"** (aspect-ratio: mockup canvas 420×352 — proportions hold on phone/tablet/orientation changes; icons must be embedded inside the SVG as inline `<mask>`/`<symbol>`+`<use>`, not as a pixel-positioned HTML overlay), settings all dropdowns (style, threshold 5/10/20/35/50 W default 10, speed multiplier 0.5×/1×/1.5×/2×), api `GET /energiefluss-widget-data` |
| `widgets/sonnen-energiefluss/api.ts` | returns raw currents, SoC, autarky, inverter max, PV peak (from device states/cached limits) |
| `widgets/sonnen-energiefluss/public/index.html` | SVG renderer, ports mockup v5/v6 logic verbatim (geometry table §2, stream engine §4, auto-fit, i18n) |
| `widgets/sonnen-energiefluss/public/*.svg` | the 4 node icons copied from existing widget assets |
| `widgets/sonnen-energiefluss/preview-{light,dark}.png` | mockup screenshots |
| `lib/EnergyFlow.ts` + `tests/EnergyFlow.test.ts` | allocation + speed mapping, jest cases: day surplus (3 flows), evening discharge, night import, TOU grid charge, discharge split (3 flows), full export, threshold edges, fallback limits, clamps |
| `locales/{en,nl,de,da,sv}.json` | new keys: node labels, autarky line, widget name/description, settings labels — identical key sets in all 5 files |
| `widgets/sonnen-batterie/public/index.html` | **bugfix**: replace one-shot `setTimeout` with `setInterval` (30 s) so the stats widget refreshes continuously |

### Decisions locked in for the build phase

- **Branch**: `feature/v3.1.0-energy-flow-widget`, forked from `main` @ 9bb205f (v3.0.0 merged)
- **Devices**: first-device-per-driver convention (like the stats widget); limits read from the
  master battery device's cached site limits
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
| autarky | Eigenstrom | Self-supply | Eigen stroom | Selvforsyning | Egenförsörjning |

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
2. `lib/EnergyFlow.ts` + tests (allocation, speed/size mapping, fallback)
3. Widget API (`api.ts`) reading device states + cached limits
4. Widget frontend: port mockup v5/v6 renderer as pure SVG (icons inline), wire settings
   (`Homey.getSettings()`) + 30 s interval + i18n via `Homey.__`/`data-i18n`
5. Compose file, previews, locales; regenerate `app.json`
6. Stats widget refresh bugfix
7. Lint / test / `homey app validate --level publish` / on-device check via `homey app run`
8. On-device visual pass (all 5 locales, dark/light, real scenarios) → screenshots for README
9. Version bump to 3.1.0 + changelog entry (5 languages) → PR to `main`
