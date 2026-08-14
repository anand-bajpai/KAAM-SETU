/**
 * ============================================================
 * COMMISSION CONFIGURATION — PHASE 5B-1
 * ============================================================
 *
 * Single source of truth for the platform commission percentage.
 * Controllers/services must NEVER read `process.env.PLATFORM_COMMISSION_PERCENT`
 * directly or hardcode a percentage — they call getPlatformCommissionRate()
 * from here, same way payment.controller.js only ever goes through
 * config/razorpay.js for gateway config.
 *
 * The rate is read fresh on every call (not cached at module load) so
 * an operator can update the env var and restart the process without
 * a code change — but whatever value was in effect at the moment a
 * given payment's commission was calculated is then frozen onto that
 * Payment document forever (see commission.service.js) — changing
 * this env var never rewrites history.
 * ============================================================
 */

const DEFAULT_COMMISSION_PERCENT = 10;

/**
 * Reads PLATFORM_COMMISSION_PERCENT from the environment and validates
 * it is a finite number in [0, 100]. Fails SAFE, not loud: an
 * unset/malformed/out-of-range value falls back to the documented
 * default and logs an error, rather than crashing every payment
 * verification/webhook/cash-collection request in production because
 * of a bad .env value.
 */
export function getPlatformCommissionRate() {
  const raw = process.env.PLATFORM_COMMISSION_PERCENT;

  if (raw === undefined || raw === null || raw === "") {
    return DEFAULT_COMMISSION_PERCENT;
  }

  const parsed = Number(raw);

  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    console.error(
      `[Commission] Invalid PLATFORM_COMMISSION_PERCENT="${raw}" — must be a finite number between 0 and 100. Falling back to ${DEFAULT_COMMISSION_PERCENT}%.`
    );
    return DEFAULT_COMMISSION_PERCENT;
  }

  return parsed;
}

export default getPlatformCommissionRate;
