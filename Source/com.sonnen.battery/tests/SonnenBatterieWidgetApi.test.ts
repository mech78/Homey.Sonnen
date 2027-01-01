import { WidgetData } from '../widgets/sonnen-batterie/api';

const { getSonnenbatterieWidgetData } = require('../widgets/sonnen-batterie/api');

interface DeviceSpec {
  [capability: string]: number | string | null;
}

interface SnapshotSpec {
  productionW: number;
  consumptionW: number;
  gridImportW: number;
  gridExportW: number;
  autarkyPercent: number | null;
}

function homeyWith(
  masterState: DeviceSpec | undefined,
  snapshot: SnapshotSpec | null,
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
          getDevices: () => [{ getState: () => ({ consumption_current_capability: 999999 }) }],
        },
        sonnenbatterie_solarpanel: {
          getDevices: () => [{ getState: () => ({ production_current_capability: 999999 }) }],
        },
      }),
    },
    app: { getFlowSnapshot: () => snapshot },
  };
}

const SNAPSHOT: SnapshotSpec = {
  productionW: 1647,
  consumptionW: 576,
  gridImportW: 300,
  gridExportW: 0,
  autarkyPercent: 88,
};

describe('Sonnen Batterie stats widget data API (master-only)', () => {

  test('values come from the master state and the snapshot, never from derived devices', async () => {
    const data: WidgetData = await getSonnenbatterieWidgetData({
      homey: homeyWith(
        { measure_battery: 38, from_battery_capability: 1000, battery_charging_state: 'charging' },
        SNAPSHOT,
      ),
    });
    expect(data.production).toBe(1647);
    expect(data.consumption).toBe(576);
    expect(data.from_grid).toBe(300);
    expect(data.battery).toBe(1000);
    expect(data.percentage).toBe(38);
    expect(data.chargingState).toBe('charging');
  });

  test('invalid charging state values are dropped', async () => {
    const data: WidgetData = await getSonnenbatterieWidgetData({
      homey: homeyWith(
        { measure_battery: 38, from_battery_capability: 1000, battery_charging_state: 'garbage' },
        SNAPSHOT,
      ),
    });
    expect(data.chargingState).toBeUndefined();
  });

  test('no master device: battery values absent, snapshot values still present (app-level cache)', async () => {
    const data: WidgetData = await getSonnenbatterieWidgetData({
      homey: homeyWith(undefined, SNAPSHOT),
    });
    expect(data.percentage).toBeUndefined();
    expect(data.battery).toBeUndefined();
    expect(data.production).toBe(1647);
    expect(data.consumption).toBe(576);
    expect(data.from_grid).toBe(300);
  });

  test('no snapshot yet (before first poll): battery values still present', async () => {
    const data: WidgetData = await getSonnenbatterieWidgetData({
      homey: homeyWith({ measure_battery: 38, from_battery_capability: 1000 }, null),
    });
    expect(data.battery).toBe(1000);
    expect(data.percentage).toBe(38);
    expect(data.production).toBeUndefined();
    expect(data.consumption).toBeUndefined();
    expect(data.from_grid).toBeUndefined();
  });

  test('string state values are parsed', async () => {
    const data: WidgetData = await getSonnenbatterieWidgetData({
      homey: homeyWith(
        { measure_battery: '38', from_battery_capability: '1000' },
        SNAPSHOT,
      ),
    });
    expect(data.percentage).toBe(38);
    expect(data.battery).toBe(1000);
  });

  test('an error while reading devices yields an empty payload', async () => {
    const throwing = homeyWith({ measure_battery: 38 }, SNAPSHOT);
    throwing.drivers.getDrivers = () => {
      throw new Error('boom');
    };
    const data: WidgetData = await getSonnenbatterieWidgetData({ homey: throwing });
    expect(data).toEqual({});
  });

});
