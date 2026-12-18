import { describe, expect, it } from 'vitest'
import { activeRatioBlock, calculateBolus, roundDown } from './bolus'
import { carbFractionRemaining, carbsOnBoard } from './carbs'
import { INSULIN_CURVES, insulinFractionRemaining, insulinOnBoard } from './insulin'
import type { GlucoseReading, InsulinDose, Settings } from './types'

const MIN = 60_000
const novorapid = INSULIN_CURVES.novorapid
const fiasp = INSULIN_CURVES.fiasp

// 12:00 local time on a fixed day, so the ratio blocks below are predictable.
const NOON = new Date(2026, 11, 18, 12, 0).getTime()

const settings: Settings = {
  name: 'Test',
  targetLow: 70,
  targetHigh: 180,
  correctionTarget: 110,
  hypoThreshold: 70,
  ratioBlocks: [
    { start: '06:00', carbRatio: 8, sensitivity: 40 },
    { start: '11:00', carbRatio: 10, sensitivity: 45 },
    { start: '17:00', carbRatio: 12, sensitivity: 50 },
  ],
  rapidInsulin: 'novorapid',
  doseIncrement: 0.5,
  maxBolus: 15,
  reverseCorrection: true,
  confirmedByUser: true,
}

const reading = (mgdl: number, minutesAgo = 2): GlucoseReading => ({
  id: 'r',
  time: NOON - minutesAgo * MIN,
  mgdl,
  source: 'cgm',
})
const rapid = (units: number, minutesAgo: number): InsulinDose => ({
  id: `d${minutesAgo}`,
  time: NOON - minutesAgo * MIN,
  units,
  kind: 'rapid',
})

describe('insulin action curve', () => {
  it('starts at 100% and ends at 0%', () => {
    expect(insulinFractionRemaining(novorapid, 0)).toBe(1)
    expect(insulinFractionRemaining(novorapid, 10)).toBe(1) // still in the 10-minute delay
    expect(insulinFractionRemaining(novorapid, 370)).toBe(0)
    expect(insulinFractionRemaining(novorapid, 1000)).toBe(0)
  })

  it('only ever goes down over time', () => {
    let previous = 1
    for (let t = 0; t <= 400; t += 5) {
      const now = insulinFractionRemaining(novorapid, t)
      expect(now).toBeLessThanOrEqual(previous + 1e-12)
      previous = now
    }
  })

  it('matches the published exponential model at known points', () => {
    // About half is left 2 hours after injecting NovoRapid with this model.
    const at2h = insulinFractionRemaining(novorapid, 120)
    expect(at2h).toBeGreaterThan(0.45)
    expect(at2h).toBeLessThan(0.55)
    // Faster insulins (Fiasp) have less left at the same point.
    expect(insulinFractionRemaining(fiasp, 120)).toBeLessThan(at2h)
  })

  it('ignores long-acting insulin and future doses in insulin on board', () => {
    const doses: InsulinDose[] = [
      { id: 'a', time: NOON, units: 4, kind: 'rapid' },
      { id: 'b', time: NOON - 60 * MIN, units: 14, kind: 'long' },
      { id: 'c', time: NOON + 30 * MIN, units: 5, kind: 'rapid' },
    ]
    expect(insulinOnBoard(doses, NOON, novorapid)).toBe(4)
  })
})

describe('carb absorption', () => {
  it('absorbs in a straight line after a 10-minute delay', () => {
    expect(carbFractionRemaining('medium', 0)).toBe(1)
    expect(carbFractionRemaining('medium', 10)).toBe(1)
    expect(carbFractionRemaining('medium', 100)).toBeCloseTo(0.5) // 90 of 180 minutes
    expect(carbFractionRemaining('medium', 190)).toBe(0)
    expect(carbFractionRemaining('fast', 70)).toBeCloseTo(0.5) // 60 of 120 minutes
  })

  it('adds up carbs on board across meals', () => {
    const cob = carbsOnBoard(
      [
        { id: 'a', time: NOON - 100 * MIN, grams: 60, absorption: 'medium' },
        { id: 'b', time: NOON - 5 * MIN, grams: 20, absorption: 'fast' },
      ],
      NOON,
    )
    expect(cob).toBeCloseTo(30 + 20)
  })
})

describe('ratio blocks and rounding', () => {
  it('picks the block for the time of day', () => {
    expect(activeRatioBlock(settings.ratioBlocks, NOON)?.carbRatio).toBe(10)
    expect(activeRatioBlock(settings.ratioBlocks, new Date(2026, 11, 18, 7, 30).getTime())?.carbRatio).toBe(8)
    // 02:00 is before the first block, so the evening block carries over.
    expect(activeRatioBlock(settings.ratioBlocks, new Date(2026, 11, 18, 2, 0).getTime())?.carbRatio).toBe(12)
  })

  it('always rounds down to what the pen can dial', () => {
    expect(roundDown(4.99, 0.5)).toBe(4.5)
    expect(roundDown(3, 0.5)).toBe(3)
    expect(roundDown(0.3 + 0.6 + 2.1, 0.5)).toBe(3) // floating-point safe
    expect(roundDown(4.99, 1)).toBe(4)
    expect(roundDown(-2, 0.5)).toBe(0)
  })
})

