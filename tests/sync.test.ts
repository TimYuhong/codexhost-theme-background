import assert from 'node:assert/strict'
import test from 'node:test'
import { getEventListeners } from 'node:events'
import { isDocumentHidden, watchVisibility } from '../src/shared/visibility.ts'
import type { JsonObject, StorageApi } from '../src/host-api.ts'
import { DEFAULT, MAX_SETTINGS, NATIVE_DEFAULT, readAppearance, UUID4 } from '../src/shared/config.ts'
import { mediaPage } from '../src/page/library.ts'
import { profilesPage } from '../src/page/profiles.ts'
import { createOtterPet, formatElapsedClock, OTTER_ACCENT_PATH, OTTER_BODY_PATH, parseHostElapsedMs } from '../src/shared/otter-pet.ts'
import type { MediaRecord, MediaStore } from '../src/shared/media-db.ts'
import { fixtures } from './page-fixture.ts'
import { CHANNEL, editSettings, openNotices, readSettings, uuid, watchFocus } from '../src/shared/sync.ts'
import type { ConfigRead } from '../src/shared/config.ts'

const turn = () => new Promise<void>(resolve => setImmediate(resolve))
function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
function host() {
  let values: JsonObject = { theme: structuredClone(DEFAULT), extra: { keep: true } }
  const listeners = new Set<(values: JsonObject) => void>()
  const stats = { reads: 0, writes: 0, pendingReads: 0, maxReads: 0, pendingWrites: 0, maxWrites: 0, conflicts: 0 }
  let readGate: Promise<void> | undefined, writeGate: Promise<void> | undefined
  let revision = 0
  const publish = (next: JsonObject) => {
    values = structuredClone(next)
    revision++
    for (const listener of listeners) listener(structuredClone(values))
  }
  const storage: StorageApi = {
    async get() {
      stats.reads++; stats.pendingReads++
      stats.maxReads = Math.max(stats.maxReads, stats.pendingReads)
      const snapshot = structuredClone(values)
      const gate = readGate; readGate = undefined
      try { if (gate) await gate; return snapshot } finally { stats.pendingReads-- }
    },
    async set(next) {
      stats.writes++; stats.pendingWrites++
      stats.maxWrites = Math.max(stats.maxWrites, stats.pendingWrites)
      const expected = revision, gate = writeGate; writeGate = undefined
      try {
        if (gate) await gate
        if (expected !== revision) stats.conflicts++ // Page wrapper retries with the same values.
        publish(next)
        return structuredClone(values)
      } finally { stats.pendingWrites-- }
    },
    onChange(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
  }
  return { storage, publish, stats, listeners, get values() { return values },
    readGate(gate: Promise<void>) { readGate = gate }, writeGate(gate: Promise<void>) { writeGate = gate },
  }
}

test('debounced serial writes keep new edits after the old ACK and update their bases', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const h = host(), first = deferred<void>()
  let broadcasts = 0
  const page = editSettings(h.storage, () => {}, () => { broadcasts++ })
  await page.read()
  page.edit('opacity', 20)
  context.mock.timers.tick(150)
  page.edit('opacity', 30)
  context.mock.timers.tick(199)
  await turn()
  assert.equal(h.stats.writes, 0)
  h.writeGate(first.promise)
  context.mock.timers.tick(1)
  await turn()
  assert.equal(h.stats.pendingWrites, 1)
  page.edit('opacity', 45)
  const done = page.flush()
  assert.equal(page.draft?.opacity, 45)
  first.resolve()
  assert.equal(await done, true)
  assert.equal(h.stats.maxWrites, 1)
  assert.equal(h.stats.writes, 2)
  assert.equal(broadcasts, 2)
  assert.equal(page.confirmed?.opacity, 45)
  assert.equal(page.status, 'saved')
  page.edit('opacity', 45)
  await page.flush()
  assert.equal(h.stats.writes, 2)
  page.dispose()
})

test('preread merges different fields, conflicting edits stay dirty until resolved', async () => {
  const h = host(), page = editSettings(h.storage, () => {}, () => {})
  await page.read()
  const surfaces = (bg: number) => ({ ...DEFAULT.opacities, bg })
  page.edit('opacities', surfaces(5))
  h.publish({ ...h.values, theme: { ...DEFAULT, blur: 12 } })
  assert.equal(page.draft?.opacities.bg, 5)
  assert.equal(page.draft?.blur, 12)
  assert.equal(await page.flush(), true)
  assert.deepEqual(h.values, { extra: { keep: true }, theme: { ...DEFAULT, opacities: surfaces(5), blur: 12 } })
  page.edit('opacities', surfaces(20))
  h.publish({ ...h.values, theme: { ...DEFAULT, opacities: surfaces(40), blur: 12 } })
  assert.equal(await page.flush(), false)
  assert.equal(page.hasConflicts, true)
  assert.equal(page.draft?.opacities.bg, 20)
  assert.equal(h.stats.writes, 1)
  await page.resolve(false)
  assert.equal(page.draft?.opacities.bg, 40)
  page.edit('opacities', surfaces(15))
  h.publish({ ...h.values, theme: { ...DEFAULT, opacities: surfaces(55), blur: 12 } })
  await page.flush()
  await page.resolve(true)
  assert.equal(page.confirmed?.opacities.bg, 15)
  assert.equal(h.stats.writes, 2)
  page.dispose()
})

test('Host revision retry reuses the original payload, so readback can miss overwritten fields', async () => {
  const h = host(), page = editSettings(h.storage, () => {}, () => {}), gate = deferred<void>()
  await page.read()
  page.edit('opacities', { ...DEFAULT.opacities, bg: 15 })
  h.writeGate(gate.promise)
  const save = page.flush()
  await turn()
  h.publish({ ...h.values, theme: { ...DEFAULT, blur: 15 } })
  gate.resolve()
  assert.equal(await save, true)
  assert.equal(h.stats.conflicts, 1)
  assert.equal(page.confirmed?.blur, DEFAULT.blur)
  page.dispose()
})

test('readback mismatch and failed writes retain the draft; disposal suppresses late ACK', async () => {
  const h = host(), ack = deferred<JsonObject>()
  const page = editSettings({ ...h.storage, set: () => ack.promise }, () => {}, () => {})
  await page.read()
  page.edit('opacity', 50)
  const saving = page.flush()
  await turn()
  h.publish({ theme: { ...DEFAULT, opacity: 10 } })
  ack.resolve({ theme: { ...DEFAULT, opacity: 50 } })
  assert.equal(await saving, false)
  assert.equal(page.status, 'changed')
  assert.equal(page.draft?.opacity, 50)
  page.dispose()

  const gate = deferred<void>()
  let sent = 0
  const failure = editSettings(h.storage, () => {}, () => { sent++ })
  await failure.read()
  failure.edit('opacity', 55)
  h.writeGate(Promise.reject(new Error('offline')))
  assert.equal(await failure.flush(), false)
  assert.equal(failure.status, 'failed')
  assert.equal(failure.draft?.opacity, 55)
  h.writeGate(gate.promise)
  const inflight = failure.flush()
  await turn()
  failure.dispose()
  assert.equal(h.listeners.size, 0)
  const { reads, writes } = h.stats
  gate.resolve()
  assert.equal(await inflight, false)
  await failure.read()
  failure.edit('opacity', 90)
  assert.equal(await failure.flush(), false)
  assert.deepEqual([h.stats.reads, h.stats.writes, sent], [reads, writes, 0])
})

test('oversized sibling values block the envelope write and preserve the draft', async () => {
  const h = host(), page = editSettings(h.storage, () => {}, () => {})
  const values = { ...h.values, theme: structuredClone(NATIVE_DEFAULT), extra: '' }
  const overhead = Buffer.byteLength(JSON.stringify({ settingsRevision: Number.MAX_SAFE_INTEGER, values }))
  const extra = '字'.repeat(Math.floor((MAX_SETTINGS - overhead) / 3))
  h.publish({ ...values, extra })
  await page.read()
  const accent = '#123456'
  page.edit('accent', accent)
  assert.equal(await page.flush(), false)
  assert.equal(page.status, 'failed')
  assert.equal(page.draft?.accent, accent)
  assert.equal(h.values.extra, extra)
  assert.equal(h.stats.writes, 0)
  h.publish({ ...values, extra: 'retained sibling' })
  assert.equal(await page.flush(), true)
  assert.equal(h.values.extra, 'retained sibling')
  page.dispose()
})

