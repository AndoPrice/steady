import { INSULIN_CURVES, insulinOnBoard } from './insulin'
import type { GlucoseReading, InsulinDose, RatioBlock, Settings } from './types'

/**
 * Steady's dose calculator.
 *
 * It uses the standard formulas taught on Type 1 education courses (all glucose in mg/dL):
 *
 *   food dose        = carbs ÷ carb ratio
 *   correction dose  = (glucose − correction target) ÷ sensitivity
 *   active insulin   = rapid insulin from earlier doses still working
 *
 * Active insulin only reduces the correction part. It never reduces the food
 * part, because earlier food doses are still busy covering earlier food. This
 * is the same rule that insulin pumps such as Omnipod and Accu-Chek follow.
 *
 * Safety rules:
 * - no suggestion until the person confirms their numbers came from their diabetes team
 * - no insulin at all when glucose is below the hypo threshold
 * - no correction without a glucose reading from the last 15 minutes
 * - the dose is rounded DOWN to what the pen can dial, never up
 * - a dose never goes above the maximum set in Settings
 * - a warning if rapid insulin was logged in the last 30 minutes (possible double dose)
 */

export const READING_MAX_AGE_MINUTES = 15
export const RECENT_DOSE_MINUTES = 30
export const LARGE_MEAL_GRAMS = 150
export const MAX_CARBS_GRAMS = 400

const MINUTE = 60_000

export type BlockReason = 'settings-not-confirmed' | 'settings-invalid' | 'low-glucose' | 'invalid-carbs'

export interface BolusStep {
  label: string
  detail: string
  units: number
}

export interface BolusResult {
  ok: boolean
  blockReason?: BlockReason
  /** Plain-English explanation when ok is false. */
  blockMessage?: string
  block?: RatioBlock
  glucoseUsed?: GlucoseReading
  foodDose: number
  correctionDose: number
  activeInsulin: number
  activeInsulinUsed: number
  /** Before rounding and the maximum-dose cap. */
  exactTotal: number
  /** The suggestion shown to the person. */
  suggested: number
  cappedAtMax: boolean
  steps: BolusStep[]
  warnings: string[]
}

export interface BolusInput {
  now: number
  carbsGrams: number
  readings: GlucoseReading[]
  doses: InsulinDose[]
  settings: Settings
}

/** Converts "HH:MM" to minutes after midnight. */
function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** The ratio block in force at `time` (local clock). */
export function activeRatioBlock(blocks: RatioBlock[], time: number): RatioBlock | undefined {
  if (blocks.length === 0) return undefined
  const sorted = [...blocks].sort((a, b) => minutesOfDay(a.start) - minutesOfDay(b.start))
  const d = new Date(time)
  const now = d.getHours() * 60 + d.getMinutes()
  let current = sorted[sorted.length - 1] // before the first block of the day, the last one carries over
  for (const block of sorted) {
    if (minutesOfDay(block.start) <= now) current = block
  }
  return current
}

/** Rounds down to the pen's increment, avoiding floating-point slips such as 2.9999. */
export function roundDown(units: number, increment: number): number {
  if (units <= 0) return 0
  return Math.floor(units / increment + 1e-9) * increment
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1)
const gl = (n: number) => `${Math.round(n)}`

function emptyResult(blockReason: BlockReason, blockMessage: string): BolusResult {
  return {
    ok: false,
    blockReason,
    blockMessage,
    foodDose: 0,
    correctionDose: 0,
    activeInsulin: 0,
    activeInsulinUsed: 0,
    exactTotal: 0,
    suggested: 0,
    cappedAtMax: false,
    steps: [],
    warnings: [],
  }
}

export function settingsProblems(s: Settings): string[] {
  const problems: string[] = []
  if (s.ratioBlocks.length === 0) problems.push('Add at least one carb ratio.')
  for (const b of s.ratioBlocks) {
    if (!/^\d{2}:\d{2}$/.test(b.start)) problems.push(`Ratio start time "${b.start}" should look like 07:00.`)
    if (!(b.carbRatio > 0)) problems.push('Every carb ratio must be more than 0.')
    if (!(b.sensitivity > 0)) problems.push('Every sensitivity must be more than 0.')
  }
  // These ranges also catch numbers typed in the other unit by mistake (e.g. a sensitivity
  // of 2.5), which would make corrections 18 times too big.
  for (const b of s.ratioBlocks) {
    if (b.sensitivity > 0 && (b.sensitivity < 10 || b.sensitivity > 400)) {
      problems.push(`A sensitivity of ${b.sensitivity} looks wrong. It should be in mg/dL, usually between 20 and 150.`)
    }
    if (b.carbRatio > 0 && (b.carbRatio < 1 || b.carbRatio > 150)) {
      problems.push(`A carb ratio of ${b.carbRatio} g per unit looks wrong.`)
    }
  }
  if (!(s.maxBolus > 0 && s.maxBolus <= 50)) problems.push('Maximum dose must be between 0.5 and 50 units.')
  if (!(s.hypoThreshold >= 50 && s.hypoThreshold <= 100)) problems.push('Hypo level should be between 50 and 100 mg/dL.')
  if (!(s.correctionTarget >= 70 && s.correctionTarget <= 200)) problems.push('Correction target should be between 70 and 200 mg/dL.')
  if (!(s.correctionTarget > s.hypoThreshold)) problems.push('Correction target must be above the hypo level.')
  if (!(s.targetLow >= 50 && s.targetHigh <= 300 && s.targetLow < s.targetHigh)) {
    problems.push('Target range should be in mg/dL, with low below high (for example 70 to 180).')
  }
  return problems
}

