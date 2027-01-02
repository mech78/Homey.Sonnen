import { SiteLimitsResponse } from '../domain/TargetPowerLimits';

/**
 * Reads the site power limits through a short-lived TTL cache: the limits
 * change rarely, but the endpoint is read on every poll cycle. A failed read
 * (older systems do not serve the endpoint at all) is remembered as `null`,
 * so the caller's fallback — the inverter power limit — applies without
 * re-requesting the endpoint on every cycle.
 */
export class SiteLimitsCache {

  private cache: { data: SiteLimitsResponse | null; fetchedAt: number } | null = null;

  constructor(
    private readonly fetchSiteLimits: () => Promise<SiteLimitsResponse>,
    private readonly ttlMillis: number,
    private readonly onMiss?: (error: unknown) => void,
  ) {
  }

  /**
   * Returns the cached site limits, refreshing them when the TTL has expired.
   * `null` means "no site limits available" — callers fall back to the
   * inverter power limit.
   */
  public async get(): Promise<SiteLimitsResponse | null> {
    const now = Date.now();
    if (this.cache && (now - this.cache.fetchedAt) < this.ttlMillis) {
      return this.cache.data;
    }

    try {
      const data = await this.fetchSiteLimits();
      this.cache = { data, fetchedAt: now };
      return data;
    } catch (error) {
      this.onMiss?.(error);
      this.cache = { data: null, fetchedAt: now };
      return null;
    }
  }

  /** Replaces the cached entry. Test hook. */
  public prime(data: SiteLimitsResponse | null, fetchedAt: number): void {
    this.cache = { data, fetchedAt };
  }

  /** Drops the cached entry so the next get() re-fetches. Test hook. */
  public clear(): void {
    this.cache = null;
  }

}
