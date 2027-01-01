import { BatteryFlowSnapshot } from '../../domain/BatteryFlowSnapshot';

/**
 * Data source for the "Sonnen Batterie" stats widget.
 *
 * Everything comes from the master battery device: SoC and battery discharge
 * power from its device state, production/consumption/grid import from the
 * app-level snapshot of the master's poll fan-out (`sonnenBatterieUpdate`,
 * see `app.ts` and `domain/BatteryFlowSnapshot.ts`). The derived meter
 * devices are NOT required to be paired.
 */

interface DriverLike {
  getDevices: () => DeviceLike[];
}

interface DeviceLike {
  getState: () => Record<string, unknown>;
}

interface HomeyLike {
  log: (...args: unknown[]) => void;
  drivers: { getDrivers: () => Record<string, DriverLike | undefined> };
  app?: { getFlowSnapshot?: () => ReturnType<typeof BatteryFlowSnapshot.extract> | null };
}

export interface WidgetData {
  /** Current PV production in watts. */
  production?: number;
  /** Current household consumption in watts. */
  consumption?: number;
  /** Current grid import in watts. */
  from_grid?: number;
  /** Current battery discharge power in watts. */
  battery?: number;
  /** State of charge in percent. */
  percentage?: number;
  /** Battery charging state from the master device (Homey system capability). */
  chargingState?: 'charging' | 'discharging' | 'idle';
}

const MASTER_DRIVER_ID = 'sonnenbatterie';

function stateNumber(state: Record<string, unknown>, capability: string): number | null {
  const raw = state[capability];
  const value = typeof raw === 'string' ? parseFloat(raw) : raw;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

module.exports = {
  async getSonnenbatterieWidgetData({ homey }: { homey: HomeyLike }): Promise<WidgetData> {
    const data: WidgetData = {};
    try {
      const masterDriver = homey.drivers.getDrivers()[MASTER_DRIVER_ID];
      const masterState = masterDriver?.getDevices()[0]?.getState() ?? null;
      if (masterState) {
        data.percentage = stateNumber(masterState, 'measure_battery') ?? undefined;
        data.battery = stateNumber(masterState, 'from_battery_capability') ?? undefined;
        const chargingState = masterState['battery_charging_state'];
        if (chargingState === 'charging' || chargingState === 'discharging' || chargingState === 'idle') {
          data.chargingState = chargingState;
        }
      }

      const snapshot = homey.app?.getFlowSnapshot?.() ?? null;
      if (snapshot) {
        data.production = snapshot.productionW;
        data.consumption = snapshot.consumptionW;
        data.from_grid = snapshot.gridImportW;
      }
      return data;
    } catch (error) {
      homey.log('Stats widget: error collecting widget data', error);
      return data;
    }
  },
};
