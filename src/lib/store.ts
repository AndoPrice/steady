import { useCallback, useEffect, useState } from 'react'
import { makeDemoData } from './demo'
import type { AppData } from './types'

/**
 * For now Steady keeps everything on the phone itself (in the browser's local
 * storage). Logins and syncing between devices come in a later step.
 */
// v2: glucose stored in mg/dL. Older v1 (mmol/L) data is ignored.
const KEY = 'steady:data:v2'

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const data = JSON.parse(raw) as AppData
      if (data.version === 2) return data
    }
  } catch {
    // Unreadable data: fall through to the example data.
  }
  return makeDemoData()
}

export function useAppData() {
  const [data, setData] = useState<AppData>(load)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data))
  }, [data])

  const update = useCallback((change: (current: AppData) => AppData) => setData(change), [])
  return [data, update] as const
}
