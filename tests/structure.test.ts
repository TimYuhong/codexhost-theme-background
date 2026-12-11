import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import { build } from 'esbuild'
import { DEFAULT } from '../src/shared/config.ts'
import { createHistoryContainment } from '../src/web/history.ts'

// Exercise the real entry points/observers; isolate rendering, storage and the separately tested pet.
class El {
  attrs = new Map<string, string>()
  children: El[] = []
  parentElement: El | null = null
  style: Record<string, string> = {}
  className = ''
  classList = { add: (_name: string) => {} }
  textContent = ''
  shadowRoot?: { adoptedStyleSheets: unknown[] }
  queries = 0
  closestCalls = 0
  tagName: string
  constructor(tagName = 'DIV', attributes: Record<string, string> = {}) {
    this.tagName = tagName
    for (const [key, value] of Object.entries(attributes)) this.attrs.set(key, value)
  }
  get id() { return this.getAttribute('id') ?? '' }
  get nodeType() { return 1 }
  get isConnected(): boolean { return this.tagName === 'HTML' || !!this.parentElement?.isConnected }
  get firstElementChild(): El | null { return this.children[0] ?? null }
  get lastElementChild(): El | null { return this.children.at(-1) ?? null }
  get nextElementSibling(): El | null {
    const siblings = this.parentElement?.children ?? []
    const idx = siblings.indexOf(this)
    return idx >= 0 ? siblings[idx + 1] ?? null : null
  }
  get previousElementSibling(): El | null {
    const siblings = this.parentElement?.children ?? []
    return siblings[siblings.indexOf(this) - 1] ?? null
  }
  hasAttribute(name: string) { return this.attrs.has(name) }
  getAttribute(name: string) { return this.attrs.get(name) ?? null }
  setAttribute(name: string, value: string) { this.attrs.set(name, value) }
  removeAttribute(name: string) { this.attrs.delete(name) }
  append(...nodes: El[]) { for (const node of nodes) { node.remove(); node.parentElement = this; this.children.push(node) } }
  prepend(node: El) { node.remove(); node.parentElement = this; this.children.unshift(node) }
  remove() {
    const siblings = this.parentElement?.children
    if (siblings) siblings.splice(siblings.indexOf(this), 1)
    this.parentElement = null
  }
  contains(node: El): boolean { return node === this || !!node.parentElement && this.contains(node.parentElement) }
  matches(selector: string): boolean {
    return selector.split(',').some(rule => {
      const parts = rule.trim().split(/\s+/)
      const own = parts.pop()!
      const excluded = [...own.matchAll(/:not\(\[([\w-]+)\]\)/g)]
      if (excluded.some(([, key]) => this.hasAttribute(key!))) return false
      const positive = own.replace(/:not\(\[[\w-]+\]\)/g, '')
      if (positive.includes(':')) return false
      const tag = /^[a-z]+/i.exec(own)?.[0]
      if (tag && tag.toUpperCase() !== this.tagName) return false
      const attrs = [...positive.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)]
      if (!attrs.length && !tag) return false
      if (!attrs.every(([, key, value]) => this.hasAttribute(key!) && (value === undefined || this.getAttribute(key!) === value))) return false
      if (!parts.length) return true
      for (let parent = this.parentElement; parent; parent = parent.parentElement) if (parent.matches(parts.join(' '))) return true
      return false
    })
  }
  all(): El[] { return this.children.flatMap(child => [child, ...child.all()]) }
  querySelector(selector: string): El | null {
    this.queries++
    assert.ok(!this.hasAttribute('data-stream-leaf'), 'never scan a streaming message subtree')
    return this.all().find(el => el.matches(selector)) ?? null
  }
  querySelectorAll(selector: string) { this.queries++; return this.all().filter(el => el.matches(selector)) }
  closest(selector: string): El | null {
    this.closestCalls++
    assert.ok(!this.hasAttribute('data-stream-leaf'), 'never climb streaming message ancestors')
    return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null
  }
}

