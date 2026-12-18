// Core data types for Steady. All glucose values are in mg/dL.
// All times are JavaScript timestamps (milliseconds since 1970).

export type GlucoseSource = 'cgm' | 'fingerprick'

export interface GlucoseReading {
  id: string
  time: number
  /** Glucose in mg/dL. */
  mgdl: number
  source: GlucoseSource
}

/** How quickly a meal's carbs are absorbed. */
export type Absorption = 'fast' | 'medium' | 'slow'

export interface CarbEntry {
  id: string
  time: number
  grams: number
  absorption: Absorption
}

/** Rapid-acting (meal and correction) or long-acting (background) insulin. */
export type InsulinKind = 'rapid' | 'long'

export interface InsulinDose {
  id: string
  time: number
  units: number
  kind: InsulinKind
  /** True when the amount came from Steady's dose calculator. */
  calculated?: boolean
}

export type RapidInsulinType = 'novorapid' | 'humalog' | 'apidra' | 'fiasp' | 'lyumjev'

/**
 * Ratios that apply from a time of day until the next block starts.
 * Many people have a different ratio at breakfast, for example.
 */
export interface RatioBlock {
  /** Start time, "HH:MM" in 24-hour clock. */
  start: string
  /** Grams of carbohydrate covered by 1 unit of rapid insulin. */
  carbRatio: number
  /** How far 1 unit of rapid insulin lowers glucose, in mg/dL. */
  sensitivity: number
}

export interface Settings {
  name: string
  /** Target range shown on the graph and used for time-in-range, in mg/dL. */
  targetLow: number
  targetHigh: number
  /** The level a correction dose aims for, in mg/dL. */
  correctionTarget: number
  /** Below this (mg/dL), the calculator suggests no insulin. */
  hypoThreshold: number
  ratioBlocks: RatioBlock[]
  rapidInsulin: RapidInsulinType
  /** Smallest step their pen can dial: 0.5 or 1 unit. */
  doseIncrement: 0.5 | 1
  /** The calculator never suggests more than this in one dose. */
  maxBolus: number
  /** When glucose is below the correction target, reduce the food dose. */
  reverseCorrection: boolean
  /** The person confirmed these numbers come from their diabetes team. */
  confirmedByUser: boolean
}

export interface AppData {
  version: 2
  settings: Settings
  readings: GlucoseReading[]
  carbs: CarbEntry[]
  doses: InsulinDose[]
  /** True while the app shows made-up example data. */
  demo: boolean
}
