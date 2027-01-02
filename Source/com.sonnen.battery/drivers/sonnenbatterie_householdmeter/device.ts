import { SonnenDevice } from '../../lib/SonnenDevice';
import { SonnenState } from '../../domain/SonnenState';

module.exports = class HouseholdMeterDevice extends SonnenDevice {

  private readonly handleUpdateEvent = (currentState: any, statusJson: any): void => {
    this.log("Received event data update");
    if (this.isDebugMode()) {
      this.log("Received currentState: " + (currentState as SonnenState).toLog());
      this.log("Received statusJson:   " + JSON.stringify(statusJson, null, 2));
    }

    this.setCapabilityValueSafe('measure_power', statusJson.Consumption_W);

    this.setCapabilityValueSafe('consumption_current_capability', statusJson.Consumption_W);
    this.setCapabilityValueSafe('consumption_daily_capability', currentState.totalDailyConsumption_Wh / 1000);
    this.setCapabilityValueSafe('consumption_total_capability', currentState.totalConsumption_Wh / 1000);
    this.setCapabilityValueSafe('consumption_today_max_capability', currentState.todayMaxConsumption_Wh);
    this.setCapabilityValueSafe('consumption_today_min_capability',
      currentState.todayMinConsumption_Wh === Number.MAX_SAFE_INTEGER
        ? 0
        : currentState.todayMinConsumption_Wh);

    // Guard: right after midnight the daily counters are 0, so the quotient
    // would be 0/0 = NaN and the capability write would fail. Skip the write
    // (keep the last known good value) until the first real sample arrives.
    if (Number.isFinite(currentState.totalDailyConsumption_Wh) && currentState.totalDailyConsumption_Wh > 0) {
      const percentageGridConsumption = (currentState.totalDailyGridConsumption_Wh / currentState.totalDailyConsumption_Wh) * 100;
      const percentageSelfProduction = Math.min(100, Math.max(0, 100 - percentageGridConsumption));
      this.setCapabilityValueSafe('autarky_capability', percentageSelfProduction);
    }
  };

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
      'consumption_today_max_capability',
      'consumption_today_min_capability',
    ];

    for (const capability of toAdd) {
      if (!this.hasCapability(capability)) {
        await this.addCapability(capability);
      }
    }

  }

};
