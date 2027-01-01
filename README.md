# Homey.Sonnen

Homey app for the sonnenBatterie: Time of Use (ToU) support, prognosis
charging, backup-buffer automation and per-device energy monitoring —
much more than a simple battery meter.

## Devices

All devices pair with the same battery and can be combined freely; the
battery device does the polling, the meter devices follow along:

- **sonnenBatterie** — the battery: state of charge, charging power and state,
  capacity, energy counters, operating mode, backup buffer, Time-of-Use
  scheduling and prognosis charging.
- **sonnenBatterie EMS** — energy control: steer charging and discharging via a
  target power (slider, flows, EMS apps) and mirror the battery's monitoring
  data (requires Homey >= 13.6.0).
- **sonnenBatterie Grid** — grid feed-in and consumption: current, daily, peak
  and cumulative values.
- **sonnenBatterie Household** — household consumption: current, daily, peak and
  cumulative values, plus selfsupply.
- **sonnenBatterie Solar Panel** — solar production: current, daily, peak and
  cumulative values, plus self-consumption.

## Dashboard Widgets

- **Sonnen Batterie** — compact key stats: production, consumption, battery
  power/SoC and grid values at a glance.
- **Sonnen Energiefluss** — animated energy flow between solar panel, household,
  battery and grid on a central bus. Concurrent flows are rendered individually
  with their real directions (e.g. solar→battery while battery→household), with
  moving dots whose speed or size reflects the actual power. Adjustable
  animation style, flow threshold and speed factor (requires Homey >= 12.3.0).

## Links

- [Homey App Store page](https://homey.app/a/com.sonnen.battery)
- [Homey Community topic](https://community.homey.app/t/96052) — support,
  questions and detailed usage notes
- [Issue tracker](https://github.com/HarpunDK/Homey.Sonnen/issues)

## Repository layout

- `Source/com.sonnen.battery/` — the Homey app itself (SDK v3, TypeScript)
- `Source/com.sonnen.battery/README.txt` — the App Store readme
  (plus `README.de.txt`, `README.nl.txt`, `README.da.txt`, `README.sv.txt`)
- `docs/` — feature plans and development notes
- `Images/` — design assets used for the store images and icons

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and our
[Code of Conduct](CODE_OF_CONDUCT.md). Third-party asset licensing is
documented in [NOTICE.md](NOTICE.md).
