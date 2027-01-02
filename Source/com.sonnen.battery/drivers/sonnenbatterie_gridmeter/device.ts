import { SonnenMeterDevice } from '../../lib/SonnenMeterDevice';
import { SonnenState } from '../../domain/SonnenState';
import { SonnenStatusJson } from '../../domain/SonnenStatus';

module.exports = class GridMeterDevice extends SonnenMeterDevice {

  protected handleBatteryUpdateEvent(currentState: SonnenState, statusJson: SonnenStatusJson): void {
    // The grid feed-in is negative while importing, positive while exporting.
    const gridFeedInW = Number(statusJson.GridFeedIn_W ?? 0);

    this.setCapabilityValueSafe('measure_power', -gridFeedInW);
    if (this.isEnergyFullySupported()) {
      this.setCapabilityValueSafe('meter_power.imported', currentState.totalGridConsumption_Wh / 1000);
      this.setCapabilityValueSafe('meter_power.exported', currentState.totalGridFeedIn_Wh / 1000);
    }
    this.setCapabilityValueSafe('grid_consumption_current_capability', gridFeedInW < 0 ? -gridFeedInW : 0);
    this.setCapabilityValueSafe('grid_consumption_daily_capability', currentState.totalDailyGridConsumption_Wh / 1000);
    this.setCapabilityValueSafe('grid_consumption_total_capability', currentState.totalGridConsumption_Wh / 1000);
    this.setCapabilityValueSafe('grid_consumption_today_max_capability', currentState.todayMaxGridConsumption_Wh);

    this.setCapabilityValueSafe('grid_feed_in_current_capability', gridFeedInW > 0 ? gridFeedInW : 0);
    this.setCapabilityValueSafe('grid_feed_in_daily_capability', currentState.totalDailyGridFeedIn_Wh / 1000);
    this.setCapabilityValueSafe('grid_feed_in_total_capability', currentState.totalGridFeedIn_Wh / 1000);
    this.setCapabilityValueSafe('grid_feed_in_today_max_capability', currentState.todayMaxGridFeedIn_Wh);
  }

  protected override async gracefullyAddOrRemoveCapabilities(): Promise<void> {
    await this.addMissingCapabilities([
      'grid_consumption_today_max_capability',
      'grid_feed_in_today_max_capability',
    ]);

    if (!this.isEnergyFullySupported()) {
      // Migration (not add-only): the energy meter capabilities are
      // unsupported on older Homeys and must come off again.
      for (const capability of ['meter_power.imported', 'meter_power.exported']) {
        if (this.hasCapability(capability)) {
          await this.removeCapability(capability);
        }
      }
    }
  }

};
