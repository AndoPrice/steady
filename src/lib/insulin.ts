import type { InsulinDose, RapidInsulinType } from './types'

/**
 * How a rapid-acting insulin works over time, in minutes.
 * - delay: time before it starts acting
 * - peak: when it acts hardest
 * - duration: how long it acts in total, counted from the end of the delay
 *
 * The values match the presets used by Loop, the open-source automated insulin
 * delivery app (LoopKit, MIT licence).
 */
export interface InsulinCurve {
  label: string
  delay: number
  peak: number
  duration: number
}

export const INSULIN_CURVES: Record<RapidInsulinType, InsulinCurve> = {
  novorapid: { label: 'NovoRapid / Trurapi', delay: 10, peak: 75, duration: 360 },
  humalog: { label: 'Humalog / Admelog', delay: 10, peak: 75, duration: 360 },
  apidra: { label: 'Apidra', delay: 10, peak: 75, duration: 360 },
  fiasp: { label: 'Fiasp', delay: 10, peak: 55, duration: 360 },
  lyumjev: { label: 'Lyumjev', delay: 10, peak: 55, duration: 360 },
}

const MINUTE = 60_000

/**
 * The exponential insulin action model, as published in LoopKit's
 * ExponentialInsulinModel. Returns the shape constants for a curve.
 */
function shape(curve: InsulinCurve) {
  const td = curve.duration
  const tp = curve.peak
  const tau = (tp * (1 - tp / td)) / (1 - (2 * tp) / td)
  const a = (2 * tau) / td
  const S = 1 / (1 - a + (1 + a) * Math.exp(-td / tau))
  return { td, tau, a, S }
}

/**
 * Fraction of a rapid-acting dose still to act, from 1 (just injected)
 * to 0 (finished), `minutesSinceDose` after injecting.
 */
export function insulinFractionRemaining(curve: InsulinCurve, minutesSinceDose: number): number {
  const t = minutesSinceDose - curve.delay
  if (t <= 0) return 1
  if (t >= curve.duration) return 0
  const { td, tau, a, S } = shape(curve)
  const used = S * (1 - a) * ((t ** 2 / (tau * td * (1 - a)) - t / tau - 1) * Math.exp(-t / tau) + 1)
  return Math.min(1, Math.max(0, 1 - used))
}

/**
 * Insulin on board: units of rapid-acting insulin still working at `now`.
 * Long-acting (background) insulin is left out on purpose: it covers the
 * body's background needs, not food or highs.
 */
export function insulinOnBoard(doses: InsulinDose[], now: number, curve: InsulinCurve): number {
  let total = 0
  for (const dose of doses) {
    if (dose.kind !== 'rapid' || dose.time > now) continue
    total += dose.units * insulinFractionRemaining(curve, (now - dose.time) / MINUTE)
  }
  return total
}

/** Total minutes a rapid dose can still affect glucose. */
export function insulinEffectMinutes(curve: InsulinCurve): number {
  return curve.delay + curve.duration
}
