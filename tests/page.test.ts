import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { JsonObject, PageApi } from '../src/host-api.ts'
import { backgroundPage } from '../src/page/background.ts'
import { colorsPage } from '../src/page/colors.ts'
import { dictionary } from '../src/page/i18n.ts'
import { mount } from '../src/page/index.ts'
import type { mediaPage } from '../src/page/library.ts'
import { profilesPage } from '../src/page/profiles.ts'
import { DEFAULT } from '../src/shared/config.ts'
import type { ThemeConfig } from '../src/shared/config.ts'
import type { MediaStore, MediaSummary } from '../src/shared/media-db.ts'
import { Element, fixtures } from './page-fixture.ts'

const turn = () => new Promise<void>(resolve => setImmediate(resolve))
const image = (id: string): MediaSummary => ({ id, name: id, createdAt: 1, size: 8, kind: 'image', mime: 'image/png' })
const video = (id: string): MediaSummary => ({ id, name: id, createdAt: 2, size: 16, kind: 'video', mime: 'video/mp4' })
const keyEvent = (key: string) => Object.assign(new Event('keydown', { cancelable: true }), { key })

function createMountEnv(initial: ThemeConfig = DEFAULT, locale = 'zh-CN', shadow = false) {
  let values: JsonObject = { theme: structuredClone(initial) }
  const storageListeners = new Set<(v: JsonObject) => void>()
  const localeListeners = new Set<(loc: string) => void>()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const intervals = new Set<ReturnType<typeof setInterval>>()
  const rootTarget: { activeElement: Element | null } = { activeElement: null }
  const win = Object.assign(new EventTarget(), {
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
    setTimeout: (fn: () => void, ms?: number) => { const id = setTimeout(fn, ms); timers.add(id); return id },
    clearTimeout: (id: ReturnType<typeof setTimeout>) => { timers.delete(id); clearTimeout(id) },
    setInterval: (fn: () => void, ms?: number) => { const id = setInterval(fn, ms); intervals.add(id); return id },
    clearInterval: (id: ReturnType<typeof setInterval>) => { intervals.delete(id); clearInterval(id) },
  })
  const doc = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    defaultView: win,
    createElement(tag: string) {
      const el = new Element(tag)
      el.ownerDocument = doc
      if (shadow) el.getRootNode = () => rootTarget
      return el
    },
    createElementNS(ns: string, tag: string) {
      const el = new Element(tag, ns)
      el.ownerDocument = doc
      if (shadow) el.getRootNode = () => rootTarget
      return el
    },
  })
  Object.defineProperty(doc, 'activeElement', {
    get: () => rootTarget.activeElement,
    set: (el: Element | null) => { rootTarget.activeElement = el },
    configurable: true,
  })
  const hostRoot = doc.createElement('div')
  const abort = new AbortController()
  const api: PageApi = {
    id: 'theme-background',
    apiVersion: 1,
    hostTarget: shadow ? 'desktop' : 'web',
    locale,
    colorScheme: 'dark',
    signal: abort.signal,
    storage: {
      async get() { return structuredClone(values) },
      async set(next) {
        values = structuredClone(next)
        for (const fn of storageListeners) fn(structuredClone(values))
        return structuredClone(values)
      },
      onChange(fn) { storageListeners.add(fn); return () => { storageListeners.delete(fn) } },
    },
    onLocaleChange(fn) { localeListeners.add(fn); return () => { localeListeners.delete(fn) } },
    onColorSchemeChange() { return () => {} },
    assets: { async url(path) { return `/${path}` } },
  }
  const dispose = mount(hostRoot as unknown as HTMLElement, api)
  return {
    hostRoot, doc, abort, rootTarget,
    setLocale(next: string) { for (const fn of localeListeners) fn(next) },
    get theme() { return values.theme as ThemeConfig },
    cleanup() {
      dispose()
      abort.abort()
      for (const id of timers) clearTimeout(id)
      for (const id of intervals) clearInterval(id)
    },
  }
}

