/**
 * Battery charging state and power derivation from the master battery
 * device's poll data.
 *
 * The state comes exclusively from the API truth flags `BatteryCharging` /
 * `BatteryDischarging` (booleans). The API's raw `Pac_total_W` power reading
 * is kept as-is — if the API reports a wattage, the app trusts it.
 */

import { SonnenStatusJson } from '../domain/SonnenStatus';

export type ChargingState = 'charging' | 'discharging' | 'idle';

export interface BatteryPower {
  /** AC power charging the battery in watts (>= 0, 0 = idle). */
  toBatteryW: number;
  /** AC power discharging the battery in watts (>= 0, 0 = idle). */
  fromBatteryW: number;
  /**
   * Inverter AC power for `measure_power` in watts, inverted to match the
   * Homey Energy convention (positive = charging, negative = discharging).
   */
  measurePowerW: number;
}

export class BatteryChargingStateClassifier {

  public static classify(statusJson: SonnenStatusJson): ChargingState {
    if (statusJson.BatteryCharging === true) {
      return 'charging';
    }
    if (statusJson.BatteryDischarging === true) {
      return 'discharging';
    }
    return 'idle';
  }

  /**
   * Battery power values from the raw API reading, with the direction
   * assignment derived from the state flags:
   * - charging -> `to_battery_capability` gets |Pac|, discharge side 0
   * - discharging -> `from_battery_capability` gets Pac, charge side 0
   * - idle -> both direction capabilities 0 (nothing flows), while
   *   `measure_power` keeps the raw inverted reading
   */
  public static batteryPower(statusJson: SonnenStatusJson): BatteryPower {
    const state = this.classify(statusJson);
    const pacTotalW = this.number(statusJson.Pac_total_W);
    const measurePowerW = -1 * pacTotalW; // Homey Energy convention: positive = charging
    return {
      toBatteryW: state === 'charging' ? Math.abs(pacTotalW) : 0,
      fromBatteryW: state === 'discharging' ? Math.abs(pacTotalW) : 0,
      measurePowerW,
    };
  }

  private static number(value: unknown): number {
    const parsed = typeof value === 'string' ? parseFloat(value) : value;
    return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
  }

}
