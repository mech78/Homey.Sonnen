// device.ts re-assigns module.exports to the class; handle both export shapes.
const deviceModule = require('../drivers/sonnenbatterie_ems/device');
const EmsControlDevice = (deviceModule.SonnenEmsControlDevice ?? deviceModule) as unknown as {
  prototype: object;
};
const { SiteLimitsCache } = require('../lib/SiteLimitsCache');

// The harness deliberately treats the device as a loose bag of members:
// methods are taken from the prototype and collaborators are stubbed on it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDevice = Record<string, any>;

/**
 * Builds an EmsControlDevice-like harness without invoking the Homey Device
 * constructor: methods are taken from the prototype, collaborators are
 * stubbed on the instance (TS "private" is compile-time only).
 */
function createDevice(capabilities: Record<string, unknown> = {}): AnyDevice {
  const device = Object.create(EmsControlDevice.prototype) as AnyDevice;
  device.log = jest.fn();
  device.error = jest.fn();
  device.getCapabilityValue = jest.fn((capability: string) => capabilities[capability] ?? null);
  device.hasCapability = jest.fn(() => true);
  device.setCapabilityValue = jest.fn(async (capability: string, value: unknown) => {
    capabilities[capability] = value;
  });
  device.setCapabilityOptions = jest.fn();
  device.registerMultipleCapabilityListener = jest.fn();
  device.homey = {
    on: jest.fn(),
    removeListener: jest.fn(),
    emit: jest.fn(),
  };
  device.createSonnenBatterieClient = jest.fn(() => device.client);
  device.client = {
    setOperatingMode: jest.fn(async () => undefined),
    setSetpoint: jest.fn(async () => undefined),
    getSiteLimits: jest.fn(async () => ({})),
    getConfigurations: jest.fn(async () => ({ IC_InverterMaxPower_w: '4600' })),
  };
  device.siteLimitsCache = new SiteLimitsCache(() => device.client.getSiteLimits(), 60 * 60 * 1000);
  device.controlQueueWorker = Promise.resolve();
  device.targetPowerModeState = null;
  device.targetPowerState = null;
  device.powerLimits = { charge: 46000, discharge: 46000, source: 'default' };
  // Class-field instance members (bound handlers) must be copied onto the
  // instance manually: the prototype-only harness does not run field initializers.
  device.controlUpdateListener = (mode: unknown) => device.handleControlUpdateEvent(mode);
  device.limitsUpdateListener = (limits: unknown) => device.handleLimitsUpdateEvent(limits);
  device.batteryUpdateListener = (state: unknown, statusJson: unknown) =>
    device.handleBatteryUpdateEvent(state, statusJson);
  return device;
}

async function applyChange(device: AnyDevice, values: Record<string, unknown>): Promise<void> {
  device.handleTargetPowerChange(values);
  await device.controlQueueWorker;
}

