import { useEffect, useMemo, useState } from 'react'
import { GlucoseChart } from './components/GlucoseChart'
import { QuickLog } from './components/QuickLog'
import { SettingsScreen } from './components/SettingsScreen'
import { carbsOnBoard } from './lib/carbs'
import { ago, clock, glucose, glucoseStatus, latestReading, STATUS_LABEL, trend, units } from './lib/format'
import { INSULIN_CURVES, insulinOnBoard } from './lib/insulin'
import { useAppData } from './lib/store'
import type { AppData } from './lib/types'

const RANGES = [3, 6, 12, 24]

const STATUS_STYLE = {
  low: { text: 'text-red-600', pill: 'bg-red-100 text-red-800' },
  'in-range': { text: 'text-slate-900', pill: 'bg-emerald-100 text-emerald-800' },
  high: { text: 'text-amber-600', pill: 'bg-amber-100 text-amber-800' },
}

type LogItem = { id: string; time: number; kind: 'carbs' | 'rapid' | 'long' | 'fingerprick'; text: string }

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

function Stat({ label, value, unit, hint }: { label: string; value: string; unit: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200">
      <div className="text-[13px] font-medium leading-tight text-slate-500">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="text-2xl font-bold tabular-nums text-slate-900">{value}</span>
        <span className="text-[15px] font-semibold text-slate-500">{unit}</span>
      </div>
      {hint && <div className="text-[12px] text-slate-400">{hint}</div>}
    </div>
  )
}

const DOT: Record<LogItem['kind'], string> = {
  carbs: 'bg-amber-500',
  rapid: 'bg-blue-600',
  long: 'bg-violet-600',
  fingerprick: 'bg-slate-900',
}

