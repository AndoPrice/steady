import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { ABSORPTION_MINUTES, CARB_DELAY_MINUTES, carbsOnBoard } from '../lib/carbs'
import { clock, glucose, units } from '../lib/format'
import { INSULIN_CURVES, insulinEffectMinutes, insulinOnBoard } from '../lib/insulin'
import type { CarbEntry, GlucoseReading, InsulinDose, Settings } from '../lib/types'

interface Props {
  readings: GlucoseReading[]
  carbs: CarbEntry[]
  doses: InsulinDose[]
  settings: Settings
  now: number
  hours: number
}

const MIN = 60_000
const HOUR = 60 * MIN

// Vertical layout, top to bottom: glucose, carbs lane, insulin lane, long-acting row, time axis.
const GLUCOSE_TOP = 28
const GLUCOSE_HEIGHT = 190
const LANE_HEIGHT = 60
const PILL_HEIGHT = 20
const CARB_TOP = GLUCOSE_TOP + GLUCOSE_HEIGHT + 14
const INSULIN_TOP = CARB_TOP + LANE_HEIGHT + 8
const LONG_TOP = INSULIN_TOP + LANE_HEIGHT + 8
const AXIS_TOP = LONG_TOP + PILL_HEIGHT + 8
const HEIGHT = AXIS_TOP + 22
const LEFT = 8
const RIGHT = 46 // room for labels on the right

const COLOURS = {
  carbs: { fill: '#FEF3C7', stroke: '#D97706', text: '#92400E', area: '#F59E0B' },
  rapid: { fill: '#DBEAFE', stroke: '#2563EB', text: '#1E3A8A', area: '#3B82F6' },
  long: { fill: '#EDE9FE', stroke: '#7C3AED', text: '#4C1D95', area: '#8B5CF6' },
}

type Kind = keyof typeof COLOURS

interface Pill {
  x: number
  top: number
  label: string
  kind: Kind
  time: number
}

/**
 * How far into the future the graph shows insulin and carbs wearing off:
 * until everything logged so far has finished working (at most 4 hours, and
 * never more than the length of the past shown), or 30 minutes when nothing is active.
 */
function futureMs(hours: number, now: number, doses: InsulinDose[], carbs: CarbEntry[], insulinMinutes: number) {
  let lastEffect = now
  for (const d of doses) {
    if (d.kind === 'rapid' && d.time <= now) lastEffect = Math.max(lastEffect, d.time + insulinMinutes * MIN)
  }
  for (const c of carbs) {
    if (c.time <= now) lastEffect = Math.max(lastEffect, c.time + (CARB_DELAY_MINUTES + ABSORPTION_MINUTES[c.absorption]) * MIN)
  }
  const remaining = lastEffect - now + 10 * MIN
  return Math.min(4 * HOUR, hours * HOUR, Math.max(30 * MIN, remaining))
}

const textWidth = (s: string) => s.length * 6.6 + 14