describe('SonnenEmsControlDevice target power handling', () => {
  it('applies a power write in homey mode: Manual carrier mode plus setpoint', async () => {
    const device = createDevice({ target_power_mode: 'homey', target_power: 0 });
    device.targetPowerModeState = 'homey';

    await applyChange(device, { target_power: 2000 });

    expect(device.client.setOperatingMode).not.toHaveBeenCalled(); // mode unchanged (stays 1)
    expect(device.client.setSetpoint).toHaveBeenCalledWith('charge', 2000);
    expect(device.setCapabilityValue).not.toHaveBeenCalled(); // platform stored the value already
  });

  it('plans a mode-only entry into homey from idle', async () => {
    const device = createDevice({ target_power_mode: 'self_consumption', target_power: 0 });
    device.targetPowerModeState = 'self_consumption';

    await applyChange(device, { target_power_mode: 'homey' });

    expect(device.client.setOperatingMode).toHaveBeenCalledWith('1'); // Manual carries the setpoint
    expect(device.client.setSetpoint).toHaveBeenCalledWith('charge', 0); // idle start
    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power_mode', 'homey');
    expect(device.targetPowerModeState).toBe('homey');
  });

  it('writes the implied homey mode back when the slider is dragged', async () => {
    const device = createDevice({ target_power_mode: 'self_consumption', target_power: 0 });
    device.targetPowerModeState = 'self_consumption';

    await applyChange(device, { target_power: 2000 });

    // Homey Energy semantics: writing target_power hands control to Homey.
    expect(device.client.setOperatingMode).toHaveBeenCalledWith('1'); // Manual carries the setpoint
    expect(device.client.setSetpoint).toHaveBeenCalledWith('charge', 2000);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power_mode', 'homey');
    expect(device.targetPowerModeState).toBe('homey');
  });

  it('does not write the mode capability back when the mode is unchanged', async () => {
    const device = createDevice({ target_power_mode: 'homey', target_power: 0 });
    device.targetPowerModeState = 'homey';
    // The plan resolved a request...

    device.handleTargetPowerChange({ target_power: 2000 });
    await device.controlQueueWorker;

    expect(device.setCapabilityValue).not.toHaveBeenCalled();
  });

  it('resets the stored power when leaving Homey control to a device mode', async () => {
    const device = createDevice({ target_power_mode: 'homey', target_power: 4200 });
    device.targetPowerModeState = 'homey';

    await applyChange(device, { target_power_mode: 'self_consumption' });

    expect(device.client.setOperatingMode).toHaveBeenCalledWith('2'); // Self consumption
    expect(device.client.setSetpoint).not.toHaveBeenCalled();
    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power', 0);
    expect(device.targetPowerModeState).toBe('self_consumption');
  });

  it('syncs the mode from the update bus when the battery switched externally', async () => {
    const device = createDevice({ target_power_mode: 'homey', target_power: 0 });
    device.targetPowerModeState = 'homey';

    await device.handleControlUpdateEvent('6'); // Module extension

    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power_mode', 'module_extension');
    expect(device.targetPowerModeState).toBe('module_extension');
  });

  it('keeps an established homey/manual state sticky on a battery mode 1 read', async () => {
    const device = createDevice({ target_power_mode: 'manual', target_power: 0 });
    device.targetPowerModeState = 'manual';

    await device.handleControlUpdateEvent('1'); // Manual (ambiguity: homey or manual)

    expect(device.setCapabilityValue).not.toHaveBeenCalled();
    expect(device.targetPowerModeState).toBe('manual');
  });

  it('ignores an unknown target_power_mode write and restores the last valid mode', async () => {
    const device = createDevice({ target_power_mode: 'self_consumption', target_power: 0 });
    device.targetPowerModeState = 'self_consumption';

    // An EMS app built for a different controller model may write a value
    // this capability does not offer; the platform stores it unvalidated.
    await applyChange(device, { target_power_mode: 'device' });

    expect(device.client.setOperatingMode).not.toHaveBeenCalled();
    expect(device.client.setSetpoint).not.toHaveBeenCalled();
    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power_mode', 'self_consumption');
    expect(device.targetPowerModeState).toBe('self_consumption');
  });

  it('still applies a power write alongside an unknown mode value as a homey entry', async () => {
    const device = createDevice({ target_power_mode: 'self_consumption', target_power: 0 });
    device.targetPowerModeState = 'self_consumption';

    await applyChange(device, { target_power: 2000, target_power_mode: 'device' });

    // The unknown mode is ignored, so the power write plans as an implied
    // homey entry (the device-side carrier stays Manual).
    expect(device.client.setOperatingMode).toHaveBeenCalledWith('1');
    expect(device.client.setSetpoint).toHaveBeenCalledWith('charge', 2000);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power_mode', 'homey');
    expect(device.targetPowerModeState).toBe('homey');
  });

  it('heals a desynced mode capability from the update bus', async () => {
    // An external writer stored a value the mode dropdown does not offer,
    // while the internal state still holds the last valid mode: the bus must
    // correct the capability even though the resolved mode equals the state.
    const device = createDevice({ target_power_mode: 'device', target_power: 0 });
    device.targetPowerModeState = 'self_consumption';

    await device.handleControlUpdateEvent('2'); // Self consumption

    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power_mode', 'self_consumption');
    expect(device.targetPowerModeState).toBe('self_consumption');
  });

  it('rejects a non-numeric target_power write and restores the stored power', async () => {
    const device = createDevice({ target_power_mode: 'homey', target_power: 2000 });
    device.targetPowerModeState = 'homey';
    device.targetPowerState = 2000;

    // An external writer may store a garbage value; the battery API only
    // accepts whole numbers, so nothing may reach it.
    await applyChange(device, { target_power: 'abc' });

    expect(device.client.setOperatingMode).not.toHaveBeenCalled();
    expect(device.client.setSetpoint).not.toHaveBeenCalled();
    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power', 2000);
    expect(device.targetPowerState).toBe(2000);
  });

  it('applies a valid mode write alongside an invalid power value as mode-only', async () => {
    const device = createDevice({ target_power_mode: 'self_consumption', target_power: 1500 });
    device.targetPowerModeState = 'self_consumption';
    device.targetPowerState = 1500;

    await applyChange(device, { target_power: 'abc', target_power_mode: 'homey' });

    // The invalid power is dropped, so the mode write plans as a mode-only
    // homey entry starting from idle (never a mode switch without setpoint).
    expect(device.client.setOperatingMode).toHaveBeenCalledWith('1');
    expect(device.client.setSetpoint).toHaveBeenCalledWith('charge', 0);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power', 0); // stale power reset
    expect(device.targetPowerState).toBe(0);
    expect(device.targetPowerModeState).toBe('homey');
  });

  it('initializes the defaults and sanitizes an invalid stored target power', async () => {
    const device = createDevice({ target_power: 'garbage' });
    device.hasCapability = jest.fn(() => true);
    device.addCapability = jest.fn(async () => undefined);

    await device.onInit();

    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power_mode', 'self_consumption');
    expect(device.setCapabilityValue).toHaveBeenCalledWith('target_power', 0);
    expect(device.targetPowerState).toBe(0);
    expect(device.targetPowerModeState).toBe('self_consumption');
  });

  it('re-ranges the target_power slider to the resolved site limits', async () => {
    const device = createDevice();
    device.client.getSiteLimits = jest.fn(async () => ({
      p_bess_inv_max_import_limit: 5000,
      p_bess_inv_max_export_limit: 4000,
    }));

    await device.refreshPowerLimits();

    expect(device.setCapabilityOptions).toHaveBeenCalledWith('target_power', { min: -4000, max: 5000 });
    expect(device.powerLimits).toEqual({ charge: 5000, discharge: 4000, source: 'site' });
  });

  it('falls back to the inverter power limit when site limits are unavailable', async () => {
    const device = createDevice();
    device.siteLimitsCache.prime(null, Date.now()); // older system: endpoint unsupported / empty

    await device.refreshPowerLimits();

    expect(device.setCapabilityOptions).toHaveBeenCalledWith('target_power', { min: -4600, max: 4600 });
    expect(device.powerLimits).toEqual({ charge: 4600, discharge: 4600, source: 'inverter' });
  });

  it('re-ranges the slider when the bus delivers changed power limits', async () => {
    const device = createDevice();
    device.powerLimits = { charge: 4600, discharge: 4600, source: 'default' };

    await device.handleLimitsUpdateEvent({ charge: 5000, discharge: 4000, source: 'site' });

    expect(device.setCapabilityOptions).toHaveBeenCalledWith('target_power', { min: -4000, max: 5000 });
    expect(device.powerLimits).toEqual({ charge: 5000, discharge: 4000, source: 'site' });
  });

  it('ignores an unchanged limits event from the bus', async () => {
    const device = createDevice();
    device.powerLimits = { charge: 4600, discharge: 4600, source: 'default' };

    await device.handleLimitsUpdateEvent({ charge: 4600, discharge: 4600, source: 'inverter' });

    expect(device.setCapabilityOptions).not.toHaveBeenCalled();
  });
});