test('re-association from a saved profile reuses its UUID and commits the Blob before notifying without Host writes', async () => {
  const h = host(), id = uuid(), signal = new AbortController(), browser = fixtures(signal.signal)
  const commitBlob = deferred<void>(), stored: MediaRecord[] = [], notices: string[] = []
  const page = editSettings(h.storage, () => {}, () => {})
  h.publish({ theme: { ...DEFAULT, respectReducedTransparency: true,
    profiles: [{ id: uuid(), name: 'Missing', createdAt: 1, appearance: readAppearance(DEFAULT), source: { kind: 'local-image', id } }] } })
  await page.read()
  const store = { async list() { return stored }, async put(row: MediaRecord) { await commitBlob.promise; stored.push(row) } } as unknown as MediaStore
  Object.assign(browser.ui.doc, { createElement: () => ({ naturalWidth: 1, naturalHeight: 1, async decode() {}, removeAttribute() {} }) })
  const library = mediaPage(browser.ui, browser.panel('font'), browser.panel('background'), signal.signal, store, () => page.draft!, page.editMany,
    page.flush, () => page.readOnly, id => notices.push(id), () => library.render(page.draft!, page.readOnly), key => assert.notEqual(key, 'storageError'))
  try {
    library.open(); await turn()
    const link = browser.root.find(node => node.textContent === 'Link file on this device' && node.dataset.tbFocus === `${id}-associate`)
    assert.ok(link, 'inactive profile references are shown before application')
    link.click()
    const input = browser.root.find(node => node.dataset.tbUpload === 'image')!
    input.files = [new File(['GIF89a'], 'empty-type.gif')]; input.dispatchEvent(new Event('change'))
    await turn(); assert.deepEqual(notices, []); assert.equal(h.stats.writes, 0)
    commitBlob.resolve(); await turn(); await turn()
    assert.deepEqual(notices, [id]); assert.equal(stored[0].id, id)
    assert.equal(stored[0].mime, 'image/gif'); assert.equal(await stored[0].blob.text(), 'GIF89a')
    assert.deepEqual(page.draft?.source, DEFAULT.source)
    assert.equal(page.draft?.respectReducedTransparency, true)
    assert.equal(h.stats.writes, 0)
  } finally { signal.abort(); page.dispose() }
})

test('built-in preset cards have no customize button; custom editor imports local wallpaper after IDB commit and saves independently', async () => {
  const h = host(), signal = new AbortController(), browser = fixtures(signal.signal)
  const commitBlob = deferred<void>(), stored: MediaRecord[] = [], notices: string[] = []
  const page = editSettings(h.storage, () => {}, () => {})
  h.publish({ theme: { ...DEFAULT, accent: '#e5a952', source: { kind: 'preset', id: 'default' } } })
  await page.read()
  const store = {
    async list(kind: MediaRecord['kind']) { return stored.filter(item => item.kind === kind) },
    async backgroundBlob(id: string, kind: 'image' | 'video') { return stored.find(item => item.id === id && item.kind === kind)?.blob },
    async put(row: MediaRecord) { await commitBlob.promise; stored.push(row) },
  } as unknown as MediaStore
  const panel = browser.panel('profiles')
  const renderProfiles = profilesPage(browser.ui, panel, signal.signal, () => page.draft!, page.editMany, page.flush, () => {}, () => page.readOnly,
    async () => undefined, store, id => notices.push(id))
  try {
    renderProfiles(page.draft!, page.readOnly)
    // Built-in cards must not expose any customize button
    assert.equal(browser.root.find(node => 'tbCustomize' in node.dataset), undefined)
    assert.ok(browser.root.find(node => node.dataset.tbPreset === 'default'))

    // Open independent custom theme editor
    const addBtn = browser.root.find(node => 'tbAddProfile' in node.dataset)!
    assert.ok(addBtn)
    addBtn.click()
    await turn()

    // Editor must not offer built-in presets, and must expose direct local image import
    const upload = browser.root.find(node => node.dataset.tbEditorUpload === 'image')!
    assert.ok(upload)
    upload.files = [new File(['GIF89a'], 'my-wallpaper.gif')]
    upload.dispatchEvent(new Event('change'))
    await turn()
    assert.deepEqual(notices, [], 'must not broadcast media-changed before IDB commit')
    commitBlob.resolve()
    await turn(); await turn()
    assert.equal(stored.length, 1)
    assert.deepEqual(notices, [stored[0].id], 'broadcasts media-changed only after IDB commit')

    // Name and save & apply custom theme
    const dialog = browser.root.find(node => node.className.includes('tb-dialog'))!
    const nameInput = dialog.find(node => node.className === '' && 'maxLength' in node)!
    nameInput.value = 'My Independent Theme'
    nameInput.dispatchEvent(new Event('input'))
    const saveApply = dialog.find(node => node.textContent === 'Save & apply')!
    saveApply.click()
    await turn(); await turn()

    assert.equal(page.confirmed?.profiles.length, 1)
    const saved = page.confirmed!.profiles[0]
    assert.equal(saved.name, 'My Independent Theme')
    assert.deepEqual(saved.source, { kind: 'local-image', id: stored[0].id })
    assert.equal(saved.appearance.accent, null, 'independent of active built-in accent')
    assert.equal(page.confirmed?.activeProfile, saved.id)

    // Save current active theme color/appearance directly via header button
    page.editMany({ accent: '#33aa88', schemeOverride: 'light', activeProfile: null })
    await page.flush()
    renderProfiles(page.draft!, page.readOnly)
    const saveCurrent = browser.root.find(node => 'tbSaveCurrentProfile' in node.dataset)!
    assert.ok(saveCurrent)
    saveCurrent.click()
    await turn()
    const currentDialog = browser.root.find(node => node.className.includes('tb-dialog'))!
    const currentName = currentDialog.find(node => node.className === '' && 'maxLength' in node)!
    currentName.value = 'My Current Color Theme'
    currentName.dispatchEvent(new Event('input'))
    currentDialog.find(node => node.textContent === 'Save')!.click()
    await turn(); await turn()
    assert.equal(page.confirmed?.profiles.length, 2)
    const savedCurrent = page.confirmed!.profiles[1]
    assert.equal(savedCurrent.name, 'My Current Color Theme')
    assert.equal(savedCurrent.appearance.accent, '#33aa88')
    assert.equal(savedCurrent.appearance.schemeOverride, 'light')

    // Inside blank editor, "Use current color" pulls ONLY accent + scheme without copying active wallpaper
    addBtn.click()
    await turn()
    const blankDialog = browser.root.find(node => node.className.includes('tb-dialog'))!
    blankDialog.find(node => 'tbUseCurrentColor' in node.dataset)!.click()
    const blankName = blankDialog.find(node => node.className === '' && 'maxLength' in node)!
    blankName.value = 'Color Only Import'
    blankName.dispatchEvent(new Event('input'))
    blankDialog.find(node => node.textContent === 'Save')!.click()
    await turn(); await turn()
    const colorOnly = page.confirmed!.profiles[2]
    assert.equal(colorOnly.appearance.accent, '#33aa88')
    assert.equal(colorOnly.appearance.schemeOverride, 'light')
    assert.deepEqual(colorOnly.source, { kind: 'none' }, 'keeps independent blank wallpaper')
  } finally { signal.abort(); page.dispose() }
})

test('saved custom local-video profile card renders a captured poster frame and immediately releases the temporary video URL', async context => {
  const h = host(), signal = new AbortController(), browser = fixtures(signal.signal)
  const videoId = uuid(), videoBlob = new Blob(['mp4data'], { type: 'video/mp4' })
  const posterBlob = new Blob(['webpdata'], { type: 'image/webp' })
  const created: string[] = [], revoked: string[] = []
  let uid = 0
  context.mock.method(URL, 'createObjectURL', () => { const url = `blob:thumb/${++uid}`; created.push(url); return url })
  context.mock.method(URL, 'revokeObjectURL', (url: string) => { revoked.push(url) })

  const origCreate = browser.ui.doc.createElement.bind(browser.ui.doc)
  browser.ui.doc.createElement = ((tag: string) => {
    const el = origCreate(tag) as unknown as Record<string, unknown>
    if (tag === 'video') {
      let currentSrc = ''
      Object.defineProperty(el, 'src', {
        get: () => currentSrc,
        set: (v: string) => {
          currentSrc = v
          if (v) queueMicrotask(() => (el as unknown as EventTarget).dispatchEvent(new Event('loadeddata')))
        },
      })
    }
    if (tag === 'canvas') {
      el.getContext = () => ({ drawImage() {} })
      el.toBlob = (cb: (b: Blob | null) => void) => cb(posterBlob)
    }
    return el as unknown as HTMLElement
  }) as typeof browser.ui.doc.createElement

  const page = editSettings(h.storage, () => {}, () => {})
  h.publish({ theme: {
    ...DEFAULT,
    profiles: [{
      id: uuid(), name: 'Video Look', createdAt: 1,
      appearance: readAppearance({ accent: '#00ef07', schemeOverride: 'dark' }),
      source: { kind: 'local-video', id: videoId, mime: 'video/mp4' },
    }],
  } })
  await page.read()
  const store = {
    async list() { return [] },
    async backgroundBlob(id: string, kind: 'image' | 'video') { return id === videoId && kind === 'video' ? videoBlob : undefined },
  } as unknown as MediaStore
  const panel = browser.panel('profiles')
  const renderProfiles = profilesPage(browser.ui, panel, signal.signal, () => page.draft!, page.editMany, page.flush, () => {}, () => page.readOnly,
    async () => undefined, store)
  try {
    renderProfiles(page.draft!, page.readOnly)
    await turn(); await turn(); await turn()
    const card = browser.root.find(node => node.className.includes('tb-custom-card'))!
    const img = card.find(node => node.className === 'tb-preset-img')!
    assert.equal(img.hidden, false, 'captured poster frame must be shown on saved video profile card')
    assert.equal(img.src, 'blob:thumb/2')
    assert.deepEqual(revoked, ['blob:thumb/1'], 'temporary video ObjectURL is revoked immediately after poster capture')
  } finally {
    signal.abort()
    page.dispose()
  }
  assert.deepEqual(revoked, created, 'poster ObjectURL is revoked on dispose')
})

