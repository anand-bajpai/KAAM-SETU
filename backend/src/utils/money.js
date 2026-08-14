/**
 * ============================================================
 * MONEY UTILITIES — PHASE 5B-1
 * ============================================================
 *
 * Single source of truth for how monetary values are rounded across
 * the backend. INR has 2 decimal places (paise), so every stored
 * money value is rounded to 2 decimals here — nowhere else — so a
 * commission calculated in the webhook handler can never round
 * differently than the exact same calculation done in the verify
 * handler or the cash-collection handler.
 * ============================================================
 */

/**
 * Rounds a number to 2 decimal places using a small epsilon nudge to
 * avoid classic binary floating point issues (e.g. 1.005 -> 1 instead
 * of 1.01 with a naive Math.round(x * 100) / 100).
 */
export function roundMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round((number + Number.EPSILON) * 100) / 100;
}

/**
 * The ONE place the commission formula is implemented (spec section 5/6):
 *
 *   commissionAmount = amount * commissionRate / 100
 *   workerAmount     = amount - commissionAmount
 *
 * Both results are rounded to 2 decimals independently is avoided —
 * workerAmount is derived from the *rounded* commissionAmount so the
 * two numbers always add back up exactly to the (rounded) gross
 * amount, with no stray paisa lost to rounding drift.
 */
export function computeCommissionBreakdown(amount, commissionRatePercent) {
  const grossAmount = roundMoney(amount);
  const rate = Number(commissionRatePercent) || 0;

  const rawCommission = (grossAmount * rate) / 100;
  const commissionAmount = roundMoney(rawCommission);
  const workerAmount = roundMoney(grossAmount - commissionAmount);

  return { grossAmount, commissionAmount, workerAmount };
}

export default { roundMoney, computeCommissionBreakdown };
