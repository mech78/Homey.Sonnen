/**
 * Pure extraction of the widget flow snapshot from the master battery
 * device's poll data. The master device fans out `sonnenBatterieUpdate`
 * with the status payload on every poll — including the immediate read on
 * device startup — so the widgets can be fed entirely from the master
 * without requiring the derived meter devices to be paired.
 */

/** Shape of the battery's `GET /api/v2/status` response (subset). */
export interface StatusJson {
  Production_W?: number | string | null;
  Consumption_W?: number | string | null;
  GridFeedIn_W?: number | string | null;
  [key: string]: unknown;
}

export interface FlowSnapshot {
  /** Current PV production in watts (>= 0). */
  productionW: number;
  /** Current household consumption in watts (>= 0). */
  consumptionW: number;
  /** Current grid import in watts (>= 0). */
  gridImportW: number;
  /** Current grid export/feed-in in watts (>= 0). */
  gridExportW: number;
}

export class BatteryFlowSnapshot {

  /**
   * Extracts the widget-relevant values from the master device's poll data.
   * The grid feed-in is negative while importing, positive while exporting —
   * the same sign convention the master device itself applies when filling
   * the grid meter capabilities.
   */
  public static extract(statusJson: StatusJson): FlowSnapshot {
    const gridFeedInW = this.number(statusJson.GridFeedIn_W);

    return {
      productionW: this.number(statusJson.Production_W),
      consumptionW: this.number(statusJson.Consumption_W),
      gridImportW: Math.max(0, -gridFeedInW),
      gridExportW: Math.max(0, gridFeedInW),
    };
  }

  private static number(value: unknown): number {
    const parsed = typeof value === 'string' ? parseFloat(value) : value;
    return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
  }

}