test('Web history contains only measured top-level rows and releases them on removal or disable', () => {
  type Size = { target: El; contentBoxSize: { blockSize: number }[] }
  type Change = { addedNodes: El[]; removedNodes: El[] }
  let measure!: (entries: Size[]) => void
  let change!: (records: Change[]) => void
  const observed = new Set<El>()
  const scroller = new El('DIV', { 'data-conversation-scroll': '' })
  const flow = new El('DIV', { 'data-chat-flow': '' })
  function row() {
    const el = new El('DIV', { 'data-chat-flow-key': 'row' })
    const styles = new Map<string, string>()
    Object.assign(el.style, {
      setProperty: (name: string, value: string) => styles.set(name, value),
      removeProperty: (name: string) => styles.delete(name),
    })
    return { el, styles }
  }
  const first = row(), nested = row(), added = row()
  scroller.append(flow); flow.append(first.el, new El()); first.el.append(nested.el)
  const setFlow = createHistoryContainment({
    HTMLElement: El,
    CSS: { supports: () => true },
    ResizeObserver: class {
      constructor(callback: typeof measure) { measure = callback }
      observe(el: El) { observed.add(el) }
      unobserve(el: El) { observed.delete(el) }
      disconnect() { observed.clear() }
    },
    MutationObserver: class {
      constructor(callback: typeof change) { change = callback }
      observe(el: El, options: MutationObserverInit) { assert.equal(el, flow); assert.deepEqual(options, { childList: true }) }
      disconnect() {}
    },
  } as unknown as Window & typeof globalThis)
  setFlow(flow as unknown as Element)
  assert.deepEqual([...observed], [first.el])
  assert.equal(first.el.hasAttribute('data-tb-history-sized'), false)
  measure([{ target: first.el, contentBoxSize: [{ blockSize: 84.5 }] }])
  assert.equal(first.styles.get('--tb-history-block-size'), '84.5px')
  assert.equal(first.el.hasAttribute('data-tb-history-sized'), true)
  first.el.remove(); flow.append(added.el)
  change([{ removedNodes: [first.el], addedNodes: [added.el] }])
  assert.deepEqual([...observed], [added.el])
  assert.equal(first.el.hasAttribute('data-tb-history-sized'), false)
  assert.equal(first.styles.size, 0)
  measure([{ target: added.el, contentBoxSize: [{ blockSize: 32 }] }])
  setFlow(null)
  assert.equal(observed.size, 0)
  assert.equal(added.el.hasAttribute('data-tb-history-sized'), false)
  assert.equal(added.styles.size, 0)
})

