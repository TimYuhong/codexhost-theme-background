const SIZE_MARK = 'data-tb-history-sized'
const BLOCK_SIZE = '--tb-history-block-size'

export function createHistoryContainment(win: Window & typeof globalThis) {
  if (!win.ResizeObserver || !win.CSS?.supports('content-visibility', 'auto')) return () => {}

  let flow: Element | null = null
  const rows = new Map<HTMLElement, number>()
  const clearSize = (row: HTMLElement) => {
    row.removeAttribute(SIZE_MARK)
    row.style.removeProperty(BLOCK_SIZE)
  }
  const sizes = new win.ResizeObserver(entries => {
    for (const { target, contentBoxSize } of entries) {
      const row = target as HTMLElement
      if (!rows.has(row)) continue
      const height = contentBoxSize[0].blockSize
      if (height === rows.get(row)) continue
      rows.set(row, height)
      if (height === 0) clearSize(row)
      else {
        row.style.setProperty(BLOCK_SIZE, `${height}px`)
        row.setAttribute(SIZE_MARK, '')
      }
    }
  })
  const observe = (node: Node) => {
    if (!(node instanceof win.HTMLElement) || node.parentElement !== flow || !node.hasAttribute('data-chat-flow-key') || rows.has(node)) return
    rows.set(node, 0)
    sizes.observe(node)
  }
  const children = new win.MutationObserver(records => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        const row = node as HTMLElement
        if (row.parentElement === flow || !rows.delete(row)) continue
        sizes.unobserve(row)
        clearSize(row)
      }
      for (const node of record.addedNodes) observe(node)
    }
  })

  return (next: Element | null) => {
    const scoped = next?.closest('[data-conversation-scroll]') ? next : null
    if (scoped === flow) return
    children.disconnect()
    sizes.disconnect()
    for (const row of rows.keys()) clearSize(row)
    rows.clear()
    flow = scoped
    if (!flow) return
    for (const row of flow.children) observe(row)
    children.observe(flow, { childList: true })
  }
}
