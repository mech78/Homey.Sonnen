import Homey from 'homey';
import { SonnenDriver } from '../../lib/SonnenDriver';
import { throwLocalizedError, resolveOperatingMode } from '../../lib/LocalizationService';
import { SonnenBatterieClient } from '../../service/SonnenBatterieClient';
import { TimeOfUseSchedule } from '../../domain/TimeOfUse';
import { BatteryDevice } from './device';
module.exports = class SonnenBatterieDriver extends SonnenDriver {

  async onInit(): Promise<void> {
    this.deviceName = this.homey.__('device.battery');
    this.deviceId = "sonnenBattery";
    super.onInit();

    // Device-specific actions:

    this.homey.flow.getActionCard("set_time_of_use")
      .registerRunListener(async (args) => this.handleSetTimeOfUse(args));

    this.homey.flow.getActionCard("set_time_of_use_hours")
      .registerRunListener(async (args) => this.handleSetTimeOfUseByStartTimeAndHours(args));

    this.homey.flow.getActionCard("set_time_of_use_hours_string")
      .registerRunListener(async (args) => this.handleSetTimeOfUseByStartTimeAndHours(args));

    this.homey.flow.getActionCard("set_time_of_use_string")
      .registerRunListener(async (args) => this.handleSetTimeOfUse(args));

    this.homey.flow.getActionCard("reset_time_of_use")
      .registerRunListener(async (args) => this.handleClearTimeOfUse(args));

    this.homey.flow.getActionCard("pause_time_of_use")
      .registerRunListener(async (args) => this.handlePauseTimeOfUse(args));

    this.homey.flow.getActionCard("pause_time_of_use_string")
      .registerRunListener(async (args) => this.handlePauseTimeOfUse(args));

    this.homey.flow.getActionCard("set_time_of_use_schedule")
      .registerRunListener(async (args) => this.handleSetTimeOfUseSchedule(args));

    this.homey.flow.getActionCard("start_charge")
      .registerRunListener(async (args) => this.handleStartTimeOfUse(args));

    this.homey.flow.getActionCard("stop_charge")
      .registerRunListener(async (args) => this.handleClearTimeOfUse(args));

    this.homey.flow.getActionCard("switch_operating_mode")
      .registerRunListener(async (args) => this.handleSwitchOperatingMode(args));

    this.homey.flow.getActionCard("set_prognosis_charging")
      .registerRunListener(async (args) => this.handleSetPrognosisCharging(args));

    this.homey.flow.getActionCard("set_manual_charging")
      .registerRunListener(async (args) => this.handleManualCharging(args));
      
    this.homey.flow.getActionCard("set_manual_discharging")
      .registerRunListener(async (args) => this.handleManualDischarging(args));     

    this.homey.flow.getActionCard("set_backup_buffer")
      .registerRunListener(async (args) => this.handleSetBackupBuffer(args));

    // Device-specific conditions:

    this.homey.flow.getConditionCard("battery_level_below")
      .registerRunListener(async (args) => this.handleBatteryLevelBelow(args));

    this.homey.flow.getConditionCard("battery_level_above_or_equal")
      .registerRunListener(async (args) => this.handleBatteryLevelAboveOrEqual(args));

    this.homey.flow.getConditionCard("backup_buffer_above_or_equal")
      .registerRunListener(async (args) => this.handleBackupBufferAboveOrEqual(args));

    this.homey.flow.getConditionCard("backup_buffer_below")
      .registerRunListener(async (args) => this.handleBackupBufferBelow(args));

    this.homey.flow.getConditionCard("operating_mode_equals")
      .registerRunListener(async (args) => this.handleOperatingModeEquals(args));

    this.homey.flow.getConditionCard("prognosis_charging_equals")
      .registerRunListener(async (args) => this.handlePrognosisChargingEquals(args));

    // Device-specific triggers (not needed for custom capabilities following the naming convention):

  }

  private async handleSetTimeOfUse(args: { device: BatteryDevice, start: string, end: string, max_power: number }): Promise<void> {
    await this.runBatteryAction(
      args.device,
      (client) => client.setScheduleEntry(args.start, args.end, args.max_power),
      "notification.setToU",
      { startTime: args.start, endTime: args.end, maxPower: args.max_power },
    );
  }

  private async handleSetTimeOfUseByStartTimeAndHours(args: { device: BatteryDevice, start: string, hours: number, max_power: number }): Promise<void> {
    // Calculate end from timeStart and hours.
    const timeStartHours    = Number(args.start.split(":")[0]);
    const timeStartMinutes  = Number(args.start.split(":")[1]);
    const timeEndHours = (timeStartHours + args.hours) % 24; // Handle overflow.

    const timeStartHoursFormatted = this.zeroPad(timeStartHours, 2);
    const timeEndHoursFormatted = this.zeroPad(timeEndHours, 2);
    const timeStartMinutesFormatted = this.zeroPad(timeStartMinutes, 2);
    const timeEndMinutesFormatted = timeStartMinutesFormatted;

    const timeStart: string = `${timeStartHoursFormatted}:${timeStartMinutesFormatted}`;
    const timeEnd: string = `${timeEndHoursFormatted}:${timeEndMinutesFormatted}`;

    await this.runBatteryAction(
      args.device,
      (client) => client.setScheduleEntry(timeStart, timeEnd, args.max_power),
      "notification.setToU",
      { startTime: timeStart, endTime: timeEnd, maxPower: args.max_power },
    );
  }

  /**
   * Shared body of the flow action cards: run the battery write, show the
   * localized notification and immediately refresh the device UI. Failures
   * surface as the localized error of the original cause.
   */
  private async runBatteryAction(
    device: BatteryDevice,
    action: (client: SonnenBatterieClient) => Promise<void>,
    notificationKey: string,
    notificationArgs: Record<string, string | number> = {},
  ): Promise<void> {
    try {
      await action(this.createSonnenBatterieClient(device));

      const notification = this.homey.__(notificationKey, notificationArgs);
      await this.homey.notifications.createNotification({ excerpt: notification });

      await device.refreshState(); // immediately refresh UI
    } catch (error) {
      throwLocalizedError(error);
    }
  }

  private async handleClearTimeOfUse(args: { device: BatteryDevice }): Promise<void> {
    await this.runBatteryAction(args.device, (client) => client.clearSchedule(), "notification.clearedToU");
  }

  private async handlePauseTimeOfUse(args: { device: BatteryDevice, start: string; end: string }): Promise<void> {
    await this.runBatteryAction(
      args.device,
      (client) => client.setScheduleEntry(args.start, args.end, 0),
      "notification.pausedToU",
      { startTime: args.start, endTime: args.end },
    );
  }

  private async handleSetTimeOfUseSchedule(args: { device: BatteryDevice, schedule: string }): Promise<void> {
    const schedule = TimeOfUseSchedule.fromString(args.schedule);
    // Empty input clears the schedule, mirroring the device settings dialog.
    const isScheduleEmpty = schedule.getSchedule().length === 0;
    await this.runBatteryAction(
      args.device,
      (client) => client.setSchedule(schedule),
      isScheduleEmpty ? "notification.clearedToU" : "notification.setToUSchedule",
      { schedule: schedule.toString() },
    );
  }

  private async handleStartTimeOfUse(args: { device: BatteryDevice, power: number }): Promise<void> {
    await this.runBatteryAction(
      args.device,
      (client) => client.setScheduleEntry("00:00", "23:59", args.power), // Set full schedule
      "notification.startedToU",
    );
  }

  private async handleSwitchOperatingMode(args: { device: BatteryDevice, operating_mode: string }): Promise<void> {
    await this.runBatteryAction(
      args.device,
      (client) => client.setOperatingMode(args.operating_mode),
      "notification.changedOperatingMode",
      { operatingMode: resolveOperatingMode(args.operating_mode) },
    );
  }

  private async handleSetPrognosisCharging(args: { device: BatteryDevice, active: boolean }): Promise<void> {
    await this.runBatteryAction(
      args.device,
      (client) => client.setPrognosisCharging(args.active),
      "notification.changedPrognosisCharging",
      { state: this.homey.__(args.active ? "active" : "inactive") },
    );
  }

  private async handleManualCharging(args: { device: BatteryDevice, power: number }): Promise<void> {
    await this.runBatteryAction(
      args.device,
      (client) => client.setSetpoint('charge', args.power),
      "notification.startedManualCharging",
      { maxPower: args.power },
    );
  }

  private async handleManualDischarging(args: { device: BatteryDevice, power: number }): Promise<void> {
    await this.runBatteryAction(
      args.device,
      (client) => client.setSetpoint('discharge', args.power),
      "notification.startedManualDischarging",
      { maxPower: args.power },
    );
  }

  private async handleSetBackupBuffer(args: { device: BatteryDevice, percent: number }): Promise<void> {
    const percent = Math.round(args.percent);
    await this.runBatteryAction(
      args.device,
      (client) => client.setBackupBuffer(percent),
      "notification.changedBackupBuffer",
      { percent },
    );
  }

  private async handleBatteryLevelBelow(args: { device: Homey.Device, percentage: number }): Promise<boolean> {
    const argPercentage = args.percentage;
    const batteryLevel = +args.device.getCapabilityValue("measure_battery");

    this.log("CONDITION", "battery level below", batteryLevel, "arg", argPercentage, "VALID", batteryLevel < argPercentage);

    return (batteryLevel < argPercentage);
  }

  private async handleBatteryLevelAboveOrEqual(args: { device: Homey.Device, percentage: number }): Promise<boolean> {
    const argPercentage = args.percentage;
    const batteryLevel = +args.device.getCapabilityValue("measure_battery");

    this.log("CONDITION", "battery level above", batteryLevel, "arg", argPercentage, "VALID", batteryLevel >= argPercentage);

    return (batteryLevel >= argPercentage);
  }

  private async handleBackupBufferAboveOrEqual(args: { device: Homey.Device, percentage: number }): Promise<boolean> {
    const argPercentage = args.percentage;
    const backupBuffer = +args.device.getCapabilityValue("backup_buffer_capability");

    this.log("CONDITION", "backup buffer above or equal", backupBuffer, "arg", argPercentage, "VALID", backupBuffer >= argPercentage);

    return (backupBuffer >= argPercentage);
  }

  private async handleBackupBufferBelow(args: { device: Homey.Device, percentage: number }): Promise<boolean> {
    const argPercentage = args.percentage;
    const backupBuffer = +args.device.getCapabilityValue("backup_buffer_capability");

    this.log("CONDITION", "backup buffer below", backupBuffer, "arg", argPercentage, "VALID", backupBuffer < argPercentage);

    return (backupBuffer < argPercentage);
  }

  private async handleOperatingModeEquals(args: { device: Homey.Device, operating_mode: string }): Promise<boolean> {
    const currentOperatingMode = args.device.getCapabilityValue("operating_mode_capability");
    const operatingMode = resolveOperatingMode(args.operating_mode);

    const result = currentOperatingMode === operatingMode;
    this.log("CONDITION", "operating mode", currentOperatingMode, "arg", args.operating_mode, "->", operatingMode, "VALID", result);

    return result;
  }

    private async handlePrognosisChargingEquals(args: { device: Homey.Device, active: boolean }): Promise<boolean> {
    const currentPrognosisCharging = args.device.getCapabilityValue("prognosis_charging_capability") as boolean;

    const result = currentPrognosisCharging === args.active;
    this.log("CONDITION", "prognosis charging", currentPrognosisCharging, "arg", args.active, "VALID", result);

    return result;
  }

  private zeroPad(num: number, places: number): string {
    return String(num).padStart(places, '0');
  }

}

