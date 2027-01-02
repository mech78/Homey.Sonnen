import { EnergyFlow, FlowAllocation, PowerLimitsLike } from '../../domain/EnergyFlow';

/**
 * Data source for the "Sonnen Energy Flow" widget.
 *
 * Everything comes from the master battery device: SoC and battery
 * charge/discharge from its device state, production/consumption/grid
 * from the app-level snapshot of the master's poll fan-out
 * (`sonnenBatterieUpdate`, see `app.ts` and `domain/BatteryFlowSnapshot.ts`).
 * The derived meter devices are NOT required to be paired.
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
  app?: {
    getFlowLimits?: () => PowerLimitsLike | null;
    getFlowSnapshot?: () => FlowSnapshotLike | null;
  };
}

interface FlowSnapshotLike {
  productionW: number;
  consumptionW: number;
  gridImportW: number;
  gridExportW: number;
}

export interface WidgetNodeValues {
  productionW: number | null;
  consumptionW: number | null;
  gridImportW: number | null;
  gridExportW: number | null;
  batteryChargeW: number | null;
  batteryDischargeW: number | null;
  socPercent: number | null;
}

export interface WidgetFlowData {
  nodes: WidgetNodeValues;
  flows: FlowAllocation;
  /**
   * Live autarky share of the current household consumption in percent
   * ("Autarkie"/"Self-supply"/… — same term as the household device's daily
   * capability), or `null` when there is no measurable consumption.
   */
  autarkyPercent: number | null;
  /** Reference power for the "speed by power" style (see EnergyFlow.speedReference). */
  referenceW: number;
  /** Where the reference came from ('site' | 'inverter' | fallback), for diagnostics. */
  referenceSource: string;
}

const MASTER_DRIVER_ID = 'sonnenbatterie';

function stateNumber(state: Record<string, unknown>, capability: string): number | null {
  const raw = state[capability];
  const value = typeof raw === 'string' ? parseFloat(raw) : raw;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

module.exports = {
  async getEnergyFlowWidgetData({ homey }: { homey: HomeyLike }): Promise<WidgetFlowData> {
    const nodes: WidgetNodeValues = {
      productionW: null,
      consumptionW: null,
      gridImportW: null,
      gridExportW: null,
      batteryChargeW: null,
      batteryDischargeW: null,
      socPercent: null,
    };

    try {
      const masterDriver = homey.drivers.getDrivers()[MASTER_DRIVER_ID];
      const masterState = masterDriver?.getDevices()[0]?.getState() ?? null;
      if (masterState) {
        nodes.socPercent = stateNumber(masterState, 'measure_battery');
        nodes.batteryChargeW = stateNumber(masterState, 'to_battery_capability');
        nodes.batteryDischargeW = stateNumber(masterState, 'from_battery_capability');
      }

      const snapshot = homey.app?.getFlowSnapshot?.() ?? null;
      if (snapshot) {
        nodes.productionW = snapshot.productionW;
        nodes.consumptionW = snapshot.consumptionW;
        nodes.gridImportW = snapshot.gridImportW;
        nodes.gridExportW = snapshot.gridExportW;
      }

      const limits: PowerLimitsLike | null = homey.app?.getFlowLimits?.() ?? null;
      const usable = EnergyFlow.isUsable(limits);
      const referenceW = EnergyFlow.speedReference(limits);
      const referenceSource = usable ? limits.source : 'fallback';

      const flows: FlowAllocation = EnergyFlow.allocate({
        productionW: nodes.productionW ?? 0,
        consumptionW: nodes.consumptionW ?? 0,
        gridImportW: nodes.gridImportW ?? 0,
        gridExportW: nodes.gridExportW,
        batteryChargeW: nodes.batteryChargeW ?? 0,
        batteryDischargeW: nodes.batteryDischargeW ?? 0,
      });

      return {
        nodes,
        flows,
        autarkyPercent: EnergyFlow.autarkyShare(nodes.gridImportW ?? 0, nodes.consumptionW ?? 0),
        referenceW,
        referenceSource,
      };
    } catch (error) {
      homey.log('Energy flow widget: error collecting widget data', error);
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
        autarkyPercent: null,
        referenceW: EnergyFlow.speedReference(null),
        referenceSource: 'fallback',
      };
    }
  },
};