for (const { target, hasFlow } of [{ target: 'web', hasFlow: true }, { target: 'desktop', hasFlow: true }, { target: 'desktop', hasFlow: false }] as const) test(`${target} observers (flow=${hasFlow}) ignore 200 streamed subtrees, retain activity/dock/layout events and clean marks`, async () => {
  const el = (attrs: Record<string, string> = {}, tag = 'DIV') => new El(tag, attrs)
  const root = el({}, 'HTML'), body = el({}, 'BODY'), app = el({ 'data-cx-region': 'app', 'id': 'root' })
  Object.assign(root, { dataset: { theme: 'dark' } })
  const frame = el({ 'data-app-shell-frame': '' }), main = el({ 'data-app-shell-main-surface': '' })
  const backing = el({ 'data-app-shell-surface-backing': '' }), nav = el({ 'data-app-navigation-rail': '' }, 'NAV')
  const sidebarCol = el(), sidebar = el({ 'data-cx-region': 'sidebar' }), center = el()
  const phase = el({ 'data-phase': 'active' }), slot = el(), session = el({ 'data-conversation-content': '', 'data-conversation-session': 's1', 'data-app-shell-active-page': 'true', 'data-thread-id': 's1' })
  const flow = el(hasFlow ? { 'data-chat-flow': '' } : {}), running = el({ 'data-chat-running': '' })
  const seat = el({ 'data-composer-seat': '', 'data-codex-composer-root': '' }), composer = el({ 'data-composer-card': '', 'data-composer-surface-variant': 'chat' })
  const editor = el({ 'data-composer-input': '', 'contenteditable': 'true', 'data-phase': 'idle' })
  root.append(body); body.append(app); app.append(frame); frame.append(nav, main); main.append(backing, sidebarCol, center)
  // Web columns are direct app children; Desktop's shell owns the same chat subtree.
  if (target === 'web') app.append(sidebarCol, center)
  sidebarCol.append(sidebar); center.append(phase); phase.append(slot); slot.append(session); session.append(flow, seat); seat.append(composer); composer.append(editor); flow.append(running)
  const observers: { callback: (records: unknown[]) => void; targets: { node: unknown; options: MutationObserverInit }[] }[] = []
  class Observer {
    targets: { node: unknown; options: MutationObserverInit }[] = []
    callback: (records: unknown[]) => void
    constructor(callback: (records: unknown[]) => void) { this.callback = callback; observers.push(this) }
    observe(node: unknown, options: MutationObserverInit) { this.targets.push({ node, options }) }
    disconnect() { this.targets = [] }
  }
  const win = Object.assign(new EventTarget(), { matchMedia: () => Object.assign(new EventTarget(), { matches: false }) })
  const doc = Object.assign(new EventTarget(), {
    documentElement: root, body, defaultView: win,
    querySelector: (selector: string) => root.querySelector(selector), querySelectorAll: (selector: string) => root.querySelectorAll(selector),
    createElement: (tag: string) => el({}, tag.toUpperCase()),
  })
  const stats = { config: { ...DEFAULT, schemeOverride: 'dark' }, effective: 0, updates: 0, applies: 0, petSync: 0,
    reread: () => {},
    activity: {} as { active: boolean; sessionKey?: string }, detect: (() => ({})) as () => { active: boolean; sessionKey?: string } }
  const stubs: Record<string, string> = {
    'effects.ts': `export const createEffects = () => ({ effective() { __tbTest.effective++; return __tbTest.config }, fontReady: false, adopt() {}, notice() {}, focus() {}, dispose() {} })`,
    'media-db.ts': `export const createMediaStore = () => ({ close() {} })`,
    'backdrop-layer.ts': `export const createBackdrop = () => ({ update() { __tbTest.updates++ }, setVisible() {}, dispose() {} })`,
    'sync.ts': `export const equal = (a,b) => a === b; export const openNotices = () => ({ close() {} }); export const watchFocus = () => () => {}; export const readSettings = (_storage, changed) => { __tbTest.reread = () => changed({ state: 'ready', config: __tbTest.config }); return { read: async () => {}, dispose() {} } }`,
    'otter-pet.ts': `export const parseHostElapsedMs = () => undefined; export function createOtterPet(doc, selectors, mount, input, options) { let host; __tbTest.detect = options.detectActivity; return { sync() { __tbTest.petSync++; host = doc.querySelector(input); __tbTest.activity = options.detectActivity() }, isHealthy: () => !!host?.isConnected, hasLostHost: () => !!host && !host.isConnected, dispose() {} } }`,
    'chrome.ts': `export const DARK_ATTR='data-ds-dark-theme', THEME_SOURCE='data-ds-theme-source'; export const createWindowChrome = () => ({ update() {}, dispose() {} })`,
  }
  const built = await build({ entryPoints: [`src/${target}/index.ts`], bundle: true, write: false, format: 'iife', globalName: 'extension', loader: { '.css': 'text' },
    plugins: [{ name: 'fixture', setup(builder) {
      builder.onLoad({ filter: /\.ts$/ }, args => {
        const stub = stubs[args.path.split(/[\\/]/).at(-1)!]
        if (stub) return { contents: stub, loader: 'ts' }
        if (args.path === resolve(`src/${target}/index.ts`)) return { contents: readFileSync(args.path, 'utf8').replace('function applyMarks() {', 'function applyMarks() { __tbTest.applies++;'), loader: 'ts', resolveDir: resolve(`src/${target}`) }
        return undefined
      })
    } }],
  })
  let desktopActivate: (api: unknown) => () => void = () => () => {}
  const scope = vm.createContext({ document: doc, Element: El, MutationObserver: Observer, AbortController, queueMicrotask,
    CSSStyleSheet: class { replaceSync() {} }, __tbTest: stats, define: (entry: { activate: typeof desktopActivate }) => { desktopActivate = entry.activate } })
  vm.runInContext(built.outputFiles[0]!.text, scope)
  const prefix = target === 'web' ? 'data-cx-ext-theme-background-' : 'data-cx-theme-background-'
  const signal = new AbortController()
  const api = { signal: signal.signal, assets: {}, storage: {}, dom: {
    mark: (node: El, name: string) => { assert.match(name, /^[a-z][a-z0-9-]{0,31}$/); node.setAttribute(prefix + name, '') },
    unmark: (node: El, name: string) => node.removeAttribute(prefix + name),
    mount(node: El | string, parent: El | string) {
      if (target === 'web') {
        const container = el(), host = node === 'app' ? app : node as El
        if (parent === 'prepend') host.prepend(container); else host.append(container)
        return { container, dispose() { container.remove() } }
      }
      ;(parent as El).prepend(node as El)
    },
  } }
  const dispose = target === 'web' ? scope.extension.activate(api) as () => void : desktopActivate(api)
  const emit = (node: El, addedNodes: El[] = [], removedNodes: El[] = [], attributeName?: string) => {
    for (const observer of observers) if (observer.targets.some(({ node: watched, options }) =>
      (watched === doc || watched === node) && (attributeName ? options.attributes && options.attributeFilter?.includes(attributeName) : options.childList))) {
      observer.callback([{ target: node, addedNodes, removedNodes, type: attributeName ? 'attributes' : 'childList', attributeName }])
    }
  }
  assert.equal(stats.activity.active, true)
  if (target === 'web') {
    running.remove(); emit(flow, [], [running])
    const submitSeat = el({ 'data-toolbar-fixed': 'end' }), primary = el({ 'data-primary-mode': 'send' }, 'BUTTON')
    const glyphStack = el({ 'aria-hidden': 'true' }, 'SPAN'), send = el({}, 'SVG'), stop = el({}, 'SVG')
    stop.append(el({ width: '10', height: '10' }, 'RECT'))
    glyphStack.append(send, stop); primary.append(glyphStack); submitSeat.append(primary); composer.append(submitSeat)
    emit(composer, [submitSeat])
    assert.equal(stats.activity.active, false, '0.43 send mode includes a hidden stop glyph')
    primary.setAttribute('data-primary-mode', 'stop'); emit(primary, [], [], 'data-primary-mode')
    assert.equal(stats.activity.active, true, 'switching the mounted primary button to stop activates the pet')
    primary.setAttribute('data-primary-mode', 'send'); emit(primary, [], [], 'data-primary-mode')
    assert.equal(stats.activity.active, false, 'returning to send mode clears the active state')
    const separateStop = el({}, 'BUTTON'), separateGlyph = el({}, 'SVG')
    separateGlyph.append(el({ width: '10', height: '10' }, 'RECT')); separateStop.append(separateGlyph); submitSeat.prepend(separateStop)
    emit(submitSeat, [separateStop])
    assert.equal(stats.activity.active, true, 'a separate stop control can coexist with send mode')
    separateStop.remove(); emit(submitSeat, [], [separateStop])
    assert.equal(stats.activity.active, false)
    flow.append(running); emit(flow, [running])
    assert.equal(stats.activity.active, true, 'the Host running row remains an independent activity signal')
  }
  const before = { updates: stats.updates, applies: stats.applies, effective: stats.effective, sync: stats.petSync }
  for (let i = 0; i < 200; i++) {
    const message = el({ 'data-stream-leaf': '' }), p = el({ 'data-stream-leaf': '' }, 'P'), span = el({}, 'SPAN')
    message.append(p); p.append(span); flow.append(message); emit(flow, [message])
    const fragment = el({ 'data-stream-leaf': '' }); p.append(fragment); emit(p, [fragment])
    assert.equal(message.queries + p.queries + message.closestCalls + p.closestCalls, 0)
  }
  const editorScansBefore = root.queries
  for (let i = 0; i < 200; i++) {
    const line = el({ 'data-stream-leaf': '' }, 'P'), chunk = el({ 'data-stream-leaf': '' }, 'SPAN')
    line.append(chunk); editor.append(line); emit(editor, [line])
    editor.setAttribute('data-phase', i % 2 ? 'drafting' : 'idle'); emit(editor, [], [], 'data-phase')
    line.remove(); emit(editor, [], [line])
    assert.equal(line.queries + chunk.queries + line.closestCalls + chunk.closestCalls, 0)
  }
  assert.equal(root.queries, editorScansBefore, 'typing inside composer editor never scans document or column layout')
  assert.deepEqual({ updates: stats.updates, applies: stats.applies, effective: stats.effective, sync: stats.petSync }, before)
  const documentScans = root.queries
  for (let i = 0; i < 200; i++) assert.equal(stats.detect().active, true)
  assert.equal(root.queries, documentScans, 'cached activity probes never scan the document')
  running.remove(); emit(flow, [], [running]); assert.equal(stats.activity.active, false)
  flow.append(running); emit(flow, [running]); assert.equal(stats.activity.active, true)
  session.setAttribute('data-conversation-session', 's2'); session.setAttribute('data-thread-id', 's2')
  emit(session, [], [], target === 'web' ? 'data-conversation-session' : 'data-thread-id')
  assert.equal(stats.activity.sessionKey, 's2')
  const syncs = stats.petSync, dock = el({ 'data-queue-dock': '', 'data-composer-rail': '' })
  seat.append(dock); emit(seat, [dock]); assert.ok(stats.petSync > syncs)
  if (target === 'desktop') {
    for (const name of ['shell-backing', 'shell-main', 'main-backing']) assert.ok(root.hasAttribute(prefix + name))
    const settings = el({ 'data-codexhost-settings-shell': '' }), wrapper = el()
    settings.shadowRoot = { adoptedStyleSheets: [] }; wrapper.append(settings); body.append(wrapper); emit(body, [wrapper])
    assert.equal(settings.shadowRoot.adoptedStyleSheets.length, 1)
    nav.setAttribute('data-codexhost-settings-open', ''); emit(nav, [], [], 'data-codexhost-settings-open')
    assert.ok(root.hasAttribute(prefix + 'settings-open'))
    wrapper.remove(); emit(body, [], [wrapper]); assert.equal(settings.shadowRoot.adoptedStyleSheets.length, 0)
    nav.removeAttribute('data-codexhost-settings-open'); emit(nav, [], [], 'data-codexhost-settings-open')
    assert.ok(!root.hasAttribute(prefix + 'settings-open'))
    backing.remove(); emit(main, [], [backing]); assert.ok(!root.hasAttribute(prefix + 'main-backing'))
    const nextPage = el({ 'data-app-shell-active-page': 'false', 'data-thread-id': 's3' }), nextFlow = el({ 'data-chat-flow': '' })
    nextPage.append(nextFlow); center.append(nextPage)
    session.setAttribute('data-app-shell-active-page', 'false'); nextPage.setAttribute('data-app-shell-active-page', 'true')
    emit(nextPage, [], [], 'data-app-shell-active-page')
    assert.deepEqual({ ...stats.activity }, { active: false, sessionKey: 's3' }, 'connected inactive pages cannot keep the old running state alive')
    const brandBtn = el({}, 'BUTTON'), brandMark = el({ 'data-codexhost-mark': 'otter-colored' }, 'SPAN')
    brandBtn.append(brandMark); nav.append(brandBtn); emit(nav, [brandBtn])
    assert.ok(brandBtn.hasAttribute(prefix + 'brand-btn'))
  } else {
    assert.ok(sidebarCol.hasAttribute(prefix + 'sidebar-column'))
    assert.ok(phase.hasAttribute(prefix + 'conversation-shell'), 'phase mark survives nested slot wrappers')
    const treeWrap = el(), tree = el({ role: 'tree' }), brandBtn = el({}, 'BUTTON'), brandMark = el({ 'data-codexhost-mark': 'otter' }, 'SVG')
    treeWrap.append(tree); brandBtn.append(brandMark); sidebar.append(treeWrap, brandBtn)
    const tablist = el({ role: 'tablist' }), tabpanel = el({ role: 'tabpanel' }), page = el({ 'data-host-extension-page': 'theme-background' })
    tabpanel.append(page); center.append(tablist, tabpanel); emit(center, [tablist, tabpanel])
    assert.ok(center.hasAttribute(prefix + 'page-column'))
    assert.ok(tablist.hasAttribute(prefix + 'page-tablist'))
    assert.ok(treeWrap.hasAttribute(prefix + 'sidebar-tree-wrap'))
    assert.ok(brandBtn.hasAttribute(prefix + 'brand-btn'))
    const extRoot = el({ 'data-web-extensions': '' }), extSticky = el(), extNav = el({ role: 'tablist' }, 'NAV')
    extSticky.append(extNav); extRoot.append(extSticky); center.append(extRoot); emit(center, [extRoot])
    assert.ok(extSticky.hasAttribute(prefix + 'ext-sticky'))
    const detailDialog = el({ role: 'dialog', 'aria-modal': 'true' }), detail = el({ 'data-web-extension-detail': '' })
    detailDialog.append(detail); body.append(detailDialog); emit(body, [detailDialog])
    assert.ok(detailDialog.hasAttribute(prefix + 'ext-detail-dialog'))
    page.setAttribute('data-host-extension-page', 'other'); emit(page, [], [], 'data-host-extension-page')
    assert.ok(!center.hasAttribute(prefix + 'page-column'))
    assert.ok(!tablist.hasAttribute(prefix + 'page-tablist'))
    page.setAttribute('data-host-extension-page', 'theme-background'); emit(page, [], [], 'data-host-extension-page')
    assert.ok(center.hasAttribute(prefix + 'page-column'))
    tabpanel.remove(); emit(center, [], [tabpanel]); assert.ok(!center.hasAttribute(prefix + 'page-column'))
    phase.removeAttribute('data-phase'); emit(phase, [], [], 'data-phase')
    assert.ok(!phase.hasAttribute(prefix + 'conversation-shell'))
    sidebar.remove(); emit(sidebarCol, [], [sidebar])
    assert.ok(!sidebarCol.hasAttribute(prefix + 'sidebar-column'), 'removing the sidebar clears the surviving column wrapper')
  }
  assert.equal(stats.updates, before.updates, 'activity, dock and layout events never update the wallpaper')
  assert.equal(stats.applies, before.applies, 'activity, dock and layout events never reapply appearance')
  if (!hasFlow) signal.abort()
  dispose(); signal.abort()
  assert.ok(observers.every(observer => observer.targets.length === 0))
  for (const node of [root, body, ...root.all()]) assert.ok([...node.attrs.keys()].every(key => !key.startsWith(prefix)))
})

