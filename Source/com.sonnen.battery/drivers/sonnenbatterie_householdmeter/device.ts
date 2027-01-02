import { SonnenMeterDevice } from '../../lib/SonnenMeterDevice';
import { SonnenState } from '../../domain/SonnenState';
import { SonnenStatusJson } from '../../domain/SonnenStatus';

module.exports = class HouseholdMeterDevice extends SonnenMeterDevice {

  protected handleBatteryUpdateEvent(currentState: SonnenState, statusJson: SonnenStatusJson): void {
    const consumptionW = Number(statusJson.Consumption_W ?? 0);

    this.setCapabilityValueSafe('measure_power', consumptionW);

    this.setCapabilityValueSafe('consumption_current_capability', consumptionW);
    this.setCapabilityValueSafe('consumption_daily_capability', currentState.totalDailyConsumption_Wh / 1000);
    this.setCapabilityValueSafe('consumption_total_capability', currentState.totalConsumption_Wh / 1000);
    this.setCapabilityValueSafe('consumption_today_max_capability', currentState.todayMaxConsumption_Wh);
    this.setCapabilityValueSafe('consumption_today_min_capability',
      currentState.todayMinConsumption_Wh === Number.MAX_SAFE_INTEGER
        ? 0
        : currentState.todayMinConsumption_Wh);

    // Guarded against division by zero: right after midnight the daily
    // counters are 0, so the quotient would be 0/0 = NaN. Skip the write and
    // keep the last known good value until the first real sample arrives.
    const percentageSelfProduction = SonnenMeterDevice.remainingPercentage(
      currentState.totalDailyGridConsumption_Wh,
      currentState.totalDailyConsumption_Wh,
    );
    if (percentageSelfProduction !== null) {
      this.setCapabilityValueSafe('autarky_capability', percentageSelfProduction);
    }
  }

  protected override async gracefullyAddOrRemoveCapabilities(): Promise<void> {
    await this.addMissingCapabilities([
      'consumption_today_max_capability',
      'consumption_today_min_capability',
    ]);
  }

};
