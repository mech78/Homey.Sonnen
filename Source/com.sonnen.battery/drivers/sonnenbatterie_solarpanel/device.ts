import { SonnenMeterDevice } from '../../lib/SonnenMeterDevice';
import { SonnenState } from '../../domain/SonnenState';
import { SonnenStatusJson } from '../../domain/SonnenStatus';

module.exports = class SolarPanelDevice extends SonnenMeterDevice {

  protected handleBatteryUpdateEvent(currentState: SonnenState, statusJson: SonnenStatusJson): void {
    const productionW = Number(statusJson.Production_W ?? 0);

    this.setCapabilityValueSafe('measure_power', productionW);

    this.setCapabilityValueSafe('production_current_capability', productionW);
    this.setCapabilityValueSafe('production_daily_capability', currentState.totalDailyProduction_Wh / 1000);
    this.setCapabilityValueSafe('production_total_capability', currentState.totalProduction_Wh / 1000);
    this.setCapabilityValueSafe('meter_power', currentState.totalProduction_Wh / 1000);
    this.setCapabilityValueSafe('production_today_max_capability', currentState.todayMaxProduction_Wh);

    // Guarded against division by zero: right after midnight the daily
    // counters are 0, so the quotient would be 0/0 = NaN. Skip the write and
    // keep the last known good value until the first real sample arrives.
    const percentageSelfConsumption = SonnenMeterDevice.remainingPercentage(
      currentState.totalDailyGridFeedIn_Wh,
      currentState.totalDailyProduction_Wh,
    );
    if (percentageSelfConsumption !== null) {
      this.setCapabilityValueSafe('self_consumption_capability', percentageSelfConsumption);
    }
  }

  protected override async gracefullyAddOrRemoveCapabilities(): Promise<void> {
    await this.addMissingCapabilities([
      'production_today_max_capability',
    ]);
  }

};
