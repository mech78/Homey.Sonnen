import { EnergyFlow, FALLBACK_REFERENCE_W, FlowAllocation, FlowInputs, PowerLimitsLike } from '../domain/EnergyFlow';

const inputs = (overrides: Partial<FlowInputs>): FlowInputs => ({
  productionW: 0,
  consumptionW: 0,
  gridImportW: 0,
  gridExportW: null,
  batteryChargeW: 0,
  batteryDischargeW: 0,
  ...overrides,
});

const FLOWLESS: FlowAllocation = {
  'solar-house': 0,
  'solar-battery': 0,
  'solar-grid': 0,
  'battery-house': 0,
  'battery-grid': 0,
  'grid-battery': 0,
  'grid-house': 0,
};

const allocationOf = (overrides: Partial<FlowInputs>): FlowAllocation => ({ ...FLOWLESS, ...EnergyFlow.allocate(inputs(overrides)) });

describe('EnergyFlow.allocate', () => {

  test('day surplus: solar feeds household, battery and grid concurrently', () => {
    const flows = allocationOf({ productionW: 1647, consumptionW: 576, batteryChargeW: 1000 });
    expect(flows['solar-house']).toBe(576);
    expect(flows['solar-battery']).toBe(1000);
    expect(flows['solar-grid']).toBe(71);
    expect(flows['grid-house']).toBe(0);
    expect(flows['grid-battery']).toBe(0);
  });

  test('evening: battery discharges to household', () => {
    const flows = allocationOf({ consumptionW: 1000, batteryDischargeW: 1000 });
    expect(flows['battery-house']).toBe(1000);
    expect(flows['solar-house']).toBe(0);
    expect(flows['grid-house']).toBe(0);
  });

  test('night: grid import feeds household', () => {
    const flows = allocationOf({ consumptionW: 500, gridImportW: 500 });
    expect(flows['grid-house']).toBe(500);
    expect(flows['battery-house']).toBe(0);
  });

  test('night + ToU: grid import feeds household AND charges the battery', () => {
    const flows = allocationOf({ consumptionW: 400, gridImportW: 3400, batteryChargeW: 3000 });
    expect(flows['grid-house']).toBe(400);
    expect(flows['grid-battery']).toBe(3000);
    expect(flows['solar-house']).toBe(0);
  });

  test('cloudy day: solar and battery share the household load', () => {
    const flows = allocationOf({ productionW: 800, consumptionW: 1000, batteryDischargeW: 500 });
    expect(flows['solar-house']).toBe(800);
    expect(flows['battery-house']).toBe(200);
    expect(flows['grid-house']).toBe(0);
  });

  test('day + ToU: solar feeds household while the grid charges the battery', () => {
    const flows = allocationOf({ productionW: 576, consumptionW: 576, gridImportW: 2000, batteryChargeW: 2000 });
    expect(flows['solar-house']).toBe(576);
    expect(flows['grid-battery']).toBe(2000);
  });

  test('full battery: solar surplus is exported to the grid', () => {
    const flows = allocationOf({ productionW: 1647, consumptionW: 576 });
    expect(flows['solar-house']).toBe(576);
    expect(flows['solar-grid']).toBe(1071);
  });

  test('complex: solar feeds household while battery discharge splits to household and grid', () => {
    const flows = allocationOf({ productionW: 900, consumptionW: 1300, batteryDischargeW: 500 });
    expect(flows['solar-house']).toBe(900);
    expect(flows['battery-house']).toBe(400);
    expect(flows['battery-grid']).toBe(100);
  });

  test('household is fed by solar -> battery -> grid in priority order', () => {
    const flows = allocationOf({
      productionW: 300,
      consumptionW: 1000,
      batteryDischargeW: 400,
      gridImportW: 1000,
    });
    expect(flows['solar-house']).toBe(300);
    expect(flows['battery-house']).toBe(400);
    expect(flows['grid-house']).toBe(300);
  });

  test('grid import feeds the battery only after the household is fully served', () => {
    const flows = allocationOf({
      consumptionW: 800,
      gridImportW: 2000,
      batteryChargeW: 1000,
    });
    expect(flows['grid-house']).toBe(800);
    expect(flows['grid-battery']).toBe(1000);
  });

  test('battery charge is fed by solar first, grid only for the remainder', () => {
    const flows = allocationOf({
      productionW: 1000,
      consumptionW: 200,
      batteryChargeW: 1500,
      gridImportW: 1000,
    });
    expect(flows['solar-house']).toBe(200);
    expect(flows['solar-battery']).toBe(800);
    expect(flows['grid-house']).toBe(0);
    expect(flows['grid-battery']).toBe(700);
  });

  test('negative and non-numeric inputs are treated as 0', () => {
    const flows = EnergyFlow.allocate({
      productionW: -100,
      consumptionW: Number.NaN,
      gridImportW: '250' as unknown as number,
      gridExportW: null,
      batteryChargeW: Number.NaN,
      batteryDischargeW: undefined as unknown as number,
    });
    expect(flows['solar-house']).toBe(0);
    expect(flows['grid-house']).toBe(0);
    expect(flows['grid-battery']).toBe(0);
  });

  test('physically inconsistent battery charge/discharge inputs resolve to one exchange direction', () => {
    const flows = allocationOf({
      gridImportW: 500,
      batteryChargeW: 500,
      batteryDischargeW: 500,
    });
    // grid -> battery is the dominant direction; battery -> grid is dropped
    expect(flows['grid-battery']).toBe(500);
    expect(flows['battery-grid']).toBe(0);
  });

  test('conflict resolution runs before the export cap, so the cap cannot flip the dominant direction', () => {
    const flows = allocationOf({
      gridImportW: 500,
      batteryChargeW: 500,
      batteryDischargeW: 800,
      gridExportW: 100,
    });
    // raw battery->grid (800) dominates grid->battery (500) and survives;
    // only the surviving direction is then capped down to the export power
    expect(flows['battery-grid']).toBe(100);
    expect(flows['grid-battery']).toBe(0);
  });

  test('import and battery discharge can feed the household concurrently (noise tolerance)', () => {
    const flows = allocationOf({
      consumptionW: 400,
      gridImportW: 300,
      batteryDischargeW: 200,
    });
    // household is fed solar -> battery -> grid: the battery discharge is
    // consumed first, the remaining household load comes from the import
    expect(flows['battery-house']).toBe(200);
    expect(flows['grid-house']).toBe(200);
    expect(flows['battery-grid']).toBe(0);
    expect(flows['grid-battery']).toBe(0);
  });

  test('surplus export is capped by the measured export power', () => {
    const flows = allocationOf({ productionW: 1647, consumptionW: 576, gridExportW: 500 });
    expect(flows['solar-grid']).toBeCloseTo(500);
    expect(flows['solar-house']).toBe(576);
  });

  test('an unknown export power does not cap the surplus flows', () => {
    const flows = allocationOf({ productionW: 1647, consumptionW: 576, gridExportW: null });
    expect(flows['solar-grid']).toBe(1071);
  });

  test('consistent export measurements leave the allocation unchanged', () => {
    const flows = allocationOf({ productionW: 1647, consumptionW: 576, gridExportW: 1071 });
    expect(flows['solar-grid']).toBe(1071);
  });

});

