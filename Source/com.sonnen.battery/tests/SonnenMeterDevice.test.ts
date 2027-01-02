// The meter devices re-assign module.exports to their classes; handle both shapes.
const gridModule = require('../drivers/sonnenbatterie_gridmeter/device');
const GridMeterDevice = (gridModule.GridMeterDevice ?? gridModule) as unknown as { prototype: object };
const solarModule = require('../drivers/sonnenbatterie_solarpanel/device');
const SolarPanelDevice = (solarModule.SolarPanelDevice ?? solarModule) as unknown as { prototype: object };
const householdModule = require('../drivers/sonnenbatterie_householdmeter/device');
const HouseholdMeterDevice = (householdModule.HouseholdMeterDevice ?? householdModule) as unknown as { prototype: object };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDevice = Record<string, any>;

/**
 * Builds a meter-device-like harness without invoking the Homey Device
 * constructor: methods are taken from the prototype, collaborators are
 * stubbed on the instance (TS "private" is compile-time only).
 */
function createDevice(DeviceClass: { prototype: object }): AnyDevice {
  const device = Object.create(DeviceClass.prototype) as AnyDevice;
  device.log = jest.fn();
  device.error = jest.fn();
  device.DEBUG_MODE = false;
  device.hasCapability = jest.fn(() => true);
  device.addCapability = jest.fn(async () => undefined);
  device.removeCapability = jest.fn(async () => undefined);
  device.setCapabilityValue = jest.fn(async () => undefined);
  device.missingCapabilitiesWarned = new Set<string>();
  // Class-field instance members (bound handlers) must be copied onto the
  // instance manually: the prototype-only harness does not run field
  // initializers (same as the EMS device harness).
  device.handleUpdateListener = (currentState: unknown, statusJson: unknown): void =>
    device.handleUpdateEvent(currentState, statusJson);
  device.homey = {
    on: jest.fn(),
    removeListener: jest.fn(),
    platformVersion: 2, // energy fully supported: meter_power.* writes happen
  };
  return device;
}

const state = (overrides: Partial<Record<string, number>>): Record<string, number> => ({
  totalGridConsumption_Wh: 2_000_000,
  totalGridFeedIn_Wh: 1_000_000,
  totalDailyGridConsumption_Wh: 4_000,
  totalDailyGridFeedIn_Wh: 2_000,
  totalDailyProduction_Wh: 3_000,
  totalProduction_Wh: 5_000_000,
  totalDailyConsumption_Wh: 6_000,
  totalConsumption_Wh: 8_000_000,
  todayMaxGridConsumption_Wh: 900,
  todayMaxGridFeedIn_Wh: 700,
  todayMaxProduction_Wh: 1_500,
  todayMaxConsumption_Wh: 2_000,
  todayMinConsumption_Wh: 50,
  ...overrides,
});

const status = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  GridFeedIn_W: -771,
  Production_W: 41,
  Consumption_W: 810,
  ...overrides,
});

describe('SonnenMeterDevice base', () => {
  it.each([
    ['grid meter', GridMeterDevice],
    ['solar panel', SolarPanelDevice],
    ['household meter', HouseholdMeterDevice],
  ])('subscribes to the update bus on init and unsubscribes on delete (%s)', async (_name, DeviceClass) => {
    const device = createDevice(DeviceClass);
    device.hasCapability = jest.fn(() => false); // nothing paired yet: migration adds all

    await device.onInit();

    expect(device.homey.on).toHaveBeenCalledWith('sonnenBatterieUpdate', expect.any(Function));
    expect(device.addCapability).toHaveBeenCalled();

    await device.onDeleted();

    expect(device.homey.removeListener).toHaveBeenCalledWith('sonnenBatterieUpdate', device.homey.on.mock.calls[0][1]);
  });

  it('dispatches the bus event to the device handler', async () => {
    const device = createDevice(GridMeterDevice);
    device.handleBatteryUpdateEvent = jest.fn();
    device.onInit(); // synchronously registers the listener

    const currentState = state({});
    const statusJson = status({});
    // Regression: invoke the exact callback the bus received, not the
    // prototype method directly — a bare method reference loses `this` at
    // emit time ("this.isDebugMode is not a function" on-device).
    const registeredListener = device.homey.on.mock.calls[0][1];
    registeredListener(currentState, statusJson);

    expect(device.handleBatteryUpdateEvent).toHaveBeenCalledWith(currentState, statusJson);
  });

  it('ignores non-object payloads entirely', async () => {
    const device = createDevice(GridMeterDevice);
    device.handleBatteryUpdateEvent = jest.fn();

    await device.handleUpdateEvent(null, status({}));
    await device.handleUpdateEvent(state({}), 'nope');
    await device.handleUpdateEvent(42, status({}));

    expect(device.handleBatteryUpdateEvent).not.toHaveBeenCalled();
  });

  it('computes the guarded remaining percentage and returns null on an unusable denominator', () => {
    const solar = createDevice(SolarPanelDevice);
    const RemainingPercentage = (solar.constructor as unknown as { remainingPercentage: (n: number, d: number) => number | null }).remainingPercentage;

    expect(RemainingPercentage(1_000, 4_000)).toBe(75);
    expect(RemainingPercentage(0, 0)).toBe(null); // 0/0 = NaN right after midnight
    expect(RemainingPercentage(1_000, -1)).toBe(null);
    expect(RemainingPercentage(1_000, Number.NaN)).toBe(null);
    expect(RemainingPercentage(5_000, 1_000)).toBe(0); // clamped, never negative
  });
});