test('rapid Image/Video switches ignore stale lists, remember valid items and retain the source for an empty group', async context => {
  const abort = new AbortController()
  const old = globalThis.ResizeObserver
  context.after(() => { abort.abort(); globalThis.ResizeObserver = old })
  globalThis.ResizeObserver = class { observe() {} disconnect() {} } as unknown as typeof ResizeObserver
  const f = fixtures(abort.signal), panel = f.panel('background'), applied: string[] = [], errors: string[] = []
  const pending: { kind: string; finish(rows: MediaSummary[]): void }[] = []
  let draft: ThemeConfig = { ...DEFAULT, source: { kind: 'local-image', id: 'image-a' }, respectReducedTransparency: true }
  let locked = false
  const media = { list: (kind: string) => new Promise<MediaSummary[]>(finish => pending.push({ kind, finish })),
    async backgroundBlob() { return undefined } } as unknown as MediaStore
  const use = (row: MediaSummary) => {
    applied.push(row.id)
    draft = { ...draft, source: row.kind === 'image' ? { kind: 'local-image', id: row.id } : { kind: 'local-video', id: row.id, mime: 'video/mp4' } }
    page.render(draft, locked, true)
  }
  const library = { apply: use, upload: () => f.make('div') } as unknown as ReturnType<typeof mediaPage>
  const page = backgroundPage(f.ui, panel, abort.signal, media, library, () => draft, patch => { draft = { ...draft, ...patch } }, () => {},
    () => locked, () => {}, key => errors.push(key), () => draft)
  page.render(draft, false, true)
  const select = f.choices.get('source')!, framing = f.root.find(node => node.className.includes('tb-placement'))!
  select('video'); assert.equal(framing.hidden, true)
  select('still'); pending.shift()!.finish([video('video-late')]); await turn()
  assert.deepEqual(applied, []); assert.equal(framing.hidden, false)
  select('video'); pending.shift()!.finish([]); await turn()
  assert.deepEqual(draft.source, { kind: 'local-image', id: 'image-a' })
  assert.ok(draft.respectReducedTransparency)
  assert.equal(framing.hidden, true)
  assert.ok(f.root.find(node => node.textContent === 'Currently using Image.'))
  select('video'); pending.shift()!.finish([video('video-a')]); await turn()
  select('still'); pending.shift()!.finish([image('image-newest'), image('image-a')]); await turn()
  assert.deepEqual(applied, ['video-a', 'image-a']); assert.equal(framing.hidden, false)
  select('video'); locked = true; pending.shift()!.finish([video('video-a')]); await turn()
  locked = false
  select('video'); page.render(draft, false, false); page.render(draft, false, true); pending.shift()!.finish([video('video-a')]); await turn()
  select('video'); abort.abort(); pending.shift()!.finish([video('video-a')]); await turn()
  assert.deepEqual(applied, ['video-a', 'image-a']); assert.deepEqual(errors, [])
})

