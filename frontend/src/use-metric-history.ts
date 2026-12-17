import { useEffect, useState } from 'react'
import { workspaceApi, workspaceError, WorkspaceError } from './workspace-api.ts'
import type { Item } from './host-summary.tsx'

interface History { item: Item; points: { clock: number; value: number }[]; limited: boolean }
type Reading = { data?: History; error?: string }

// Scope results to the mounted tenant, host and period. The detail view can share a trend.
export function useMetricHistory(base: string, ids: string, hours: string, refresh: number,
  interval: number, onExpired: () => void) {
  const scope = base + '?' + hours + ':' + ids
  const [snapshot, setSnapshot] = useState<{ scope: string; values: Record<string, Reading> }>()
  useEffect(() => {
    if (!ids) return
    const controller = new AbortController()
    const { signal } = controller
    let running = false
    async function read() {
      if (running || document.hidden || signal.aborted) return
      running = true
      const pending = ids.split(',')
      async function worker() {
        while (!signal.aborted && pending.length) {
          const id = pending.shift()!
          let reading: Reading
          try {
            const data = await workspaceApi<History>(base + '/' + id + '/history?hours=' + hours, { signal })
            if (data.item.id !== id) throw new WorkspaceError(502, 'Metric response mismatch.')
            reading = { data }
          } catch (reason) {
            if (signal.aborted) return
            if (reason instanceof WorkspaceError && reason.status === 401) {
              controller.abort()
              onExpired()
              return
            }
            reading = { error: workspaceError(reason) }
          }
          if (!signal.aborted) setSnapshot(old => ({
            scope, values: { ...(old?.scope === scope ? old.values : {}), [id]: reading },
          }))
        }
      }
      try { await Promise.all([worker(), worker()]) }
      finally { running = false }
    }
    void read()
    const timer = window.setInterval(read, interval)
    document.addEventListener('visibilitychange', read)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
    }
  }, [base, ids, scope, hours, refresh, interval, onExpired])
  return snapshot?.scope === scope ? snapshot.values : {}
}
