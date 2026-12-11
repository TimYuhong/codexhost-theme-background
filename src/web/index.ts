import type { Dispose, Scheme, WebApi } from '../host-api.ts'
import { NATIVE_DEFAULT } from '../shared/config.ts'
import type { ThemeConfig } from '../shared/config.ts'
import { createEffects } from '../shared/effects.ts'
import { createMediaStore } from '../shared/media-db.ts'
import { appearanceMarks, nativeCanvas, reconcileMarks } from '../shared/palette.ts'
import { createOtterPet, parseHostElapsedMs } from '../shared/otter-pet.ts'
import { openNotices, readSettings, watchFocus } from '../shared/sync.ts'
import { createBackdrop } from '../render/backdrop-layer.ts'
import type { Backdrop, RenderState } from '../render/backdrop-layer.ts'
import { createWindowChrome, DARK_ATTR, THEME_SOURCE } from './chrome.ts'
import { createHistoryContainment } from './history.ts'

const APP = '[data-cx-region="app"]'
const COMPOSER = '[data-composer-card]'
const COMPOSER_SEAT = '[data-composer-seat]'
const GROUP_PAGE = '[data-group-chat-page]'
const GROUP_COMPOSER = '[data-cx-ext-theme-background-group-composer-card]'
const GROUP_TIMELINE_SCROLL = '[data-group-timeline-scroll]'
const GROUP_LIVE_MEMBER = '[data-group-live-member][data-group-live-phase]'
const COMPOSER_INPUT_HOST = `${COMPOSER}, ${GROUP_COMPOSER}`
const PET_ANCHORS = [
  '[data-composer-seat] [data-testid="todo-panel"]',
  '[data-composer-seat] [data-queue-dock]',
  '[data-composer-top-bar]',
  COMPOSER,
  GROUP_COMPOSER,
] as const
const PET_WATCH = '[data-testid="todo-panel"], [data-queue-dock], [data-composer-top-bar], [data-composer-card], [data-group-live-stack], [data-group-live-member], [data-lulu-changes], .lulu-running-changes, [data-group-chat-page] textarea'
const ACTIVITY_WATCH = '[data-chat-running], [data-conversation-session], [data-group-chat-page]'
const WEB_SUBMIT_SEAT = '[data-toolbar-fixed="end"]'
const WEB_STOP_CONTROL = 'button[data-primary-mode="stop"], button:not([data-primary-mode]) svg rect[width="10"][height="10"]'
const STRUCTURE_WATCH = `${APP}, ${COMPOSER_SEAT}, ${PET_WATCH}, ${ACTIVITY_WATCH}, [data-chat-flow], [data-conversation-content], [data-host-extension-page="theme-background"], [data-cx-region="sidebar"], [data-web-extensions], [data-web-extension-detail]`
const SKIP_SCAN_TAGS = new Set(['SPAN', 'CODE', 'PRE', 'P', 'LI', 'A', 'STRONG', 'EM', 'SVG', 'PATH', 'BR', 'TR', 'TD', 'TH', 'G', 'CIRCLE', 'RECT', 'LINE'])
const PREVIEW = 'data-codexhost-wallpaper-previewing'
const WINDOWS_TITLEBAR = 'data-windows-titlebar'