describe('GridMeterDevice', () => {
  it('mirrors the grid slice of the fan-out with the feed-in sign split', async () => {
    const device = createDevice(GridMeterDevice);

    await device.handleBatteryUpdateEvent(state({}), status({}));

    expect(device.setCapabilityValue).toHaveBeenCalledWith('measure_power', 771); // importing: -(-771)
    expect(device.setCapabilityValue).toHaveBeenCalledWith('meter_power.imported', 2000);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('meter_power.exported', 1000);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('grid_consumption_current_capability', 771);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('grid_feed_in_current_capability', 0);
  });
});

describe('SolarPanelDevice', () => {
  it('mirrors the production slice and the guarded self consumption', async () => {
    const device = createDevice(SolarPanelDevice);

    await device.handleBatteryUpdateEvent(state({}), status({}));

    expect(device.setCapabilityValue).toHaveBeenCalledWith('measure_power', 41);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('production_daily_capability', 3);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('meter_power', 5000);
    // 100 - (2000/3000*100) = 33.333... % self consumption
    expect(device.setCapabilityValue).toHaveBeenCalledWith('self_consumption_capability', 100 - (2000 / 3000) * 100);
  });

  it('skips the self consumption write when the daily production is zero', async () => {
    const device = createDevice(SolarPanelDevice);

    await device.handleBatteryUpdateEvent(state({ totalDailyProduction_Wh: 0 }), status({}));

    const written = device.setCapabilityValue.mock.calls.map((call: unknown[]) => call[0]);
    expect(written).not.toContain('self_consumption_capability');
    expect(device.setCapabilityValue).toHaveBeenCalledWith('production_current_capability', 41); // mirrors continue
  });
});

describe('HouseholdMeterDevice', () => {
  it('mirrors the consumption slice and the guarded autarky', async () => {
    const device = createDevice(HouseholdMeterDevice);

    await device.handleBatteryUpdateEvent(state({}), status({}));

    expect(device.setCapabilityValue).toHaveBeenCalledWith('measure_power', 810);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('consumption_today_min_capability', 50);
    // 100 - (4000/6000*100) = 33.333... % autarky
    expect(device.setCapabilityValue).toHaveBeenCalledWith('autarky_capability', 100 - (4000 / 6000) * 100);
  });

  it('reports 0 W as the today minimum when no real minimum exists yet', async () => {
    const device = createDevice(HouseholdMeterDevice);

    await device.handleBatteryUpdateEvent(state({ todayMinConsumption_Wh: Number.MAX_SAFE_INTEGER }), status({}));

    expect(device.setCapabilityValue).toHaveBeenCalledWith('consumption_today_min_capability', 0);
  });

  it('skips the autarky write when the daily consumption is zero', async () => {
    const device = createDevice(HouseholdMeterDevice);

    await device.handleBatteryUpdateEvent(state({ totalDailyConsumption_Wh: 0 }), status({}));

    const written = device.setCapabilityValue.mock.calls.map((call: unknown[]) => call[0]);
    expect(written).not.toContain('autarky_capability');
    expect(device.setCapabilityValue).toHaveBeenCalledWith('consumption_current_capability', 810); // mirrors continue
  });
});