export default function App() {
  const [data, update] = useAppData()
  const now = useNow()
  const [hours, setHours] = useState(6)
  const [logOpen, setLogOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const { settings } = data
  const latest = latestReading(data.readings, now)
  const status = latest ? glucoseStatus(latest.mgdl, settings) : undefined
  const arrow = trend(data.readings, now)
  const iob = insulinOnBoard(data.doses, now, INSULIN_CURVES[settings.rapidInsulin])
  const cob = carbsOnBoard(data.carbs, now)

  const timeInRange = useMemo(() => {
    const day = data.readings.filter((r) => r.source === 'cgm' && r.time > now - 24 * 3_600_000 && r.time <= now)
    if (day.length < 12) return undefined
    const inRange = day.filter((r) => r.mgdl >= settings.targetLow && r.mgdl <= settings.targetHigh).length
    return Math.round((inRange / day.length) * 100)
  }, [data.readings, now, settings.targetLow, settings.targetHigh])

  const todayLog = useMemo(() => {
    const midnight = new Date(now)
    midnight.setHours(0, 0, 0, 0)
    const items: LogItem[] = [
      ...data.carbs.map((c) => ({ id: c.id, time: c.time, kind: 'carbs' as const, text: `${c.grams} g carbs` })),
      ...data.doses.map((d) => ({
        id: d.id,
        time: d.time,
        kind: d.kind,
        text: `${units(d.units)} u ${d.kind === 'rapid' ? 'rapid-acting' : 'long-acting'}${d.calculated ? ' · calculated' : ''}`,
      })),
      ...data.readings
        .filter((r) => r.source === 'fingerprick')
        .map((r) => ({ id: r.id, time: r.time, kind: 'fingerprick' as const, text: `${glucose(r.mgdl)} mg/dL finger-prick` })),
    ]
    return items.filter((i) => i.time >= midnight.getTime() && i.time <= now).sort((a, b) => b.time - a.time)
  }, [data, now])

  const remove = (item: LogItem) => {
    if (!confirm(`Delete "${item.text}" at ${clock(item.time)}?`)) return
    update((d: AppData) => ({
      ...d,
      carbs: d.carbs.filter((c) => c.id !== item.id),
      doses: d.doses.filter((x) => x.id !== item.id),
      readings: d.readings.filter((r) => r.id !== item.id),
    }))
  }

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-slate-50 pb-32">
      <header className="flex items-end justify-between px-5 pb-3 pt-[max(env(safe-area-inset-top),16px)]">
        <div>
          <div className="text-[13px] font-semibold uppercase tracking-wider text-slate-400">Steady</div>
          <h1 className="text-[32px] font-bold leading-tight tracking-tight text-slate-900">{settings.name}</h1>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Settings"
          className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-slate-200"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </header>

      <main className="space-y-4 px-4">
        {data.demo && (
          <div className="rounded-2xl bg-violet-50 px-4 py-3 text-[15px] text-violet-900 ring-1 ring-violet-200">
            <strong>Example data.</strong> These aren't real readings. The Libre connection comes in a later step.
          </div>
        )}

        {/* Current glucose */}
        <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          {latest && status ? (
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-baseline gap-2">
                  <span className={`text-7xl font-bold tabular-nums tracking-tight ${STATUS_STYLE[status].text}`}>{glucose(latest.mgdl)}</span>
                  {arrow && (
                    <span className={`text-5xl font-bold ${STATUS_STYLE[status].text}`} aria-label={arrow.label}>
                      {arrow.arrow}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[15px] text-slate-500">
                  mg/dL · {latest.source === 'cgm' ? 'Libre' : 'finger-prick'} · {ago(latest.time, now)}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <span className={`rounded-full px-3 py-1 text-[15px] font-semibold ${STATUS_STYLE[status].pill}`}>{STATUS_LABEL[status]}</span>
                {arrow && <span className="text-[14px] font-medium text-slate-500">{arrow.label}</span>}
              </div>
            </div>
          ) : (
            <p className="text-slate-500">No glucose readings yet. Tap Log to add a finger-prick.</p>
          )}
        </section>

        <section className="grid grid-cols-3 gap-3">
          <Stat label="Insulin still working" value={units(iob)} unit="u" />
          <Stat label="Carbs still absorbing" value={`${Math.round(cob)}`} unit="g" />
          <Stat label="In range, last 24 h" value={timeInRange === undefined ? '–' : `${timeInRange}`} unit="%" />
        </section>

        {/* Graph */}
        <section className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold text-slate-900">Last {hours} hours</h2>
            <div className="flex rounded-xl bg-slate-100 p-1">
              {RANGES.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHours(h)}
                  className={`rounded-lg px-2.5 py-1 text-[14px] font-semibold ${hours === h ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
                >
                  {h}h
                </button>
              ))}
            </div>
          </div>
          <GlucoseChart readings={data.readings} carbs={data.carbs} doses={data.doses} settings={settings} now={now} hours={hours} />
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-[3px] w-4 rounded bg-slate-900" /> Libre
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-full border-[2.5px] border-slate-900 bg-white" /> Finger-prick
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-4 rounded bg-emerald-100" /> Target {glucose(settings.targetLow)}–{glucose(settings.targetHigh)}
            </span>
            <span>Tap the graph to read a value</span>
          </div>
        </section>

        {/* Today */}
        <section>
          <h2 className="px-1 pb-2 text-[17px] font-semibold text-slate-900">Today</h2>
          {todayLog.length === 0 ? (
            <p className="px-1 text-slate-500">Nothing logged yet today.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              {todayLog.map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="w-12 text-[15px] tabular-nums text-slate-500">{clock(item.time)}</span>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[item.kind]}`} />
                  <span className="flex-1 text-[16px] text-slate-900">{item.text}</span>
                  <button type="button" onClick={() => remove(item)} aria-label={`Delete ${item.text}`} className="px-1 text-xl leading-none text-slate-300">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      {/* Log button */}
      <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-slate-50 via-slate-50/95 to-transparent px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-6">
        <button
          type="button"
          onClick={() => setLogOpen(true)}
          className="mx-auto flex h-16 w-full max-w-xl items-center justify-center gap-2 rounded-2xl bg-blue-600 text-xl font-semibold text-white shadow-lg shadow-blue-600/25 active:bg-blue-700"
        >
          <span className="text-2xl leading-none">+</span> Log food, insulin or reading
        </button>
      </div>

      {logOpen && (
        <QuickLog
          data={data}
          now={now}
          onSave={update}
          onClose={() => setLogOpen(false)}
          onOpenSettings={() => {
            setLogOpen(false)
            setSettingsOpen(true)
          }}
        />
      )}
      {settingsOpen && <SettingsScreen data={data} onChange={update} onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
