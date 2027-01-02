import { BatteryFlowSnapshot } from '../domain/BatteryFlowSnapshot';
import { SonnenStatusJson } from '../domain/SonnenStatus';

const status = (overrides: Partial<SonnenStatusJson>): SonnenStatusJson => ({
  Production_W: 0,
  Consumption_W: 0,
  GridFeedIn_W: 0,
  ...overrides,
});

describe('BatteryFlowSnapshot.extract', () => {

  test('live-shaped status values are extracted and the grid feed-in sign is split', () => {
    // real live values: PV 41 W, consumption 810 W, importing 771 W
    const snapshot = BatteryFlowSnapshot.extract(status({
      Production_W: 41,
      Consumption_W: 810,
      GridFeedIn_W: -771.0,
    }));
    expect(snapshot.productionW).toBe(41);
    expect(snapshot.consumptionW).toBe(810);
    expect(snapshot.gridImportW).toBe(771);
    expect(snapshot.gridExportW).toBe(0);
  });

  test('positive grid feed-in maps to grid export', () => {
    const snapshot = BatteryFlowSnapshot.extract(status({ GridFeedIn_W: 250 }));
    expect(snapshot.gridImportW).toBe(0);
    expect(snapshot.gridExportW).toBe(250);
    expect(snapshot.gridImportW + snapshot.gridExportW).toBe(250);
  });

  test('zero grid feed-in yields neither import nor export', () => {
    const snapshot = BatteryFlowSnapshot.extract(status({ GridFeedIn_W: 0 }));
    expect(snapshot.gridImportW).toBe(0);
    expect(snapshot.gridExportW).toBe(0);
  });

  test('string status values and missing keys are treated as 0', () => {
    const snapshot = BatteryFlowSnapshot.extract({
      Production_W: '250',
      Consumption_W: undefined as unknown as number,
      GridFeedIn_W: null as unknown as number,
    });
    expect(snapshot.productionW).toBe(250);
    expect(snapshot.consumptionW).toBe(0);
    expect(snapshot.gridImportW).toBe(0);
    expect(snapshot.gridExportW).toBe(0);
  });

});