test('mount defaults to profiles tab with horizontal top tablist, native SVG icons, keyboard navigation, and Shadow DOM + zh/en parity', async context => {
  const oldRO = globalThis.ResizeObserver
  context.after(() => { globalThis.ResizeObserver = oldRO })
  globalThis.ResizeObserver = class { observe() {} disconnect() {} } as unknown as typeof ResizeObserver

  // Verify complete zh/en dictionary parity with zero empty strings
  const enDict = dictionary('en'), zhDict = dictionary('zh-CN')
  assert.deepEqual(Object.keys(zhDict).sort(), Object.keys(enDict).sort())
  for (const [key, value] of Object.entries(enDict)) assert.ok(value.trim().length > 0, `en.${key} must be non-empty`)
  for (const [key, value] of Object.entries(zhDict)) assert.ok(value.trim().length > 0, `zh.${key} must be non-empty`)

  for (const shadow of [false, true]) {
    const env = createMountEnv(DEFAULT, 'zh-CN', shadow)
    try {
      await turn()
      // No redundant left sidebar or gradient brand block
      assert.equal(env.hostRoot.find(n => n.classList.contains('tb-nav')), undefined)
      assert.equal(env.hostRoot.find(n => n.classList.contains('tb-brand')), undefined)
      const topbar = env.hostRoot.find(n => n.className.includes('tb-topbar'))!
      assert.ok(topbar, 'renders top horizontal bar')
      assert.ok(topbar.find(n => n.className.includes('tb-status')), 'sync status docks inside topbar')

      const tablist = topbar.find(n => n.getAttribute('role') === 'tablist')!
      assert.equal(tablist.getAttribute('aria-orientation'), 'horizontal')
      const tabs = tablist.findAll(n => n.getAttribute('role') === 'tab')
      assert.deepEqual(tabs.map(t => t.dataset.tbNav), ['profiles', 'background', 'colors', 'interface', 'font'])
      assert.equal(tabs[0].getAttribute('aria-selected'), 'true')
      assert.equal(tabs[0].tabIndex, 0)
      for (const tabBtn of tabs) {
        const svg = tabBtn.find(n => n.tagName === 'svg')!
        assert.ok(svg, `${tabBtn.dataset.tbNav} tab renders native SVG icon`)
        assert.equal(svg.namespaceURI, 'http://www.w3.org/2000/svg')
        assert.equal(svg.getAttribute('aria-hidden'), 'true')
        assert.equal(svg.getAttribute('stroke-width'), '1.5')
        assert.equal(svg.getAttribute('width'), '16')
      }

      const panelOf = (name: string) => env.hostRoot.find(n => n.dataset.tbTab === name)!
      assert.equal(panelOf('profiles').hidden, false)
      assert.equal(panelOf('colors').hidden, true)

      // ArrowRight / ArrowLeft / End / Home keyboard switching + focus management
      tabs[0].dispatchEvent(keyEvent('ArrowRight'))
      assert.equal(panelOf('background').hidden, false)
      assert.equal(tabs[1].getAttribute('aria-selected'), 'true')
      assert.equal(env.rootTarget.activeElement, tabs[1])

      tabs[1].dispatchEvent(keyEvent('End'))
      assert.equal(panelOf('font').hidden, false)
      assert.equal(env.rootTarget.activeElement, tabs[4])

      tabs[4].dispatchEvent(keyEvent('ArrowLeft'))
      assert.equal(panelOf('interface').hidden, false)
      assert.equal(env.rootTarget.activeElement, tabs[3])

      tabs[3].dispatchEvent(keyEvent('Home'))
      assert.equal(panelOf('profiles').hidden, false)
      assert.equal(env.rootTarget.activeElement, tabs[0])

      // Locale switch zh -> en updates headings and labels cleanly
      const h2 = env.hostRoot.find(n => n.tagName === 'H2')!
      assert.equal(h2.textContent, zhDict.profiles)
      env.setLocale('en-US')
      assert.equal(h2.textContent, enDict.profiles)
    } finally {
      env.cleanup()
    }
  }
})

test('page.css enforces 8 host tokens, zero backdrop-filter, fixed dark shadow, distinct primary CTA, and touch targets', () => {
  const css = readFileSync('src/page/page.css', 'utf8')
  assert.doesNotMatch(css, /backdrop-filter\s*:/i, 'settings page must not stack backdrop-filter blur on cards or badges')
  assert.doesNotMatch(css, /\.tb-brand\b|\.tb-nav\b|\.tb-preset-mini\b/, 'removed obsolete sidebar/brand/mini overlay rules')
  assert.doesNotMatch(css, /content:\s*['"][◉⊞▧◇]['"]/, 'removed inconsistent Unicode tab icons')

  // Strictly limited to the 8 Host page tokens
  const allowedTokens = new Set([
    '--cx-page-bg', '--cx-page-surface', '--cx-page-text', '--cx-page-text-muted',
    '--cx-page-border', '--cx-page-accent', '--cx-page-danger', '--cx-page-radius',
  ])
  for (const match of css.matchAll(/--cx-[a-z0-9-]+/g)) {
    assert.ok(allowedTokens.has(match[0]), `unexpected host token ${match[0]} in page.css`)
  }

  // Card shadow must not mix --tb-text (which glows white in dark mode)
  const cardRule = /\.tb-card\s*\{([^}]+)\}/.exec(css)?.[1] ?? ''
  assert.doesNotMatch(cardRule, /box-shadow:[^;]*--tb-text/)
  assert.match(cardRule, /box-shadow:\s*0 1px 3px rgb\(0 0 0 \/ 12%\)/)

  // Primary CTA styled distinctly from pressed/selected toggle buttons
  assert.doesNotMatch(css, /button\[aria-pressed="true"\],\s*\[data-tb-page\]\s*\.tb-primary/)
  assert.match(css, /\[data-tb-page\]\s*button\.tb-primary\s*\{[^}]*26%[^}]*\}/)

  // Narrow container & coarse pointer hit targets >= 2.25rem (36px)
  assert.match(css, /@container theme-background \(width < 735px\)[\s\S]*min-height:\s*2\.25rem/)
  assert.match(css, /@media \(pointer: coarse\)[\s\S]*min-height:\s*2\.25rem/)
})

