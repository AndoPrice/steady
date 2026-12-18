import type { Absorption, CarbEntry } from './types'

/**
 * How long a meal takes to absorb, in minutes. These are the default
 * fast / medium / slow absorption times used by Loop (LoopKit, MIT licence):
 * fast for juice, sweets and white bread; slow for fatty or high-protein meals
 * such as pizza.
 */
export const ABSORPTION_MINUTES: Record<Absorption, number> = {
  fast: 120,
  medium: 180,
  slow: 240,
}

export const ABSORPTION_LABELS: Record<Absorption, string> = {
  fast: 'Fast (2 h)',
  medium: 'Normal (3 h)',
  slow: 'Slow (4 h)',
}

/** Minutes after eating before glucose starts to rise. */
export const CARB_DELAY_MINUTES = 10

const MINUTE = 60_000

/**
 * Fraction of a meal's carbs not yet absorbed, `minutesSinceMeal` after eating.
 * The model is linear: carbs absorb at a steady rate over the absorption time.
 * It's simple and a little cautious; real absorption varies from meal to meal.
 */
export function carbFractionRemaining(absorption: Absorption, minutesSinceMeal: number): number {
  const t = minutesSinceMeal - CARB_DELAY_MINUTES
  if (t <= 0) return 1
  const total = ABSORPTION_MINUTES[absorption]
  if (t >= total) return 0
  return 1 - t / total
}

/** Carbs on board: grams eaten but not yet absorbed at `now`. */
export function carbsOnBoard(entries: CarbEntry[], now: number): number {
  let total = 0
  for (const entry of entries) {
    if (entry.time > now) continue
    total += entry.grams * carbFractionRemaining(entry.absorption, (now - entry.time) / MINUTE)
  }
  return total
}