export function activate(api: WebApi): Dispose {
  if (api.signal.aborted) return () => {}
  const doc = document, win = doc.defaultView!
  const forced = win.matchMedia('(forced-colors: active)')
  const reduced = win.matchMedia('(prefers-reduced-transparency: reduce)')
  const media = createMediaStore(), marks = new Set<string>(), chrome = createWindowChrome(doc)
  const watchHistory = createHistoryContainment(win)
  const columnMarks = new Map<Element, Set<string>>()
  let cachedApp: Element | null = null, cachedFlow: Element | null = null, cachedRunningEl: Element | null = null
  let cachedSessionEl: Element | null = null, cachedComposerSeat: Element | null = null, cachedComposerCard: Element | null = null
  let cachedEditor: Element | null = null
  let cachedPageHost: Element | null = null, cachedSidebarEl: Element | null = null, cachedSidebarCol: Element | null = null
  let cachedGroupPage: Element | null = null, cachedGroupTimeline: Element | null = null
  let cachedGroupDock: Element | null = null, cachedGroupTextarea: Element | null = null
  function cacheHosts() {
    if (!cachedApp?.isConnected || !cachedApp.matches(APP)) cachedApp = doc.querySelector(APP)
    if (!cachedSessionEl?.isConnected) cachedSessionEl = doc.querySelector('[data-conversation-session]')
    if (!cachedFlow?.isConnected) cachedFlow = (cachedSessionEl ?? doc).querySelector('[data-chat-flow]')
    if (!cachedComposerSeat?.isConnected) cachedComposerSeat = doc.querySelector(COMPOSER_SEAT)
    if (!cachedComposerCard?.isConnected) cachedComposerCard = (cachedComposerSeat ?? doc).querySelector(COMPOSER)
    if (!cachedEditor?.isConnected) cachedEditor = (cachedComposerCard ?? cachedComposerSeat)?.querySelector('[data-composer-input], [contenteditable="true"]') ?? null
    if (!cachedGroupPage?.isConnected) cachedGroupPage = (cachedApp ?? doc).querySelector(GROUP_PAGE)
    if (cachedGroupPage) {
      if (!cachedGroupTextarea?.isConnected) cachedGroupTextarea = cachedGroupPage.querySelector('textarea')
    } else {
      cachedGroupTimeline = cachedGroupDock = cachedGroupTextarea = null
    }
  }
  const detectWebActivity = () => {
    cacheHosts()
    if (cachedGroupPage?.isConnected) {
      const roomId = cachedGroupPage.getAttribute('data-group-chat-page') || ''
      const sessionKey = roomId ? `group:${roomId}` : undefined
      const liveScope = cachedGroupTimeline?.isConnected ? cachedGroupTimeline : cachedGroupPage
      let running = false
      const liveMembers = liveScope.querySelectorAll(GROUP_LIVE_MEMBER)
      if (liveMembers.length) {
        for (const el of liveMembers) {
          const phase = el.getAttribute('data-group-live-phase')
          if (phase && phase !== 'needs-you') { running = true; break }
        }
      } else if (cachedGroupTimeline?.isConnected && !cachedGroupTimeline.querySelector('[data-group-live-stack]')) {
        for (const child of cachedGroupTimeline.children) {
          if (child.getAttribute('role') === 'status') { running = true; break }
        }
      }
      return { active: running, sessionKey }
    }
    if (!cachedRunningEl?.isConnected) {
      cachedRunningEl = null
      let tail = cachedFlow?.lastElementChild
      for (let i = 0; tail && i < 4; i++, tail = tail.previousElementSibling) {
        if (tail.hasAttribute('data-chat-running')) { cachedRunningEl = tail; break }
      }
      cachedRunningEl ??= (cachedFlow ?? doc).querySelector('[data-chat-running]')
    }
    const runningEl = cachedRunningEl
    const sessionKey = cachedSessionEl?.getAttribute('data-conversation-session') ?? undefined
    if (runningEl) return { active: true, sessionKey, elapsedMs: parseHostElapsedMs(runningEl.textContent), elapsedElement: runningEl }
    // The send button keeps its stop glyph mounted. Only legacy and separate stop buttons use the icon fallback.
    return { active: !!cachedComposerCard?.querySelector(WEB_SUBMIT_SEAT)?.querySelector(WEB_STOP_CONTROL), sessionKey }
  }
  const pet = createOtterPet(doc, PET_ANCHORS, host => api.dom.mount(host, 'append'), COMPOSER_INPUT_HOST, { detectActivity: detectWebActivity })
  let active = true, queued = false, ready = false, retryMedia = false
  let frameDark: boolean | null = null
  let config: ThemeConfig | undefined, body = doc.body
  let hostScheme: Scheme = body?.hasAttribute(DARK_ATTR) ? 'dark' : 'light'
  let mount: ReturnType<WebApi['dom']['mount']>, backdrop: Backdrop | undefined
  let cachedBase: { body: HTMLElement | null; scheme: Scheme; value: string } | undefined
  const scheme = (): Scheme => hostScheme
  const baseColor = () => {
    const s = scheme()
    if (cachedBase && cachedBase.body === body && cachedBase.scheme === s) return cachedBase.value
    const value = (body ? win.getComputedStyle(body).getPropertyValue(s === 'dark' ?
      '--dsw-static-neutral-bluish-950' : '--dsw-static-neutral-bluish-00').trim() : '') || nativeCanvas(s)
    cachedBase = { body, scheme: s, value }
    return value
  }
  function syncColumns() {
    cacheHosts()
    if (!cachedPageHost?.isConnected) cachedPageHost = cachedApp?.querySelector('[data-host-extension-page="theme-background"]') ?? null
    if (!cachedSidebarEl?.isConnected || !cachedSidebarEl.matches('[data-cx-region="sidebar"]')) cachedSidebarEl = cachedApp?.querySelector('[data-cx-region="sidebar"]') ?? null
    const next = new Map<Element, string[]>()
    const addMark = (el: Element | null | undefined, name: string) => {
      if (!el) return
      const list = next.get(el)
      if (list) { if (!list.includes(name)) list.push(name) }
      else next.set(el, [name])
    }
    for (const [host, name] of [[cachedPageHost, 'page-column'], [cachedSidebarEl, 'sidebar-column']] as const) {
      let column = host?.parentElement
      while (column && column.parentElement !== cachedApp) column = column.parentElement
      if (name === 'sidebar-column') cachedSidebarCol = column ?? null
      if (column && (name !== 'page-column' || column.tagName === 'DIV')) addMark(column, name)
    }
    const pageTablist = cachedPageHost?.closest?.('[role="tabpanel"]')?.previousElementSibling
    if (pageTablist?.getAttribute('role') === 'tablist') addMark(pageTablist, 'page-tablist')
    const extRoot = cachedApp?.querySelector('[data-web-extensions]')
    if (extRoot) {
      for (const child of extRoot.children) {
        if (child.tagName !== 'DIV') continue
        for (const grand of child.children) {
          if (grand.tagName === 'NAV' && grand.getAttribute('role') === 'tablist') { addMark(child, 'ext-sticky'); break }
        }
      }
    }
    const detail = doc.querySelector('[data-web-extension-detail]')
    const detailDialog = detail?.parentElement
    if (detailDialog && detailDialog.getAttribute('role') === 'dialog' && detailDialog.getAttribute('aria-modal') === 'true' &&
      detailDialog.getAttribute('data-shortcut-modal') !== 'settings') {
      addMark(detailDialog, 'ext-detail-dialog')
    }
    if (cachedSidebarEl) {
      const treeParent = cachedSidebarEl.querySelector('[role="tree"]')?.parentElement
      if (treeParent?.tagName === 'DIV') addMark(treeParent, 'sidebar-tree-wrap')
      for (const mark of cachedSidebarEl.querySelectorAll('[data-codexhost-mark], [data-codexhost-wordmark]')) {
        addMark(mark.closest('button'), 'brand-btn')
      }
    }
    // Slot wrappers can sit between phase and content; preserve the former descendant selector exactly.
    for (const content of doc.querySelectorAll('[data-conversation-content]')) {
      for (let parent = content.parentElement; parent; parent = parent.parentElement) {
        if (parent.hasAttribute('data-phase') && parent.getAttribute('data-cx-region') !== 'conversation') {
          addMark(parent, 'conversation-shell')
        }
      }
    }
    if (cachedGroupPage?.isConnected) {
      const textarea = cachedGroupTextarea?.isConnected ? cachedGroupTextarea : (cachedGroupTextarea = cachedGroupPage.querySelector('textarea'))
      const card = textarea?.parentElement?.tagName === 'DIV' ? textarea.parentElement : null
      const scrollByAttr = cachedGroupPage.querySelector(GROUP_TIMELINE_SCROLL)
      let dock = card?.parentElement ?? null
      if (scrollByAttr) {
        while (dock && dock.parentElement && dock.parentElement !== cachedGroupPage && !dock.parentElement.contains(scrollByAttr)) {
          dock = dock.parentElement
        }
      } else if (dock?.parentElement && dock.parentElement !== cachedGroupPage && dock.parentElement.tagName === 'DIV') {
        dock = dock.parentElement
      }
      cachedGroupDock = dock?.tagName === 'DIV' ? dock : null
      let scroll = scrollByAttr ?? cachedGroupDock?.previousElementSibling ?? null
      if (!scrollByAttr) {
        while (scroll && (scroll.tagName !== 'DIV' || scroll.hasAttribute('role'))) scroll = scroll.previousElementSibling
      }
      cachedGroupTimeline = scroll?.firstElementChild?.tagName === 'DIV' ? scroll.firstElementChild : null
      addMark(scroll, 'group-scroll')
      addMark(cachedGroupDock, 'group-composer-dock')
      addMark(card, 'group-composer-card')
      const composerInner = card?.parentElement
      const quickBar = (composerInner
        ? [...composerInner.children].find(el => el !== card && el.tagName === 'DIV' && !el.hasAttribute('role') && !!el.querySelector('[data-group-quick-member]'))
        : undefined)
        ?? (card?.previousElementSibling?.tagName === 'DIV' && !card.previousElementSibling.hasAttribute('role') ? card.previousElementSibling : null)
      if (quickBar) {
        addMark(quickBar, 'group-quick-bar')
        if (petEnabled() && quickBar === card?.previousElementSibling) addMark(quickBar, 'group-pet-pad')
      }
      const toolbar = textarea?.nextElementSibling
      const sendBtn = toolbar?.querySelector('[data-group-composer-action]')
        ?? (toolbar?.lastElementChild?.tagName === 'BUTTON' ? toolbar.lastElementChild : null)
      if (sendBtn?.tagName === 'BUTTON') addMark(sendBtn, 'group-send-btn')
      if (cachedGroupTimeline) {
        for (const row of cachedGroupTimeline.children) {
          if (row.tagName !== 'DIV' || !row.hasAttribute('data-group-msg-seq')) continue
          for (const child of row.children) {
            if (child.tagName !== 'DIV' || !child.children.length) continue
            let hasBubbleBody = false
            for (const grand of child.children) {
              if (grand.tagName === 'DIV' && !grand.hasAttribute('title')) { hasBubbleBody = true; break }
            }
            if (hasBubbleBody) { addMark(child, 'group-user-bubble'); break }
          }
        }
      }
    } else {
      cachedGroupTimeline = cachedGroupDock = cachedGroupTextarea = null
    }
    for (const el of new Set([...columnMarks.keys(), ...next.keys()])) {
      const owned = columnMarks.get(el) ?? new Set<string>()
      reconcileMarks(owned, next.get(el) ?? [], name => api.dom.mark(el, name), name => api.dom.unmark(el, name))
      if (owned.size) columnMarks.set(el, owned)
      else columnMarks.delete(el)
    }
  }
  const petEnabled = () => !forced.matches && config?.otterPet !== false
  function syncPet(refreshStyle = true) { if (active && !api.signal.aborted) pet.sync(petEnabled(), refreshStyle) }
  function syncHistory() { watchHistory(marks.has('tone') || marks.has('backdrop') ? cachedFlow : null) }
  function applyMarks() {
    if (!active || api.signal.aborted || !body) return
    const host = scheme()
    const cover = ready && !forced.matches && !body.hasAttribute(PREVIEW) && !!config?.opacity && !!mount?.container.isConnected
    const names = appearanceMarks(forced.matches ? undefined : config, host, cover,
      !!config?.respectReducedTransparency && reduced.matches, effects.fontReady, frameDark, config?.font.preset)
    if (cover) names.push('cover-native')
    reconcileMarks(marks, names, name => api.dom.mark(body, name), name => api.dom.unmark(body, name))
    syncHistory()
    const effective: Scheme = marks.has('dark') ? 'dark' : marks.has('light') ? 'light' : host
    chrome.update({
      active: !forced.matches && (marks.has('tone') || marks.has('backdrop')),
      effective,
      hostScheme: host,
      accent: config?.accent ?? null,
      allowThemeSource: !(config?.schedule.enabled && config.schedule.mode === 'system'),
      schemeOverride: marks.has('scheme-override'),
    })
  }
  function stateChanged(result: RenderState) {
    ready = result.state === 'ready' || result.state === 'fallback'
    frameDark = 'frameDark' in result ? result.frameDark : null
    retryMedia = result.state === 'unavailable' && (result.reason === 'missing-local' || result.reason === 'storage')
    applyMarks()
  }
  function releaseMount() {
    backdrop?.dispose()
    mount?.dispose()
    mount = backdrop = undefined
    ready = false
    frameDark = null
  }
  const themeObserver = new MutationObserver(records => {
    const darkChanged = records.some(record => record.attributeName === DARK_ATTR)
    const previewChanged = records.some(record => record.attributeName === PREVIEW)
    if (darkChanged) {
      const attr = body?.getAttribute(DARK_ATTR) ?? null
      if (!chrome.ownsDarkAttr(attr)) {
        hostScheme = attr !== null ? 'dark' : 'light'
        chrome.noteHostDark(hostScheme)
        refresh()
        return
      }
    }
    if (previewChanged) refresh()
  })
  const rootObserver = new MutationObserver(records => {
    const source = doc.documentElement.getAttribute(THEME_SOURCE)
    if (records.some(record => record.attributeName === THEME_SOURCE) && !chrome.ownsThemeSource(source)) {
      // ThemePresenter writes the root before body; capture Host intent before reapplying our sentinel.
      if (source === 'system' || source === 'light' || source === 'dark') {
        hostScheme = source === 'system' ? (win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : source
        chrome.noteHostDark(hostScheme)
      }
      refresh()
    } else if (records.some(record => record.attributeName === WINDOWS_TITLEBAR)) {
      applyMarks()
    }
  })
  function watchBody() {
    themeObserver.disconnect()
    if (body) themeObserver.observe(body, { attributes: true, attributeFilter: [PREVIEW, DARK_ATTR] })
  }
  function refresh() {
    if (!active || api.signal.aborted) return
    if (doc.body !== body) {
      if (body) reconcileMarks(marks, [], () => {}, name => api.dom.unmark(body, name))
      body = doc.body
      hostScheme = body?.hasAttribute(DARK_ATTR) ? 'dark' : 'light'
      watchBody()
    }
    config = effects.effective()
    cacheHosts()
    const app = cachedApp
    if (!mount?.container.isConnected || mount.container.parentElement !== app) releaseMount()
    if (!mount && app && body) {
      mount = api.dom.mount('app', 'prepend')
      if (mount) {
        mount.container.classList.add('tb-web-layer')
        mount.container.setAttribute('aria-hidden', 'true')
        backdrop = createBackdrop(mount.container, api.signal, media.backgroundBlob, stateChanged,
          { baseColor, loadAsset: async path => api.assets.url(path) })
      }
    }
    backdrop?.setVisible(!forced.matches && !body?.hasAttribute(PREVIEW))
    backdrop?.update(!forced.matches ? config ?? NATIVE_DEFAULT : NATIVE_DEFAULT)
    syncColumns()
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
  const structure = new MutationObserver(records => {
    const appHealthy = doc.body === body && !!mount?.container.isConnected && !!mount.container.parentElement?.matches(APP)
    let needsPet = petEnabled() && pet.hasLostHost(), needsColumns = false
    if (appHealthy) {
      const petHealthy = pet.isHealthy()
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.attributeName === 'data-conversation-session' || record.attributeName === 'data-group-live-phase') needsPet = true
          else if (record.attributeName === 'data-primary-mode') {
            if (cachedComposerCard?.contains(record.target)) needsPet = true
          }
          else if (record.attributeName === 'data-group-chat-page') {
            needsColumns = needsPet = true
          } else if (record.attributeName === 'data-phase' &&
            (record.target === cachedEditor || (record.target.nodeType === 1 && (record.target as Element).hasAttribute('data-composer-input')))) {
            continue
          } else {
            if (record.attributeName === 'data-host-extension-page') cachedPageHost = null
            needsColumns = true
          }
          continue
        }
        if (petHealthy && cachedFlow?.contains(record.target)) {
          if (record.target === cachedFlow) {
            for (const node of [...record.addedNodes, ...record.removedNodes]) {
              if (node.nodeType === 1 && (node as Element).hasAttribute('data-chat-running')) needsPet = true
            }
          }
          continue
        }
        if (cachedGroupPage?.isConnected && cachedGroupPage.contains(record.target)) {
          if (record.target === cachedGroupTextarea || cachedGroupTextarea?.contains(record.target)) continue
          if (cachedGroupTimeline?.isConnected && cachedGroupTimeline.contains(record.target)) {
            const targetEl = record.target.nodeType === 1 ? record.target as Element : null
            if (record.target === cachedGroupTimeline || targetEl?.hasAttribute('data-group-live-stack')) {
              for (const node of [...record.addedNodes, ...record.removedNodes]) {
                if (node.nodeType !== 1) continue
                const el = node as Element
                if (el.hasAttribute('data-group-live-stack') || el.hasAttribute('data-group-live-member') ||
                  (record.target === cachedGroupTimeline && el.getAttribute('role') === 'status')) needsPet = true
                else if (el.tagName === 'DIV' && el.hasAttribute('data-group-msg-seq')) needsColumns = true
              }
            }
            continue
          }
          if (cachedGroupDock?.isConnected && cachedGroupDock.contains(record.target)) {
            if (record.target === cachedGroupDock || record.target === cachedGroupDock.firstElementChild) {
              for (const node of [...record.addedNodes, ...record.removedNodes]) {
                if (node.nodeType !== 1) continue
                const el = node as Element
                if (el.getAttribute('role') === 'listbox') continue
                needsColumns = needsPet = true
                break
              }
            }
            continue
          }
          if (record.target === cachedGroupPage || record.target === cachedGroupDock?.parentElement ||
            (!cachedGroupTimeline?.isConnected && hasRelevantNode(record.addedNodes, GROUP_TIMELINE_SCROLL))) {
            needsColumns = needsPet = true
          }
          continue
        }
        if (cachedSidebarEl?.isConnected && cachedSidebarCol?.contains(record.target)) continue
        if (cachedComposerSeat?.contains(record.target)) {
          if (!cachedEditor?.isConnected) cachedEditor = (cachedComposerCard ?? cachedComposerSeat).querySelector('[data-composer-input], [contenteditable="true"]')
          if (cachedEditor?.contains(record.target)) continue
          for (const node of [...record.addedNodes, ...record.removedNodes]) {
            if (node.nodeType !== 1) continue
            const el = node as Element
            if (SKIP_SCAN_TAGS.has(el.tagName) && el.tagName !== 'SVG' && el.tagName !== 'RECT') continue
            const relevant = `${PET_WATCH}, ${WEB_SUBMIT_SEAT}, ${WEB_STOP_CONTROL}`
            if (el.matches(relevant) || el.querySelector(relevant)) needsPet = true
          }
          continue
        }
        if (record.target.nodeType === 1) {
          const targetEl = record.target as Element
          if (targetEl.tagName === 'TEXTAREA' || targetEl.closest?.('[data-composer-input], [contenteditable="true"]')) continue
        }
        if (hasRelevantNode(record.addedNodes, STRUCTURE_WATCH) || hasRelevantNode(record.removedNodes, STRUCTURE_WATCH)) {
          needsColumns = needsPet = true
        }
      }
      if (needsColumns) {
        syncColumns()
        syncHistory()
      }
      if (needsPet) syncPet(false)
      return
    } else if (doc.body === body && !mount && !records.some(record => hasRelevantNode(record.addedNodes, APP))) return
    if (queued) return
    queued = true
    queueMicrotask(() => { queued = false; refresh() })
  })
  const notices = openNotices(notice => {
    if (notice.type === 'settings-committed' || notice.type === 'settings-observed') void reader.read()
    effects.notice(notice)
    const source = config?.source
    if (notice.type === 'media-changed' && (source?.kind === 'local-image' || source?.kind === 'local-video') && source.id === notice.id) backdrop?.retry()
  })
  const effects = createEffects(doc, api.signal, media, notices, refresh, async path => api.assets.url(path))
  const reader = readSettings(api.storage, result => {
    effects.adopt(result.state === 'ready' ? result.config : undefined)
    refresh()
  }, () => {})
  const offFocus = watchFocus(doc, () => {
    effects.focus()
    if (retryMedia && !forced.matches && !body?.hasAttribute(PREVIEW)) backdrop?.retry()
    refresh()
    void reader.read()
  })
  function dispose() {
    if (!active) return
    active = false
    api.signal.removeEventListener('abort', dispose)
    offFocus()
    structure.disconnect()
    watchHistory(null)
    themeObserver.disconnect()
    rootObserver.disconnect()
    for (const query of [forced, reduced]) query.removeEventListener('change', refresh)
    reader.dispose()
    effects.dispose()
    notices.close()
    pet.dispose()
    releaseMount()
    media.close()
    chrome.dispose(scheme())
    try {
      for (const [el, owned] of columnMarks) reconcileMarks(owned, [], () => {}, name => api.dom.unmark(el, name))
      if (body) reconcileMarks(marks, [], () => {}, name => api.dom.unmark(body, name))
    } catch { /* Host reclaims inactive marks. */ }
    columnMarks.clear()
    marks.clear()
  }
  api.signal.addEventListener('abort', dispose, { once: true })
  structure.observe(doc, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-conversation-session', 'data-group-chat-page', 'data-group-live-phase', 'data-primary-mode', 'data-phase', 'data-host-extension-page', 'data-cx-region'] })
  rootObserver.observe(doc.documentElement, { attributes: true, attributeFilter: [WINDOWS_TITLEBAR, THEME_SOURCE] })
  watchBody()
  for (const query of [forced, reduced]) query.addEventListener('change', refresh)
  refresh()
  void reader.read()
  return dispose
}