test('profilesPage renders full-width zerostate when empty, switches cleanly to cards, and preserves draft across 3 dialog step tabs', async () => {
  const abort = new AbortController()
  const f = fixtures(abort.signal)
  let draft: ThemeConfig = structuredClone(DEFAULT)
  const media = {
    async list() { return [] },
    async backgroundBlob() { return undefined },
  } as unknown as MediaStore
  const panel = f.panel('profiles')
  const renderProfiles = profilesPage(f.ui, panel, abort.signal, () => draft, patch => { draft = { ...draft, ...patch } },
    async () => true, () => {}, () => false, async () => undefined, media)

  try {
    renderProfiles(draft, false, true)
    // No .tb-preset-mini on built-in preset cards
    assert.equal(f.root.find(n => n.classList.contains('tb-preset-mini')), undefined)

    // Empty state: full-width zerostate shown, duplicate header actions hidden
    const empty = f.root.find(n => 'tbEmptyProfiles' in n.dataset)!
    assert.ok(empty, 'renders full-width horizontal zerostate when profiles is empty')
    const headerSaveBtn = f.root.find(n => 'tbSaveCurrentProfile' in n.dataset)!
    assert.equal(headerSaveBtn.parentElement?.hidden, true, 'hides header action row during zerostate to avoid duplicate CTAs')
    assert.ok(empty.find(n => 'tbSaveCurrentProfile' in n.dataset), 'zerostate provides Save current look')
    const emptyNewBtn = empty.find(n => 'tbAddProfile' in n.dataset)!
    assert.ok(emptyNewBtn, 'zerostate provides New custom theme')

    // Open editor dialog and test 3 step tabs without losing draft
    emptyNewBtn.click()
    await turn()
    const dialog = f.root.find(n => n.className.includes('tb-editor-dialog'))!
    assert.ok(dialog)
    assert.equal(dialog.find(n => n.classList.contains('tb-preset-mini')), undefined)

    const stepTabs = dialog.findAll(n => n.getAttribute('role') === 'tab')
    assert.deepEqual(stepTabs.map(t => t.dataset.tbEditorTab), ['wallpaper', 'style', 'surfaces'])
    const stepPanel = (id: string) => dialog.find(n => n.dataset.tbEditorPanel === id)!
    assert.equal(stepPanel('wallpaper').hidden, false)
    assert.equal(stepPanel('style').hidden, true)
    assert.equal(stepPanel('surfaces').hidden, true)

    // Enter name + switch wallpaper tab to URL and apply a valid HTTPS wallpaper
    const nameInput = dialog.find(n => n.className === '' && 'maxLength' in n)!
    nameInput.value = 'Tabbed Theme'
    nameInput.dispatchEvent(new Event('input'))
    dialog.find(n => n.dataset.tbBgTab === 'url')!.click()
    const urlInput = stepPanel('wallpaper').find(n => n.type === 'url')!
    urlInput.value = 'https://example.com/sakura.webp'
    urlInput.dispatchEvent(new Event('input'))
    stepPanel('wallpaper').find(n => n.textContent === 'Apply')!.click()

    // Navigate via keyboard ArrowRight to "Color & Font" tab and pick accent + font
    stepTabs[0].dispatchEvent(keyEvent('ArrowRight'))
    assert.equal(stepPanel('style').hidden, false)
    assert.equal(stepPanel('wallpaper').hidden, true)
    assert.equal(f.doc.activeElement, stepTabs[1])
    const swatch = stepPanel('style').find(n => n.className.includes('tb-swatch-btn'))!
    swatch.click()
    const fontChip = stepPanel('style').findAll(n => n.className.includes('tb-font-chip'))[2]!
    fontChip.click()

    // Navigate via ArrowRight to "Surfaces" tab and apply "Balanced" preset
    stepTabs[1].dispatchEvent(keyEvent('ArrowRight'))
    assert.equal(stepPanel('surfaces').hidden, false)
    assert.equal(f.doc.activeElement, stepTabs[2])
    stepPanel('surfaces').find(n => n.dataset.tbEditorOpacityPreset === 'balanced')!.click()

    // Switch back via Home to Wallpaper tab and verify draft name & URL remained intact
    stepTabs[2].dispatchEvent(keyEvent('Home'))
    assert.equal(stepPanel('wallpaper').hidden, false)
    assert.equal(nameInput.value, 'Tabbed Theme')
    assert.equal(urlInput.value, 'https://example.com/sakura.webp')

    // Save & apply -> transitions from zerostate to card list with header actions visible
    dialog.find(n => n.textContent === 'Save & apply')!.click()
    await turn()
    renderProfiles(draft, false, true)
    assert.equal(draft.profiles.length, 1)
    assert.equal(draft.profiles[0].name, 'Tabbed Theme')
    assert.deepEqual(draft.profiles[0].source, { kind: 'url', url: 'https://example.com/sakura.webp' })
    assert.equal(draft.profiles[0].appearance.accent, '#e594b8')
    assert.deepEqual(draft.profiles[0].appearance.opacities, { bg: 50, sidebar: 60, card: 75, input: 85, settings: 90 })
    assert.equal(f.root.find(n => 'tbEmptyProfiles' in n.dataset), undefined, 'zerostate hidden once custom profile exists')
    assert.equal(headerSaveBtn.parentElement?.hidden, false, 'header action row visible when custom profiles exist')
    assert.ok(f.root.find(n => n.className.includes('tb-custom-card')))
  } finally {
    abort.abort()
  }
})

