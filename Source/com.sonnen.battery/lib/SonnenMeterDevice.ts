import { SonnenDevice } from './SonnenDevice';
import { SonnenState } from '../domain/SonnenState';
import { SonnenStatusJson } from '../domain/SonnenStatus';

/**
 * Base class for the derived meter devices (grid, solar panel, household):
 * they never poll the battery themselves, but mirror their slice of the
 * master battery device's fan-out on the `sonnenBatterieUpdate` bus event.
 * The base handles the bus subscription, the debug dump and the migration
 * capability additions; subclasses implement {@link handleBatteryUpdateEvent}.
 */
export abstract class SonnenMeterDevice extends SonnenDevice {

  // Stable field-initializer wrapper: a bare prototype-method reference
  // loses `this` when the emitter invokes it (this.isDebugMode is not a
  // function), and the removeListener in onDeleted must match the onInit
  // registration. Same pattern as the EMS device's bus listeners.
  private readonly handleUpdateListener = (currentState: unknown, statusJson: unknown): void =>
    this.handleUpdateEvent(currentState, statusJson);

  private handleUpdateEvent(currentState: unknown, statusJson: unknown): void {
    this.log("Received event data update");
    if (currentState === null || typeof currentState !== 'object' || statusJson === null || typeof statusJson !== 'object') {
      return;
    }
    if (this.isDebugMode()) {
      this.log("Received currentState: " + (currentState as SonnenState).toLog());
      this.log("Received statusJson:   " + JSON.stringify(statusJson, null, 2));
    }
    this.handleBatteryUpdateEvent(currentState as SonnenState, statusJson as SonnenStatusJson);
  }

  /**
   * onInit is called when the device is initialized.
   */
  async onInit(): Promise<void> {
    this.homey.on('sonnenBatterieUpdate', this.handleUpdateListener);
    await this.gracefullyAddOrRemoveCapabilities();
    super.onInit();
  }

  /**
   * onDeleted is called when the user deleted the device.
   */
  async onDeleted(): Promise<void> {
    this.homey.removeListener('sonnenBatterieUpdate', this.handleUpdateListener);
    super.onDeleted();
  }

  /**
   * Migration hook for devices paired with an older app version.
   * Deliberately add-only: runtime capability removals would erase
   * user-visible state on devices downgraded to an older build.
   */
  protected async addMissingCapabilities(capabilities: string[]): Promise<void> {
    for (const capability of capabilities) {
      if (!this.hasCapability(capability)) {
        await this.addCapability(capability);
      }
    }
  }

  protected async gracefullyAddOrRemoveCapabilities(): Promise<void> {
    // no migration by default; subclasses override
  }

  protected abstract handleBatteryUpdateEvent(currentState: SonnenState, statusJson: SonnenStatusJson): void | Promise<void>;

  /**
   * Remaining share in percent (100 - numerator/denominator*100), guarded
   * against division by zero: right after midnight the daily counters are 0,
   * so the quotient would be 0/0 = NaN. Returns null when the denominator is
   * unusable; callers skip the capability write then and keep the last known
   * good value. The result is clamped to 0-100.
   */
  protected static remainingPercentage(numerator: number, denominator: number): number | null {
    if (!Number.isFinite(denominator) || denominator <= 0) {
      return null;
    }
    return Math.min(100, Math.max(0, 100 - (numerator / denominator) * 100));
  }

}