test('profilesPage defers thumbnail fetches while hidden and removes signal listeners when cards re-render', async context => {
  const h = host(), signal = new AbortController(), browser = fixtures(signal.signal)
  const imgId = uuid(), imgBlob = new Blob(['png'], { type: 'image/png' })
  let uid = 0
  const revoked: string[] = []
  context.mock.method(URL, 'createObjectURL', () => `blob:lazy/${++uid}`)
  context.mock.method(URL, 'revokeObjectURL', (u: string) => { revoked.push(u) })

  let signalListeners = 0
  const origAdd = signal.signal.addEventListener.bind(signal.signal)
  const origRem = signal.signal.removeEventListener.bind(signal.signal)
  signal.signal.addEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
    if (type === 'abort') signalListeners++
    return origAdd(type, fn, opts)
  }) as typeof signal.signal.addEventListener
  signal.signal.removeEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | EventListenerOptions) => {
    if (type === 'abort') signalListeners--
    return origRem(type, fn, opts)
  }) as typeof signal.signal.removeEventListener

  const assetCalls: string[] = []
  const page = editSettings(h.storage, () => {}, () => {})
  const profId = uuid()
  h.publish({ theme: {
    ...DEFAULT,
    profiles: [{
      id: profId, name: 'Lazy Look', createdAt: 1,
      appearance: readAppearance({ accent: '#3da58a', schemeOverride: 'dark' }),
      source: { kind: 'local-image', id: imgId },
    }],
  } })
  await page.read()
  const store = {
    async list() { return [] },
    async backgroundBlob(id: string) { return id === imgId ? imgBlob : undefined },
  } as unknown as MediaStore
  const panel = browser.panel('profiles')
  const renderProfiles = profilesPage(browser.ui, panel, signal.signal, () => page.draft!, page.editMany, page.flush, () => {}, () => page.readOnly,
    async p => { assetCalls.push(p); return `/${p}` }, store)
  try {
    renderProfiles(page.draft!, page.readOnly, false)
    await turn()
    assert.deepEqual(assetCalls, [], 'no preset assets loaded while profiles tab is hidden')
    assert.equal(uid, 0, 'no custom thumbnail ObjectURL allocated while profiles tab is hidden')

    renderProfiles(page.draft!, page.readOnly, true)
    await turn(); await turn()
    assert.deepEqual(assetCalls, ['assets/presets/default.webp'], 'loads built-in thumbnail once visible')
    assert.equal(uid, 1, 'loads custom image thumbnail once visible')
    const baselineListeners = signalListeners

    // Force repeated re-renders via retryMedia; abort listeners must NOT accumulate on page signal
    renderProfiles.retryMedia(imgId)
    await turn(); await turn()
    renderProfiles.retryMedia(imgId)
    await turn(); await turn()
    assert.equal(uid, 3)
    assert.equal(revoked.length, 2, 'previous thumbnail ObjectURLs revoked on re-render')
    assert.equal(signalListeners, baselineListeners, 'onRelease cleans up page signal abort listener on re-render')
  } finally {
    signal.abort()
    page.dispose()
  }
  assert.equal(revoked.length, 3, 'final thumbnail ObjectURL revoked on dispose')
})

test('otter composer pet mounts official silhouette, reacts to typing and clicks, and cleans up completely on dispose', () => {
  class FakeNode extends EventTarget {
    tag: string
    className = ''
    dataset: Record<string, string> = {}
    attrs = new Map<string, string>()
    children: FakeNode[] = []
    parent: FakeNode | null = null
    hidden = false
    textContent = ''
    offsetWidth = 10
    #classes = new Set<string>()
    constructor(tag: string) { super(); this.tag = tag }
    get isConnected(): boolean { return this.tag === 'host' || !!this.parent?.isConnected }
    classList = {
      add: (c: string) => { this.#classes.add(c); this.className = [...this.#classes].join(' ') },
      remove: (c: string) => { this.#classes.delete(c); this.className = [...this.#classes].join(' ') },
    }
    setAttribute(k: string, v: string) { this.attrs.set(k, v) }
    removeAttribute(k: string) { this.attrs.delete(k) }
    toggleAttribute(k: string, force?: boolean) { if (force === false) this.attrs.delete(k); else this.attrs.set(k, '') }
    append(...nodes: FakeNode[]) { for (const n of nodes) { n.parent = this; this.children.push(n) } }
    remove() { if (!this.parent) return; this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null }
  }
  const makeNode = (tag: string) => new FakeNode(tag)
  const hostEl = makeNode('host')
  const timers = new Map<number, () => void>()
  let nextTimer = 0
  const doc = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    defaultView: Object.assign(new EventTarget(), {
      __codexhostWindowHidden: false,
      setTimeout(fn: () => void) { const id = ++nextTimer; timers.set(id, fn); return id },
      clearTimeout(id: number) { timers.delete(id) },
    }),
    querySelector: (sel: string) => sel === '[data-composer-card]' ? hostEl : null,
    createElement: (tag: string) => makeNode(tag),
    createElementNS: (_ns: string, tag: string) => makeNode(tag),
  }) as unknown as Document

  const pet = createOtterPet(doc, '[data-composer-card]', target => {
    const container = makeNode('div')
    ;(target as unknown as FakeNode).append(container)
    return { container: container as unknown as HTMLElement, dispose() { container.remove() } }
  })

  pet.sync(true)
  assert.equal(pet.isHealthy(), true)
  assert.equal(hostEl.attrs.has('data-tb-otter-host'), true)
  assert.equal(hostEl.children.length, 1)
  const petBox = hostEl.children[0]
  assert.equal(petBox.dataset.tbPetMood, 'idle')
  const svg = petBox.children[1].children[0]
  const classes = svg.children.map(c => c.attrs.get('class') ?? c.tag)
  assert.deepEqual(classes, ['tb-otter-laptop', 'tb-otter-tail', 'tb-otter-back-legs', 'tb-otter-torso', 'tb-otter-paw-l', 'tb-otter-paw-r'])
  assert.equal(svg.children[3].children[2].attrs.get('d'), OTTER_BODY_PATH)
  assert.equal(svg.children[0].children[5].attrs.get('d'), OTTER_ACCENT_PATH)

  // Typing triggers typing mood, coalesces rapid keystrokes without timer churn, then settles back to idle
  hostEl.dispatchEvent(new Event('input'))
  assert.equal(petBox.dataset.tbPetMood, 'typing')
  const firstTimerCount = timers.size
  for (let i = 0; i < 40; i++) {
    hostEl.dispatchEvent(Object.assign(new Event('keydown'), { key: 'a' }))
    hostEl.dispatchEvent(new Event('input'))
  }
  assert.equal(timers.size, firstTimerCount, 'rapid keystrokes reuse the active typing timer without churn')
  // First expiry re-arms once because more keys arrived; second quiet expiry settles to idle.
  for (const [id, fn] of [...timers]) { timers.delete(id); fn() }
  assert.equal(petBox.dataset.tbPetMood, 'typing')
  for (const [id, fn] of [...timers]) { timers.delete(id); fn() }
  assert.equal(petBox.dataset.tbPetMood, 'idle')

  // Click triggers hop + sparkle without propagating
  petBox.dispatchEvent(new Event('click'))
  assert.equal(petBox.dataset.tbPetMood, 'hop')
  assert.equal(petBox.children[2].hidden, false)

  const win = doc.defaultView as Window & { __codexhostWindowHidden?: boolean }
  win.__codexhostWindowHidden = true
  win.dispatchEvent(new CustomEvent('codexhost:window-hidden-change', { detail: { hidden: true } }))
  assert.equal(petBox.attrs.has('data-tb-pet-hidden'), true)
  assert.equal(timers.size, 0)
  assert.equal(petBox.dataset.tbPetMood, 'idle')
  assert.equal(petBox.children[2].hidden, true)
  hostEl.dispatchEvent(new Event('input'))
  assert.equal(timers.size, 0)
  win.__codexhostWindowHidden = false
  win.dispatchEvent(new CustomEvent('codexhost:window-hidden-change', { detail: { hidden: false } }))
  assert.equal(petBox.attrs.has('data-tb-pet-hidden'), false)
  hostEl.dispatchEvent(new Event('input'))
  assert.equal(petBox.dataset.tbPetMood, 'typing')
  let shellAttr = true
  Object.assign(doc, { documentElement: { hasAttribute: () => shellAttr } })
  win.dispatchEvent(new Event('codexhost:window-hidden-change'))
  assert.equal(petBox.attrs.has('data-tb-pet-hidden'), true)
  shellAttr = false
  win.dispatchEvent(new Event('codexhost:window-hidden-change'))
  assert.equal(petBox.attrs.has('data-tb-pet-hidden'), false)

  // Priority anchor re-mounts onto a higher dock when present while still listening to composer input
  const dockRoot = makeNode('host')
  const dockEl = makeNode('div')
  dockRoot.append(dockEl)
  let dockOpen = true
  const multiDoc = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    defaultView: doc.defaultView,
    querySelector: (sel: string) => sel === '[data-queue-dock]' ? (dockOpen ? dockEl : null) : sel === '[data-composer-card]' ? hostEl : null,
    createElement: (tag: string) => makeNode(tag),
    createElementNS: (_ns: string, tag: string) => makeNode(tag),
  }) as unknown as Document
  const smartPet = createOtterPet(multiDoc, ['[data-queue-dock]', '[data-composer-card]'], target => {
    const container = makeNode('div')
    ;(target as unknown as FakeNode).append(container)
    return { container: container as unknown as HTMLElement, dispose() { container.remove() } }
  }, '[data-composer-card]')
  smartPet.sync(true)
  assert.equal(dockEl.children.length, 1)
  assert.equal(smartPet.hasLostHost(), false)
  hostEl.dispatchEvent(new Event('input'))
  assert.equal(dockEl.children[0].dataset.tbPetMood, 'typing')
  // Removing the queue dock disconnects the pet's current host and triggers hasLostHost() so the observer hops back
  dockOpen = false
  dockEl.remove()
  assert.equal(smartPet.isHealthy(), false)
  assert.equal(smartPet.hasLostHost(), true)
  smartPet.sync(true)
  assert.equal(smartPet.isHealthy(), true)
  assert.equal(smartPet.hasLostHost(), false)
  assert.equal(dockEl.children.length, 0)
  assert.equal(hostEl.children.length, 2)
  smartPet.dispose()

  // Desktop active-page & above-composer rail migration binds typing to the matching composer root via closest()
  const rootA = makeNode('host'), rootB = makeNode('host')
  const pageAComposer = makeNode('div'), pageBComposer = makeNode('div'), pageBRail = makeNode('div')
  rootA.append(pageAComposer)
  rootB.append(pageBRail, pageBComposer)
  for (const node of [pageAComposer, pageBComposer, pageBRail]) {
    Object.assign(node, { closest: (sel: string) => sel === '[data-codex-composer-root]' ? node.parent : null })
  }
  let activePage: 'a' | 'b' = 'a', railPresent = false
  const desktopDoc = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    defaultView: doc.defaultView,
    querySelector: (sel: string) => {
      if (sel.includes('data-composer-rail')) return activePage === 'b' && railPresent ? pageBRail : null
      return sel.includes('active-page') ? (activePage === 'a' ? pageAComposer : pageBComposer) : pageAComposer
    },
    createElement: (tag: string) => makeNode(tag),
    createElementNS: (_ns: string, tag: string) => makeNode(tag),
  }) as unknown as Document
  const desktopPet = createOtterPet(desktopDoc, [
    '[data-app-shell-active-page="true"] [data-codex-composer-root] [data-composer-rail][data-composer-rail-placement="above"]:has([data-composer-rail-item="present"]:not([aria-hidden="true"]))',
    '[data-app-shell-active-page="true"] [data-codex-composer-root] [data-composer-surface-variant]',
    '[data-composer-surface-variant]',
  ], target => {
    const container = makeNode('div')
    ;(target as unknown as FakeNode).append(container)
    return { container: container as unknown as HTMLElement, dispose() { container.remove() } }
  }, '[data-codex-composer-root]')
  desktopPet.sync(true)
  assert.equal(pageAComposer.children.length, 1)
  activePage = 'b'
  desktopPet.sync(true)
  assert.equal(pageAComposer.children.length, 0)
  assert.equal(pageBComposer.children.length, 1)
  // Queued follow-up rail appears above composer -> pet rides onto the rail while still reacting to composer input
  railPresent = true
  desktopPet.sync(true)
  assert.equal(pageBComposer.children.length, 0)
  assert.equal(pageBRail.children.length, 1)
  rootB.dispatchEvent(new Event('input'))
  assert.equal(pageBRail.children[0].dataset.tbPetMood, 'typing')
  // Queued follow-up clears -> pet hops cleanly back onto the composer surface
  railPresent = false
  desktopPet.sync(true)
  assert.equal(pageBRail.children.length, 0)
  assert.equal(pageBComposer.children.length, 1)
  desktopPet.dispose()

  // Dispose removes DOM, clears host mark, and clears timers
  pet.dispose()
  assert.equal(pet.isHealthy(), false)
  assert.equal(hostEl.attrs.has('data-tb-otter-host'), false)
  assert.equal(hostEl.children.length, 0)
  assert.equal(timers.size, 0)
  assert.equal(getEventListeners(win, 'codexhost:window-hidden-change').length, 0)
  assert.equal(getEventListeners(doc, 'visibilitychange').length, 0)
  win.__codexhostWindowHidden = true
  win.dispatchEvent(new Event('codexhost:window-hidden-change'))
  assert.equal(petBox.attrs.has('data-tb-pet-hidden'), false)
})