test('interface tab supports quick opacity presets and progressive text-outline disclosure with active badge', async context => {
  const oldRO = globalThis.ResizeObserver
  context.after(() => { globalThis.ResizeObserver = oldRO })
  globalThis.ResizeObserver = class { observe() {} disconnect() {} } as unknown as typeof ResizeObserver

  const initial: ThemeConfig = { ...DEFAULT, accent: '#e594b8', source: { kind: 'preset', id: 'default' } }
  const env = createMountEnv(initial, 'zh-CN')
  try {
    await turn()
    const ifacePanel = env.hostRoot.find(n => n.dataset.tbTab === 'interface')!
    const disclosure = ifacePanel.find(n => 'tbStrokeDisclosure' in n.dataset)!
    const badge = ifacePanel.find(n => 'tbStrokeCount' in n.dataset)!
    assert.equal(disclosure.open, false, 'stroke disclosure collapsed by default when all widths are 0')
    assert.equal(badge.hidden, true)

    // Quick preset updates all 5 surface opacities without clobbering accent or wallpaper
    const airyBtn = ifacePanel.find(n => n.dataset.tbOpacityPreset === 'airy')!
    const solidBtn = ifacePanel.find(n => n.dataset.tbOpacityPreset === 'solid')!
    airyBtn.click()
    await turn()
    assert.deepEqual(env.theme.opacities, { bg: 25, sidebar: 40, card: 60, input: 80, settings: 90 })
    assert.equal(env.theme.accent, '#e594b8')
    assert.deepEqual(env.theme.source, { kind: 'preset', id: 'default' })
    assert.equal(airyBtn.getAttribute('aria-pressed'), 'true')
    assert.equal(solidBtn.getAttribute('aria-pressed'), 'false')

    solidBtn.click()
    await turn()
    assert.deepEqual(env.theme.opacities, { bg: 90, sidebar: 95, card: 95, input: 95, settings: 100 })
    assert.equal(solidBtn.getAttribute('aria-pressed'), 'true')
  } finally {
    env.cleanup()
  }

  // When any surface already has stroke width > 0, disclosure auto-opens and displays count badge
  const withStroke: ThemeConfig = {
    ...DEFAULT,
    strokes: {
      ...DEFAULT.strokes,
      bg: { width: 1, color: 'black', customColor: '#000000' },
      sidebar: { width: 0.5, color: 'auto', customColor: '#808080' },
    },
  }
  const envStroke = createMountEnv(withStroke, 'zh-CN')
  try {
    await turn()
    const ifacePanel = envStroke.hostRoot.find(n => n.dataset.tbTab === 'interface')!
    const disclosure = ifacePanel.find(n => 'tbStrokeDisclosure' in n.dataset)!
    const badge = ifacePanel.find(n => 'tbStrokeCount' in n.dataset)!
    assert.equal(disclosure.open, true, 'auto-opens when any surface has text stroke > 0')
    assert.equal(badge.hidden, false)
    assert.equal(badge.textContent, '2 项已启用')
    envStroke.setLocale('en-US')
    assert.equal(badge.textContent, '2 active')
  } finally {
    envStroke.cleanup()
  }
})