export function calculateBolus(input: BolusInput): BolusResult {
  const { now, carbsGrams, readings, doses, settings } = input

  const problems = settingsProblems(settings)
  if (problems.length > 0) {
    return emptyResult('settings-invalid', problems.join(' '))
  }
  if (!settings.confirmedByUser) {
    return emptyResult(
      'settings-not-confirmed',
      'Enter the ratios from your diabetes team in Settings and confirm them before using the calculator.',
    )
  }
  if (!Number.isFinite(carbsGrams) || carbsGrams < 0 || carbsGrams > MAX_CARBS_GRAMS) {
    return emptyResult('invalid-carbs', `Carbs must be between 0 and ${MAX_CARBS_GRAMS} g.`)
  }

  const warnings: string[] = []
  const block = activeRatioBlock(settings.ratioBlocks, now)!

  // Latest glucose reading that isn't from the future.
  const latest = readings
    .filter((r) => r.time <= now)
    .reduce<GlucoseReading | undefined>((best, r) => (!best || r.time > best.time ? r : best), undefined)
  const ageMinutes = latest ? (now - latest.time) / MINUTE : Infinity
  const glucose = ageMinutes <= READING_MAX_AGE_MINUTES ? latest : undefined

  if (glucose && glucose.mgdl < settings.hypoThreshold) {
    return {
      ...emptyResult(
        'low-glucose',
        `Your glucose is ${gl(glucose.mgdl)} mg/dL, below ${gl(settings.hypoThreshold)}. Treat the low first, as your diabetes team showed you, and don't take insulin now.`,
      ),
      glucoseUsed: glucose,
    }
  }

  const steps: BolusStep[] = []

  // 1. Food
  const foodDose = carbsGrams / block.carbRatio
  if (carbsGrams > 0) {
    steps.push({
      label: 'Food',
      detail: `${carbsGrams} g ÷ ${block.carbRatio} g per unit`,
      units: foodDose,
    })
  }
  if (carbsGrams > LARGE_MEAL_GRAMS) {
    warnings.push(`${carbsGrams} g is a large amount. Double-check the carb count.`)
  }

  // 2. Correction
  let correctionDose = 0
  if (glucose) {
    const raw = (glucose.mgdl - settings.correctionTarget) / block.sensitivity
    correctionDose = raw < 0 && !settings.reverseCorrection ? 0 : raw
    if (correctionDose !== 0) {
      steps.push({
        label: correctionDose > 0 ? 'Correction' : 'Below target',
        detail: `(${gl(glucose.mgdl)} − ${gl(settings.correctionTarget)}) ÷ ${block.sensitivity} mg/dL per unit`,
        units: correctionDose,
      })
    }
  } else {
    warnings.push(
      latest
        ? `Your last glucose reading is ${Math.round(ageMinutes)} minutes old. This dose covers food only. Check your glucose to include a correction.`
        : 'No glucose reading yet. This dose covers food only. Check your glucose to include a correction.',
    )
  }

  // 3. Active insulin (reduces the correction only)
  const curve = INSULIN_CURVES[settings.rapidInsulin]
  const activeInsulin = insulinOnBoard(doses, now, curve)
  let activeInsulinUsed = 0
  if (correctionDose > 0 && activeInsulin > 0) {
    activeInsulinUsed = Math.min(activeInsulin, correctionDose)
    steps.push({
      label: 'Insulin still working',
      detail: `${fmt(activeInsulin)} u from earlier doses${activeInsulinUsed < activeInsulin ? ` (only ${fmt(activeInsulinUsed)} u taken off the correction)` : ''}`,
      units: -activeInsulinUsed,
    })
  }
  if (glucose && glucose.mgdl < settings.correctionTarget && activeInsulin >= 0.5) {
    warnings.push(
      `You're below your target and ${fmt(activeInsulin)} u of insulin is still working. Take extra care with this dose.`,
    )
  }

  // 4. Recent dose check
  const recent = doses.filter(
    (d) => d.kind === 'rapid' && d.time <= now && now - d.time < RECENT_DOSE_MINUTES * MINUTE,
  )
  if (recent.length > 0) {
    const mins = Math.round((now - Math.max(...recent.map((d) => d.time))) / MINUTE)
    const units = recent.reduce((sum, d) => sum + d.units, 0)
    warnings.push(`You logged ${fmt(units)} u of rapid insulin ${mins} minutes ago. Make sure this isn't a double dose.`)
  }

  // 5. Total, rounding and cap
  const exactTotal = Math.max(0, foodDose + correctionDose - activeInsulinUsed)
  let suggested = roundDown(exactTotal, settings.doseIncrement)
  let cappedAtMax = false
  if (suggested > settings.maxBolus) {
    suggested = roundDown(settings.maxBolus, settings.doseIncrement)
    cappedAtMax = true
    warnings.push(
      `The sums come to ${fmt(exactTotal)} u, which is more than your maximum of ${fmt(settings.maxBolus)} u. The suggestion is capped. Check with your diabetes team if you think you need more.`,
    )
  }

  return {
    ok: true,
    block,
    glucoseUsed: glucose,
    foodDose,
    correctionDose,
    activeInsulin,
    activeInsulinUsed,
    exactTotal,
    suggested,
    cappedAtMax,
    steps,
    warnings,
  }
}
