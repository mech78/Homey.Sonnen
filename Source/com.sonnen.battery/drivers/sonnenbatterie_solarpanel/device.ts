import { SonnenDevice } from '../../lib/SonnenDevice';
import { SonnenState } from '../../domain/SonnenState';

module.exports = class SolarPanelDevice extends SonnenDevice {

  private readonly handleUpdateEvent = (currentState: any, statusJson: any): void => {
    this.log("Received event data update");
    if (this.isDebugMode()) {
      this.log("Received currentState: " + (currentState as SonnenState).toLog());
      this.log("Received statusJson:   " + JSON.stringify(statusJson, null, 2));
    }

    this.setCapabilityValueSafe('measure_power', statusJson.Production_W);
    
    this.setCapabilityValueSafe('production_current_capability', statusJson.Production_W);
    this.setCapabilityValueSafe('production_daily_capability', currentState.totalDailyProduction_Wh / 1000);
    this.setCapabilityValueSafe('production_total_capability', currentState.totalProduction_Wh / 1000);
    this.setCapabilityValueSafe('meter_power', currentState.totalProduction_Wh / 1000);
    this.setCapabilityValueSafe('production_today_max_capability', currentState.todayMaxProduction_Wh);

    // Guard: right after midnight the daily counters are 0, so the quotient
    // would be 0/0 = NaN and the capability write would fail. Skip the write
    // (keep the last known good value) until the first real sample arrives.
    if (Number.isFinite(currentState.totalDailyProduction_Wh) && currentState.totalDailyProduction_Wh > 0) {
      const percentageGridFeedIn = (currentState.totalDailyGridFeedIn_Wh / currentState.totalDailyProduction_Wh) * 100;
      const percentageSelfConsumption = Math.min(100, Math.max(0, 100 - percentageGridFeedIn));
      this.setCapabilityValueSafe('self_consumption_capability', percentageSelfConsumption);
    }
  }

  async onInit() {
    this.homey.on('sonnenBatterieUpdate', this.handleUpdateEvent);
    await this.gracefullyAddOrRemoveCapabilities();
    super.onInit();
  }

  async onDeleted() {
    this.homey.removeListener('sonnenBatterieUpdate', this.handleUpdateEvent);
    super.onDeleted();
  }

  private async gracefullyAddOrRemoveCapabilities() {

    const toAdd: string[] = [
      'production_today_max_capability'
    ];

    for (const capability of toAdd) {
      if (!this.hasCapability(capability)) {
        await this.addCapability(capability);
      }
    }

  }

};