test('web group chat marks structural slots across v0.40 layout, ignores idle status nodes, tracks live stack and cleans marks', async () => {
  const el = (attrs: Record<string, string> = {}, tag = 'DIV') => new El(tag, attrs)
  const root = el({}, 'HTML'), body = el({}, 'BODY'), app = el({ 'data-cx-region': 'app', id: 'root' })
  const mainSlot = el({ 'data-slot': 'main' })
  const groupPage = el({ 'data-group-chat-page': 'room-1' })
  const pageSplit = el(), pageMain = el(), pageBody = el(), timelineFrame = el()
  const header = el({ 'data-window-drag': '' }, 'HEADER')
  const scroll = el({ 'data-group-timeline-scroll': '', 'data-group-room-id': 'room-1' }), timeline = el()
  const systemRow = el({ 'data-group-msg-seq': '1' }), systemPill = el({}, 'SPAN')
  systemRow.append(systemPill)
  const userRow = el({ 'data-group-msg-seq': '2' })
  const fileList = el(), fileCard = el({ title: '/tmp/a.txt' })
  fileList.append(fileCard)
  const userBubble = el(), userBubbleText = el()
  userBubble.append(userBubbleText)
  const userMeta = el()
  userRow.append(fileList, userBubble, userMeta)
  const agentRow = el({ 'data-group-msg-seq': '3' }, 'ARTICLE')
  // Descendant role="status" (e.g. HoverCard status) and side drawer status must NEVER trigger working timer.
  agentRow.append(el({ role: 'status' }, 'SPAN'))
  timeline.append(systemRow, userRow, agentRow)
  scroll.append(timeline)
  timelineFrame.append(scroll)
  const dock = el(), dockInner = el(), quickBar = el(), quickChips = el(), quickChipBtn = el({ 'data-group-quick-member': 'm1' }, 'BUTTON')
  quickChips.append(quickChipBtn); quickBar.append(quickChips)
  const composerCard = el(), textarea = el({}, 'TEXTAREA'), toolbar = el(), toolbarLeft = el(), toolbarRight = el(), sendWrap = el({}, 'SPAN'), sendBtn = el({ 'data-group-composer-action': 'send' }, 'BUTTON')
  sendWrap.append(sendBtn); toolbarRight.append(sendWrap); toolbar.append(toolbarLeft, toolbarRight)
  composerCard.append(textarea, toolbar)
  dockInner.append(quickBar, composerCard)
  dock.append(dockInner)
  const memoryDrawer = el(), memoryBanner = el({ role: 'status', 'data-group-memory-out-of-date': '' })
  memoryDrawer.append(memoryBanner)
  pageBody.append(timelineFrame, dock)
  pageMain.append(header, pageBody)
  pageSplit.append(pageMain, memoryDrawer)
  groupPage.append(pageSplit)
  root.append(body); body.append(app); app.append(mainSlot); mainSlot.append(groupPage)

  const observers: { callback: (records: unknown[]) => void; targets: { node: unknown; options: MutationObserverInit }[] }[] = []
  class Observer {
    targets: { node: unknown; options: MutationObserverInit }[] = []
    callback: (records: unknown[]) => void
    constructor(callback: (records: unknown[]) => void) { this.callback = callback; observers.push(this) }
    observe(node: unknown, options: MutationObserverInit) { this.targets.push({ node, options }) }
    disconnect() { this.targets = [] }
  }
  const win = Object.assign(new EventTarget(), { matchMedia: () => Object.assign(new EventTarget(), { matches: false }) })
  const doc = Object.assign(new EventTarget(), {
    documentElement: root, body, defaultView: win,
    querySelector: (selector: string) => root.querySelector(selector), querySelectorAll: (selector: string) => root.querySelectorAll(selector),
    createElement: (tag: string) => el({}, tag.toUpperCase()),
  })
  const stats = {
    config: { ...DEFAULT, otterPet: true },
    updates: 0, applies: 0, petSync: 0,
    host: null as El | null,
    reread: () => {},
    activity: {} as { active: boolean; sessionKey?: string },
    detect: (() => ({ active: false })) as () => { active: boolean; sessionKey?: string },
  }
  const stubs: Record<string, string> = {
    'effects.ts': `export const createEffects = () => ({ effective() { return __tbTest.config }, fontReady: false, adopt() {}, notice() {}, focus() {}, dispose() {} })`,
    'media-db.ts': `export const createMediaStore = () => ({ close() {} })`,
    'backdrop-layer.ts': `export const createBackdrop = () => ({ update() { __tbTest.updates++ }, setVisible() {}, dispose() {} })`,
    'sync.ts': `export const equal = (a,b) => a === b; export const openNotices = () => ({ close() {} }); export const watchFocus = () => () => {}; export const readSettings = (_storage, changed) => { __tbTest.reread = () => changed({ state: 'ready', config: __tbTest.config }); return { read: async () => {}, dispose() {} } }`,
    'otter-pet.ts': `export const parseHostElapsedMs = () => undefined; export function createOtterPet(doc, selectors, mount, input, options) { let host; __tbTest.detect = options.detectActivity; return { sync(enabled) { __tbTest.petSync++; host = enabled ? selectors.map(sel => doc.querySelector(sel)).find(Boolean) ?? null : null; __tbTest.host = host; __tbTest.activity = options.detectActivity() }, isHealthy: () => !!host?.isConnected, hasLostHost: () => !!host && !host.isConnected, dispose() {} } }`,
    'chrome.ts': `export const DARK_ATTR='data-ds-dark-theme', THEME_SOURCE='data-ds-theme-source'; export const createWindowChrome = () => ({ update() {}, dispose() {} })`,
  }
  const built = await build({ entryPoints: ['src/web/index.ts'], bundle: true, write: false, format: 'iife', globalName: 'extension', loader: { '.css': 'text' },
    plugins: [{ name: 'fixture', setup(builder) {
      builder.onLoad({ filter: /\.ts$/ }, args => {
        const stub = stubs[args.path.split(/[\\/]/).at(-1)!]
        if (stub) return { contents: stub, loader: 'ts' }
        if (args.path === resolve('src/web/index.ts')) return { contents: readFileSync(args.path, 'utf8').replace('function applyMarks() {', 'function applyMarks() { __tbTest.applies++;'), loader: 'ts', resolveDir: resolve('src/web') }
        return undefined
      })
    } }],
  })
  const scope = vm.createContext({ document: doc, Element: El, MutationObserver: Observer, AbortController, queueMicrotask, __tbTest: stats })
  vm.runInContext(built.outputFiles[0]!.text, scope)
  const prefix = 'data-cx-ext-theme-background-'
  const signal = new AbortController()
  const api = { signal: signal.signal, assets: {}, storage: {}, dom: {
    mark: (node: El, name: string) => { assert.match(name, /^[a-z][a-z0-9-]{0,31}$/); node.setAttribute(prefix + name, '') },
    unmark: (node: El, name: string) => node.removeAttribute(prefix + name),
    mount(node: El | string, parent: El | string) {
      const container = el(), host = node === 'app' ? app : node as El
      if (parent === 'prepend') host.prepend(container); else host.append(container)
      return { container, dispose() { container.remove() } }
    },
  } }
  const dispose = scope.extension.activate(api) as () => void
  const emit = (node: El, addedNodes: El[] = [], removedNodes: El[] = [], attributeName?: string) => {
    for (const observer of observers) if (observer.targets.some(({ node: watched, options }) =>
      (watched === doc || watched === node) && (attributeName ? options.attributes && options.attributeFilter?.includes(attributeName) : options.childList))) {
      observer.callback([{ target: node, addedNodes, removedNodes, type: attributeName ? 'attributes' : 'childList', attributeName }])
    }
  }

  assert.ok(scroll.hasAttribute(prefix + 'group-scroll'))
  assert.ok(dock.hasAttribute(prefix + 'group-composer-dock'))
  assert.ok(composerCard.hasAttribute(prefix + 'group-composer-card'))
  assert.ok(quickBar.hasAttribute(prefix + 'group-quick-bar'))
  assert.ok(quickBar.hasAttribute(prefix + 'group-pet-pad'))
  assert.ok(sendBtn.hasAttribute(prefix + 'group-send-btn'))
  assert.ok(userBubble.hasAttribute(prefix + 'group-user-bubble'))
  assert.ok(!systemPill.hasAttribute(prefix + 'group-user-bubble'))
  assert.ok(!fileList.hasAttribute(prefix + 'group-user-bubble'))
  assert.ok(!userMeta.hasAttribute(prefix + 'group-user-bubble'))
  assert.equal(stats.host, composerCard, 'otter pet anchors directly on the group composer card')
  assert.deepEqual({ ...stats.activity }, { active: false, sessionKey: 'group:room-1' })

  // Streaming 200 chunks inside an agent article, typing in textarea, and toggling @ mention listbox must not scan the DOM or resync columns/pet.
  const before = { updates: stats.updates, applies: stats.applies, sync: stats.petSync, queries: root.queries }
  for (let i = 0; i < 200; i++) {
    const p = el({ 'data-stream-leaf': '' }, 'P'), span = el({}, 'SPAN')
    p.append(span); agentRow.append(p); emit(agentRow, [p])
    const chunk = el({ 'data-stream-leaf': '' }); p.append(chunk); emit(p, [chunk])
    emit(textarea, [el({}, 'SPAN')])
    assert.equal(p.queries + p.closestCalls, 0)
  }
  const mentionPopover = el({ role: 'listbox' })
  dockInner.prepend(mentionPopover); emit(dockInner, [mentionPopover])
  mentionPopover.remove(); emit(dockInner, [], [mentionPopover])
  assert.deepEqual({ updates: stats.updates, applies: stats.applies, sync: stats.petSync, queries: root.queries }, before)

  // Group live stack drives activity accurately: streaming/thinking => active, needs-you => inactive, streaming chunks skip DOM scans.
  const liveStack = el({ 'data-group-live-stack': '' })
  const liveMember = el({ 'data-group-live-member': 'm1', 'data-group-live-phase': 'streaming' }, 'ARTICLE')
  liveStack.append(liveMember)
  timeline.append(liveStack); emit(timeline, [liveStack])
  assert.deepEqual({ ...stats.activity }, { active: true, sessionKey: 'group:room-1' })
  const beforeLiveStream = { updates: stats.updates, applies: stats.applies, sync: stats.petSync, queries: root.queries }
  for (let i = 0; i < 50; i++) {
    const p = el({ 'data-stream-leaf': '' }, 'P')
    liveMember.append(p); emit(liveMember, [p])
    assert.equal(p.queries + p.closestCalls, 0)
  }
  assert.deepEqual({ updates: stats.updates, applies: stats.applies, sync: stats.petSync, queries: root.queries }, beforeLiveStream)
  liveMember.setAttribute('data-group-live-phase', 'needs-you')
  emit(liveMember, [], [], 'data-group-live-phase')
  assert.deepEqual({ ...stats.activity }, { active: false, sessionKey: 'group:room-1' })
  liveMember.setAttribute('data-group-live-phase', 'thinking')
  emit(liveMember, [], [], 'data-group-live-phase')
  assert.deepEqual({ ...stats.activity }, { active: true, sessionKey: 'group:room-1' })
  liveStack.remove(); emit(timeline, [], [liveStack])
  assert.deepEqual({ ...stats.activity }, { active: false, sessionKey: 'group:room-1' })

  // Legacy Host fallback: direct timeline child role="status" still activates working state when no live stack is present.
  const statusRow = el({ role: 'status' })
  timeline.append(statusRow); emit(timeline, [statusRow])
  assert.deepEqual({ ...stats.activity }, { active: true, sessionKey: 'group:room-1' })
  statusRow.remove(); emit(timeline, [], [statusRow])
  assert.deepEqual({ ...stats.activity }, { active: false, sessionKey: 'group:room-1' })

  // Appending a new user message marks its bubble without disturbing backdrop/appearance.
  const nextUserRow = el({ 'data-group-msg-seq': '4' }), nextBubble = el(), nextBody = el()
  nextBubble.append(nextBody); nextUserRow.append(nextBubble); timeline.append(nextUserRow)
  emit(timeline, [nextUserRow])
  assert.ok(nextBubble.hasAttribute(prefix + 'group-user-bubble'))

  // Room switch updates sessionKey cleanly.
  groupPage.setAttribute('data-group-chat-page', 'room-2')
  emit(groupPage, [], [], 'data-group-chat-page')
  assert.equal(stats.activity.sessionKey, 'group:room-2')

  // Disabling otterPet removes quick-bar pet padding.
  stats.config = { ...DEFAULT, otterPet: false }
  stats.reread()
  assert.ok(!quickBar.hasAttribute(prefix + 'group-pet-pad'))
  assert.ok(quickBar.hasAttribute(prefix + 'group-quick-bar'))

  // Leaving group chat and disposing cleans every mark.
  groupPage.remove(); emit(mainSlot, [], [groupPage])
  assert.ok(!composerCard.hasAttribute(prefix + 'group-composer-card'))
  assert.ok(!dock.hasAttribute(prefix + 'group-composer-dock'))
  dispose(); signal.abort()
  assert.ok(observers.every(observer => observer.targets.length === 0))
  for (const node of [root, body, ...root.all()]) assert.ok([...node.attrs.keys()].every(key => !key.startsWith(prefix)))
})
