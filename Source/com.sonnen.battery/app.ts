import Homey from 'homey';
import { initialize } from './lib/LocalizationService';
import { PowerLimits } from './domain/TargetPowerLimits';
import { SonnenState } from './domain/SonnenState';
import { SonnenStatusJson } from './domain/SonnenStatus';
import { BatteryFlowSnapshot, FlowSnapshot } from './domain/BatteryFlowSnapshot';

module.exports = class BatteryApp extends Homey.App {

  /**
   * Latest AC power limits fanned out by the master battery device on the
   * `sonnenLimitsUpdate` bus event. Cached at app level so widgets can read
   * the current limits without polling the battery themselves. `null` until
   * the first poll cycle after app start — callers must fall back to their
   * own safe default (see `EnergyFlow.speedReference`).
   */
  private flowLimits: PowerLimits | null = null;

  /**
   * onInit is called when the app is initialized.
   */
  async onInit() {
    this.log(`BatteryApp has been initialized. Running on Node.js ${process.version}`);

    // Initialize the error handling service
    initialize(this);

    this.homey.on('sonnenLimitsUpdate', this.onLimitsUpdate);
    this.homey.on('sonnenBatterieUpdate', this.onBatterieUpdate);
    this.homey.on('unload', this.onUninitialize);
  }

  private onLimitsUpdate = (limits: PowerLimits): void => {
    this.flowLimits = limits;
  };

  /**
   * Returns the latest power limits received on the bus, or `null` when no
   * poll cycle has delivered them yet.
   */
  public getFlowLimits(): PowerLimits | null {
    return this.flowLimits;
  }

  /**
   * Latest flow snapshot fanned out by the master battery device on the
   * `sonnenBatterieUpdate` bus event (emitted on every poll, including the
   * immediate read on device startup). Cached at app level so both widgets
   * can read production/consumption/grid/autarky entirely from the master,
   * without requiring the derived meter devices to be paired. `null` only
   * before the very first poll.
   */
  private flowSnapshot: FlowSnapshot | null = null;

  private onBatterieUpdate = (_currentState: SonnenState, statusJson: SonnenStatusJson): void => {
    this.flowSnapshot = BatteryFlowSnapshot.extract(statusJson);
  };

  public getFlowSnapshot(): FlowSnapshot | null {
    return this.flowSnapshot;
  }

  /**
   * Workaround for bug https://github.com/athombv/homey-apps-sdk-issues/issues/401
   * As onUninit() does _not_ get called, the event 'unload' is used to handle the uninitialization of the app.
   * Whenever this gets fixed, just rename this method to onUninit() and remove the event listener in onInit().
   */
  async onUninitialize() {
    this.log('BatteryApp has been uninitialized');
    // unfortunately no access to property of this.homey works. So cannot access drivers or settings to store state.
  }
  
}
