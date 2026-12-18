import { useMemo, useState } from 'react'
import { calculateBolus, type BolusResult } from '../lib/bolus'
import { ABSORPTION_LABELS } from '../lib/carbs'
import { newId } from '../lib/demo'
import { units } from '../lib/format'
import type { Absorption, AppData, InsulinKind } from '../lib/types'
import { NumberPad } from './NumberPad'

type Mode = 'meal' | 'insulin' | 'fingerprick'

interface Props {
  data: AppData
  now: number
  onSave: (change: (d: AppData) => AppData) => void
  onClose: () => void
  onOpenSettings: () => void
}

const WHEN = [
  { label: 'Now', minutes: 0 },
  { label: '15 min ago', minutes: 15 },
  { label: '30 min ago', minutes: 30 },
  { label: '1 h ago', minutes: 60 },
]

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="flex rounded-xl bg-slate-200/70 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-lg px-2 py-2 text-[15px] font-semibold transition ${
            value === o.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function BigValue({ value, unit, placeholder }: { value: string; unit: string; placeholder: string }) {
  return (
    <div className="flex items-baseline justify-center gap-2 py-3">
      <span className={`text-6xl font-bold tabular-nums tracking-tight ${value ? 'text-slate-900' : 'text-slate-300'}`}>
        {value || placeholder}
      </span>
      <span className="text-xl font-semibold text-slate-500">{unit}</span>
    </div>
  )
}