test('otter pet sprouts bubbling thinking timer during task execution, preserves timer across migrations/hide, and celebrates on completion', () => {
  assert.equal(formatElapsedClock(-500), '0s')
  assert.equal(formatElapsedClock(5000), '5s')
  assert.equal(formatElapsedClock(12340), '12s')
  assert.equal(formatElapsedClock(83000), '1m 23s')
  assert.equal(formatElapsedClock(3725000), '1h 02m')
  assert.equal(parseHostElapsedMs('深度思考中 12秒'), 12000)
  assert.equal(parseHostElapsedMs('Deep diving for 1m 23s'), 83000)
  assert.equal(parseHostElapsedMs('1小时2分3秒'), 3723000)
  assert.equal(parseHostElapsedMs('01:45'), 105000)
  assert.equal(parseHostElapsedMs('Thinking...'), undefined)

  class FakeNode extends EventTarget {
    tag: string
    textContent = ''
    hidden = false
    dataset: Record<string, string> = {}
    style: Record<string, string> = {}
    capturedInput = new EventTarget()
    override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: AddEventListenerOptions | boolean) {
      if (typeof options === 'object' && options.capture) this.capturedInput.addEventListener(type, listener, options)
      else super.addEventListener(type, listener, options)
    }
    override dispatchEvent(event: Event) {
      this.capturedInput.dispatchEvent(event)
      return super.dispatchEvent(event)
    }
    attrs = new Map<string, string>()
    children: FakeNode[] = []
    parent: FakeNode | null = null
    #classes = new Set<string>()
    constructor(tag: string) { super(); this.tag = tag }
    get className() { return [...this.#classes].join(' ') }
    set className(v: string) { this.#classes.clear(); for (const c of v.split(/\s+/).filter(Boolean)) this.#classes.add(c) }
    get isConnected() { return this.parent !== null || this.tag === 'host' }
    get offsetWidth() { return 68 }
    classList = { add: (...c: string[]) => c.forEach(x => this.#classes.add(x)), remove: (...c: string[]) => c.forEach(x => this.#classes.delete(x)) }
    setAttribute(k: string, v: string) { this.attrs.set(k, v) }
    removeAttribute(k: string) { this.attrs.delete(k) }
    toggleAttribute(k: string, force?: boolean) { if (force === false) this.attrs.delete(k); else this.attrs.set(k, '') }
    append(...nodes: FakeNode[]) { for (const n of nodes) { n.parent = this; this.children.push(n) } }
    remove() { if (!this.parent) return; const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); this.parent = null }
    matches() { return false }
  }
  const makeNode = (tag: string) => new FakeNode(tag)

  let now = 100000
  const realNow = Date.now
  Date.now = () => now
  try {
    const timeouts = new Map<number, { fn: () => void; ms: number }>()
    const intervals = new Map<number, { fn: () => void; ms: number }>()
    let tid = 0
    let reducedMotion = false
    let mediaQueries = 0
    const clockObservers: ClockObserver[] = []
    class ClockObserver {
      target: unknown
      callback: () => void
      constructor(callback: () => void) { this.callback = callback; clockObservers.push(this) }
      observe(target: unknown, options: MutationObserverInit) {
        this.target = target
        assert.deepEqual(options, { childList: true, characterData: true, subtree: true })
      }
      disconnect() { this.target = undefined }
    }
    const hostClock = makeNode('span')
    hostClock.textContent = '1m 23s'
    const motion = Object.defineProperty(new EventTarget(), 'matches', { get: () => reducedMotion })
    const root = makeNode('host'), composer = makeNode('div'), dock = makeNode('div')
    root.append(composer, dock)
    let useDock = false
    const win = Object.assign(new EventTarget(), {
      __codexhostWindowHidden: false,
      MutationObserver: ClockObserver,
      navigator: { language: 'zh-CN' },
      matchMedia: () => { mediaQueries++; return motion },
      setTimeout: (fn: () => void, ms: number) => { const id = ++tid; timeouts.set(id, { fn, ms }); return id },
      clearTimeout: (id: number) => { timeouts.delete(id) },
      setInterval: (fn: () => void, ms: number) => { const id = ++tid; intervals.set(id, { fn, ms }); return id },
      clearInterval: (id: number) => { intervals.delete(id) },
    })
    const doc = Object.assign(new EventTarget(), {
      visibilityState: 'visible',
      documentElement: { lang: 'zh-CN', hasAttribute: () => false },
      defaultView: win,
      querySelector: (sel: string) => sel === '[data-queue-dock]' ? (useDock ? dock : null) : composer,
      createElement: (tag: string) => makeNode(tag),
      createElementNS: (_ns: string, tag: string) => makeNode(tag),
    }) as unknown as Document

    let probes = 0
    let activity: { active: boolean; sessionKey?: string; elapsedMs?: number; elapsedElement?: Element } = { active: false, sessionKey: 's1' }
    const hostTime = (ms: number) => {
      activity.elapsedMs = ms
      hostClock.textContent = formatElapsedClock(ms)
      for (const observer of clockObservers) if (observer.target === hostClock) observer.callback()
    }
    const pet = createOtterPet(doc, ['[data-queue-dock]', '[data-composer-card]'], target => {
      const container = makeNode('div')
      ;(target as unknown as FakeNode).append(container)
      return { container: container as unknown as HTMLElement, dispose() { container.remove() } }
    }, '[data-composer-card]', { detectActivity: () => { probes++; return activity } })

    pet.sync(true)
    const box = composer.children[0]
    const bubble = box.children[3]
    const pill = bubble.children[0]
    assert.equal(pill.children.length, 3)
    const lattice = pill.children[0], copy = pill.children[1], status = copy.children[1], clock = pill.children[2]
    const flight = copy.children[0]
    assert.equal(flight.className, 'tb-otter-flight')
    assert.equal(flight.children.length, 1, 'trail and plane share one unified SVG inside the animated wrapper')
    assert.equal(flight.children[0].tag, 'svg', 'the unified kite SVG stays above the status, separate from the animated icon')
    assert.equal(flight.children[0].children.length, 2, 'unified SVG holds both the dashed kite line and paper plane paths')
    const latticeRun = lattice.children[0], latticeMark = lattice.children[1]
    assert.equal(bubble.hidden, true)
    assert.equal(intervals.size, 0)
    // Verify fallback LatticeLoader 3x3 pixel matrix (8 lit orbital cells + 1 center hole; 4 pixel checkmark cells)
    assert.equal(latticeRun.children.length, 9)
    assert.equal(latticeRun.children.filter(c => c.className.includes('tb-otter-cell-lit')).length, 8)
    assert.equal(latticeRun.children[4].className.includes('tb-otter-cell-hole'), true)
    assert.equal(latticeMark.children.length, 9)
    assert.deepEqual(
      latticeMark.children.map((c, i) => (c.className.includes('tb-otter-cell-done') ? i : -1)).filter(i => i >= 0),
      [2, 3, 5, 7],
    )

    // Task begins (already 83s in on host) -> working mood + compact lattice/clock bubble at 1s cadence
    activity = { active: true, sessionKey: 's1', elapsedMs: 83000, elapsedElement: hostClock as unknown as Element }
    pet.sync(true)
    assert.equal(box.dataset.tbPetMood, 'working')
    assert.equal(bubble.hidden, false)
    assert.equal(bubble.dataset.tbBubbleState, 'working')
    assert.equal(clock.textContent, '1m 23s')
    assert.equal(status.textContent, '正在执行')
    assert.equal(status.children.length, 0, 'only one status line, without companion copy')
    assert.equal(intervals.size, 1)
    assert.equal([...intervals.values()][0].ms, 1000)
    now += 150
    hostTime(84000)
    assert.equal(clock.textContent, '1m 24s', 'Host second changes are mirrored before the independent timer ticks')
    hostTime(83000)
    assert.equal(clock.textContent, '1m 23s', 'a one-second Host correction is accepted in either direction')
    assert.equal(clockObservers.filter(o => o.target).length, 1, 'observe only the small Host clock')
    doc.dispatchEvent(new Event('scroll'))
    assert.equal(intervals.size, 1, 'Host tail-follow without wheel intent keeps the normal clock cadence')
    assert.ok(![...timeouts.values()].some(item => item.ms === 180))

    // Clock advances cleanly at 1s cadence
    now += 2300
    activity.elapsedMs = 85000
    for (const item of [...intervals.values()]) item.fn()
    assert.equal(clock.textContent, '1m 25s')
    now += 1000
    for (const item of [...intervals.values()]) item.fn()
    assert.equal(clock.textContent, '1m 25s', 'the local tick must not advance ahead of the Host display')

    // Captured wheel/scroll stops both the clock interval and observer-driven probes until quiet.
    const beforeScroll = probes
    doc.dispatchEvent(new Event('wheel'))
    assert.equal(intervals.size, 0)
    assert.ok(clockObservers.every(o => !o.target), 'scrolling also suspends Host clock observation')
    assert.ok(box.attrs.has('data-tb-pet-scrolling'))
    assert.equal(getEventListeners(doc, 'wheel').length, 1)
    now += 1900
    hostTime(87000)
    pet.sync(true)
    assert.equal(probes, beforeScroll)
    assert.equal(clock.textContent, '1m 25s')
    doc.dispatchEvent(new Event('scroll'))
    assert.equal([...timeouts.values()].filter(item => item.ms === 180).length, 1, 'scroll extends one debounce timer')
    for (const [id, item] of [...timeouts]) { if (item.ms === 180) { timeouts.delete(id); item.fn() } }
    assert.equal(probes, beforeScroll + 1)
    assert.equal(clock.textContent, '1m 27s', 'quiet callback catches up immediately, without waiting for another tick')
    assert.ok(!box.attrs.has('data-tb-pet-scrolling'))
    assert.equal([...intervals.values()][0].ms, 1000)

    // Clicking otter while working hops then returns to 'working'
    box.dispatchEvent(new Event('click'))
    assert.equal(box.dataset.tbPetMood, 'hop')
    for (const [id, item] of [...timeouts]) { if (item.ms === 720) { timeouts.delete(id); item.fn() } }
    assert.equal(box.dataset.tbPetMood, 'working')

    // Window hidden pauses interval without losing elapsed start time; reduced motion preserves 1000ms clock cadence
    doc.dispatchEvent(new Event('wheel'))
    win.__codexhostWindowHidden = true
    win.dispatchEvent(new CustomEvent('codexhost:window-hidden-change', { detail: { hidden: true } }))
    assert.equal(intervals.size, 0)
    assert.equal([...timeouts.values()].filter(item => item.ms === 180).length, 0)
    assert.equal(getEventListeners(doc, 'wheel').length, 0)
    assert.equal(getEventListeners(doc, 'scroll').length, 0)
    assert.ok(clockObservers.every(o => !o.target), 'hidden windows release the Host clock observer')
    now += 4700
    hostTime(91000)
    reducedMotion = true
    win.__codexhostWindowHidden = false
    win.dispatchEvent(new CustomEvent('codexhost:window-hidden-change', { detail: { hidden: false } }))
    assert.equal(intervals.size, 1)
    assert.equal([...intervals.values()][0].ms, 1000)
    assert.equal(box.dataset.tbPetMood, 'working')
    assert.equal(clock.textContent, '1m 31s')
    assert.equal(getEventListeners(doc, 'wheel').length, 1)

    // Mid-task anchor migration to queue dock preserves elapsed timer
    const replacementClock = makeNode('span')
    replacementClock.textContent = '1m 31s'
    activity.elapsedElement = replacementClock as unknown as Element
    const oldObserver = clockObservers.find(o => o.target === hostClock)!
    pet.sync(true)
    assert.equal(oldObserver.target, undefined)
    assert.equal(clockObservers.filter(o => o.target === replacementClock).length, 1)
    hostClock.textContent = '99s'
    oldObserver.callback()
    assert.equal(clock.textContent, '1m 31s', 'a detached clock callback cannot overwrite the replacement')
    reducedMotion = false
    useDock = true
    doc.dispatchEvent(new Event('wheel'))
    pet.sync(true)
    assert.ok(![...timeouts.values()].some(item => item.ms === 180), 'anchor migration clears the old scrolling timer')
    assert.equal(getEventListeners(doc, 'wheel').length, 1)
    const dockBox = dock.children[0]
    const dockBubble = dockBox.children[3]
    const dockPill = dockBubble.children[0]
    assert.equal(dockBox.dataset.tbPetMood, 'working')
    assert.equal(dockBubble.hidden, false)
    assert.equal(dockPill.children[2].textContent, '1m 31s')
    assert.equal(dockPill.children[1].children[1].textContent, '正在执行')

    // Task completes -> celebrate mood + LatticeLoader checkmark morph -> hides after hold timeout
    doc.dispatchEvent(new Event('wheel'))
    const beforeDone = probes
    now += 3000
    activity = { active: false, sessionKey: 's1' }
    pet.sync(true)
    assert.equal(probes, beforeDone)
    assert.equal(dockBubble.dataset.tbBubbleState, 'working')
    for (const [id, item] of [...timeouts]) { if (item.ms === 180) { timeouts.delete(id); item.fn() } }
    assert.equal(intervals.size, 0)
    assert.equal(dockBox.dataset.tbPetMood, 'celebrate')
    assert.equal(dockBubble.hidden, false)
    assert.equal(dockBubble.dataset.tbBubbleState, 'done')
    assert.equal(dockPill.children[2].textContent, '1m 34s')
    assert.equal(dockPill.children[1].children[1].textContent, '已结束')
    for (const [id, item] of [...timeouts]) { if (item.ms === 1800) { timeouts.delete(id); item.fn() } }
    assert.equal(dockBubble.hidden, true)

    // Switching sessions from running s1 to idle s2 hides immediately without celebrating
    activity = { active: true, sessionKey: 's1' }
    pet.sync(true)
    assert.equal(dockPill.children[1].children[1].textContent, '正在执行')
    now += 4000
    for (const item of [...intervals.values()]) item.fn()
    assert.equal(dockPill.children[1].children[1].textContent, '正在执行')
    assert.equal(dockPill.children[2].textContent, '4s', 'tasks without a Host clock retain the local fallback')
    activity = { active: false, sessionKey: 's2' }
    pet.sync(true)
    assert.equal(dockBubble.hidden, true)
    assert.equal(dockBox.dataset.tbPetMood, 'idle')

    doc.dispatchEvent(new Event('wheel'))
    assert.ok([...timeouts.values()].some(item => item.ms === 180))
    pet.dispose()
    assert.equal(intervals.size, 0)
    assert.equal(timeouts.size, 0)
    assert.equal(getEventListeners(doc, 'wheel').length, 0)
    assert.equal(getEventListeners(doc, 'scroll').length, 0)
    assert.ok(clockObservers.every(o => !o.target), 'dispose detaches all Host clock observers')

    // Keep both drawable surfaces small; scrolling must not introduce wide animated strips.
    let otterDraws = 0, latticeDraws = 0
    let fractionalMotion = false
    let thoughtDots = 0
    let rightPawY = 0, rightEyeX = 0, activityBars = 0
    const frames = new Map<number, FrameRequestCallback>()
    Object.assign(win, {
      requestAnimationFrame(fn: FrameRequestCallback) { const id = ++tid; frames.set(id, fn); return id },
      cancelAnimationFrame(id: number) { frames.delete(id) },
    })
    const canvasDoc = Object.assign(new EventTarget(), {
      visibilityState: 'visible',
      documentElement: { lang: 'en', hasAttribute: () => false },
      defaultView: win,
      querySelector: () => composer,
      createElement(tag: string) {
        const node = makeNode(tag) as FakeNode & { width?: number; height?: number; getContext?: (kind: string) => unknown }
        if (tag === 'canvas') {
          Object.assign(node, { animate() { assert.fail('do not restore the scrolling regression from wide animated strips') } })
          node.getContext = (kind: string) => kind !== '2d' ? null : {
            fillStyle: '', globalAlpha: 1,
            setTransform() {},
            clearRect() { if (node.className === 'tb-otter-lattice-canvas') { latticeDraws++; activityBars = 0 } else otterDraws++ },
            fillRect(this: { fillStyle: string }, x: number, y: number, width: number, height: number) {
              if (!Number.isInteger(x) || !Number.isInteger(y)) fractionalMotion = true
              if (width === 1 && height === 1 && x === 56) thoughtDots++
              if (node.className === 'tb-otter-lattice-canvas') {
                activityBars++
                assert.ok(x >= 0 && y >= 0 && x + width <= 26 && y + height <= 26)
              } else {
                assert.ok(x >= 0 && y >= 0 && x + width <= 68 && y + height <= 58, 'poses stay inside the existing canvas')
                if (x === 34 && width === 6 && this.fillStyle === '#22609e') rightPawY = y
                if (x > 30 && width === 4 && height === 4 && this.fillStyle === '#091524') rightEyeX = x
              }
            },
          }
        }
        return node
      },
      createElementNS: (_ns: string, tag: string) => makeNode(tag),
    }) as unknown as Document
    activity = { active: true, sessionKey: 'c1', elapsedMs: 5000 }
    const mountedAt = now
    const canvasPet = createOtterPet(canvasDoc, '[data-composer-card]', target => {
      const container = makeNode('div')
      ;(target as unknown as FakeNode).append(container)
      return { container: container as unknown as HTMLElement, dispose() { container.remove() } }
    }, '[data-composer-card]', { detectActivity: () => activity })
    canvasPet.sync(true)
    assert.ok(otterDraws >= 1 && latticeDraws >= 1, 'canvas otter and lattice render initial frames')
    assert.equal(activityBars, 5, 'preserve the original five animated bars')
    assert.equal(composer.children.at(-1)!.children[3].children[0].children[1].children[1].textContent, 'Working')
    assert.deepEqual([...intervals.values()].map(i => i.ms).sort((a, b) => a - b), [1000 / 60, 1000])
    assert.equal(frames.size, 1, 'one display-synced callback drives both canvases')
    assert.equal(getEventListeners(motion, 'change').length, 1)
    const queriesBeforeFrames = mediaQueries
    const beforeFrames = otterDraws
    const pump = () => {
      ;[...intervals.values()].find(item => item.ms === 1000 / 60)?.fn()
      assert.ok(frames.size <= 1)
      for (const [id, fn] of [...frames]) { frames.delete(id); fn(now) }
    }
    const advance = (ms: number) => {
      for (let i = 0; i < Math.round(ms * 144 / 1000); i++) { now += 1000 / 144; pump() }
    }
    advance(1000)
    assert.ok(otterDraws - beforeFrames >= 59 && otterDraws - beforeFrames <= 61, '144 Hz display produces about 60 paints per second')
    assert.equal(fractionalMotion, true, 'animation offsets are not snapped to whole pixels')
    assert.equal(mediaQueries, queriesBeforeFrames, 'animation frames do not create media queries')
    now = mountedAt + 3850
    pump()
    assert.ok(thoughtDots > 0, 'working mood occasionally displays a small thought glint')
    now = mountedAt + 4600
    pump()
    assert.ok(rightPawY <= 37, 'the thinking pause lifts a paw toward the chin')
    now = mountedAt + 10700
    pump()
    assert.ok(rightEyeX > 38, 'the companion occasionally glances toward the user')
    composer.dispatchEvent(new Event('compositionstart'))
    const beforeComposition = otterDraws
    advance(1000)
    assert.ok(otterDraws - beforeComposition >= 29 && otterDraws - beforeComposition <= 31, 'IME retains continuous motion with a 30 fps budget')
    composer.dispatchEvent(new Event('compositionend'))
    advance(200)
    const afterCommit = otterDraws
    advance(1000)
    assert.ok(otterDraws - afterCommit >= 59 && otterDraws - afterCommit <= 61, 'animation returns to 60 fps after commit settles')
    const canvasBox = composer.children.at(-1)!
    const petCanvas = canvasBox.children[1].children[0] as FakeNode & { width: number; height: number }
    const dotCanvas = canvasBox.children[3].children[0].children[0].children[0] as FakeNode & { width: number; height: number }
    canvasPet.sync(true)
    for (const item of intervals.values()) item.fn()
    assert.deepEqual([petCanvas.width, petCanvas.height, dotCanvas.width, dotCanvas.height], [68, 58, 26, 26])
    assert.equal(petCanvas.style.width, undefined, 'CSS retains the host-specific display width')
    canvasDoc.dispatchEvent(new Event('wheel'))
    assert.deepEqual([...intervals.values()].map(i => i.ms), [1000 / 60], 'scrolling pauses clock writes')
    const beforeScrollFrames = otterDraws
    advance(100)
    assert.ok(otterDraws > beforeScrollFrames, 'scrolling retains continuous animation')
    composer.dispatchEvent(new Event('input'))
    const beforeTyping = otterDraws
    for (let i = 0; i < 144; i++) {
      if (i % 8 === 0) composer.dispatchEvent(new Event('input'))
      now += 1000 / 144; pump()
    }
    assert.ok(otterDraws - beforeTyping >= 29 && otterDraws - beforeTyping <= 31, 'ordinary typing also receives the input-first 30 fps budget')
    advance(1300)
    const beforeConsumedTyping = otterDraws
    for (let i = 0; i < 144; i++) {
      if (i % 8 === 0) {
        const beforeEvent = otterDraws
        // The editor consumes the event at its target; only ancestor capture listeners receive it.
        composer.capturedInput.dispatchEvent(new Event('input', { bubbles: true }))
        assert.equal(otterDraws, beforeEvent, 'input processing does not synchronously repaint the pet')
      }
      now += 1000 / 144; pump()
    }
    assert.ok(otterDraws - beforeConsumedTyping >= 29 && otterDraws - beforeConsumedTyping <= 31, 'input consumed by Lexical still activates the busy budget')
    reducedMotion = true
    motion.dispatchEvent(new Event('change'))
    assert.equal(frames.size, 0, 'system reduced motion stops the frame loop immediately')
    reducedMotion = false
    motion.dispatchEvent(new Event('change'))
    assert.equal(frames.size, 1)
    win.__codexhostWindowHidden = true
    win.dispatchEvent(new CustomEvent('codexhost:window-hidden-change', { detail: { hidden: true } }))
    assert.equal(intervals.size, 0, 'hidden window pauses all canvas and clock timers')
    assert.equal(frames.size, 0)
    win.__codexhostWindowHidden = false
    win.dispatchEvent(new CustomEvent('codexhost:window-hidden-change', { detail: { hidden: false } }))
    assert.deepEqual([...intervals.values()].map(i => i.ms).sort((a, b) => a - b), [1000 / 60, 1000])
    assert.equal(frames.size, 1)
    activity = { active: false, sessionKey: 'c1' }
    canvasPet.sync(true)
    assert.equal(dotCanvas.width, 26)
    canvasPet.dispose()
    assert.equal(frames.size, 0)
    assert.equal(getEventListeners(motion, 'change').length, 0)
    assert.equal(getEventListeners(composer, 'compositionstart').length, 0)
    assert.equal(getEventListeners(composer, 'compositionend').length, 0)
    assert.equal(getEventListeners(composer.capturedInput, 'input').length, 0)
    assert.equal(getEventListeners(composer.capturedInput, 'compositionstart').length, 0)
    assert.equal(intervals.size, 0)
    assert.equal(timeouts.size, 0)
  } finally {
    Date.now = realNow
  }
})

test('notifications supersede old reads and never start writes; disposes during a read', async () => {
  const h = host(), gate = deferred<void>(), seen: ConfigRead[] = []
  h.readGate(gate.promise)
  const reader = readSettings(h.storage, theme => seen.push(theme), () => {})
  const read = reader.read()
  await turn()
  h.publish({ theme: { ...DEFAULT, opacity: 34 } })
  gate.resolve()
  await read
  assert.equal(h.stats.reads, 2)
  assert.ok(seen.every(theme => theme.state === 'ready' && theme.config.opacity === 34))
  const delayed = deferred<void>()
  h.readGate(delayed.promise)
  const pending = reader.read()
  await turn()
  reader.dispose()
  delayed.resolve()
  assert.equal(await pending, undefined)
  assert.equal(h.stats.writes, 0)
  assert.equal(h.listeners.size, 0)
})

test('focus/visibility reads are single flight, hidden intervals are stopped, and polling never writes', async context => {
  context.mock.timers.enable({ apis: ['setInterval'] })
  const h = host(), target = new EventTarget(), window = new EventTarget()
  const doc = Object.assign(target, { visibilityState: 'visible', defaultView: Object.assign(window, { setInterval, clearInterval }) })
  const gate = deferred<void>()
  const reader = readSettings(h.storage, () => {}, () => {})
  const stop = watchFocus(doc as unknown as Document, () => void reader.read(true), true)
  h.readGate(gate.promise)
  window.dispatchEvent(new Event('focus'))
  await turn()
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(h.stats.pendingReads, 1)
  gate.resolve()
  await turn()
  assert.equal(h.stats.maxReads, 1)
  doc.visibilityState = 'hidden'
  doc.dispatchEvent(new Event('visibilitychange'))
  const reads = h.stats.reads
  context.mock.timers.tick(12500)
  await turn()
  assert.equal(h.stats.reads, reads)
  doc.visibilityState = 'visible'
  doc.dispatchEvent(new Event('visibilitychange'))
  await turn()
  context.mock.timers.tick(5000)
  await turn()
  assert.equal(h.stats.reads, reads + 2)
  stop(); reader.dispose()
  context.mock.timers.tick(6000)
  window.dispatchEvent(new Event('focus'))
  await turn()
  assert.equal(h.stats.reads, reads + 2)
  assert.equal(h.stats.writes, 0)
})

test('visibility combines browser, shell flag and attribute; dispose and abort remove both listeners', () => {
  const attrs = new Set<string>(), win = Object.assign(new EventTarget(), { __codexhostWindowHidden: false })
  const doc = Object.assign(new EventTarget(), { defaultView: win, visibilityState: 'visible',
    documentElement: { hasAttribute: (name: string) => attrs.has(name) } })
  const document = doc as unknown as Document, seen: boolean[] = [], signal = new AbortController()
  const off = watchVisibility(document, () => seen.push(isDocumentHidden(document)), signal.signal)
  assert.equal(isDocumentHidden(document), false)
  win.__codexhostWindowHidden = true; win.dispatchEvent(new Event('codexhost:window-hidden-change'))
  attrs.add('data-codexhost-window-hidden')
  win.__codexhostWindowHidden = false; win.dispatchEvent(new Event('codexhost:window-hidden-change'))
  doc.visibilityState = 'hidden'; attrs.clear(); doc.dispatchEvent(new Event('visibilitychange'))
  doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(seen, [true, true, true, false])
  off(); off()
  assert.equal(getEventListeners(signal.signal, 'abort').length, 0)
  watchVisibility(document, () => seen.push(false), signal.signal)
  signal.abort()
  watchVisibility(document, () => seen.push(false), signal.signal)
  assert.equal(getEventListeners(win, 'codexhost:window-hidden-change').length, 0)
  assert.equal(getEventListeners(doc, 'visibilitychange').length, 0)
  win.dispatchEvent(new Event('codexhost:window-hidden-change')); doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(seen.length, 4)
})

for (const gate of ['flag', 'attribute'] as const) test(`shell ${gate} stops focus polling until visible and cleans up`, () => {
  const timers = new Map<number, () => void>(), calls: boolean[] = []
  let id = 0, hiddenAttr = false
  const win = Object.assign(new EventTarget(), { __codexhostWindowHidden: false,
    setInterval(run: () => void, ms: number) { assert.equal(ms, 5000); timers.set(++id, run); return id },
    clearInterval(id: number) { timers.delete(id) },
  })
  const doc = Object.assign(new EventTarget(), { defaultView: win, visibilityState: 'visible',
    documentElement: { hasAttribute: () => hiddenAttr } }) as unknown as Document
  const hidden = (next: boolean) => {
    if (gate === 'flag') win.__codexhostWindowHidden = next; else hiddenAttr = next
    win.dispatchEvent(new CustomEvent('codexhost:window-hidden-change', { detail: { hidden: next } }))
  }
  hidden(true)
  const stop = watchFocus(doc, periodic => calls.push(periodic), true)
  assert.equal(timers.size, 0)
  win.dispatchEvent(new Event('focus'))
  assert.deepEqual(calls, [])
  hidden(false)
  assert.deepEqual(calls, [false])
  assert.equal(timers.size, 1)
  for (const timer of timers.values()) timer()
  assert.deepEqual(calls, [false, true])
  hidden(true)
  assert.equal(timers.size, 0)
  win.dispatchEvent(new Event('focus'))
  assert.equal(calls.length, 2)
  hidden(false)
  assert.deepEqual(calls, [false, true, false])
  stop(); stop()
  assert.equal(timers.size, 0)
  assert.equal(getEventListeners(win, 'codexhost:window-hidden-change').length, 0)
  assert.equal(getEventListeners(doc, 'visibilitychange').length, 0)
  hidden(true); hidden(false); win.dispatchEvent(new Event('focus'))
  assert.equal(calls.length, 3)
})

test('BC carries only notices and rejects invalid messages; HTTP UUID fallback is v4', async context => {
  const outgoing: unknown[] = []
  let closed = false
  const channel = new EventTarget()
  function FakeChannel(name: string) {
    assert.equal(name, CHANNEL)
    return Object.assign(channel, { postMessage: (message: unknown) => { outgoing.push(message) }, close: () => { closed = true } })
  }
  const original = globalThis.BroadcastChannel
  context.after(() => { globalThis.BroadcastChannel = original })
  globalThis.BroadcastChannel = FakeChannel as unknown as typeof BroadcastChannel
  const h = host(), reader = readSettings(h.storage, () => {}, () => {})
  const endpoint = openNotices(() => { void reader.read() })
  endpoint.send({ type: 'settings-committed' })
  const [own] = outgoing as [{ sender: string; type: string; v: number }]
  assert.match(own.sender, UUID4)
  for (const data of [own, { ...own, sender: 'bad' }, { ...own, v: 2 }, { ...own, sender: uuid(), type: 'media-changed', id: 'bad', op: 'put' }]) {
    channel.dispatchEvent(new MessageEvent('message', { data }))
  }
  await turn()
  assert.equal(h.stats.reads, 0)
  channel.dispatchEvent(new MessageEvent('message', { data: { ...own, sender: uuid(), values: { bypass: true } } }))
  await turn()
  assert.equal(h.stats.reads, 1)
  assert.equal(h.stats.writes, 0)
  endpoint.close(); reader.dispose()
  assert.equal(closed, true)
  endpoint.send({ type: 'settings-observed' })
  assert.equal(outgoing.length, 1)
  const random = crypto.randomUUID
  context.after(() => { crypto.randomUUID = random })
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, writable: true, value: undefined })
  assert.match(uuid(), UUID4)
})

test('otter bubble adapts relative to above-composer obstacles via ResizeObserver, preserves hysteresis, and restores on widen/dispose', () => {
  type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number }
  const rect = (left: number, top: number, width: number, height: number): Rect => ({
    left, top, width, height, right: left + width, bottom: top + height,
  })
  const styleBag = () => {
    const map = new Map<string, string>()
    return {
      setProperty(k: string, v: string) { map.set(k, v) },
      removeProperty(k: string) { map.delete(k) },
      getPropertyValue(k: string) { return map.get(k) ?? '' },
    }
  }
  let paneWidth = 860
  const changesWidth = 240
  let changesHeight = 38
  let changesVisible = true
  let roDisconnected = false
  let roCallback: (() => void) | undefined
  const observed = new Set<unknown>()

  // Dynamic relative geometry matching a centered ChangesDock pill & top-right otter on a composer card
  const scopeRect = () => rect(0, 500, paneWidth, 160)
  const petRect = () => rect(paneWidth - 18 - 68, 520, 68, 58)
  const changesRect = () => {
    if (!changesVisible) return rect(0, 0, 0, 0)
    const cx = paneWidth / 2
    return rect(cx - changesWidth / 2, 564 - changesHeight, changesWidth, changesHeight)
  }

  class MockRO {
    constructor(cb: () => void) { roCallback = cb }
    observe(el: unknown) { observed.add(el) }
    unobserve(el: unknown) { observed.delete(el) }
    disconnect() { roDisconnected = true; observed.clear() }
  }

  const frames = new Map<number, () => void>()
  let nextFrame = 0
  const win = Object.assign(new EventTarget(), {
    __codexhostWindowHidden: false,
    ResizeObserver: MockRO,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame(fn: () => void) { const id = ++nextFrame; frames.set(id, fn); return id },
    cancelAnimationFrame(id: number) { frames.delete(id) },
  })
  const flushFrames = () => { for (const [id, fn] of [...frames]) { frames.delete(id); fn() } }

  const changesPill = {
    getBoundingClientRect: changesRect,
    closest: () => null,
    contains: () => false,
  }
  const scope = {
    getBoundingClientRect: scopeRect,
    querySelectorAll: () => [changesPill],
  }
  const composer: Record<string, unknown> = {
    isConnected: true,
    parentElement: scope,
    closest: (sel: string) => sel.includes('data-composer-seat') ? scope : null,
    contains: () => false,
    matches: () => true,
    setAttribute() {},
    removeAttribute() {},
    addEventListener() {},
    removeEventListener() {},
  }
  const makeEl = (tag: string): Record<string, unknown> => {
    const node: Record<string, unknown> = {
      tag,
      className: '',
      dataset: {} as Record<string, string>,
      hidden: false,
      isConnected: true,
      style: styleBag(),
      children: [] as unknown[],
      classList: { add() {}, remove() {} },
      setAttribute() {},
      removeAttribute() {},
      toggleAttribute() {},
      addEventListener() {},
      removeEventListener() {},
      contains: () => false,
      append(...kids: unknown[]) { (node.children as unknown[]).push(...kids) },
      remove() { node.isConnected = false },
    }
    if (tag === 'div') {
      node.offsetWidth = 176
      node.offsetHeight = 32
      node.getBoundingClientRect = () => node.className === 'tb-otter-pill' ? rect(0, 0, 176, 32) : petRect()
    }
    return node
  }
  const doc = Object.assign(new EventTarget(), {
    defaultView: win,
    visibilityState: 'visible',
    documentElement: { lang: 'zh-CN', hasAttribute: () => false },
    querySelector: (sel: string) => sel.includes('data-composer-card') ? composer : null,
    createElement: (tag: string) => makeEl(tag),
    createElementNS: (_ns: string, tag: string) => makeEl(tag),
  }) as unknown as Document

  let box!: Record<string, unknown>
  const pet = createOtterPet(doc, '[data-composer-card]', () => {
    box = makeEl('div')
    box.getBoundingClientRect = petRect
    return { container: box as unknown as HTMLElement, dispose() { box.isConnected = false } }
  }, '[data-composer-card]', { detectActivity: () => ({ active: true, sessionKey: 'r1', elapsedMs: 12000 }) })

  pet.sync(true)
  const bubble = (box.children as Record<string, unknown>[])[3]
  const bubbleDataset = bubble.dataset as Record<string, string>
  const bubbleStyle = bubble.style as ReturnType<typeof styleBag>

  // Wide pane (860px): changesRight = 550, sideLeft = 860-18-68-8-176 = 590 -> 40px gap -> stays left
  assert.equal(bubbleDataset.tbBubblePlacement, undefined)
  assert.equal(bubbleStyle.getPropertyValue('--tb-bubble-lift'), '')
  assert.ok(observed.size >= 3, 'ResizeObserver watches scope, host, pill, and obstacle')

  // Drag right preview panel wider -> pane narrows to 790px: changesRight = 515, sideLeft = 520 -> 5px (< 10px enter gap) -> moves above!
  paneWidth = 790
  roCallback?.(); flushFrames()
  assert.equal(bubbleDataset.tbBubblePlacement, 'above')
  assert.equal(bubbleStyle.getPropertyValue('--tb-bubble-lift'), '', '38px obstacle already has 10px clearance under default above placement')

  // Taller 52px obstacle (e.g. scaled font or wrapped bar): obstacle top = 512 -> lifts 12px to keep 8px clearance
  changesHeight = 52
  roCallback?.(); flushFrames()
  assert.equal(bubbleDataset.tbBubblePlacement, 'above')
  assert.equal(bubbleStyle.getPropertyValue('--tb-bubble-lift'), '12px', 'lifts dynamically to preserve 8px vertical clearance above taller obstacles')
  changesHeight = 38

  // Drag slightly wider to 812px: changesRight = 526, sideLeft = 542 -> 16px (inside hysteresis band) -> stays above
  paneWidth = 812
  roCallback?.(); flushFrames()
  assert.equal(bubbleDataset.tbBubblePlacement, 'above')

  // Drag wider to 830px: changesRight = 535, sideLeft = 560 -> 25px (>= 22px exit gap) -> restores to left!
  paneWidth = 830
  roCallback?.(); flushFrames()
  assert.equal(bubbleDataset.tbBubblePlacement, undefined)
  assert.equal(bubbleStyle.getPropertyValue('--tb-bubble-lift'), '')

  // Narrow screen with NO ChangesDock (e.g. phone 250px): sideLeft = -20 < 6 -> moves above; widening to 320px restores!
  changesVisible = false
  paneWidth = 250
  roCallback?.(); flushFrames()
  assert.equal(bubbleDataset.tbBubblePlacement, 'above')
  assert.equal(bubbleStyle.getPropertyValue('--tb-bubble-lift'), '')
  paneWidth = 320
  roCallback?.(); flushFrames()
  assert.equal(bubbleDataset.tbBubblePlacement, undefined)

  pet.dispose()
  assert.equal(roDisconnected, true, 'ResizeObserver disconnects cleanly on dispose')

  // Verify Group Chat composer dock scope also participates in relative quick-bar chip avoidance.
  let seenGroupScopeSelector = false
  const groupComposer: Record<string, unknown> = {
    ...composer,
    closest: (sel: string) => {
      if (sel.includes('data-cx-ext-theme-background-group-composer-dock')) {
        seenGroupScopeSelector = true
        return scope
      }
      return null
    },
  }
  const groupDoc = Object.assign(new EventTarget(), {
    defaultView: win,
    visibilityState: 'visible',
    documentElement: { lang: 'zh-CN', hasAttribute: () => false },
    querySelector: (sel: string) => sel.includes('group-composer-card') ? groupComposer : null,
    createElement: (tag: string) => makeEl(tag),
    createElementNS: (_ns: string, tag: string) => makeEl(tag),
  }) as unknown as Document
  changesVisible = true
  paneWidth = 780
  let groupBox!: Record<string, unknown>
  const groupPet = createOtterPet(groupDoc, '[data-cx-ext-theme-background-group-composer-card]', () => {
    groupBox = makeEl('div')
    groupBox.getBoundingClientRect = petRect
    return { container: groupBox as unknown as HTMLElement, dispose() { groupBox.isConnected = false } }
  }, '[data-cx-ext-theme-background-group-composer-card]', { detectActivity: () => ({ active: true, sessionKey: 'group:r1' }) })
  groupPet.sync(true)
  assert.equal(seenGroupScopeSelector, true, 'otter bubble resolves group composer dock as obstacle scope')
  assert.equal(((groupBox.children as Record<string, unknown>[])[3].dataset as Record<string, string>).tbBubblePlacement, 'above')
  groupPet.dispose()
})
