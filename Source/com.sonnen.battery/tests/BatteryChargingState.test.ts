import { BatteryChargingStateClassifier } from '../domain/BatteryChargingState';

describe('BatteryChargingStateClassifier', () => {

  describe('classify: the API truth flags are the only signal', () => {

    test('BatteryCharging = true -> charging', () => {
      expect(BatteryChargingStateClassifier.classify(
        { BatteryCharging: true, BatteryDischarging: false, Pac_total_W: 0 },
      )).toBe('charging');
    });

    test('BatteryDischarging = true -> discharging', () => {
      expect(BatteryChargingStateClassifier.classify(
        { BatteryCharging: false, BatteryDischarging: true, Pac_total_W: 0 },
      )).toBe('discharging');
    });

    test('both flags false = definitively idle (the reported bug: Pac=-1 noise)', () => {
      expect(BatteryChargingStateClassifier.classify(
        { BatteryCharging: false, BatteryDischarging: false, Pac_total_W: -1 },
      )).toBe('idle');
    });

    test('null flags are not a state -> idle', () => {
      expect(BatteryChargingStateClassifier.classify(
        { BatteryCharging: null, BatteryDischarging: null },
      )).toBe('idle');
    });

    test('missing flags -> idle', () => {
      expect(BatteryChargingStateClassifier.classify({})).toBe('idle');
    });

  });

  describe('batteryPower: raw Pac kept, direction assignment from the flags', () => {

    test('idle flags + phantom Pac -1 W: state idle, both direction capabilities 0, measure_power keeps the raw +1 W', () => {
      expect(BatteryChargingStateClassifier.batteryPower(
        { BatteryCharging: false, BatteryDischarging: false, Pac_total_W: -1 },
      )).toEqual({ toBatteryW: 0, fromBatteryW: 0, measurePowerW: 1 });
    });

    test('charging flag + Pac -1000 W -> toBattery 1000 W, measurePower +1000 W', () => {
      expect(BatteryChargingStateClassifier.batteryPower(
        { BatteryCharging: true, BatteryDischarging: false, Pac_total_W: -1000 },
      )).toEqual({ toBatteryW: 1000, fromBatteryW: 0, measurePowerW: 1000 });
    });

    test('discharging flag + Pac +1500 W -> fromBattery 1500 W, measurePower -1500 W', () => {
      expect(BatteryChargingStateClassifier.batteryPower(
        { BatteryCharging: false, BatteryDischarging: true, Pac_total_W: 1500 },
      )).toEqual({ toBatteryW: 0, fromBatteryW: 1500, measurePowerW: -1500 });
    });

    test('idle flags + contradictory large Pac -> direction capabilities 0, measure_power keeps the raw reading', () => {
      expect(BatteryChargingStateClassifier.batteryPower(
        { BatteryCharging: false, BatteryDischarging: false, Pac_total_W: 2000 },
      )).toEqual({ toBatteryW: 0, fromBatteryW: 0, measurePowerW: -2000 });
    });

  });

});
