# Sonnen

Adds support for Sonnen Batterie - Time of Use (ToU), Prognosis Charging and much more
## The sonnenBatterie EMS control device (Homey >= 13.6.0)

Besides the battery device, the app can pair a separate **EMS control device**
("sonnenBatterie EMS"). It carries Homey's standardized energy control
capabilities on a focused card, while the battery device stays unchanged and
remains the only battery registered in the Energy tab (the EMS device is
excluded from the Energy tab by default; the membership can be changed per
device in its settings on Homey v13.6.0 or later).

- `target_power`: signed power setpoint in watts.
  - positive = charge, negative = discharge, `0` = idle.
  - Idle is a plain 0 W setpoint: the battery holds `0 W` and stops charging or
    discharging. Manual standby is deliberately never used — its enable/disable
    round-trips force an inverter/DC re-init cycle, and setpoints arriving
    inside that startup window can leave the battery wedged in its `Init`
    state (recoverable only via power cycle).
  - The slider range is synced to the device's real limits, read from the
    battery (`IC_InverterMaxPower_w`, or `site/limits` on newer systems). The
    platform clamps writes (slider, Flows, EMS apps) to this range, and the
    clamped value is written back to the capability so the stored state stays
    honest.
- `target_power_mode`: who is in control.
  - `homey`: Flows (the auto-generated "Set target power" card), EMS apps or
    manual slider writes control the battery. The battery is switched to
    operating mode "Manual", the only mode in which it holds a setpoint without
    an expiry timer. Entering `homey` via a mode-only write starts from idle:
    the battery is stopped with a 0 W setpoint and a stale stored target power
    is reset instead of being re-applied.
  - `manual`, `self_consumption`, `module_extension`, `time_of_use`,
    `optimization`: the battery follows its own logic using the respective
    operating mode; a stored target power is not pushed to the battery.
    `manual` means device-side manual control (setpoints from the sonnen app);
    it shares the battery's Manual carrier mode with `homey`, but Homey does
    not intervene.
  - The capability stays in sync when the operating mode is changed externally
    (sonnen app, battery UI, other flows). The Manual carrier is sticky: an
    established `homey` or `manual` state survives polling, while an external
    switch to Manual from any other mode resolves to `manual`.
  - Leaving `homey` control resets the stored target power to `0` so switching
    back at a later time starts from idle instead of re-applying a stale
    setpoint.
- Monitoring mirrors (`measure_battery`, `measure_power`,
  `battery_charging_state`, `meter_power.charged/discharged`) follow the
  battery device's readings over the app's internal update bus; the EMS device
  never polls the battery itself.

Setting a target power via the flow card automatically switches
`target_power_mode` to `homey` (Homey standard behavior). Note that `homey`
mode parks the battery in manual standby at 0 W until something writes a
setpoint — without a writer (EMS app, Flows, manual slider) the battery will
not act on its own.

Details and experiment history: `docs/feature-plans/ems-standalone.md`.