describe('SonnenEmsControlDevice control applied fan-out', () => {
  it('emits sonnenControlApplied after successful control writes', async () => {
    const device = createDevice();

    await device.applyControlActions({ operatingMode: '1', setpoint: { direction: 'charge', watts: 2000 } });

    expect(device.homey.emit).toHaveBeenCalledWith('sonnenControlApplied', {
      operatingMode: '1',
      setpoint: { direction: 'charge', watts: 2000 },
    });
  });

  it('does not emit when nothing was applied', async () => {
    const device = createDevice();

    await device.applyControlActions({ operatingMode: null, setpoint: null });

    expect(device.homey.emit).not.toHaveBeenCalled();
  });

  it('does not emit when a control write fails', async () => {
    const device = createDevice();
    device.client.setOperatingMode = jest.fn(async () => {
      throw new Error('battery unreachable');
    });

    await expect(device.applyControlActions({ operatingMode: '1', setpoint: null })).rejects.toThrow();

    expect(device.homey.emit).not.toHaveBeenCalled();
  });
});

describe('SonnenEmsControlDevice standalone mirror surface', () => {
  function mirrorPayload(): [Record<string, unknown>, Record<string, unknown>] {
    const currentState: Record<string, unknown> = {
      totalToBattery_Wh: 1_234_500,
      totalFromBattery_Wh: 6_789_000,
    };
    const statusJson: Record<string, unknown> = {
      USOC: 66,
      Pac_total_W: -2500, // battery takes power: charging
      BatteryCharging: true,
      BatteryDischarging: false,
    };
    return [currentState, statusJson];
  }

  it('mirrors the full home-battery surface from the shared fan-out', async () => {
    const device = createDevice();
    const [currentState, statusJson] = mirrorPayload();

    await device.handleBatteryUpdateEvent(currentState, statusJson);

    expect(device.setCapabilityValue).toHaveBeenCalledWith('measure_battery', 66);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('measure_power', 2500); // positive = charging
    expect(device.setCapabilityValue).toHaveBeenCalledWith('battery_charging_state', 'charging');
    expect(device.setCapabilityValue).toHaveBeenCalledWith('meter_power.charged', 1234.5);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('meter_power.discharged', 6789);
  });

  it('mirrors discharging with the master conventions', async () => {
    const device = createDevice();
    const [currentState, statusJson] = mirrorPayload();
    statusJson.Pac_total_W = 3000; // battery feeds the home
    statusJson.BatteryCharging = false;
    statusJson.BatteryDischarging = true;

    await device.handleBatteryUpdateEvent(currentState, statusJson);

    expect(device.setCapabilityValue).toHaveBeenCalledWith('measure_power', -3000);
    expect(device.setCapabilityValue).toHaveBeenCalledWith('battery_charging_state', 'discharging');
  });

  it('mirrors idle as zero power without a charging direction', async () => {
    const device = createDevice();
    const [currentState, statusJson] = mirrorPayload();
    statusJson.Pac_total_W = 0;
    statusJson.BatteryCharging = false;
    statusJson.BatteryDischarging = false;

    await device.handleBatteryUpdateEvent(currentState, statusJson);

    expect(device.setCapabilityValue).toHaveBeenCalledWith('measure_power', -0); // -Pac_total_W, same expression as the master
    expect(device.setCapabilityValue).toHaveBeenCalledWith('battery_charging_state', 'idle');
  });

  it('mirrors idle from the flags despite ±1 W quantization noise on the Pac sign', async () => {
    const device = createDevice();
    const [currentState, statusJson] = mirrorPayload();
    // Idle battery with quantization noise: the sign logic would misreport
    // this as charging/discharging — the flags are the only state signal.
    statusJson.Pac_total_W = 1;
    statusJson.BatteryCharging = false;
    statusJson.BatteryDischarging = false;

    await device.handleBatteryUpdateEvent(currentState, statusJson);

    expect(device.setCapabilityValue).toHaveBeenCalledWith('battery_charging_state', 'idle');
  });

  it('ignores non-numeric payloads instead of writing NaN mirrors', async () => {
    const device = createDevice();
    const [currentState, statusJson] = mirrorPayload();
    statusJson.USOC = 'not-a-number';
    statusJson.Pac_total_W = null;
    currentState.totalToBattery_Wh = undefined;

    await device.handleBatteryUpdateEvent(currentState, statusJson);

    // Numeric mirrors are skipped; the charging state still follows the flags
    // (this payload carries BatteryCharging: true, so it stays 'charging').
    const writtenCapabilities = (device.setCapabilityValue as jest.Mock).mock.calls.map((call) => call[0]);
    expect(writtenCapabilities).not.toContain('measure_battery');
    expect(writtenCapabilities).not.toContain('measure_power');
    expect(writtenCapabilities).not.toContain('meter_power.charged');
    expect(writtenCapabilities).not.toContain('meter_power.discharged');
    expect(device.setCapabilityValue).toHaveBeenCalledWith('battery_charging_state', 'charging');
  });

  it('ignores non-object payloads entirely', async () => {
    const device = createDevice();

    await device.handleBatteryUpdateEvent(null, {});
    await device.handleBatteryUpdateEvent({}, 'nope');

    expect(device.setCapabilityValue).not.toHaveBeenCalled();
  });

  it('migrates existing devices by adding only the missing mirror capabilities', async () => {
    const device = createDevice();
    device.hasCapability = jest.fn((capability: string) => capability === 'measure_battery');
    device.addCapability = jest.fn(async () => undefined);

    await device.gracefullyAddMirrorCapabilities();

    expect(device.addCapability).toHaveBeenCalledTimes(4);
    expect(device.addCapability).toHaveBeenCalledWith('measure_power');
    expect(device.addCapability).toHaveBeenCalledWith('battery_charging_state');
    expect(device.addCapability).toHaveBeenCalledWith('meter_power.charged');
    expect(device.addCapability).toHaveBeenCalledWith('meter_power.discharged');
    expect(device.addCapability).not.toHaveBeenCalledWith('measure_battery');
  });

  it('subscribes to the shared fan-out on init and unsubscribes on deletion', async () => {
    const device = createDevice();
    device.hasCapability = jest.fn(() => true);
    device.addCapability = jest.fn(async () => undefined);

    await device.onInit();
    expect(device.homey.on).toHaveBeenCalledWith('sonnenBatterieUpdate', device.batteryUpdateListener);

    await device.onDeleted();
    expect(device.homey.removeListener).toHaveBeenCalledWith('sonnenBatterieUpdate', device.batteryUpdateListener);
  });

  it('resets the battery operating mode to self consumption on deletion from homey control', async () => {
    const device = createDevice();
    device.targetPowerModeState = 'homey'; // the device holds control

    await device.onDeleted();

    // Deleting the device means leaving EMS control: no setpoint may survive.
    expect(device.client.setOperatingMode).toHaveBeenCalledWith('2'); // Self consumption
  });

  it('leaves the battery strategy untouched when a device-side mode was active', async () => {
    // A device-side strategy (or manual control) has no EMS setpoint, so
    // deleting the device must not override the user's chosen strategy.
    const timeOfUseDevice = createDevice();
    timeOfUseDevice.targetPowerModeState = 'time_of_use';
    await timeOfUseDevice.onDeleted();

    const manualDevice = createDevice();
    manualDevice.targetPowerModeState = 'manual';
    await manualDevice.onDeleted();

    expect(timeOfUseDevice.client.setOperatingMode).not.toHaveBeenCalled();
    expect(manualDevice.client.setOperatingMode).not.toHaveBeenCalled();
  });
});