describe('dose calculator', () => {
  const base = { now: NOON, readings: [] as GlucoseReading[], doses: [] as InsulinDose[], settings }

  it('works out a plain food dose', () => {
    const r = calculateBolus({ ...base, carbsGrams: 60, readings: [reading(110)] })
    expect(r.ok).toBe(true)
    expect(r.foodDose).toBe(6) // 60 g ÷ 10
    expect(r.correctionDose).toBe(0)
    expect(r.suggested).toBe(6)
  })

  it('adds a correction when high', () => {
    // (200 − 110) ÷ 45 = 2 units
    const r = calculateBolus({ ...base, carbsGrams: 60, readings: [reading(200)] })
    expect(r.correctionDose).toBeCloseTo(2)
    expect(r.suggested).toBe(8)
  })

  it('takes active insulin off the correction only, never the food dose', () => {
    // 4 u injected 1 hour ago; plenty still working, more than the 2 u correction.
    const r = calculateBolus({ ...base, carbsGrams: 60, readings: [reading(200)], doses: [rapid(4, 60)] })
    expect(r.activeInsulin).toBeGreaterThan(2)
    expect(r.activeInsulinUsed).toBeCloseTo(2)
    expect(r.suggested).toBe(6) // the food dose is untouched
  })

  it('reduces the food dose when below target (reverse correction)', () => {
    // (92 − 110) ÷ 45 = −0.4 → 6 − 0.4 = 5.6 → rounded down to 5.5
    const r = calculateBolus({ ...base, carbsGrams: 60, readings: [reading(92)] })
    expect(r.correctionDose).toBeCloseTo(-0.4)
    expect(r.suggested).toBe(5.5)
  })

  it('keeps the full food dose when reverse correction is turned off', () => {
    const r = calculateBolus({
      ...base,
      carbsGrams: 60,
      readings: [reading(92)],
      settings: { ...settings, reverseCorrection: false },
    })
    expect(r.suggested).toBe(6)
  })

  it('refuses to suggest insulin when low', () => {
    const r = calculateBolus({ ...base, carbsGrams: 60, readings: [reading(63)] })
    expect(r.ok).toBe(false)
    expect(r.blockReason).toBe('low-glucose')
    expect(r.suggested).toBe(0)
  })

  it('refuses until the settings are confirmed', () => {
    const r = calculateBolus({
      ...base,
      carbsGrams: 60,
      readings: [reading(140)],
      settings: { ...settings, confirmedByUser: false },
    })
    expect(r.ok).toBe(false)
    expect(r.blockReason).toBe('settings-not-confirmed')
  })

  it('refuses with impossible settings', () => {
    const r = calculateBolus({
      ...base,
      carbsGrams: 60,
      settings: { ...settings, ratioBlocks: [{ start: '00:00', carbRatio: 0, sensitivity: 45 }] },
    })
    expect(r.ok).toBe(false)
    expect(r.blockReason).toBe('settings-invalid')
  })

  it('skips the correction when the reading is too old', () => {
    const r = calculateBolus({ ...base, carbsGrams: 60, readings: [reading(270, 40)] })
    expect(r.correctionDose).toBe(0)
    expect(r.suggested).toBe(6)
    expect(r.warnings.join(' ')).toMatch(/40 minutes old/)
  })

  it('does not block on an old low reading, but ignores it', () => {
    const r = calculateBolus({ ...base, carbsGrams: 30, readings: [reading(58, 60)] })
    expect(r.ok).toBe(true)
    expect(r.suggested).toBe(3)
  })

  it('caps the dose at the maximum', () => {
    const r = calculateBolus({ ...base, carbsGrams: 300, readings: [reading(110)] })
    expect(r.exactTotal).toBe(30)
    expect(r.suggested).toBe(15)
    expect(r.cappedAtMax).toBe(true)
  })

  it('warns about a possible double dose', () => {
    const r = calculateBolus({ ...base, carbsGrams: 40, readings: [reading(126)], doses: [rapid(4, 10)] })
    expect(r.warnings.join(' ')).toMatch(/double dose/)
  })

  it('never suggests a negative dose', () => {
    const r = calculateBolus({ ...base, carbsGrams: 0, readings: [reading(81)] })
    expect(r.suggested).toBe(0)
  })

  it('refuses numbers that look like they were typed in the wrong unit', () => {
    const wrongSensitivity = calculateBolus({
      ...base,
      carbsGrams: 60,
      readings: [reading(200)],
      settings: { ...settings, ratioBlocks: [{ start: '00:00', carbRatio: 10, sensitivity: 2.5 }] },
    })
    expect(wrongSensitivity.ok).toBe(false)
    expect(wrongSensitivity.blockReason).toBe('settings-invalid')
    const wrongTargets = calculateBolus({
      ...base,
      carbsGrams: 60,
      settings: { ...settings, targetLow: 3.9, targetHigh: 10, correctionTarget: 6, hypoThreshold: 4 },
    })
    expect(wrongTargets.ok).toBe(false)
  })

  it('rejects impossible carb amounts', () => {
    expect(calculateBolus({ ...base, carbsGrams: -5 }).ok).toBe(false)
    expect(calculateBolus({ ...base, carbsGrams: 5000 }).ok).toBe(false)
    expect(calculateBolus({ ...base, carbsGrams: Number.NaN }).ok).toBe(false)
  })
})
