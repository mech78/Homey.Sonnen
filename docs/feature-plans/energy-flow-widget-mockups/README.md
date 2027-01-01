# Energy-flow widget mockups (v5 / v6)

Interactive HTML mockups that served as the validated design reference for the
"Sonnen Energiefluss" widget — see the feature plan in
[`docs/feature-plans/energy-flow-widget.md`](../energy-flow-widget.md).

These files are **documentation only** and are deliberately kept outside
`Source/com.sonnen.battery/` so they never end up in the deployable app.

| file | animation style (widget setting) |
|---|---|
| `v6-absolute-speed.html` | **Speed by power** — dot speed scales with `power / inverter max` (absolute, reference power slider incl. 4,6/8/10 kW presets) |
| `v5-dot-size.html` | **Dot size by share** — all dots move equally fast, dot radius scales with the flow's share of the strongest active flow |

Both share the same validated layout and rendering details:

- central bus cross, 4 nodes with the app's own icons in opaque-filled circles
  (value + label inside), 180°-rotation-symmetric
- exactly 3 lanes per device (6 edges), straight middle lanes, even 12 px spacing
- grey idle skeleton of all lanes, always visible
- cascading flow scenarios (buttons), configurable flow threshold (W)
- phase-aligned dot streams (no holes, no popping), fade-in/out at lane ends,
  dots emerge from / are swallowed by the node circles
- locale switcher (de/en/nl/da/sv) with text-fit warnings, dark/light toggle

## Viewing

The HTML files reference the icon SVGs relatively, so serve the folder instead of
opening the file directly:

```bash
cd docs/feature-plans/energy-flow-widget-mockups
python3 -m http.server 8777
# open http://127.0.0.1:8777/v6-absolute-speed.html
```

Earlier design iterations (layout baseline, per-flow lane experiments v2–v4) were
used during design but are not kept here; `v5`/`v6` are the approved reference
implementations to port into `widgets/sonnen-energiefluss/public/index.html`.
