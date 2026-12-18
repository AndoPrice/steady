import type { GlucoseReading, Settings } from './types'

/** Glucose in mg/dL, as a whole number. */
export const glucose = (n: number) => `${Math.round(n)}`

/** Units without a pointless ".0", e.g. 4 u, 4.5 u. */
export const units = (n: number) => {
  const r = Math.round(n * 10) / 10
  return Number.isInteger(r) ? `${r}` : r.toFixed(1)
}

export const clock = (time: number) =>
  new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

export function ago(time: number, now: number): string {
  const mins = Math.round((now - time) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} h ${mins % 60} min ago`
  return new Date(time).toLocaleDateString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
}

export type GlucoseStatus = 'low' | 'in-range' | 'high'

export function glucoseStatus(value: number, s: Settings): GlucoseStatus {
  if (value < s.targetLow) return 'low'
  if (value > s.targetHigh) return 'high'
  return 'in-range'
}

export const STATUS_LABEL: Record<GlucoseStatus, string> = {
  low: 'Low',
  'in-range': 'In range',
  high: 'High',
}

/**
 * Trend over the last ~15 minutes of sensor readings, in mg/dL per minute,
 * turned into an arrow like the Libre app shows (1 and 2 mg/dL per minute
 * are the Libre's thresholds).
 */
export function trend(readings: GlucoseReading[], now: number): { arrow: string; label: string } | undefined {
  const cgm = readings
    .filter((r) => r.source === 'cgm' && r.time <= now && now - r.time < 20 * 60_000)
    .sort((a, b) => a.time - b.time)
  if (cgm.length < 2) return undefined
  const first = cgm[0]
  const last = cgm[cgm.length - 1]
  const minutes = (last.time - first.time) / 60_000
  if (minutes < 5) return undefined
  const rate = (last.mgdl - first.mgdl) / minutes
  if (rate > 2) return { arrow: '↑', label: 'Rising fast' }
  if (rate > 1) return { arrow: '↗', label: 'Rising' }
  if (rate < -2) return { arrow: '↓', label: 'Falling fast' }
  if (rate < -1) return { arrow: '↘', label: 'Falling' }
  return { arrow: '→', label: 'Stable' }
}

export function latestReading(readings: GlucoseReading[], now: number): GlucoseReading | undefined {
  return readings
    .filter((r) => r.time <= now)
    .reduce<GlucoseReading | undefined>((best, r) => (!best || r.time > best.time ? r : best), undefined)
}