describe('EnergyFlow.isActive', () => {

  test('flows above the threshold are active, below are not', () => {
    expect(EnergyFlow.isActive(35, 10)).toBe(true);
    expect(EnergyFlow.isActive(10, 10)).toBe(false);
    expect(EnergyFlow.isActive(5, 10)).toBe(false);
  });

  test('negative threshold never activates a zero flow', () => {
    expect(EnergyFlow.isActive(0, -5)).toBe(false);
  });

});

describe('EnergyFlow.speedReference', () => {

  test('real site limits are used (the smaller of charge/discharge)', () => {
    const limits: PowerLimitsLike = { charge: 4600, discharge: 4200, source: 'site' };
    expect(EnergyFlow.speedReference(limits)).toBe(4200);
  });

  test('real inverter limits are used', () => {
    const limits: PowerLimitsLike = { charge: 4600, discharge: 4600, source: 'inverter' };
    expect(EnergyFlow.speedReference(limits)).toBe(4600);
  });

  test('app-wide default limits fall back to the hardcoded widget reference', () => {
    const limits: PowerLimitsLike = { charge: 46000, discharge: 46000, source: 'default' };
    expect(EnergyFlow.speedReference(limits)).toBe(FALLBACK_REFERENCE_W);
  });

  test('null/undefined or incomplete limits fall back to the hardcoded widget reference', () => {
    expect(EnergyFlow.speedReference(null)).toBe(FALLBACK_REFERENCE_W);
    expect(EnergyFlow.speedReference(undefined)).toBe(FALLBACK_REFERENCE_W);
    expect(EnergyFlow.speedReference({ charge: 0, discharge: 0, source: 'site' })).toBe(FALLBACK_REFERENCE_W);
    expect(EnergyFlow.speedReference({ charge: Number.NaN, discharge: 4600, source: 'site' })).toBe(FALLBACK_REFERENCE_W);
  });

});

