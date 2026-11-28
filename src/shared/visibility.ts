import type { Dispose } from '../host-api.ts'

const WINDOW_HIDDEN = 'codexhost:window-hidden-change'

export function isDocumentHidden(doc: Document): boolean {
  return doc.visibilityState === 'hidden' ||
    Boolean((doc.defaultView as (Window & { __codexhostWindowHidden?: boolean }) | null)?.__codexhostWindowHidden) ||
    Boolean(doc.documentElement?.hasAttribute('data-codexhost-window-hidden'))
}

export function watchVisibility(doc: Document, changed: () => void, signal?: AbortSignal): Dispose {
  if (signal?.aborted) return () => {}
  const win = doc.defaultView
  function dispose() {
    doc.removeEventListener('visibilitychange', changed)
    win?.removeEventListener(WINDOW_HIDDEN, changed)
    signal?.removeEventListener('abort', dispose)
  }
  doc.addEventListener('visibilitychange', changed)
  win?.addEventListener(WINDOW_HIDDEN, changed)
  signal?.addEventListener('abort', dispose, { once: true })
  return dispose
}
