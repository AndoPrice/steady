import { useState, type ReactNode } from 'react'
import { settingsProblems } from '../lib/bolus'
import { emptyData, makeDemoData } from '../lib/demo'
import { INSULIN_CURVES } from '../lib/insulin'
import type { AppData, RapidInsulinType, RatioBlock, Settings } from '../lib/types'

interface Props {
  data: AppData
  onChange: (change: (d: AppData) => AppData) => void
  onClose: () => void
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 px-4 py-3">
      <span>
        <span className="block text-[16px] text-slate-900">{label}</span>
        {hint && <span className="block text-[13px] text-slate-500">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

function NumberField({ value, onChange, step = 0.1, suffix }: { value: number; onChange: (n: number) => void; step?: number; suffix?: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => onChange(e.target.value === '' ? Number.NaN : Number(e.target.value))}
        className="w-20 rounded-lg bg-slate-100 px-2 py-1.5 text-right text-[16px] font-semibold tabular-nums text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
      />
      {suffix && <span className="w-14 text-[13px] text-slate-500">{suffix}</span>}
    </span>
  )
}

function Group({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="px-4 pb-1.5 text-[13px] font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-[13px] leading-snug text-slate-500">{footer}</p>}
    </section>
  )
}

export function SettingsScreen({ data, onChange, onClose }: Props) {
  const [draft, setDraft] = useState<Settings>(data.settings)

  // Changing any number the calculator uses means it has to be confirmed again.
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setDraft((s) => ({ ...s, [key]: value, confirmedByUser: key === 'name' ? s.confirmedByUser : false }))

  const setBlock = (i: number, patch: Partial<RatioBlock>) =>
    setDraft((s) => ({
      ...s,
      confirmedByUser: false,
      ratioBlocks: s.ratioBlocks.map((b, j) => (j === i ? { ...b, ...patch } : b)),
    }))

  const problems = settingsProblems(draft)

  const saveAndClose = () => {
    onChange((d) => ({ ...d, settings: draft }))
    onClose()
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-50" role="dialog" aria-modal="true" aria-label="Settings">
      <header className="flex items-center justify-between px-4 pb-2 pt-[max(env(safe-area-inset-top),12px)]">
        <button type="button" onClick={onClose} className="py-2 text-[17px] font-medium text-blue-600">
          Cancel
        </button>
        <h2 className="text-[17px] font-semibold">Settings</h2>
        <button type="button" onClick={saveAndClose} className="py-2 text-[17px] font-semibold text-blue-600">
          Save
        </button>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-10 pt-2">
        <Group title="Profile">
          <Row label="Name">
            <input
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              className="w-36 rounded-lg bg-slate-100 px-2 py-1.5 text-right text-[16px] font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            />
          </Row>
        </Group>

        <Group title="Target range" footer="Shown as the green band on the graph.">
          <Row label="Low">
            <NumberField value={draft.targetLow} onChange={(n) => set('targetLow', n)} step={1} suffix="mg/dL" />
          </Row>
          <Row label="High">
            <NumberField value={draft.targetHigh} onChange={(n) => set('targetHigh', n)} step={1} suffix="mg/dL" />
          </Row>
        </Group>

        <Group
          title="Insulin"
          footer="Steady uses the published action curve for the insulin you choose to work out how much is still active."
        >
          <Row label="Rapid-acting insulin">
            <select
              value={draft.rapidInsulin}
              onChange={(e) => set('rapidInsulin', e.target.value as RapidInsulinType)}
              className="rounded-lg bg-slate-100 px-2 py-1.5 text-[16px] font-semibold outline-none"
            >
              {Object.entries(INSULIN_CURVES).map(([key, c]) => (
                <option key={key} value={key}>
                  {c.label}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Pen dials in steps of">
            <select
              value={draft.doseIncrement}
              onChange={(e) => set('doseIncrement', Number(e.target.value) as 0.5 | 1)}
              className="rounded-lg bg-slate-100 px-2 py-1.5 text-[16px] font-semibold outline-none"
            >
              <option value={0.5}>0.5 unit</option>
              <option value={1}>1 unit</option>
            </select>
          </Row>
        </Group>

        <Group
          title="Carb ratio & sensitivity"
          footer="Carb ratio: grams of carbs 1 unit covers. Sensitivity: how far 1 unit lowers glucose. Each row applies from its start time until the next row."
        >
          {draft.ratioBlocks.map((b, i) => (
            <div key={i} className="space-y-2 px-4 py-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[16px]">
                  From
                  <input
                    type="time"
                    value={b.start}
                    onChange={(e) => setBlock(i, { start: e.target.value })}
                    className="rounded-lg bg-slate-100 px-2 py-1 text-[16px] font-semibold outline-none"
                  />
                </span>
                {draft.ratioBlocks.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((s) => ({ ...s, confirmedByUser: false, ratioBlocks: s.ratioBlocks.filter((_, j) => j !== i) }))
                    }
                    className="text-[15px] font-medium text-red-600"
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[15px] text-slate-600">1 unit covers</span>
                <NumberField value={b.carbRatio} step={0.5} onChange={(n) => setBlock(i, { carbRatio: n })} suffix="g carbs" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[15px] text-slate-600">1 unit lowers by</span>
                <NumberField value={b.sensitivity} onChange={(n) => setBlock(i, { sensitivity: n })} step={1} suffix="mg/dL" />
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              setDraft((s) => ({
                ...s,
                confirmedByUser: false,
                ratioBlocks: [...s.ratioBlocks, { start: '21:00', carbRatio: 10, sensitivity: 3 }],
              }))
            }
            className="w-full px-4 py-3 text-left text-[16px] font-medium text-blue-600"
          >
            + Add a time of day
          </button>
        </Group>

        <Group title="Dose calculator safety">
          <Row label="Correct down to" hint="The level a correction aims for">
            <NumberField value={draft.correctionTarget} onChange={(n) => set('correctionTarget', n)} step={1} suffix="mg/dL" />
          </Row>
          <Row label="No insulin below" hint="Hypo level: the calculator stops">
            <NumberField value={draft.hypoThreshold} onChange={(n) => set('hypoThreshold', n)} step={1} suffix="mg/dL" />
          </Row>
          <Row label="Maximum single dose">
            <NumberField value={draft.maxBolus} step={0.5} onChange={(n) => set('maxBolus', n)} suffix="units" />
          </Row>
          <Row label="Reduce dose when below target">
            <input
              type="checkbox"
              checked={draft.reverseCorrection}
              onChange={(e) => set('reverseCorrection', e.target.checked)}
              className="h-6 w-6 accent-blue-600"
            />
          </Row>
        </Group>

        <section className={`rounded-2xl p-4 ring-1 ${draft.confirmedByUser ? 'bg-emerald-50 ring-emerald-200' : 'bg-amber-50 ring-amber-200'}`}>
          {problems.length > 0 ? (
            <p className="text-[15px] text-amber-900">{problems.join(' ')}</p>
          ) : (
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={draft.confirmedByUser}
                onChange={(e) => setDraft((s) => ({ ...s, confirmedByUser: e.target.checked }))}
                className="mt-0.5 h-6 w-6 shrink-0 accent-emerald-600"
              />
              <span className="text-[15px] leading-snug text-slate-800">
                <strong>These numbers come from my diabetes team.</strong> The dose calculator stays switched off until
                this is ticked, and switches off again whenever a number changes.
              </span>
            </label>
          )}
        </section>

        <Group title="Data" footer={data.demo ? 'Steady is showing made-up example data.' : undefined}>
          <button
            type="button"
            onClick={() => {
              if (confirm('Replace everything with made-up example data?')) {
                onChange(() => ({ ...makeDemoData(), settings: draft }))
                onClose()
              }
            }}
            className="w-full px-4 py-3 text-left text-[16px] font-medium text-blue-600"
          >
            Load example data
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirm('Delete all readings, food and insulin logged in Steady on this phone? Settings are kept. This cannot be undone.')) {
                onChange(() => emptyData(draft))
                onClose()
              }
            }}
            className="w-full px-4 py-3 text-left text-[16px] font-medium text-red-600"
          >
            Delete all logged data
          </button>
        </Group>
      </div>
    </div>
  )
}
