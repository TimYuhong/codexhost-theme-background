import type { DesktopApi, Dispose } from '../host-api.ts'
import { NATIVE_DEFAULT } from '../shared/config.ts'
import type { ThemeConfig } from '../shared/config.ts'
import { createEffects } from '../shared/effects.ts'
import { createMediaStore } from '../shared/media-db.ts'
import { appearanceMarks, desktopHostScheme, nativeCanvas, reconcileMarks } from '../shared/palette.ts'
import { createOtterPet, parseHostElapsedMs } from '../shared/otter-pet.ts'
import { equal, openNotices, readSettings, watchFocus } from '../shared/sync.ts'
import { createBackdrop } from '../render/backdrop-layer.ts'
import type { Backdrop, RenderState } from '../render/backdrop-layer.ts'
import settingsCss from './settings-shadow.css'

declare const define: (extension: { activate(api: DesktopApi): Dispose }) => void
const ANCHOR = '[data-app-shell-frame], [data-app-shell-main-surface], [data-codexhost-settings-shell]'
const SETTINGS_SHELL = '[data-codexhost-settings-shell]'
const DESKTOP_COMPOSER_ROOT = '[data-codex-composer-root]'
const DESKTOP_RAIL_ACTIVE = '[data-composer-rail][data-composer-rail-placement="above"]:has([data-composer-rail-item="present"]:not([aria-hidden="true"]))'
const DESKTOP_SURFACE = '[data-composer-surface-variant]:not([data-composer-surface-variant="document"])'
const DESKTOP_COMPOSERS = [
  `[data-app-shell-active-page="true"] ${DESKTOP_COMPOSER_ROOT} ${DESKTOP_RAIL_ACTIVE}`,
  `[data-app-shell-active-page="true"] ${DESKTOP_COMPOSER_ROOT} ${DESKTOP_SURFACE}`,
  `${DESKTOP_COMPOSER_ROOT} ${DESKTOP_RAIL_ACTIVE}`,
  `${DESKTOP_COMPOSER_ROOT} ${DESKTOP_SURFACE}`,
  DESKTOP_RAIL_ACTIVE,
  DESKTOP_SURFACE,
] as const
const DESKTOP_PET_WATCH = '[data-composer-rail], [data-composer-rail-item], [data-composer-surface-variant], [role="status"], [data-lulu-changes], .lulu-running-changes'
const DESKTOP_RUNNING_SEL = '[data-chat-running], [data-turn-status="running"], [data-composer-stop]'
const DESKTOP_STOP_BTN = '[data-composer-stop], button:is([aria-label*="Stop" i], [aria-label*="停止"], [aria-label*="Interrupt" i], [aria-label*="中断"])'
const ACTIVE_PAGE = '[data-app-shell-active-page="true"]'
const SHELL_LAYOUT = `${ANCHOR}, [data-app-shell-surface-backing], nav[data-app-navigation-rail]`
const SKIP_SCAN_TAGS = new Set(['SPAN', 'CODE', 'PRE', 'P', 'LI', 'A', 'STRONG', 'EM', 'SVG', 'PATH', 'BR', 'TR', 'TD', 'TH', 'G', 'CIRCLE', 'RECT', 'LINE'])