test('colorsPage provides swatches, HEX/RGB/HSL format switcher with validation, collapsed HSV sliders, and eyedropper focus return', async () => {
  const abort = new AbortController()
  const f = fixtures(abort.signal)
  let appearance = structuredClone(DEFAULT)
  let saves = 0
  const pixelCanvas = Object.assign(f.doc.createElement('canvas'), {
    width: 2, height: 2,
    getContext: () => ({
      getImageData: () => ({
        data: new Uint8ClampedArray([
          16, 32, 48, 255, 64, 80, 96, 255,
          128, 144, 160, 255, 229, 148, 184, 255,
        ]),
      }),
    }),
  }) as unknown as HTMLCanvasElement
  const panel = f.panel('colors')
  const renderColors = colorsPage(
    f.ui, panel,
    patch => { appearance = { ...appearance, ...patch } },
    () => false,
    () => { saves++ },
    async () => ({ frame: pixelCanvas, preview: false }),
    () => {},
  )

  try {
    renderColors(appearance, false)
    // HSV fine-tune sliders are collapsed by default
    const hsvDisclosure = f.root.find(n => 'tbHsvDisclosure' in n.dataset)!
    assert.equal(hsvDisclosure.open, false)

    // Swatch selection updates accent and aria-pressed
    const sakuraSwatch = f.root.find(n => n.dataset.tbSwatch === '#e594b8')!
    sakuraSwatch.click()
    renderColors(appearance, false)
    assert.equal(appearance.accent, '#e594b8')
    assert.equal(sakuraSwatch.getAttribute('aria-pressed'), 'true')

    // Format switcher starts on HEX and hides RGB/HSL inputs
    const fmtBtn = (fmt: string) => f.root.find(n => n.dataset.tbColorFormat === fmt)!
    const codeInputs = f.root.findAll(n => n.className.includes('tb-code') && n.tagName === 'INPUT')
    const [hexInput, rgbInput, hslInput] = codeInputs
    assert.equal(fmtBtn('hex').getAttribute('aria-pressed'), 'true')
    assert.equal(hexInput.parentElement!.hidden, false)
    assert.equal(rgbInput.parentElement!.hidden, true)
    assert.equal(hslInput.parentElement!.hidden, true)

    // Invalid HEX sets aria-invalid and reveals error alert
    const errorNode = f.root.find(n => n.className.includes('tb-error'))!
    hexInput.value = 'not-a-color'
    hexInput.dispatchEvent(new Event('input'))
    assert.equal(hexInput.getAttribute('aria-invalid'), 'true')
    assert.equal(errorNode.hidden, false)

    // Switching to RGB clears stale error and accepts valid RGB
    fmtBtn('rgb').click()
    assert.equal(hexInput.parentElement!.hidden, true)
    assert.equal(rgbInput.parentElement!.hidden, false)
    assert.equal(errorNode.hidden, true)
    rgbInput.value = '61, 165, 138'
    rgbInput.dispatchEvent(new Event('input'))
    assert.equal(rgbInput.getAttribute('aria-invalid'), 'false')
    assert.equal(appearance.accent, '#3da58a')

    // Switching to HSL accepts valid HSL
    fmtBtn('hsl').click()
    assert.equal(hslInput.parentElement!.hidden, false)
    hslInput.value = '35, 74%, 61%'
    hslInput.dispatchEvent(new Event('change'))
    assert.equal(hslInput.getAttribute('aria-invalid'), 'false')
    assert.match(appearance.accent!, /^#[0-9a-f]{6}$/)

    // Async eyedropper keyboard pick updates color and returns focus to trigger button
    const pickBtn = f.root.find(n => n.dataset.tbText === 'eyedropper')!
    pickBtn.focus()
    assert.equal(f.doc.activeElement, pickBtn)
    pickBtn.click()
    await turn()
    const pickerCanvas = f.root.find(n => n.getAttribute('role') === 'button' && n.tagName === 'CANVAS')!
    assert.equal(f.doc.activeElement, pickerCanvas)
    pickerCanvas.dispatchEvent(keyEvent('Enter'))
    await turn()
    assert.equal(appearance.accent, '#e594b8')
    assert.equal(f.doc.activeElement, pickBtn, 'returns focus to eyedropper trigger after async dialog closes')
    assert.ok(saves > 0)
  } finally {
    abort.abort()
  }
})
