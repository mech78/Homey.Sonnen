# Sonnen

Adds support for sonnenBatterie - Time of Use (ToU), Prognosis Charging and much more

## Devices

All devices pair with the same battery and can be combined freely; the battery
device does the polling, the meter devices follow along:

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
