import { SonnenState } from './SonnenState';
import { SonnenStatusJson } from './SonnenStatus';

export interface AggregationInput {
  /** The previous state the deltas are computed against. */
  lastState: SonnenState;
  /** Timestamp of the current poll data. */
  currentUpdate: Date;
  /** The battery's `GET /api/v2/status` payload for this cycle. */
  status: SonnenStatusJson;
  /** Cycle count of the battery's `GET /api/v2/battery` payload. */
  cycleCount: number;
  /** Whether this cycle may write a cycle count snapshot (rate-limited by the caller). */
  shouldUpdateBatteryData: boolean;
}

/**
 * Pure aggregation of one poll cycle into the next `SonnenState`:
 * daily/total energy integration, today's max/min tracking and the grid
 * sign split. Independent of Homey APIs — fully unit-testable.
 *
 * Value convention: missing/non-numeric watt readings count as 0 W
 * (matching the master device's `?? 0` convention); the status payload is
 * loosely typed because the API serves numbers as strings on some system
 * generations.
 */
export class StateAggregator {

  public static aggregate(input: AggregationInput): SonnenState {
    const { lastState, currentUpdate, status, cycleCount, shouldUpdateBatteryData } = input;

    const productionW = Number(status.Production_W ?? 0);
    const consumptionW = Number(status.Consumption_W ?? 0);
    // The grid feed-in is negative while importing, positive while exporting.
    const gridFeedInRawW = Number(status.GridFeedIn_W ?? 0);
    const gridFeedInW = gridFeedInRawW > 0 ? gridFeedInRawW : 0;
    const gridConsumptionW = gridFeedInRawW < 0 ? -gridFeedInRawW : 0;

    // Battery AC power: the raw Pac_total_W reading is kept as-is; the
    // direction assignment is derived from the state flags
    // (see domain/BatteryChargingState).
    const pacTotalW = Number(status.Pac_total_W ?? 0);
    const charging = status.BatteryCharging === true;
    const discharging = status.BatteryDischarging === true;
    const toBatteryW = charging ? Math.abs(pacTotalW) : 0;
    const fromBatteryW = discharging ? Math.abs(pacTotalW) : 0;

    const isNewDay = this.isNewDay(currentUpdate, lastState.lastUpdate);

    // Track today's max/min values (reset on the first sample of a new day)
    const todayMaxConsumption_Wh = isNewDay ? consumptionW : Math.max(lastState.todayMaxConsumption_Wh, consumptionW);
    const todayMinConsumption_Wh = isNewDay ? consumptionW : Math.min(lastState.todayMinConsumption_Wh, consumptionW);
    const todayMaxGridFeedIn_Wh = isNewDay ? gridFeedInW : Math.max(lastState.todayMaxGridFeedIn_Wh, gridFeedInW);
    const todayMaxGridConsumption_Wh = isNewDay ? gridConsumptionW : Math.max(lastState.todayMaxGridConsumption_Wh, gridConsumptionW);
    const todayMaxProduction_Wh = isNewDay ? productionW : Math.max(lastState.todayMaxProduction_Wh, productionW);

    return new SonnenState({
      lastUpdate: currentUpdate,
      lastBatteryDataUpdate: shouldUpdateBatteryData ? currentUpdate : lastState.lastBatteryDataUpdate,

      totalDailyToBattery_Wh: this.aggregateTotal(lastState.totalDailyToBattery_Wh, toBatteryW, lastState.lastUpdate, currentUpdate, true),
      totalDailyFromBattery_Wh: this.aggregateTotal(lastState.totalDailyFromBattery_Wh, fromBatteryW, lastState.lastUpdate, currentUpdate, true),
      totalDailyProduction_Wh: this.aggregateTotal(lastState.totalDailyProduction_Wh, productionW, lastState.lastUpdate, currentUpdate, true),
      totalDailyConsumption_Wh: this.aggregateTotal(lastState.totalDailyConsumption_Wh, consumptionW, lastState.lastUpdate, currentUpdate, true),
      totalDailyGridFeedIn_Wh: this.aggregateTotal(lastState.totalDailyGridFeedIn_Wh, gridFeedInW, lastState.lastUpdate, currentUpdate, true),
      totalDailyGridConsumption_Wh: this.aggregateTotal(lastState.totalDailyGridConsumption_Wh, gridConsumptionW, lastState.lastUpdate, currentUpdate, true),

      totalToBattery_Wh: this.aggregateTotal(lastState.totalToBattery_Wh, toBatteryW, lastState.lastUpdate, currentUpdate),
      totalFromBattery_Wh: this.aggregateTotal(lastState.totalFromBattery_Wh, fromBatteryW, lastState.lastUpdate, currentUpdate),
      totalProduction_Wh: this.aggregateTotal(lastState.totalProduction_Wh, productionW, lastState.lastUpdate, currentUpdate),
      totalConsumption_Wh: this.aggregateTotal(lastState.totalConsumption_Wh, consumptionW, lastState.lastUpdate, currentUpdate),
      totalGridFeedIn_Wh: this.aggregateTotal(lastState.totalGridFeedIn_Wh, gridFeedInW, lastState.lastUpdate, currentUpdate),
      totalGridConsumption_Wh: this.aggregateTotal(lastState.totalGridConsumption_Wh, gridConsumptionW, lastState.lastUpdate, currentUpdate),

      todayMaxConsumption_Wh,
      todayMinConsumption_Wh,
      todayMaxGridFeedIn_Wh,
      todayMaxGridConsumption_Wh,
      todayMaxProduction_Wh,
      total_cycleCount: cycleCount,
      cycleCount7DayQueue: lastState.cycleCount7DayQueue,
      cycleCount30DayQueue: lastState.cycleCount30DayQueue,
      installationDate: lastState.installationDate,
    });
  }

  /**
   * Whether an hourly-rate-limited data update (e.g. the battery endpoint)
   * is due again: never fetched yet, or the last fetch lies further back
   * than the update interval.
   */
  public static isUpdateDue(currentUpdate: Date, lastUpdate: Date | null, updateIntervalSeconds: number): boolean {
    return !lastUpdate ||
      (currentUpdate.getTime() - lastUpdate.getTime()) > (updateIntervalSeconds * 1000);
  }

  /**
   * Whether the two timestamps fall on different calendar days (the API
   * timestamps are local, so the day boundary follows the battery's local
   * time).
   */
  public static isNewDay(currentUpdate: Date, lastUpdate: Date | null): boolean {
    if (!lastUpdate) {
      return false;
    }
    return currentUpdate.getDay() !== lastUpdate.getDay();
  }

  /**
   * Integrates one power sample into an energy total:
   * `total + power * sampleInterval` (Wh). Daily totals reset to zero when
   * `resetDaily` is set and the sample starts a new day. A missing previous
   * timestamp (first-ever sample) integrates nothing.
   */
  private static aggregateTotal(totalEnergy_Wh: number, currentPower_W: number, lastUpdate: Date | null, currentUpdate: Date, resetDaily: boolean = false): number {
    if (!lastUpdate) {
      return totalEnergy_Wh ?? 0;
    }
    const totalEnergyResult_Wh = resetDaily && this.isNewDay(currentUpdate, lastUpdate) ? 0 : (totalEnergy_Wh ?? 0);
    const sampleIntervalMillis = currentUpdate.getTime() - lastUpdate.getTime(); // should be ~30000ms resp. polling frequency
    const sampleEnergy_Wh = (currentPower_W ?? 0) * (sampleIntervalMillis / 60 / 60 / 1000); // Wh
    return totalEnergyResult_Wh + sampleEnergy_Wh;
  }

}
