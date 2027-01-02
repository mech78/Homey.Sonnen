import { SonnenState } from '../domain/SonnenState';
import { StateAggregator } from '../domain/StateAggregator';

const baseStatus = {
  Production_W: 0,
  Consumption_W: 0,
  GridFeedIn_W: 0,
  Pac_total_W: 0,
  BatteryCharging: false,
  BatteryDischarging: false,
};

function input(overrides: {
  lastState?: Partial<SonnenState>;
  status?: Record<string, unknown>;
  currentUpdate?: Date;
  cycleCount?: number;
  shouldUpdateBatteryData?: boolean;
}) {
  return {
    lastState: new SonnenState({ ...(overrides.lastState ?? {}) }),
    currentUpdate: overrides.currentUpdate ?? new Date('2027-01-02T12:00:00'),
    status: { ...baseStatus, ...(overrides.status ?? {}) },
    cycleCount: overrides.cycleCount ?? 100,
    shouldUpdateBatteryData: overrides.shouldUpdateBatteryData ?? false,
  };
}

describe('StateAggregator.isNewDay / isUpdateDue', () => {
  it('detects a day boundary on the calendar day', () => {
    expect(StateAggregator.isNewDay(new Date('2027-01-02T00:00:10'), new Date('2027-01-01T23:59:50'))).toBe(true);
    expect(StateAggregator.isNewDay(new Date('2027-01-02T12:00:00'), new Date('2027-01-02T11:59:30'))).toBe(false);
    expect(StateAggregator.isNewDay(new Date('2027-01-02T12:00:00'), null)).toBe(false);
  });

  it('marks an update due when never fetched or beyond the interval', () => {
    const now = new Date('2027-01-02T12:00:00');
    expect(StateAggregator.isUpdateDue(now, null, 3600)).toBe(true);
    expect(StateAggregator.isUpdateDue(now, new Date(now.getTime() - 3600 * 1000), 3600)).toBe(false);
    expect(StateAggregator.isUpdateDue(now, new Date(now.getTime() - 3600 * 1000 - 1), 3600)).toBe(true);
  });
});

describe('StateAggregator.aggregate — power derivation', () => {
  it('splits the grid feed-in sign into import and export', () => {
    const previous = new SonnenState({ lastUpdate: new Date('2027-01-02T12:00:00') });

    const importing = StateAggregator.aggregate({
      lastState: previous,
      currentUpdate: new Date('2027-01-02T12:00:30'),
      status: { ...baseStatus, GridFeedIn_W: -771 },
      cycleCount: 100,
      shouldUpdateBatteryData: false,
    });
    const exporting = StateAggregator.aggregate({
      lastState: previous,
      currentUpdate: new Date('2027-01-02T12:00:30'),
      status: { ...baseStatus, GridFeedIn_W: 500 },
      cycleCount: 100,
      shouldUpdateBatteryData: false,
    });

    // 771 W importing over 30 s; nothing exported
    expect(importing.totalDailyGridConsumption_Wh).toBeCloseTo(771 * 30 / 3600, 6);
    expect(importing.totalDailyGridFeedIn_Wh).toBeCloseTo(0, 6);
    // 500 W exporting over 30 s; nothing imported
    expect(exporting.totalDailyGridFeedIn_Wh).toBeCloseTo(500 * 30 / 3600, 6);
    expect(exporting.totalDailyGridConsumption_Wh).toBeCloseTo(0, 6);
  });

  it('assigns the battery power direction from the state flags, not the Pac sign', () => {
    const previous = new SonnenState({ lastUpdate: new Date('2027-01-02T12:00:00') });

    const charging = StateAggregator.aggregate({
      lastState: previous,
      currentUpdate: new Date('2027-01-02T12:00:30'),
      status: { ...baseStatus, BatteryCharging: true, Pac_total_W: -2500 },
      cycleCount: 100,
      shouldUpdateBatteryData: false,
    });
    const discharging = StateAggregator.aggregate({
      lastState: previous,
      currentUpdate: new Date('2027-01-02T12:00:30'),
      status: { ...baseStatus, BatteryDischarging: true, Pac_total_W: 2500 },
      cycleCount: 100,
      shouldUpdateBatteryData: false,
    });
    // Idle with quantization noise: the flags are the only state signal
    const noisyIdle = StateAggregator.aggregate({
      lastState: previous,
      currentUpdate: new Date('2027-01-02T12:00:30'),
      status: { ...baseStatus, Pac_total_W: 1 },
      cycleCount: 100,
      shouldUpdateBatteryData: false,
    });

    expect(charging.totalDailyToBattery_Wh).toBeCloseTo(2500 * 30 / 3600, 6);
    expect(charging.totalDailyFromBattery_Wh).toBeCloseTo(0, 6);
    expect(discharging.totalDailyFromBattery_Wh).toBeCloseTo(2500 * 30 / 3600, 6);
    expect(discharging.totalDailyToBattery_Wh).toBeCloseTo(0, 6);
    expect(noisyIdle.totalDailyToBattery_Wh).toBeCloseTo(0, 6);
    expect(noisyIdle.totalDailyFromBattery_Wh).toBeCloseTo(0, 6);
  });
});

