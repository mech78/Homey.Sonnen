/**
 * Pure energy-flow logic for the "Sonnen Energy Flow" dashboard widget.
 *
 * The device capabilities only provide per-node power totals (production,
 * consumption, grid import/export, battery charge/discharge). The widget's
 * central bus cross renders up to three *concurrent* flows with their own
 * direction, so these totals must be disaggregated into per-edge flows.
 *
 * Cascading allocation (matches how energy physically cascades):
 * - the household is fed by solar first, then battery, then grid
 * - the battery is charged by solar first, then grid
 * - surplus after household and battery charge is exported to the grid
 *
 * Grid exchange (import/export) and battery charge/discharge are mutually
 * exclusive in reality, so their shared lanes are safe: each direction gets
 * its own edge key and at most one of the pair is ever active.
 */

export type FlowEdge =
  | 'solar-house'
  | 'solar-battery'
  | 'solar-grid'
  | 'battery-house'
  | 'battery-grid'
  | 'grid-battery'
  | 'grid-house';

export interface FlowInputs {
  /** Current PV production in watts (>= 0). */
  productionW: number;
  /** Current household consumption in watts (>= 0). */
  consumptionW: number;
  /** Current grid import in watts (>= 0). */
  gridImportW: number;
  /**
   * Current grid export/feed-in in watts (>= 0), or `null` when unknown
   * (e.g. the grid meter device is missing). Export flows are capped by this
   * value only when it is known.
   */
  gridExportW: number | null;
  /** Current battery charging power in watts (>= 0). */
  batteryChargeW: number;
  /** Current battery discharging power in watts (>= 0). */
  batteryDischargeW: number;
}

/** Per-edge flow power in watts; edges not flowing carry 0. */
export type FlowAllocation = Record<FlowEdge, number>;

export class EnergyFlow {

  /**
   * Disaggregates the node power totals into per-edge flows using the
   * cascading priority model. Negative inputs (measurement noise) are
   * treated as 0; no guarantee is made that inputs balance exactly, but the
   * household and battery sinks are always filled completely in priority
   * order while the sources last.
   */
  public static allocate(inputs: FlowInputs): FlowAllocation {
    const production = this.sanitize(inputs.productionW);
    const consumption = this.sanitize(inputs.consumptionW);
    const gridImport = this.sanitize(inputs.gridImportW);
    const batteryDischarge = this.sanitize(inputs.batteryDischargeW);
    const batteryCharge = this.sanitize(inputs.batteryChargeW);

    // Household: solar -> battery -> grid
    const solarHouse = Math.min(production, consumption);
    const remainingConsumption = consumption - solarHouse;
    const batteryHouse = Math.min(batteryDischarge, remainingConsumption);
    const gridHouse = Math.min(gridImport, remainingConsumption - batteryHouse);

    // Battery charge: solar first, then grid
    const solarBattery = Math.min(production - solarHouse, batteryCharge);
    let gridBattery = Math.min(gridImport - gridHouse, batteryCharge - solarBattery);

    // Surplus to grid: what is left of solar / battery discharge
    let solarGrid = Math.max(0, production - solarHouse - solarBattery);
    let batteryGrid = Math.max(0, batteryDischarge - batteryHouse);

    // Conflict resolution for physically inconsistent inputs (e.g. battery
    // charge and discharge both positive from measurement noise): the shared
    // battery<->grid exchange lane renders one direction only, so the
    // dominant direction wins and the smaller flow is dropped. Runs BEFORE
    // the export cap so the cap cannot flip which direction dominates.
    if (gridBattery > 0 && batteryGrid > 0) {
      if (gridBattery >= batteryGrid) {
        batteryGrid = 0;
      } else {
        gridBattery = 0;
      }
    }

    // Cap the remaining export surplus by the measured export power
    // (export-limited or grid-outage scenarios must not render a flow that
    // physically does not exist). An unknown export power (null, e.g. grid
    // meter missing) does not cap.
    if (inputs.gridExportW !== null && inputs.gridExportW !== undefined) {
      const gridExport = this.sanitize(inputs.gridExportW);
      if (solarGrid + batteryGrid > gridExport) {
        // scale the surplus down proportionally to the measured export
        const scale = gridExport / (solarGrid + batteryGrid);
        solarGrid *= scale;
        batteryGrid *= scale;
      }
    }

    return {
      'solar-house': solarHouse,
      'solar-battery': solarBattery,
      'solar-grid': solarGrid,
      'battery-house': batteryHouse,
      'battery-grid': batteryGrid,
      'grid-battery': gridBattery,
      'grid-house': gridHouse,
    };
  }