function activate(api: DesktopApi): Dispose {
  if (api.signal.aborted) return () => {}
  const doc = document, root = doc.documentElement, win = doc.defaultView!
  const dark = win.matchMedia('(prefers-color-scheme: dark)')
  const forced = win.matchMedia('(forced-colors: active)')
  const reduced = win.matchMedia('(prefers-reduced-transparency: reduce)')
  const marks = new Set<string>(), shellMarks = new Set<string>(), auxMarks = new Map<Element, Set<string>>(), media = createMediaStore()
  let cachedPage: Element | null = null, cachedComposerRoot: Element | null = null, cachedEditor: Element | null = null
  let cachedFlow: Element | null = null, cachedRunningEl: Element | null = null
  function cacheHosts() {
    if (!cachedPage?.isConnected) cachedPage = doc.querySelector(ACTIVE_PAGE)
    if (!cachedComposerRoot?.isConnected) cachedComposerRoot = (cachedPage ?? doc).querySelector(DESKTOP_COMPOSER_ROOT)
    if (!cachedEditor?.isConnected) cachedEditor = cachedComposerRoot?.querySelector('[data-composer-input], [contenteditable="true"], textarea') ?? null
    if (!cachedFlow?.isConnected) cachedFlow = (cachedPage ?? doc).querySelector('[data-chat-flow]')
  }
  const detectDesktopActivity = () => {
    const runningMatch = (el: Element) => el.matches(DESKTOP_RUNNING_SEL) || (!!cachedComposerRoot?.contains(el) && el.matches(DESKTOP_STOP_BTN))
    if (!cachedRunningEl?.isConnected || !runningMatch(cachedRunningEl)) cacheHosts()
    const scope = cachedPage ?? doc
    const sessionKey = cachedPage?.getAttribute('data-thread-id') ?? cachedPage?.getAttribute('data-conversation-session') ?? undefined
    if (!cachedRunningEl?.isConnected || !runningMatch(cachedRunningEl)) {
      cachedRunningEl = null
      let tail = cachedFlow?.lastElementChild
      for (let i = 0; tail && i < 4; i++, tail = tail.previousElementSibling) {
        if (tail.hasAttribute('data-chat-running')) { cachedRunningEl = tail; break }
      }
      cachedRunningEl ??= (cachedFlow ?? scope).querySelector('[data-chat-running]') ??
        cachedComposerRoot?.querySelector(DESKTOP_STOP_BTN) ?? scope.querySelector(DESKTOP_RUNNING_SEL)
    }
    const runningEl = cachedRunningEl
    if (runningEl) return { active: true, sessionKey, elapsedMs: parseHostElapsedMs(runningEl.textContent), elapsedElement: runningEl }
    return { active: false, sessionKey }
  }
  const pet = createOtterPet(doc, DESKTOP_COMPOSERS, host => {
    const container = doc.createElement('div')
    api.dom.mount(container, host, 'append')
    return { container, dispose() { container.remove() } }
  }, DESKTOP_COMPOSER_ROOT, { detectActivity: detectDesktopActivity })
  let cachedAsset: { path: string; promise: Promise<string | undefined> } | undefined
  const loadAsset = (path: string) => {
    if (cachedAsset?.path === path) return cachedAsset.promise
    const promise = api.assets.readDataUrl(path).then(result => result.dataUrl).catch(() => {
      if (cachedAsset?.path === path) cachedAsset = undefined
      return undefined
    })
    cachedAsset = { path, promise }
    return promise
  }
  let active = true, queued = false, ready = false, retryMedia = false, seen = false
  let frameDark: boolean | null = null
  let config: ThemeConfig | undefined, snapshot: unknown, layer: HTMLElement | undefined, backdrop: Backdrop | undefined
  let anchorEl: Element | null = null, settingsShellEl: Element | null = null
  let settingsRoot: ShadowRoot | undefined, settingsStyle: CSSStyleSheet | undefined
  function applySettingsSheet(next: ShadowRoot | undefined) {
    if (settingsRoot === next) return
    if (settingsRoot) settingsRoot.adoptedStyleSheets = settingsRoot.adoptedStyleSheets.filter(sheet => sheet !== settingsStyle)
    settingsRoot = next
    if (next) {
      if (!settingsStyle) { settingsStyle = new CSSStyleSheet(); settingsStyle.replaceSync(settingsCss) }
      next.adoptedStyleSheets = [...next.adoptedStyleSheets, settingsStyle]
    }
  }
  function syncSettingsSheet() {
    const settings = ['s-settings', 'tone', 'scheme-override', 'font', 'stroke'].some(name => marks.has(name))
    applySettingsSheet(settings ? settingsShellEl?.shadowRoot ?? undefined : undefined)
  }
  function syncLayout() {
    const names: string[] = []
    for (const [name, selector] of [
      ['shell-backing', '[data-app-shell-frame] [data-app-shell-surface-backing]'],
      ['shell-main', '[data-app-shell-frame] [data-app-shell-main-surface]'],
      ['main-backing', '[data-app-shell-main-surface] [data-app-shell-surface-backing]'],
      ['settings-open', 'nav[data-codexhost-settings-open]'],
    ] as const) if (doc.querySelector(selector)) names.push(name)
    reconcileMarks(shellMarks, names, name => api.dom.mark(root, name), name => api.dom.unmark(root, name))
    const nextAux = new Map<Element, string[]>()
    const rail = doc.querySelector('nav[data-app-navigation-rail]')
    if (rail) {
      for (const mark of rail.querySelectorAll('[data-codexhost-mark]')) {
        const btn = mark.closest('button, a, [role="treeitem"]')
        if (btn) nextAux.set(btn, ['brand-btn'])
      }
    }
    for (const el of new Set([...auxMarks.keys(), ...nextAux.keys()])) {
      const owned = auxMarks.get(el) ?? new Set<string>()
      reconcileMarks(owned, nextAux.get(el) ?? [], name => api.dom.mark(el, name), name => api.dom.unmark(el, name))
      if (owned.size) auxMarks.set(el, owned)
      else auxMarks.delete(el)
    }
    if (!settingsShellEl?.isConnected) settingsShellEl = doc.querySelector(SETTINGS_SHELL)
    syncSettingsSheet()
  }
  const petEnabled = () => !forced.matches && config?.otterPet !== false
  function syncPet() { if (active && !api.signal.aborted) { cacheHosts(); pet.sync(petEnabled()) } }
  const scheme = () => desktopHostScheme(root, dark.matches)
  let cachedBase: { scheme: 'light' | 'dark'; value: string } | undefined
  function baseColor() {
    const s = scheme()
    if (cachedBase?.scheme === s) return cachedBase.value
    const native = win.getComputedStyle(root).getPropertyValue('--vscode-editor-background').trim()
    const value = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(native) ? native : nativeCanvas(s)
    cachedBase = { scheme: s, value }
    return value
  }
  function applyMarks() {
    if (!active || api.signal.aborted) return
    const visible = ready && !!layer?.isConnected && !!config?.opacity && !forced.matches
    reconcileMarks(marks, appearanceMarks(forced.matches ? undefined : config, scheme(), visible,
      !!config?.respectReducedTransparency && reduced.matches, effects.fontReady, frameDark, config?.font.preset),
      name => api.dom.mark(root, name), name => api.dom.unmark(root, name))
    syncSettingsSheet()
  }
  function stateChanged(result: RenderState) {
    ready = result.state === 'ready' || result.state === 'fallback'
    frameDark = 'frameDark' in result ? result.frameDark : null
    retryMedia = result.state === 'unavailable' && (result.reason === 'missing-local' || result.reason === 'storage')
    applyMarks()
  }
  function refresh() {
    if (!active || api.signal.aborted) return
    config = effects.effective()
    anchorEl = doc.querySelector(ANCHOR)
    syncLayout()
    if (!anchorEl || !layer?.isConnected) {
      backdrop?.dispose()
      layer?.remove()
      backdrop = layer = undefined
      ready = false
      frameDark = null
    }
    if (anchorEl && doc.body && !layer) {
      layer = doc.createElement('div')
      layer.className = 'tb-desktop-layer'
      layer.setAttribute('aria-hidden', 'true')
      api.dom.mount(layer, doc.body, 'prepend')
      backdrop = createBackdrop(layer, api.signal, media.backgroundBlob, stateChanged, { baseColor, loadAsset })
    }
    backdrop?.setVisible(!forced.matches)
    backdrop?.update(!forced.matches ? config ?? NATIVE_DEFAULT : NATIVE_DEFAULT)
    syncPet()
    applyMarks()
  }
  const hasRelevantNode = (nodes: NodeList, selector: string) => {
    for (const node of nodes) {
      if (node.nodeType !== 1) continue
      const el = node as Element
      if (SKIP_SCAN_TAGS.has(el.tagName)) continue
      if (el.matches(selector) || el.querySelector(selector)) return true
    }
    return false
  }
  const observer = new MutationObserver(records => {
    let needsRefresh = false
    const layerAlive = !!layer?.isConnected && !!anchorEl?.isConnected
    let needsLayout = !!settingsShellEl && !settingsShellEl.isConnected
    let needsPet = petEnabled() && pet.hasLostHost()
    const petHealthy = pet.isHealthy()
    for (const item of records) {
      if (item.type === 'attributes') {
        if (item.target === root) { cachedBase = undefined; needsRefresh = true }
        else if (item.attributeName === 'data-codexhost-settings-open' || item.attributeName === 'data-app-shell-surface-backing' ||
          item.attributeName === 'data-app-shell-main-surface' || item.attributeName === 'data-app-shell-frame') needsLayout = true
        else {
          if (item.attributeName === 'data-app-shell-active-page') cachedPage = cachedComposerRoot = cachedEditor = cachedFlow = cachedRunningEl = null
          needsPet = true
        }
        continue
      }
      if (layer?.contains(item.target)) continue
      if (layerAlive && petHealthy && cachedFlow?.contains(item.target)) {
        if (item.target === cachedFlow) {
          for (const node of [...item.addedNodes, ...item.removedNodes]) {
            if (node.nodeType === 1 && (node as Element).hasAttribute('data-chat-running')) needsPet = true
          }
        }
        continue
      }
      const target = item.target.nodeType === 1 ? item.target as Element : null
      const top = target === doc.body || target === root || target?.id === 'root' || target === anchorEl || !!target?.matches(SHELL_LAYOUT)
      if (cachedComposerRoot?.contains(item.target)) {
        if (!cachedEditor?.isConnected) cachedEditor = cachedComposerRoot.querySelector('[data-composer-input], [contenteditable="true"], textarea')
        if (cachedEditor?.contains(item.target)) continue
        if (target?.matches(DESKTOP_RUNNING_SEL) || target?.matches(DESKTOP_STOP_BTN)) needsPet = true
        for (const node of [...item.addedNodes, ...item.removedNodes]) {
          if (node.nodeType !== 1) continue
          const el = node as Element
          if (SKIP_SCAN_TAGS.has(el.tagName)) continue
          if (el.matches(`${DESKTOP_PET_WATCH}, ${DESKTOP_RUNNING_SEL}, ${DESKTOP_STOP_BTN}`) ||
            el.querySelector(`${DESKTOP_PET_WATCH}, ${DESKTOP_RUNNING_SEL}, ${DESKTOP_STOP_BTN}`)) needsPet = true
        }
        continue
      }
      for (const node of [...item.addedNodes, ...item.removedNodes]) {
        if (node.nodeType !== 1) continue
        const el = node as Element
        if (SKIP_SCAN_TAGS.has(el.tagName)) continue
        if (el.matches(SHELL_LAYOUT)) needsLayout = true
        if (el.matches(`${ACTIVE_PAGE}, ${DESKTOP_COMPOSER_ROOT}, ${DESKTOP_RUNNING_SEL}`)) needsPet = true
      }
      if (top) {
        needsLayout = true
        if (hasRelevantNode(item.addedNodes, `${ACTIVE_PAGE}, ${DESKTOP_COMPOSER_ROOT}`) ||
          hasRelevantNode(item.removedNodes, `${ACTIVE_PAGE}, ${DESKTOP_COMPOSER_ROOT}`)) needsPet = true
      } else if (!petHealthy && (hasRelevantNode(item.addedNodes, DESKTOP_PET_WATCH) || hasRelevantNode(item.removedNodes, DESKTOP_PET_WATCH))) {
        needsPet = true
      }
      if (!layerAlive) {
        if (layer || hasRelevantNode(item.addedNodes, ANCHOR)) needsRefresh = true
      }
    }
    if (!needsRefresh) {
      if (needsLayout) syncLayout()
      if (needsPet) syncPet()
      return
    }
    if (queued) return
    queued = true
    queueMicrotask(() => { queued = false; refresh() })
  })
  const notices = openNotices(notice => {
    if (notice.type === 'settings-committed') void reader.read()
    effects.notice(notice)
    const source = config?.source
    if (notice.type === 'media-changed' && (source?.kind === 'local-image' || source?.kind === 'local-video') && source.id === notice.id) backdrop?.retry()
  })
  const effects = createEffects(doc, api.signal, media, notices, refresh)
  const reader = readSettings(api.storage, (result, independent) => {
    const changed = seen && !equal(snapshot, result)
    if (seen && !changed) return
    snapshot = result
    seen = true
    effects.adopt(result.state === 'ready' ? result.config : undefined)
    refresh()
    if (independent && changed) notices.send({ type: 'settings-observed' })
  }, () => {})
  const offFocus = watchFocus(doc, periodic => {
    if (!periodic) {
      effects.focus()
      if (retryMedia && !forced.matches) backdrop?.retry()
      refresh()
    }
    void reader.read(true)
  }, true)
  function dispose() {
    if (!active) return
    active = false
    api.signal.removeEventListener('abort', dispose)
    offFocus()
    observer.disconnect()
    for (const query of [dark, forced, reduced]) query.removeEventListener('change', refresh)
    reader.dispose()
    effects.dispose()
    notices.close()
    pet.dispose()
    backdrop?.dispose()
    layer?.remove()
    cachedAsset = undefined
    media.close()
    applySettingsSheet(undefined)
    try {
      for (const [el, owned] of auxMarks) reconcileMarks(owned, [], () => {}, name => api.dom.unmark(el, name))
      reconcileMarks(shellMarks, [], () => {}, name => api.dom.unmark(root, name))
      reconcileMarks(marks, [], () => {}, name => api.dom.unmark(root, name))
    } catch { /* Host reclaims inactive marks. */ }
    auxMarks.clear()
    shellMarks.clear()
    marks.clear()
  }
  api.signal.addEventListener('abort', dispose, { once: true })
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] })
  observer.observe(doc, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-app-shell-active-page', 'data-composer-rail-item', 'data-composer-rail-placement', 'data-codexhost-settings-open',
      'data-thread-id', 'data-conversation-session', 'data-turn-status', 'data-composer-stop', 'data-app-shell-surface-backing', 'data-app-shell-main-surface', 'data-app-shell-frame'] })
  for (const query of [dark, forced, reduced]) query.addEventListener('change', refresh)
  refresh()
  void reader.read()
  return dispose
}

define({ activate })
