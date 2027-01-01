import { EnergyFlow, FlowAllocation, FlowEdge, PowerLimitsLike } from '../../domain/EnergyFlow';

/**
 * Data source for the "Sonnen Energiefluss" widget.
 *
 * Follows the stats widget's convention: the first device of each of the four
 * meter drivers provides the current node powers. The per-edge flows are
 * allocated server-side (see `domain/EnergyFlow.ts`) so the widget frontend
 * only renders. The speed reference (inverter max) comes from the app-level
 * `sonnenLimitsUpdate` bus cache — no battery API call is made here.
 */

interface DeviceLike {
  getState: () => Record<string, unknown>;
}

interface DriverLike {
  getDevices: () => DeviceLike[];
}

interface HomeyLike {
  log: (...args: unknown[]) => void;
  drivers: { getDrivers: () => Record<string, DriverLike | undefined> };
  app?: {
    getFlowLimits?: () => PowerLimitsLike | null;
  };
}

export interface WidgetNodeValues {
  productionW: number | null;
  consumptionW: number | null;
  gridImportW: number | null;
  gridExportW: number | null;
  batteryChargeW: number | null;
  batteryDischargeW: number | null;
  socPercent: number | null;
  autarkyPercent: number | null;
}

export interface WidgetFlowData {
  nodes: WidgetNodeValues;
  flows: FlowAllocation;
  /** Reference power for the "speed by power" style (see EnergyFlow.speedReference). */
  referenceW: number;
  /** Where the reference came from ('site' | 'inverter' | fallback), for diagnostics. */
  referenceSource: string;
}

const DRIVER_IDS = {
  battery: 'sonnenbatterie',
  grid: 'sonnenbatterie_gridmeter',
  household: 'sonnenbatterie_householdmeter',
  solar: 'sonnenbatterie_solarpanel',
} as const;

function firstDevice(homey: HomeyLike, driverId: string): DeviceLike | null {
  const driver = homey.drivers.getDrivers()[driverId];
  const devices = driver?.getDevices();
  return devices && devices.length > 0 ? devices[0] : null;
}

function stateNumber(state: Record<string, unknown>, capability: string): number | null {
  const raw = state[capability];
  const value = typeof raw === 'string' ? parseFloat(raw) : raw;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

module.exports = {
  async getEnergieflussWidgetData({ homey }: { homey: HomeyLike }): Promise<WidgetFlowData> {
    const nodes: WidgetNodeValues = {
      productionW: null,
      consumptionW: null,
      gridImportW: null,
      gridExportW: null,
      batteryChargeW: null,
      batteryDischargeW: null,
      socPercent: null,
      autarkyPercent: null,
    };

    try {
      const batteryState = firstDevice(homey, DRIVER_IDS.battery)?.getState() ?? null;
      const gridState = firstDevice(homey, DRIVER_IDS.grid)?.getState() ?? null;
      const householdState = firstDevice(homey, DRIVER_IDS.household)?.getState() ?? null;
      const solarState = firstDevice(homey, DRIVER_IDS.solar)?.getState() ?? null;

      if (batteryState) {
        nodes.socPercent = stateNumber(batteryState, 'measure_battery');
        nodes.batteryChargeW = stateNumber(batteryState, 'to_battery_capability');
        nodes.batteryDischargeW = stateNumber(batteryState, 'from_battery_capability');
      }
      if (gridState) {
        nodes.gridImportW = stateNumber(gridState, 'grid_consumption_current_capability');
        nodes.gridExportW = stateNumber(gridState, 'grid_feed_in_current_capability');
      }
      if (householdState) {
        nodes.consumptionW = stateNumber(householdState, 'consumption_current_capability');
        nodes.autarkyPercent = stateNumber(householdState, 'autarky_capability');
      }
      if (solarState) {
        nodes.productionW = stateNumber(solarState, 'production_current_capability');
      }

      const limits: PowerLimitsLike | null = homey.app?.getFlowLimits?.() ?? null;
      const referenceW = EnergyFlow.speedReference(limits);
      const referenceSource = limits && limits.source !== 'default' ? limits.source : 'fallback';

      const flows: FlowAllocation = EnergyFlow.allocate({
        productionW: nodes.productionW ?? 0,
        consumptionW: nodes.consumptionW ?? 0,
        gridImportW: nodes.gridImportW ?? 0,
        gridExportW: nodes.gridExportW,
        batteryChargeW: nodes.batteryChargeW ?? 0,
        batteryDischargeW: nodes.batteryDischargeW ?? 0,
      });

      return { nodes, flows, referenceW, referenceSource };
    } catch (error) {
      homey.log('Energiefluss widget: error collecting widget data', error);
      return {
        nodes,
        flows: EnergyFlow.allocate({
          productionW: 0,
          consumptionW: 0,
          gridImportW: 0,
          gridExportW: null,
          batteryChargeW: 0,
          batteryDischargeW: 0,
        }),
        referenceW: EnergyFlow.speedReference(null),
        referenceSource: 'fallback',
      };
    }
  },
};

// Re-export for consumers that want the edge type alongside the data shape.
export type { FlowEdge };