describe('StateAggregator.aggregate — integration and today tracking', () => {
  it('integrates power over the sample interval into daily and total sums', () => {
    const state = StateAggregator.aggregate(input({
      lastState: { lastUpdate: new Date('2027-01-02T12:00:00'), totalConsumption_Wh: 1_000_000 },
      status: { Consumption_W: 800 },
      currentUpdate: new Date('2027-01-02T12:00:30'),
    }));

    const sampleWh = 800 * 30 / 3600;
    expect(state.totalDailyConsumption_Wh).toBeCloseTo(sampleWh, 6);
    expect(state.totalConsumption_Wh).toBeCloseTo(1_000_000 + sampleWh, 6);
    expect(state.todayMaxConsumption_Wh).toBe(800);
    expect(state.todayMinConsumption_Wh).toBe(800);
    expect(state.total_cycleCount).toBe(100);
  });

  it('resets the daily sums and today extremes on the first sample of a new day', () => {
    const state = StateAggregator.aggregate(input({
      lastState: {
        lastUpdate: new Date('2027-01-01T23:59:50'),
        totalDailyConsumption_Wh: 999_999,
        todayMaxConsumption_Wh: 5_000,
        todayMinConsumption_Wh: 10,
        totalConsumption_Wh: 2_000_000,
      },
      status: { Consumption_W: 400 },
      currentUpdate: new Date('2027-01-02T00:00:20'),
    }));

    // Daily sum restarts from the new sample only; the total keeps running.
    expect(state.totalDailyConsumption_Wh).toBeCloseTo(400 * 30 / 3600, 6);
    expect(state.totalConsumption_Wh).toBeCloseTo(2_000_000 + 400 * 30 / 3600, 6);
    expect(state.todayMaxConsumption_Wh).toBe(400);
    expect(state.todayMinConsumption_Wh).toBe(400);
  });

  it('coerces string-typed status values and treats missing ones as 0 W', () => {
    const state = StateAggregator.aggregate(input({
      lastState: { lastUpdate: new Date('2027-01-02T12:00:00') },
      status: { Consumption_W: '810', Production_W: null },
      currentUpdate: new Date('2027-01-02T12:00:30'),
    }));

    expect(state.totalDailyConsumption_Wh).toBeCloseTo(810 * 30 / 3600, 6);
    expect(state.totalDailyProduction_Wh).toBeCloseTo(0, 6);
  });

  it('carries the cycle count queues and battery-data timestamp through', () => {
    const queued = new SonnenState().cycleCount7DayQueue;
    const state = StateAggregator.aggregate(input({
      lastState: {
        lastUpdate: new Date('2027-01-02T12:00:00'),
        lastBatteryDataUpdate: new Date('2027-01-02T11:00:00'),
        cycleCount7DayQueue: queued,
        installationDate: new Date('2020-05-01'),
      },
      currentUpdate: new Date('2027-01-02T12:00:30'),
      shouldUpdateBatteryData: false,
    }));

    expect(state.cycleCount7DayQueue).toBe(queued);
    expect(state.installationDate).toEqual(new Date('2020-05-01'));
    // Battery data not due this cycle: the previous timestamp is kept.
    expect(state.lastBatteryDataUpdate).toEqual(new Date('2027-01-02T11:00:00'));
  });

  it('advances the battery-data timestamp when the update is due', () => {
    const currentUpdate = new Date('2027-01-02T12:00:30');
    const state = StateAggregator.aggregate(input({
      lastState: { lastUpdate: new Date('2027-01-02T12:00:00'), lastBatteryDataUpdate: new Date('2027-01-02T11:00:00') },
      currentUpdate,
      shouldUpdateBatteryData: true,
    }));

    expect(state.lastBatteryDataUpdate).toEqual(currentUpdate);
  });
});