function CalculationCard({ result }: { result: BolusResult }) {
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <ul className="space-y-2.5">
          {result.steps.map((s) => (
            <li key={s.label} className="flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900">{s.label}</div>
                <div className="text-sm text-slate-500">{s.detail}</div>
              </div>
              <div className={`shrink-0 font-semibold tabular-nums ${s.units < 0 ? 'text-emerald-700' : 'text-slate-900'}`}>
                {s.units < 0 ? '−' : s.units > 0 ? '+' : ''}
                {units(Math.abs(s.units))} u
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3">
          <div>
            <div className="font-semibold text-slate-900">Suggested dose</div>
            <div className="text-sm text-slate-500">
              Exact sum {units(result.exactTotal)} u, rounded down
              {result.cappedAtMax ? ', capped at your maximum' : ''}
            </div>
          </div>
          <div className="text-3xl font-bold tabular-nums text-blue-700">{units(result.suggested)} u</div>
        </div>
      </div>
      {result.warnings.map((w) => (
        <div key={w} className="rounded-xl bg-amber-50 p-3 text-[15px] text-amber-900 ring-1 ring-amber-200">
          {w}
        </div>
      ))}
    </div>
  )
}

export function QuickLog({ data, now, onSave, onClose, onOpenSettings }: Props) {
  const [mode, setMode] = useState<Mode>('meal')
  const [whenMinutes, setWhenMinutes] = useState(0)
  const [carbs, setCarbs] = useState('')
  const [absorption, setAbsorption] = useState<Absorption>('medium')
  const [mealStep, setMealStep] = useState<'carbs' | 'dose'>('carbs')
  const [doseTaken, setDoseTaken] = useState('')
  const [insulin, setInsulin] = useState('')
  const [insulinKind, setInsulinKind] = useState<InsulinKind>('rapid')
  const [glucose, setGlucose] = useState('')
  const [error, setError] = useState('')

  const time = now - whenMinutes * 60_000
  const grams = Number(carbs)

  const result = useMemo(
    () =>
      calculateBolus({
        now,
        carbsGrams: grams,
        readings: data.readings,
        doses: data.doses,
        settings: data.settings,
      }),
    [now, grams, data.readings, data.doses, data.settings],
  )

  const switchMode = (m: Mode) => {
    setMode(m)
    setError('')
    setMealStep('carbs')
  }

  const save = (change: (d: AppData) => AppData) => {
    onSave(change)
    onClose()
  }

  const saveMeal = (unitsTaken: number | null) => {
    if (!(grams > 0)) return setError('Enter the carbs first.')
    if (unitsTaken !== null && !(unitsTaken > 0 && unitsTaken <= 50)) return setError('Enter a dose between 0.5 and 50 units.')
    const calculated = unitsTaken !== null && result.ok && unitsTaken === result.suggested
    save((d) => ({
      ...d,
      carbs: [...d.carbs, { id: newId(), time, grams, absorption }],
      doses:
        unitsTaken === null
          ? d.doses
          : [...d.doses, { id: newId(), time, units: unitsTaken, kind: 'rapid', calculated }],
    }))
  }

  const goToDose = () => {
    if (!(grams > 0)) return setError('Enter the carbs first.')
    setError('')
    setDoseTaken(result.ok && result.suggested > 0 ? units(result.suggested) : '')
    setMealStep('dose')
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-50" role="dialog" aria-modal="true" aria-label="Log">
      <header className="flex items-center justify-between px-4 pb-2 pt-[max(env(safe-area-inset-top),12px)]">
        <button type="button" onClick={onClose} className="py-2 text-[17px] font-medium text-blue-600">
          Cancel
        </button>
        <h2 className="text-[17px] font-semibold">Log</h2>
        <span className="w-14" />
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-6">
        <Segmented<Mode>
          value={mode}
          onChange={switchMode}
          options={[
            { value: 'meal', label: 'Food' },
            { value: 'insulin', label: 'Insulin' },
            { value: 'fingerprick', label: 'Finger-prick' },
          ]}
        />

        {!(mode === 'meal' && mealStep === 'dose') && (
          <div className="flex gap-2 overflow-x-auto">
            {WHEN.map((w) => (
              <button
                key={w.minutes}
                type="button"
                onClick={() => setWhenMinutes(w.minutes)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-[15px] font-medium ring-1 ${
                  whenMinutes === w.minutes ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-700 ring-slate-200'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        )}

        {mode === 'meal' && mealStep === 'carbs' && (
          <>
            <BigValue value={carbs} unit="g carbs" placeholder="0" />
            <Segmented<Absorption>
              value={absorption}
              onChange={setAbsorption}
              options={(['fast', 'medium', 'slow'] as const).map((a) => ({ value: a, label: ABSORPTION_LABELS[a] }))}
            />
            <NumberPad value={carbs} onChange={setCarbs} maxLength={3} />
            {error && <p className="text-center font-medium text-red-600">{error}</p>}
            {whenMinutes === 0 ? (
              <button type="button" onClick={goToDose} className="h-14 w-full rounded-2xl bg-blue-600 text-lg font-semibold text-white active:bg-blue-700">
                Work out my dose
              </button>
            ) : (
              <p className="text-center text-sm text-slate-500">The dose calculator only works for food you're eating now.</p>
            )}
            <button type="button" onClick={() => saveMeal(null)} className="h-12 w-full rounded-2xl bg-white text-[17px] font-semibold text-slate-800 ring-1 ring-slate-200">
              Save food only
            </button>
          </>
        )}

        {mode === 'meal' && mealStep === 'dose' && (
          <>
            <button type="button" onClick={() => setMealStep('carbs')} className="text-[15px] font-medium text-blue-600">
              ‹ {grams} g carbs, {ABSORPTION_LABELS[absorption].toLowerCase()}
            </button>
            {result.ok ? (
              <CalculationCard result={result} />
            ) : (
              <div className="space-y-3 rounded-2xl bg-red-50 p-4 text-red-900 ring-1 ring-red-200">
                <p className="font-semibold">No dose suggestion</p>
                <p>{result.blockMessage}</p>
                {(result.blockReason === 'settings-not-confirmed' || result.blockReason === 'settings-invalid') && (
                  <button type="button" onClick={onOpenSettings} className="font-semibold text-red-700 underline">
                    Open Settings
                  </button>
                )}
              </div>
            )}
            <div className="pt-1 text-center text-[15px] font-medium text-slate-600">Units you're taking</div>
            <BigValue value={doseTaken} unit="units" placeholder="0" />
            <NumberPad value={doseTaken} onChange={setDoseTaken} allowDecimal maxLength={4} />
            {error && <p className="text-center font-medium text-red-600">{error}</p>}
            <button
              type="button"
              onClick={() => saveMeal(Number(doseTaken))}
              className="h-14 w-full rounded-2xl bg-blue-600 text-lg font-semibold text-white active:bg-blue-700"
            >
              Save {grams} g and {doseTaken || '0'} u
            </button>
            <p className="text-center text-sm leading-snug text-slate-500">
              Always check the sums yourself. Steady's suggestion is a guide, not a prescription.
            </p>
          </>
        )}

        {mode === 'insulin' && (
          <>
            <Segmented<InsulinKind>
              value={insulinKind}
              onChange={setInsulinKind}
              options={[
                { value: 'rapid', label: 'Rapid-acting' },
                { value: 'long', label: 'Long-acting' },
              ]}
            />
            <BigValue value={insulin} unit="units" placeholder="0" />
            <NumberPad value={insulin} onChange={setInsulin} allowDecimal maxLength={4} />
            {error && <p className="text-center font-medium text-red-600">{error}</p>}
            <button
              type="button"
              onClick={() => {
                const u = Number(insulin)
                if (!(u > 0 && u <= 100)) return setError('Enter between 0.5 and 100 units.')
                save((d) => ({ ...d, doses: [...d.doses, { id: newId(), time, units: u, kind: insulinKind }] }))
              }}
              className="h-14 w-full rounded-2xl bg-blue-600 text-lg font-semibold text-white active:bg-blue-700"
            >
              Save {insulin || '0'} u {insulinKind === 'rapid' ? 'rapid' : 'long-acting'}
            </button>
          </>
        )}

        {mode === 'fingerprick' && (
          <>
            <BigValue value={glucose} unit="mg/dL" placeholder="0" />
            <NumberPad value={glucose} onChange={setGlucose} maxLength={3} />
            {error && <p className="text-center font-medium text-red-600">{error}</p>}
            <button
              type="button"
              onClick={() => {
                const v = Number(glucose)
                if (!(v >= 20 && v <= 600)) return setError('Enter a reading between 20 and 600 mg/dL.')
                save((d) => ({ ...d, readings: [...d.readings, { id: newId(), time, mgdl: v, source: 'fingerprick' }] }))
              }}
              className="h-14 w-full rounded-2xl bg-blue-600 text-lg font-semibold text-white active:bg-blue-700"
            >
              Save {glucose} mg/dL
            </button>
          </>
        )}
      </div>
    </div>
  )
}