describe('EnergyFlow.dotSpeed', () => {

  test('speed is linear in the share of the reference power', () => {
    expect(EnergyFlow.dotSpeed(0, 4600)).toBe(10);
    expect(EnergyFlow.dotSpeed(4600, 4600)).toBeCloseTo(105);
    expect(EnergyFlow.dotSpeed(2300, 4600)).toBeCloseTo(57.5);
  });

  test('power beyond the reference clamps to maximum speed', () => {
    expect(EnergyFlow.dotSpeed(9000, 4600)).toBeCloseTo(105);
  });

  test('invalid reference yields the minimum speed', () => {
    expect(EnergyFlow.dotSpeed(1000, 0)).toBe(10);
    expect(EnergyFlow.dotSpeed(1000, Number.NaN)).toBe(10);
  });

});

describe('EnergyFlow.dotRadius', () => {

  test('radius follows the square root of the share of the strongest flow', () => {
    expect(EnergyFlow.dotRadius(1000, 1000)).toBeCloseTo(5);
    expect(EnergyFlow.dotRadius(250, 1000)).toBeCloseTo(1.6 + 1.7);
    expect(EnergyFlow.dotRadius(0, 1000)).toBeCloseTo(1.6);
  });

  test('invalid strongest flow yields the minimum radius', () => {
    expect(EnergyFlow.dotRadius(1000, 0)).toBeCloseTo(1.6);
  });

});

describe('EnergyFlow.autarkyShare', () => {

  test('same formula as the household device: 100 × (1 − grid import / consumption)', () => {
    // 300 W of 576 W consumption drawn from the grid -> 47.916... % autarky
    expect(EnergyFlow.autarkyShare(300, 576)).toBeCloseTo(100 - (300 / 576) * 100, 6);
    expect(EnergyFlow.autarkyShare(0, 576)).toBe(100); // fully covered by solar/battery
    expect(EnergyFlow.autarkyShare(576, 576)).toBe(0); // fully grid-covered
  });

  test('returns null when there is no measurable consumption', () => {
    expect(EnergyFlow.autarkyShare(300, 0)).toBeNull();
    expect(EnergyFlow.autarkyShare(300, -1)).toBeNull();
  });

  test('clamps to 0-100 like the device variant (shared SonnenMeterDevice helper)', () => {
    expect(EnergyFlow.autarkyShare(700, 576)).toBe(0); // noisy grid import > consumption
    expect(EnergyFlow.autarkyShare(-50, 576)).toBe(100); // negative noise import counts as covered
  });

});
