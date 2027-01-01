import { WidgetFlowData } from '../widgets/sonnen-energiefluss/api';

const { getEnergieflussWidgetData } = require('../widgets/sonnen-energiefluss/api');

interface DeviceSpec {
  [capability: string]: number | string | null;
}

interface SnapshotSpec {
  productionW: number;
  consumptionW: number;
  gridImportW: number;
  gridExportW: number;
}

function homeyWith(
  masterState: DeviceSpec | undefined,
  snapshot: SnapshotSpec | null,
  limits: { charge: number; discharge: number; source: string } | null,
) {
  return {
    log: () => undefined,
    drivers: {
      getDrivers: () => ({
        sonnenbatterie: {
          getDevices: () => masterState ? [{ getState: () => masterState }] : [],
        },
        // derived meter devices exist but must no longer be consulted
        sonnenbatterie_gridmeter: {
          getDevices: () => [{ getState: () => ({ grid_consumption_current_capability: 999999 }) }],
        },
        sonnenbatterie_householdmeter: {
          getDevices: () => [{ getState: () => ({ consumption_current_capability: 999999, autarky_capability: 999999 }) }],
        },
        sonnenbatterie_solarpanel: {
          getDevices: () => [{ getState: () => ({ production_current_capability: 999999 }) }],
        },
      }),
    },
    app: {
      getFlowLimits: () => limits,
      getFlowSnapshot: () => snapshot,
    },
  };
}

const SNAPSHOT: SnapshotSpec = {
  productionW: 1647,
  consumptionW: 576,
  gridImportW: 0,
  gridExportW: 71,
};

describe('Energiefluss widget data API (master-only)', () => {

  test('values come from the master state and the snapshot, never from derived devices', async () => {
    const data: WidgetFlowData = await getEnergieflussWidgetData({
      homey: homeyWith(
        { measure_battery: 38, to_battery_capability: 1000, from_battery_capability: 0 },
        SNAPSHOT,
        { charge: 4600, discharge: 4200, source: 'site' },
      ),
    });
    expect(data.nodes.productionW).toBe(1647);
    expect(data.nodes.consumptionW).toBe(576);
    expect(data.nodes.gridImportW).toBe(0);
    expect(data.nodes.gridExportW).toBe(71);
    expect(data.nodes.batteryChargeW).toBe(1000);
    expect(data.nodes.batteryDischargeW).toBe(0);
    expect(data.nodes.socPercent).toBe(38);
    // live self-supply share: (576 solar-house + 0 battery-house) / 576 consumption
    expect(data.selfSupplyPercent).toBe(100);
    expect(data.flows['solar-house']).toBe(576);
    expect(data.flows['solar-battery']).toBe(1000);
    expect(data.flows['solar-grid']).toBe(71);
    expect(data.referenceW).toBe(4200);
    expect(data.referenceSource).toBe('site');
  });

  test('no master device: battery values null, snapshot values still present (app-level cache)', async () => {
    const data: WidgetFlowData = await getEnergieflussWidgetData({
      homey: homeyWith(undefined, SNAPSHOT, { charge: 4600, discharge: 4600, source: 'inverter' }),
    });
    expect(data.nodes.socPercent).toBeNull();
    expect(data.nodes.batteryChargeW).toBeNull();
    expect(data.nodes.batteryDischargeW).toBeNull();
    expect(data.nodes.productionW).toBe(1647);
    expect(data.nodes.consumptionW).toBe(576);
    expect(data.nodes.gridExportW).toBe(71);
    expect(data.nodes.autarkyPercent).toBeUndefined();
    expect(data.referenceSource).toBe('inverter');
  });

  test('no snapshot yet (before first poll): derived values null, battery values still present', async () => {
    const data: WidgetFlowData = await getEnergieflussWidgetData({
      homey: homeyWith(
        { measure_battery: 38, to_battery_capability: 1000, from_battery_capability: 0 },
        null,
        null,
      ),
    });
    expect(data.nodes.socPercent).toBe(38);
    expect(data.nodes.batteryChargeW).toBe(1000);
    expect(data.nodes.productionW).toBeNull();
    expect(data.nodes.consumptionW).toBeNull();
    expect(data.nodes.gridImportW).toBeNull();
    expect(data.nodes.gridExportW).toBeNull();
    expect(data.nodes.autarkyPercent).toBeUndefined();
    expect(data.selfSupplyPercent).toBeNull();
    expect(data.referenceW).toBe(4600);
    expect(data.referenceSource).toBe('fallback');
  });

  test('an error while reading devices yields the all-empty fallback payload', async () => {
    const throwing = homeyWith(undefined, SNAPSHOT, null);
    throwing.drivers.getDrivers = () => {
      throw new Error('boom');
    };
    const data: WidgetFlowData = await getEnergieflussWidgetData({ homey: throwing });
    expect(data.nodes.productionW).toBeNull();
    expect(data.nodes.socPercent).toBeNull();
    expect(data.selfSupplyPercent).toBeNull();
    expect(data.referenceSource).toBe('fallback');
    expect(Object.values(data.flows).every((w) => w === 0)).toBe(true);
  });

});
