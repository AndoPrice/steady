import { carbFractionRemaining } from './carbs'
import { INSULIN_CURVES, insulinFractionRemaining } from './insulin'
import type { AppData, CarbEntry, GlucoseReading, InsulinDose, Settings } from './types'

/**
 * Made-up example data so the app has something to show before real data is
 * connected. The glucose line is simulated with Steady's own insulin and carb
 * models, so it reacts to the logged meals and doses the way the maths expects.
 */

const MIN = 60_000
const HOUR = 60 * MIN

/** Example numbers only. They must be replaced with the diabetes team's numbers. */
export const EXAMPLE_SETTINGS: Settings = {
  name: 'Mum',
  targetLow: 70,
  targetHigh: 180,
  correctionTarget: 110,
  hypoThreshold: 70,
  ratioBlocks: [
    { start: '06:00', carbRatio: 8, sensitivity: 45 },
    { start: '11:00', carbRatio: 10, sensitivity: 50 },
    { start: '17:00', carbRatio: 10, sensitivity: 50 },
  ],
  rapidInsulin: 'novorapid',
  doseIncrement: 0.5,
  maxBolus: 15,
  reverseCorrection: true,
  confirmedByUser: false,
}

let counter = 0
export const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`

/** A small, repeatable random-number generator, so the demo looks the same each time. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

export function makeDemoData(now = Date.now()): AppData {
  const settings = EXAMPLE_SETTINGS
  const start = now - 26 * HOUR

  // Daily routine: [hour, minute, carbs g, absorption, rapid units]
  const meals: [number, number, number, CarbEntry['absorption'], number][] = [
    [7, 45, 40, 'medium', 4.5],
    [12, 30, 55, 'medium', 5.5],
    [15, 45, 15, 'fast', 1.5], // snack
    [18, 45, 70, 'slow', 7],
  ]
  const carbs: CarbEntry[] = []
  const doses: InsulinDose[] = []

  for (const dayOffset of [-2, -1, 0]) {
    const day = new Date(now)
    day.setDate(day.getDate() + dayOffset)
    for (const [h, m, grams, absorption, units] of meals) {
      const t = new Date(day)
      t.setHours(h, m, 0, 0)
      const time = t.getTime()
      if (time < start || time > now) continue
      carbs.push({ id: newId(), time, grams, absorption })
      if (units > 0) doses.push({ id: newId(), time: time - 5 * MIN, units, kind: 'rapid' })
    }
    const night = new Date(day)
    night.setHours(22, 0, 0, 0)
    if (night.getTime() >= start && night.getTime() <= now) {
      doses.push({ id: newId(), time: night.getTime(), units: 14, kind: 'long' })
    }
  }

  // Simulate a Libre-style reading every 5 minutes for the last 24 hours.
  const curve = INSULIN_CURVES[settings.rapidInsulin]
  const sensitivity = 54 // mg/dL per unit
  const carbRatio = 10 // g per unit
  const carbEffect = sensitivity / carbRatio // mg/dL per gram
  const rand = seeded(42)
  const readings: GlucoseReading[] = []
  let drift = 0
  const firstReading = Math.ceil((now - 24 * HOUR) / (5 * MIN)) * 5 * MIN
  for (let t = firstReading; t <= now - 2 * MIN; t += 5 * MIN) {
    let mgdl = 122
    for (const c of carbs) {
      if (c.time > t) continue
      mgdl += c.grams * carbEffect * (1 - carbFractionRemaining(c.absorption, (t - c.time) / MIN))
    }
    for (const d of doses) {
      if (d.kind !== 'rapid' || d.time > t) continue
      mgdl -= d.units * sensitivity * (1 - insulinFractionRemaining(curve, (t - d.time) / MIN))
    }
    // A gentle overnight rise and some sensor noise.
    const hour = new Date(t).getHours()
    if (hour >= 3 && hour < 7) mgdl += (((hour - 3) * 60 + new Date(t).getMinutes()) / 240) * 18
    drift = drift * 0.9 + (rand() - 0.5) * 4.5
    mgdl += drift
    readings.push({ id: newId(), time: t, mgdl: Math.round(Math.min(400, Math.max(40, mgdl))), source: 'cgm' })
  }

  // Two finger-prick checks.
  for (const hoursAgo of [5.5, 15]) {
    const t = now - hoursAgo * HOUR
    const nearest = readings.reduce((a, b) => (Math.abs(b.time - t) < Math.abs(a.time - t) ? b : a), readings[0])
    if (nearest) readings.push({ id: newId(), time: t, mgdl: nearest.mgdl + 5, source: 'fingerprick' })
  }

  return { version: 2, settings, readings, carbs, doses, demo: true }
}

export function emptyData(settings: Settings = EXAMPLE_SETTINGS): AppData {
  return { version: 2, settings, readings: [], carbs: [], doses: [], demo: false }
}
