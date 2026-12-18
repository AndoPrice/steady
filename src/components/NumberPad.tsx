interface Props {
  value: string
  onChange: (value: string) => void
  allowDecimal?: boolean
  maxLength?: number
}

/** A large on-screen keypad: easier to hit than the phone keyboard. */
export function NumberPad({ value, onChange, allowDecimal = false, maxLength = 5 }: Props) {
  const press = (key: string) => {
    if (key === '⌫') return onChange(value.slice(0, -1))
    if (key === '.') {
      if (!allowDecimal || value.includes('.')) return
      return onChange(value === '' ? '0.' : `${value}.`)
    }
    if (value.length >= maxLength) return
    if (value.includes('.') && value.split('.')[1].length >= 1) return // one decimal place
    onChange(value === '0' ? key : value + key)
  }

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', allowDecimal ? '.' : '', '0', '⌫']
  return (
    <div className="grid grid-cols-3 gap-2">
      {keys.map((k, i) =>
        k === '' ? (
          <div key={i} />
        ) : (
          <button
            key={i}
            type="button"
            onClick={() => press(k)}
            aria-label={k === '⌫' ? 'Delete' : k === '.' ? 'Decimal point' : k}
            className="h-14 rounded-2xl bg-white text-2xl font-semibold text-slate-900 shadow-sm ring-1 ring-slate-200 active:bg-slate-100"
          >
            {k}
          </button>
        ),
      )}
    </div>
  )
}