  /** True when an edge flow exceeds the configured threshold. */
  public static isActive(flowW: number, thresholdW: number): boolean {
    return this.sanitize(flowW) > Math.max(0, thresholdW);
  }

  /**
   * True when the limits are real (not the app-wide family default) and
   * usable for the speed reference. Shared by `speedReference` and the
   * widget API's `referenceSource` reporting so both can never disagree.
   */
  public static isUsable(limits: PowerLimitsLike | null | undefined): limits is PowerLimitsLike {
    return limits !== null && limits !== undefined
      && limits.source !== 'default'
      && Number.isFinite(limits.charge) && limits.charge > 0
      && Number.isFinite(limits.discharge) && limits.discharge > 0;
  }

  /**
   * Reference power in watts used by the "speed by power" animation style:
   * a flow at the reference power runs at maximum dot speed.
   *
   * Resolved from the battery device's AC power limits. When the limits come
   * from the safe app-wide family default (no real limits were available),
   * the widget falls back to a hardcoded 4600 W so the speeds stay realistic
   * instead of being spread over 46000 W.
   */
  public static speedReference(limits: PowerLimitsLike | null | undefined): number {
    if (!this.isUsable(limits)) {
      return FALLBACK_REFERENCE_W;
    }
    return Math.max(1, Math.min(limits.charge, limits.discharge));
  }

  /**
   * Dot speed in px/s for the "speed by power" style: 10..105 px/s, linear in
   * the flow's share of the reference power (v6 mockup).
   */
  public static dotSpeed(flowW: number, referenceW: number): number {
    const share = this.clampShare(flowW, referenceW);
    return 10 + 95 * share;
  }

  /**
   * Dot radius in px for the "dot size by share" style: 1.6..5 px, scaled
   * with the square root of the flow's share of the strongest active flow so
   * the dot *area* roughly follows the share (v5 mockup).
   */
  public static dotRadius(flowW: number, strongestFlowW: number): number {
    const share = this.clampShare(flowW, strongestFlowW);
    return 1.6 + 3.4 * Math.sqrt(share);
  }

  private static clampShare(value: number, reference: number): number {
    if (!Number.isFinite(reference) || reference <= 0) {
      return 0;
    }
    return Math.min(1, Math.max(0, value / reference));
  }

  /**
   * Live autarky share of the current household consumption in percent —
   * the same quantity as the household device's daily `autarky_capability`
   * (100 × (1 − grid import / consumption)), but instantaneous instead of
   * energy-integrated. The live view makes the time basis implicit, so
   * both deliberately share one term per language.
   *
   * Computed from the grid import (not from the solar/battery house flows)
   * for exact parity with the device formula. Battery coverage counts as
   * grid-independent on both sides regardless of how the battery was
   * charged — same provenance caveat, consistently applied.
   *
   * Returns `null` when there is no measurable consumption (<= 0) — the
   * share is undefined there, never 0 or 100, and the widget renders
   * "- % <term>" to avoid flickering. Both variants clamp to 0-100: this
   * one for display, the device variant via the shared
   * `SonnenMeterDevice.remainingPercentage` helper.
   */
  public static autarkyShare(
    gridImportW: number,
    consumptionW: number,
  ): number | null {
    const consumption = this.sanitize(consumptionW);
    if (consumption <= 0) {
      return null;
    }
    const gridImport = this.sanitize(gridImportW);
    return Math.min(100, Math.max(0, 100 - gridImport / consumption * 100));
  }

  private static sanitize(value: unknown): number {
    const num = typeof value === 'string' ? parseFloat(value) : value;
    if (typeof num !== 'number' || !Number.isFinite(num)) {
      return 0;
    }
    return Math.max(0, num);
  }

}

/**
 * Minimal structural subset of the battery device's resolved AC power limits
 * (`domain/TargetPowerLimits.ts`) to keep this module decoupled from the
 * EMS/target-power feature.
 */
export interface PowerLimitsLike {
  charge: number;
  discharge: number;
  source: string;
}

/** Hardcoded fallback when no real power limits are available (user decision). */
export const FALLBACK_REFERENCE_W = 4600;