export function GlucoseChart({ readings, carbs, doses, settings, now, hours }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(360)
  const [scrubX, setScrubX] = useState<number | null>(null)
  const id = useId().replace(/:/g, '')

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const curve = INSULIN_CURVES[settings.rapidInsulin]
  const start = now - hours * HOUR
  const end = now + futureMs(hours, now, doses, carbs, insulinEffectMinutes(curve))
  const plotRight = width - RIGHT
  const x = (t: number) => LEFT + ((t - start) / (end - start)) * (plotRight - LEFT)
  const timeAt = (px: number) => start + ((px - LEFT) / (plotRight - LEFT)) * (end - start)
  const nowX = x(now)

  // ---- Glucose ----
  const visible = readings.filter((r) => r.time >= start && r.time <= now).sort((a, b) => a.time - b.time)
  const cgm = visible.filter((r) => r.source === 'cgm')
  const fingerpricks = visible.filter((r) => r.source === 'fingerprick')

  const highest = Math.max(0, ...visible.map((r) => r.mgdl))
  const yMax = Math.min(400, Math.max(250, Math.ceil((highest + 30) / 50) * 50))
  const yMin = 40
  const y = (v: number) => GLUCOSE_TOP + (1 - (Math.min(yMax, Math.max(yMin, v)) - yMin) / (yMax - yMin)) * GLUCOSE_HEIGHT

  let glucosePath = ''
  {
    let prev: GlucoseReading | undefined
    for (const r of cgm) {
      const gap = !prev || r.time - prev.time > 15 * MIN
      glucosePath += `${gap ? 'M' : 'L'}${x(r.time).toFixed(1)},${y(r.mgdl).toFixed(1)}`
      prev = r
    }
  }

  // ---- Insulin and carbs still working, every 5 minutes across the graph ----
  const series: { t: number; iob: number; cob: number }[] = []
  for (let t = start; t <= end; t += 5 * MIN) {
    series.push({ t, iob: insulinOnBoard(doses, t, curve), cob: carbsOnBoard(carbs, t) })
  }
  // Add exact points just before and at each event, so the curves jump up sharply when a dose is taken.
  for (const ev of [...doses.filter((d) => d.kind === 'rapid'), ...carbs]) {
    if (ev.time > start && ev.time < end) {
      series.push({ t: ev.time - 1, iob: insulinOnBoard(doses, ev.time - 1, curve), cob: carbsOnBoard(carbs, ev.time - 1) })
      series.push({ t: ev.time, iob: insulinOnBoard(doses, ev.time, curve), cob: carbsOnBoard(carbs, ev.time) })
    }
  }
  series.sort((a, b) => a.t - b.t)

  const maxIob = Math.max(2, ...series.map((p) => p.iob))
  const maxCob = Math.max(20, ...series.map((p) => p.cob))
  const areaHeight = LANE_HEIGHT - PILL_HEIGHT - 4
  const laneBottom = (top: number) => top + LANE_HEIGHT
  const iobY = (v: number) => laneBottom(INSULIN_TOP) - (v / maxIob) * areaHeight
  const cobY = (v: number) => laneBottom(CARB_TOP) - (v / maxCob) * areaHeight

  const areaPath = (value: (p: (typeof series)[number]) => number, yOf: (v: number) => number, bottom: number) => {
    if (series.length === 0) return ''
    let d = `M${x(series[0].t).toFixed(1)},${bottom}`
    for (const p of series) d += `L${x(p.t).toFixed(1)},${yOf(value(p)).toFixed(1)}`
    d += `L${x(series[series.length - 1].t).toFixed(1)},${bottom}Z`
    return d
  }
  const iobArea = areaPath((p) => p.iob, iobY, laneBottom(INSULIN_TOP))
  const cobArea = areaPath((p) => p.cob, cobY, laneBottom(CARB_TOP))

  const iobNow = insulinOnBoard(doses, now, curve)
  const cobNow = carbsOnBoard(carbs, now)

  // ---- Pills marking each dose and meal at the moment it was taken ----
  const pills: Pill[] = []
  for (const c of carbs) {
    if (c.time >= start && c.time <= now) pills.push({ x: x(c.time), top: CARB_TOP, label: `${c.grams} g`, kind: 'carbs', time: c.time })
  }
  for (const d of doses) {
    if (d.time >= start && d.time <= now) {
      pills.push({
        x: x(d.time),
        top: d.kind === 'rapid' ? INSULIN_TOP : LONG_TOP,
        label: `${units(d.units)} u`,
        kind: d.kind,
        time: d.time,
      })
    }
  }
  pills.sort((a, b) => a.time - b.time)
  // Pills close together in time are nudged sideways so they never overlap.
  const rowEnd = new Map<number, number>()
  const placed = pills.map((p) => {
    const w = textWidth(p.label)
    let left = Math.min(Math.max(LEFT, p.x - w / 2), plotRight - w)
    const last = rowEnd.get(p.top) ?? -Infinity
    if (left < last + 3) left = last + 3
    rowEnd.set(p.top, left + w)
    return { p, left, w }
  })

  // ---- Time axis ----
  const tickEvery = hours <= 3 ? 1 : hours <= 6 ? 2 : hours <= 12 ? 3 : 4
  const ticks: number[] = []
  {
    const first = new Date(start)
    first.setMinutes(0, 0, 0)
    for (let t = first.getTime(); t <= end; t += HOUR) {
      if (t >= start && new Date(t).getHours() % tickEvery === 0) ticks.push(t)
    }
  }

  // ---- Tap or drag to read values at any moment ----
  const scrub = (() => {
    if (scrubX === null) return null
    const t = Math.min(end, Math.max(start, timeAt(scrubX)))
    const nearest = cgm.length
      ? cgm.reduce((a, b) => (Math.abs(b.time - t) < Math.abs(a.time - t) ? b : a))
      : undefined
    const reading = nearest && Math.abs(nearest.time - t) <= 10 * MIN ? nearest : undefined
    const at = reading ? reading.time : t
    return { t: at, reading, iob: insulinOnBoard(doses, at, curve), cob: carbsOnBoard(carbs, at) }
  })()

  const handlePointer = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setScrubX(((e.clientX - rect.left) / rect.width) * width)
  }

  const laneLabel = (top: number, title: string, value: string, colour: string) => (
    <g>
      <text x={plotRight + 6} y={top + 14} fontSize={10} fill="#94A3B8">
        {title}
      </text>
      <text x={plotRight + 6} y={top + 30} fontSize={13} fontWeight={700} fill={colour}>
        {value}
      </text>
      <text x={plotRight + 6} y={top + 43} fontSize={9.5} fill="#94A3B8">
        now
      </text>
    </g>
  )

  return (
    <div ref={wrapRef} className="w-full select-none">
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        width="100%"
        height={HEIGHT}
        role="img"
        aria-label={`Glucose, carbs and insulin over the last ${hours} hours`}
        onPointerDown={handlePointer}
        onPointerMove={(e) => (e.buttons > 0 || e.pointerType === 'mouse') && handlePointer(e)}
        onPointerLeave={() => setScrubX(null)}
        style={{ touchAction: 'pan-y' }}
      >
        <defs>
          <clipPath id={`${id}-low`}>
            <rect x={0} y={y(settings.targetLow)} width={width} height={HEIGHT} />
          </clipPath>
          <clipPath id={`${id}-in`}>
            <rect x={0} y={y(settings.targetHigh)} width={width} height={y(settings.targetLow) - y(settings.targetHigh)} />
          </clipPath>
          <clipPath id={`${id}-high`}>
            <rect x={0} y={0} width={width} height={y(settings.targetHigh)} />
          </clipPath>
          <clipPath id={`${id}-past`}>
            <rect x={0} y={0} width={nowX} height={HEIGHT} />
          </clipPath>
          <clipPath id={`${id}-future`}>
            <rect x={nowX} y={0} width={width} height={HEIGHT} />
          </clipPath>
        </defs>

        {/* The next hour or two: shows how insulin and carbs will keep wearing off */}
        <rect x={nowX} y={GLUCOSE_TOP} width={plotRight - nowX} height={AXIS_TOP - GLUCOSE_TOP - 2} fill="#F1F5F9" rx={6} />
        <text x={(nowX + plotRight) / 2} y={GLUCOSE_TOP + 14} fontSize={10} fill="#94A3B8" textAnchor="middle">
          Coming up
        </text>

        {/* Target range and low zone */}
        <rect x={LEFT} y={y(settings.targetHigh)} width={nowX - LEFT} height={y(settings.targetLow) - y(settings.targetHigh)} fill="#DCFCE7" opacity={0.75} />
        <rect x={LEFT} y={y(settings.targetLow)} width={nowX - LEFT} height={y(yMin) - y(settings.targetLow)} fill="#FEE2E2" opacity={0.5} />
        {[settings.targetLow, settings.targetHigh, ...(yMax >= 300 ? [250] : [])].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={plotRight} y1={y(v)} y2={y(v)} stroke="#94A3B8" strokeDasharray="3 4" strokeWidth={1} opacity={0.6} />
            <text x={plotRight + 6} y={y(v) + 4} fontSize={11} fill="#64748B">
              {glucose(v)}
            </text>
          </g>
        ))}
        <text x={plotRight + 6} y={GLUCOSE_TOP + GLUCOSE_HEIGHT + 2} fontSize={9.5} fill="#94A3B8">
          mg/dL
        </text>

        {/* Time grid */}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={GLUCOSE_TOP} y2={AXIS_TOP - 2} stroke="#E2E8F0" strokeWidth={1} />
            <text x={x(t)} y={AXIS_TOP + 15} fontSize={11} fill="#64748B" textAnchor="middle">
              {clock(t)}
            </text>
          </g>
        ))}

        {/* Faint guides from each meal and dose up into the glucose graph */}
        {pills.map((p, i) => (
          <line key={`g${i}`} x1={p.x} x2={p.x} y1={GLUCOSE_TOP} y2={p.top} stroke={COLOURS[p.kind].stroke} strokeWidth={1} opacity={0.22} />
        ))}

        {/* Glucose line, coloured by zone */}
        <path d={glucosePath} fill="none" stroke="#DC2626" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${id}-low)`} />
        <path d={glucosePath} fill="none" stroke="#0F172A" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${id}-in)`} />
        <path d={glucosePath} fill="none" stroke="#D97706" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${id}-high)`} />
        {fingerpricks.map((r) => (
          <circle key={r.id} cx={x(r.time)} cy={y(r.mgdl)} r={6} fill="#fff" stroke="#0F172A" strokeWidth={2.5} />
        ))}

        {/* Carbs still absorbing */}
        <line x1={LEFT} x2={plotRight} y1={laneBottom(CARB_TOP)} y2={laneBottom(CARB_TOP)} stroke="#E2E8F0" />
        <path d={cobArea} fill={COLOURS.carbs.area} fillOpacity={0.35} stroke={COLOURS.carbs.stroke} strokeWidth={1.5} clipPath={`url(#${id}-past)`} />
        <path d={cobArea} fill={COLOURS.carbs.area} fillOpacity={0.15} stroke={COLOURS.carbs.stroke} strokeWidth={1.5} strokeDasharray="4 3" clipPath={`url(#${id}-future)`} />
        {laneLabel(CARB_TOP, 'Carbs', `${Math.round(cobNow)} g`, COLOURS.carbs.text)}

        {/* Rapid insulin still working */}
        <line x1={LEFT} x2={plotRight} y1={laneBottom(INSULIN_TOP)} y2={laneBottom(INSULIN_TOP)} stroke="#E2E8F0" />
        <path d={iobArea} fill={COLOURS.rapid.area} fillOpacity={0.3} stroke={COLOURS.rapid.stroke} strokeWidth={1.5} clipPath={`url(#${id}-past)`} />
        <path d={iobArea} fill={COLOURS.rapid.area} fillOpacity={0.12} stroke={COLOURS.rapid.stroke} strokeWidth={1.5} strokeDasharray="4 3" clipPath={`url(#${id}-future)`} />
        {laneLabel(INSULIN_TOP, 'Insulin', `${units(iobNow)} u`, COLOURS.rapid.text)}

        {/* Long-acting row */}
        <text x={plotRight + 6} y={LONG_TOP + 14} fontSize={10} fill="#94A3B8">
          Long
        </text>

        {/* Now marker */}
        <line x1={nowX} x2={nowX} y1={GLUCOSE_TOP} y2={AXIS_TOP - 2} stroke="#0F172A" strokeWidth={1.25} strokeDasharray="2 3" opacity={0.6} />

        {/* Pills: what was eaten or injected, and when */}
        {placed.map(({ p, left, w }, i) => {
          const c = COLOURS[p.kind]
          return (
            <g key={`p${i}`}>
              <rect x={left} y={p.top} width={w} height={PILL_HEIGHT} rx={10} fill={c.fill} stroke={c.stroke} strokeWidth={1.2} />
              <text x={left + w / 2} y={p.top + 14} fontSize={11.5} fontWeight={600} fill={c.text} textAnchor="middle">
                {p.label}
              </text>
            </g>
          )
        })}

        {/* Readout at the tapped moment */}
        {scrub && (
          <g pointerEvents="none">
            <line x1={x(scrub.t)} x2={x(scrub.t)} y1={GLUCOSE_TOP} y2={laneBottom(INSULIN_TOP)} stroke="#0F172A" strokeWidth={1.5} />
            {scrub.reading && <circle cx={x(scrub.t)} cy={y(scrub.reading.mgdl)} r={5.5} fill="#0F172A" stroke="#fff" strokeWidth={2} />}
            <circle cx={x(scrub.t)} cy={cobY(scrub.cob)} r={4} fill={COLOURS.carbs.stroke} stroke="#fff" strokeWidth={1.5} />
            <circle cx={x(scrub.t)} cy={iobY(scrub.iob)} r={4} fill={COLOURS.rapid.stroke} stroke="#fff" strokeWidth={1.5} />
            {(() => {
              const parts = [clock(scrub.t)]
              if (scrub.reading) parts.push(`${glucose(scrub.reading.mgdl)} mg/dL`)
              parts.push(`${units(scrub.iob)} u insulin`, `${Math.round(scrub.cob)} g carbs`)
              const label = parts.join(' · ')
              const w = label.length * 6.4 + 18
              const left = Math.min(Math.max(LEFT, x(scrub.t) - w / 2), width - w - 2)
              return (
                <g>
                  <rect x={left} y={0} width={w} height={22} rx={11} fill="#0F172A" />
                  <text x={left + w / 2} y={15} fontSize={12} fontWeight={600} fill="#fff" textAnchor="middle">
                    {label}
                  </text>
                </g>
              )
            })()}
          </g>
        )}
      </svg>
    </div>
  )
}
