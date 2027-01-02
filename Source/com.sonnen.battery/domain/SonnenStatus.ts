/**
 * Shape of the battery's `GET /api/v2/status` response (the subset the app
 * reads). Values stay loosely typed: the API serves numbers as strings on
 * some system generations, and the bus payload must tolerate that —
 * consumers coerce explicitly before arithmetic.
 */
export interface SonnenStatusJson {
  Production_W?: number | string | null;
  Consumption_W?: number | string | null;
  GridFeedIn_W?: number | string | null;
  Pac_total_W?: number | string | null;
  USOC?: number | string | null;
  BatteryCharging?: boolean | null;
  BatteryDischarging?: boolean | null;
  [key: string]: unknown;
}
