import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { BUNDLED_FONT_PATH, BUNDLED_FONT_PRESETS, DEFAULT, FONT_PRESETS, NATIVE_DEFAULT, PRESET_ASSET_PATH, readAppearance, SURFACES } from '../src/shared/config.ts'
import { builtIn, blankCustomDraft, presetPatch } from '../src/page/profiles.ts'
import { analyzeFrameDark, appearanceMarks, colorMarks, contrast, desktopHostScheme, extractWallpaperColor, FONT_STACKS, hexToRgb, hslToHsv, hslToRgb, hsvToHsl, markerCss, paletteFor, reconcileMarks, rgbToHex, rgbToHsl } from '../src/shared/palette.ts'
import type { TestContext } from 'node:test'
import type { WebApi } from '../src/host-api.ts'
import { activate } from '../src/web/index.ts'
import { createWindowChrome, DARK_ATTR, THEME_SOURCE, titlebarTone } from '../src/web/chrome.ts'

test('semantic palettes produce a deterministic and readable accent in both schemes', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const hex of ['#ffffff', '#000000', '#888888', '#ff0000', '#468abc', '#cccccc']) {
      const palette = paletteFor(hex, scheme)
      assert.deepEqual(paletteFor(hex, scheme), palette)
      assert.ok(contrast(palette.accent, palette.canvas) >= 4.5, `${scheme} ${hex} canvas`)
      assert.ok(contrast(palette.accent, palette.surface) >= 4.5, `${scheme} ${hex} surface`)
      assert.ok(contrast(palette.accent, palette.onAccent) >= 4.5, `${scheme} ${hex} on accent`)
    }
  }
})
test('CSS reconstructs all 24 accent bits with distinct complete prefixes', () => {
  const palette = paletteFor('#468abc', 'dark')
  const tags = colorMarks(palette).slice(0, 6)
  for (const [target, prefix] of [['desktop', 'data-cx-theme-background'], ['web', 'data-cx-ext-theme-background']] as const) {
    const css = markerCss(target)
    const rules = Array.from(css.matchAll(/\[([^\]]+)\]\{([^}]+)\}/g))
    const base = readFileSync(`src/${target}/${target}.css`, 'utf8')
    assert.ok(Buffer.byteLength(css) + Buffer.byteLength(base) <= 256 * 1024)
    if (target === 'web') {
      const rule = /body\[data-cx-ext-theme-background-palette\]\s*\{([^}]+)\}/.exec(base)?.[1] ?? ''
      assert.match(rule, /--dsw-alias-button-primary-fill:\s*var\(--tb-accent\)/)
      assert.match(rule, /--dsw-alias-button-info-fill:\s*var\(--tb-accent\)/)
      assert.match(rule, /--dsw-alias-label-primary-foreground:\s*var\(--tb-on-accent\)/)
      assert.match(rule, /--dsw-specific-sidebar-nav-item-active:/)
      assert.match(rule, /--dsw-alias-scrollbar-bg-l2:/)
      assert.doesNotMatch(rule, /--dsh-codexhost-mark-accent/)
      assert.match(base, /--dsw-alias-border-l1:\s*color-mix\(in srgb, var\(--tb-border\) 50%, transparent\)/)
      assert.match(base, /\[data-selection-answer\]\s*:not\(pre\)\s*>\s*code\s*\{\s*border-color:\s*transparent;/)
      assert.match(base, /\[data-cx-ext-theme-background-palette\]\[data-cx-ext-theme-background-dark\]/)
      assert.match(base, /section\[data-turn-changes\]\s*>\s*div:first-child\s*>\s*button/)
      assert.match(base, /section\[data-turn-changes\]\s*\[data-path-label\]\s*>\s*span\s*>\s*:not\(:last-child\)/)
      assert.match(base, /\[data-lulu-changes\]\s*\.lulu-disclosure\[aria-expanded="true"\]/)
      assert.match(base, /\.lulu-running-changes\s+strong/)
      assert.match(base, /--dsw-alias-file-diff-added-marker:/)
      assert.match(base, /--dsw-alias-file-diff-deleted-marker:/)
      assert.match(base, /\[data-composer-card\]:focus-within/)
      assert.match(base, /\[data-cx-region="sidebar"\][^\{]*\[aria-current="page"\]/)
      assert.doesNotMatch(base, /\[data-cx-region="sidebar"\]\s+button:not\(:has\(\[data-codexhost-mark\],\s*\[data-codexhost-wordmark\]\)\)\s+svg/)
      assert.doesNotMatch(base, /\[data-cx-region="topbar"\]\s+button:not\(:disabled\)\s+svg/)
      assert.match(base, /\[data-cx-region="sidebar"\][^\{]*:is\(\[aria-current="page"\],\s*\[aria-selected="true"\],\s*\[data-active="true"\],\s*\[aria-pressed="true"\],\s*:hover\)[^\{]*svg[^\{]*\{\s*color:\s*var\(--tb-accent\)/)
      assert.match(base, /\[data-cx-region="topbar"\]\s+button:not\(:disabled\):is\(\[aria-current="page"\],\s*\[aria-selected="true"\],\s*\[data-active="true"\],\s*\[aria-pressed="true"\],\s*:hover\)\s+svg\s*\{\s*color:\s*var\(--tb-accent\)/)
      assert.match(base, /\[data-thread-branch\]:not\(\[data-thread-branch\] \[data-thread-branch\]\) > \[role="group"\]:not\(\[hidden\]\)/)
      assert.match(base, /svg\[data-codexhost-mark="otter"\]\s*>\s*circle/)
      assert.match(base, /svg\[data-codexhost-wordmark="codexhost"\]\s*\[data-codexhost-word="host"\]\s*rect/)
      assert.match(base, /\[data-shortcut-modal="settings"\]\s*\*\s*\{\s*color-scheme:\s*var\(--tb-scheme\)\s*!important/)
      assert.match(base, /\[data-cx-region="app"\]::before/)
      assert.match(base, /html\[data-windows-titlebar\][^\{]*> span\[style\*="--dsw-specific-sidebar-fill"\]/)
      assert.match(base, /\[data-phase="hero"\][^\{]*\[data-conversation-scroll\]\s*>\s*\[data-composer-seat\]/)
      assert.match(base, /\[data-composer-seat\]/)
      assert.match(base, /\[data-variant="think"\]\[data-expanded\]\s*>\s*\[data-open\]/)
      assert.match(base, /\[data-variant="think"\]\[data-expanded\]\s*>\s*\[data-open\]\s*>\s*\[data-disclosure-row\][^\{]*\{[^}]*height:\s*auto/)
      assert.match(base, /\[data-sidebar-right-panel\]\[data-sidebar-right-open\]\s*\{\s*background:\s*transparent/)
      assert.match(base, /\[data-composer-card\]\s*>\s*\.tb-otter-pet/)
      assert.match(base, /\.tb-otter-pet \.tb-otter-canvas/)
      assert.match(base, /\.tb-otter-pet \.tb-otter-lattice-canvas/)
      assert.match(base, /@keyframes tb-otter-spark/)
    }
    if (target === 'desktop') {
      const shadow = readFileSync('src/desktop/settings-shadow.css', 'utf8')
      assert.match(base, /\[data-cx-theme-background-palette\]\[data-cx-theme-background-dark\]/)
      assert.match(base, /--app-color-background-surface:/)
      assert.match(base, /--codex-theme-accent-color:\s*var\(--tb-accent\)/)
      assert.match(base, /nav\[data-app-navigation-rail\]\s*:is\(\[aria-current="page"\]/)
      assert.doesNotMatch(base, /nav\[data-app-navigation-rail\]\s*:is\(button,\s*a\):not\(:has\(\[data-codexhost-mark\]\)\)\s+svg/)
      assert.match(base, /nav\[data-app-navigation-rail\][^\{]*:is\(\[aria-current="page"\],\s*\[aria-selected="true"\],\s*\[data-active="true"\],\s*\[aria-pressed="true"\],\s*:hover\)\s+svg[^\{]*\{\s*color:\s*var\(--tb-accent\)/)
      assert.match(base, /\[data-cx-sidebar-thread-tree-root-expanded\]/)
      assert.match(base, /\[data-composer-surface-variant\]:focus-within/)
      assert.match(base, /\[data-composer-surface-variant\]\[data-tb-otter-host\],\s*\[data-composer-rail\]\[data-composer-rail-placement="above"\]\[data-tb-otter-host\]\s*\{[^}]*overflow:\s*visible\s*!important/)
      assert.match(base, /\[data-composer-rail\]\[data-composer-rail-placement="above"\]\[data-tb-otter-host\]\s*>\s*\[data-composer-rail-item\]:first-child[^\{]*\{[^}]*border-start-start-radius:/)
      assert.match(base, /\[data-composer-surface-variant\]\s*>\s*\.tb-otter-pet,\s*\[data-composer-rail\]\[data-composer-rail-placement="above"\]\s*>\s*\.tb-otter-pet\s*\{[^}]*z-index:\s*1[2-9]/)
      assert.match(base, /\[data-codexhost-mark="otter-colored"\]/)
      assert.match(base, /\[data-codexhost-mark="ch-navigation"\]/)
      assert.match(base, /--composer-layout-surface-background:/)
      assert.match(base, /--color-text-primary-solid:/)
      assert.match(base, /--color-token-title-bar-active-foreground:\s*var\(--tb-text\)/)
      assert.match(base, /--font-ui-family:/)
      assert.match(shadow, /\.settings-nav-button\[aria-current="page"\]/)
      assert.match(shadow, /--cx-page-accent:\s*var\(--tb-accent\)/)
    }
    for (const [, name] of rules) {
      assert.ok(name.startsWith(`${prefix}-`))
      assert.match(name.slice(prefix.length + 1), /^[a-z][a-z0-9-]{0,31}$/)
      assert.match(name.slice(prefix.length + 1), /^[a-z0-9][a-z0-9-]{0,63}$/)
    }
    const parts = tags.map(tag => Number(new RegExp(`\\[${prefix}-${tag}\\]\\{--tb-${tag.slice(0, 2)}:(\\d+)`).exec(css)?.[1]))
    assert.equal('#' + [parts[0] + parts[1], parts[2] + parts[3], parts[4] + parts[5]].map(x => x.toString(16).padStart(2, '0')).join(''), palette.accent)
    for (const part of SURFACES) {
      assert.ok(css.includes(`--tb-p-${part}:0%`) && css.includes(`--tb-p-${part}:100%`))
      assert.ok(css.includes(`--tb-b-${part}:blur(40px)`) && !css.includes(`--tb-b-${part}:blur(0px)`))
      assert.ok(css.includes(`--tb-w-${part}:0.5px`) && css.includes(`--tb-w-${part}:4px`))
    }
    assert.ok(css.includes(`--tb-sidebar:${palette.sidebar}`))
    for (const preset of FONT_PRESETS) {
      if (preset !== 'system') assert.ok(css.includes(`[${prefix}-font-${preset}]{--tb-font-stack:${FONT_STACKS[preset]}}`))
    }
  }
})
test('offscreen chat cards release blur with sufficient specificity and hidden windows retain Host pause rules', () => {
  const css = readFileSync('src/web/web.css', 'utf8')
  const scope = 'html body[data-cx-ext-theme-background-s-card]'
  const away = `${scope} [data-chat-flow-key]:not([data-chat-flow-key] *, [data-chat-near-viewport])`
  const cards = `${away} :is(.md-code-block, [data-diff], [data-variant="think"][data-expanded], section[data-turn-changes])`
  const children = `${away} [data-variant="think"][data-expanded] > [data-open] > *`
  assert.ok(css.includes(`${cards},\n${children} {\n  -webkit-backdrop-filter: none;\n  backdrop-filter: none;\n}`))
  // Six attribute selectors on both thought-child rules; equal specificity requires later source order.
  const enabled = `${scope} [data-cx-region="conversation"] [data-variant="think"][data-expanded] > [data-open] > [data-disclosure-row]`
  assert.equal((children.match(/\[/g) ?? []).length - 1, (enabled.match(/\[/g) ?? []).length)
  assert.ok(css.indexOf(children) > css.indexOf(enabled))
  assert.ok(css.indexOf(cards) > css.indexOf(`${scope} :is([data-diff], .md-code-block)`))
  assert.match(css, /@media screen\s*{\s*body:[^\n]+\[data-tb-history-sized\]:not\(\[data-chat-near-viewport\], \[data-chat-empty\], \[hidden\], :focus-within\)\s*{\s*content-visibility: auto;\s*contain-intrinsic-block-size: auto var\(--tb-history-block-size\);/)
  assert.doesNotMatch(css, /(?:^|[;{\n])\s*(?:-webkit-)?backdrop-filter:\s*(?!none\b)[^;{}]*!important/m)
  assert.doesNotMatch(css, /animation-play-state:\s*running/)
})

function cssRule(css: string, selector: string) {
  const start = css.indexOf(selector)
  assert.ok(start >= 0, `missing selector: ${selector}`)
  return css.slice(start).split('{')[1].split('}')[0]
}

test('zero :has() selectors, one bounded kite-flight animation, and strict canvas containment across Web and Desktop', () => {
  for (const target of ['web', 'desktop']) {
    const css = readFileSync(`src/${target}/${target}.css`, 'utf8')
    assert.doesNotMatch(css, /\r/)
    assert.doesNotMatch(css, /:has\(/, `${target}.css must not contain any :has() selectors`)
    if (target === 'web') {
      assert.match(css, /body\[data-cx-ext-theme-background-palette\]::selection\s*\{/)
      assert.doesNotMatch(css, /\[data-cx-ext-theme-background-palette\]\s+::selection/)
    }
    const flightAnimation = 'animation: tb-otter-flight 3.8s ease-in-out infinite;'
    assert.match(cssRule(css, '.tb-otter-pet:not([data-tb-pet-hidden]) .tb-otter-bubble[data-tb-bubble-state="working"] .tb-otter-flight {'), /animation: tb-otter-flight/)
    assert.doesNotMatch(css.replace(flightAnimation, ''), /animation:[^;]*\binfinite\b/, `${target}.css permits only the unified kite-flight loop`)
    assert.match(cssRule(css, '.tb-otter-pet .tb-otter-flight {'), /width: 46px;\s+height: 12px;\s+transform-origin: 2px 8px;/)
    assert.doesNotMatch(css, /tb-otter-flight-plane/, `${target}.css must animate the unified trail+plane container as a whole`)
    assert.match(cssRule(css, '.tb-otter-pet[data-tb-pet-mood="typing"] .tb-otter-bubble[data-tb-bubble-state="working"] .tb-otter-flight {'), /animation-play-state: paused/)
    assert.match(cssRule(css, '.tb-otter-pet[data-tb-pet-scrolling] .tb-otter-bubble[data-tb-bubble-state="working"] .tb-otter-flight {'), /animation-play-state: paused/)
    assert.match(cssRule(css, '.tb-otter-pet .tb-otter-bubble[data-tb-bubble-placement="above"] {'), /right: 0;\s+bottom: calc\(100% \+ 4px \+ var\(--tb-bubble-lift, 0px\)\);/)
    assert.doesNotMatch(css, /\bwill-change:/, `${target}.css must not promote every card or animation`)
    assert.match(cssRule(css, '.tb-otter-pet .tb-otter-stage {'), /contain: strict/)
    assert.match(cssRule(css, '.tb-otter-pet .tb-otter-lattice-canvas {'), /contain: strict/)
    if (target === 'desktop') {
      for (const name of ['shell-main', 'shell-backing', 'main-backing', 'settings-open', 'brand-btn']) assert.ok(css.includes(`data-cx-theme-background-${name}`))
    } else {
      for (const name of ['page-column', 'sidebar-column', 'conversation-shell', 'page-tablist', 'ext-sticky', 'ext-detail-dialog', 'sidebar-tree-wrap', 'brand-btn', 'group-composer-dock', 'group-composer-card', 'group-quick-bar', 'group-pet-pad', 'group-send-btn', 'group-user-bubble']) {
        assert.ok(css.includes(`data-cx-ext-theme-background-${name}`), `missing web structural mark: ${name}`)
      }
      assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-s-bg] [data-cx-region="conversation"]::before,\nhtml body[data-cx-ext-theme-background-s-bg] [data-group-chat-page]::before {'), /transform: translateZ\(0\)/)
      assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-s-sidebar] [data-cx-region="sidebar"]:not([data-phone-drawer] *, [data-shell-overlay] *)::before {'), /transform: translateZ\(0\)/)
      assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-s-input] [data-composer-card]::before,\nhtml body[data-cx-ext-theme-background-s-input] [data-cx-ext-theme-background-group-composer-card]::before {\n  background:'), /transform: translateZ\(0\)/)
      assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-s-input] [data-composer-card] [data-input-scroll] {'), /contain: style/)
    }
  }
})

test('Web extension surfaces use stable anchors, one main plate and a readable detail shell', () => {
  const css = readFileSync('src/web/web.css', 'utf8')
  const topBar = cssRule(css, 'html body[data-cx-ext-theme-background-s-input] [data-composer-top-bar] {')
  assert.match(topBar, /margin-bottom: 0;/)
  assert.match(topBar, /padding-bottom: 5px;/)
  const heroSeat = cssRule(css, 'html body[data-cx-ext-theme-background-backdrop] [data-cx-region="conversation"][data-phase="hero"] [data-conversation-scroll] > [data-composer-seat],')
  assert.match(heroSeat, /margin-top: auto;\s+padding-bottom: 0;/, 'hero composer seat must not stack extra bottom padding on top of Host hero padding')
  assert.doesNotMatch(css, /data-cx-ext-theme-background-pet[\s\S]*\.lulu-running-changes/, 'must never push the Changes dock away from the composer')
  assert.doesNotMatch(cssRule(css, 'html body:is([data-cx-ext-theme-background-tone], [data-cx-ext-theme-background-backdrop]) .lulu-running-changes {'), /margin-block-end|margin-bottom|position:|transform:/, 'Changes pill stays anchored in its native composer slot')
  const main = cssRule(css, '[data-cx-region="app"] [data-slot="main"] > :not([data-cx-region="conversation"], [data-group-chat-page], [data-plugins-section][data-standalone], [data-host-extension-page="theme-background"], [data-cx-web-ext-mount])')
  assert.match(main, /background: color-mix\(in srgb, var\(--tb-canvas\) var\(--tb-p-bg\), transparent\)/)
  assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-s-bg] [data-group-chat-page],'), /background: transparent;/)
  assert.match(css, /\[data-group-chat-page\] header\[data-window-drag\],[\s\S]*\[data-cx-ext-theme-background-group-composer-dock\],[\s\S]*\[data-return-to-group\]\s*\{\s*background: transparent;/)
  assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-palette] [data-cx-ext-theme-background-group-send-btn] {'), /color: var\(--tb-on-accent\);/)
  assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-s-sidebar] [data-cx-region="sidebar"] [data-group-room-id] {'), /--dsh-group-avatar-ring: transparent;/)
  assert.match(css, /\[data-cx-ext-theme-background-group-composer-card\] > \.tb-otter-pet/)
  assert.match(cssRule(css, '[data-cx-ext-theme-background-group-pet-pad] {'), /padding-inline-end: 94px;/)
  assert.doesNotMatch(cssRule(css, 'html body[data-cx-ext-theme-background-s-bg] :is([data-group-chat-page] header[data-window-drag], [data-return-to-group]) {'), /isolation:\s*isolate/)
  assert.doesNotMatch(css, /\[data-group-chat-page\][\s\S]{0,40}isolation:\s*isolate/, 'group chat page must not create a backdrop root that blocks wallpaper blur')
  assert.doesNotMatch(css, /\[data-cx-ext-theme-background-group-composer-card\][\s\S]{0,40}isolation:\s*isolate/, 'group composer card must not create a backdrop root that blocks input blur')
  const sticky = '[data-web-extensions] > [data-cx-ext-theme-background-ext-sticky]'
  assert.match(cssRule(css, `${sticky} {`), /var\(--tb-canvas\) var\(--tb-p-bg\)/)
  assert.match(cssRule(css, `${sticky}::after`), /background: none/)
  assert.match(cssRule(css, '[data-web-extensions] [data-web-extension] {'), /background: var\(--tb-card-plate\)/)
  const detail = '[data-cx-ext-theme-background-ext-detail-dialog]'
  assert.match(cssRule(css, detail), /background: var\(--tb-card-overlay\)/)
  assert.match(cssRule(css, ' [data-web-extension-detail] {'), /--dsw-alias-bg-base: var\(--tb-surface\)/)
  assert.match(cssRule(css, ' [data-web-extension-detail] {'), /background: transparent/)
  assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-s-settings] [data-shortcut-modal="settings"] {'), /var\(--tb-p-settings\)/)
  assert.doesNotMatch(css, /\.(?:stickyBar|featuredCard|rowCard|surface|dialog)(?:[\s{:[.#>])/)
  assert.doesNotMatch(css, /:has\(/, 'no :has selectors in web.css')
})

test('Desktop extension cards, sticky bar and inputs follow their respective surface controls', () => {
  const css = readFileSync('src/desktop/settings-shadow.css', 'utf8')
  assert.match(cssRule(css, '.settings-extensions__sticky-bar {'), /background: var\(--tb-settings-plate\)/)
  assert.match(cssRule(css, '.settings-extensions__sticky-bar::after'), /background: none/)
  for (const name of ['.settings-extensions-card', '.settings-extensions-card--featured', '.settings-extensions__import-button', '.settings-extensions-btn-install', '.settings-extensions__search-input', '.settings-extensions-segmented__tab[aria-selected="true"]']) {
    assert.match(cssRule(css, name), /background-color: var\(--tb-surface\)/)
  }
  assert.match(cssRule(css, ':host-context([data-cx-theme-background-s-card]) :is(.settings-card,'), /var\(--tb-p-card\)/)
  assert.match(cssRule(css, ':host-context([data-cx-theme-background-s-input])'), /background-color: var\(--tb-settings-input-plate\)/)
  assert.doesNotMatch(css, /background(?:-color)?:\s*(?:#fff(?:fff)?\b|var\(--settings-bg\))/i)
})

test('wallpaper sidebar removes only decorative fades and badge rings, preserving inactive activity icons', () => {
  const css = readFileSync('src/web/web.css', 'utf8')
  const sidebar = 'html body[data-cx-ext-theme-background-s-sidebar] [data-cx-region="sidebar"]'
  for (const list of ['[role="tree"] + div[aria-hidden="true"]', '[data-cx-ext-theme-background-sidebar-tree-wrap]']) {
    assert.match(cssRule(css, `${sidebar} ${list} + span:empty:last-of-type`), /display: none/)
  }
  assert.match(cssRule(css, `${sidebar} [data-attention]`), /box-shadow: none/)
  assert.ok(css.includes('button:not([data-cx-ext-theme-background-brand-btn]):is([aria-current="page"], [aria-selected="true"], [data-active="true"], [aria-pressed="true"], :hover) svg'))
  assert.doesNotMatch(css, /\.(?:fade|activityDot|activityButtonActive)\b/)
})

test('wallpaper seam, opaque native options and drag selection use stable scoped hooks', () => {
  const css = readFileSync('src/web/web.css', 'utf8')
  assert.match(cssRule(css, 'html body[data-cx-ext-theme-background-s-bg] [data-cx-region="app"] {'), /--dsh-main-seam-radius: 0px/)
  const options = cssRule(css, 'html body[data-cx-ext-theme-background-s-card] select:not([data-tb-page] *) option')
  assert.match(options, /background-color: var\(--tb-surface\)/)
  assert.match(options, /color: var\(--tb-text\)/)
  assert.match(cssRule(css, '[data-selection-drag] .tb-otter-pet'), /pointer-events: none !important/)
})

test('backdrop layers and otter pet isolate compositor layers without continuous filter rasterization', () => {
  for (const [file, layerSel] of [['src/web/web.css', '.tb-web-layer'], ['src/desktop/desktop.css', '.tb-desktop-layer']] as const) {
    const css = readFileSync(file, 'utf8')
    assert.match(cssRule(css, `${layerSel} {`), /transform: translateZ\(0\)/, `${file} promotes backdrop layer`)
    assert.match(cssRule(css, '> .tb-otter-pet {'), /transform: translateZ\(0\)/, `${file} isolates otter pet layer`)
    assert.doesNotMatch(cssRule(css, '.tb-otter-pet .tb-otter-canvas,\n.tb-otter-pet .tb-otter-svg {'), /\bfilter:/, `${file} avoids per-tick SVG drop-shadow filter`)
    assert.doesNotMatch(cssRule(css, '.tb-otter-pet .tb-otter-shadow {'), /\bfilter:/, `${file} avoids shadow blur filter`)
  }
})

test('reconciliation removes stale bits, plate, scheme and palette markers', () => {
  const state = new Set<string>(), dom = new Set<string>()
  const update = (names: string[]) => {
    reconcileMarks(state, names, name => { assert.ok(!dom.has(name)); dom.add(name) }, name => { assert.ok(dom.delete(name)) })
    assert.deepEqual(dom, new Set(names))
  }
  const config = { ...DEFAULT, accent: '#468abc', schemeOverride: 'dark', opacities: { ...DEFAULT.opacities, bg: 0 },
    blurs: { ...DEFAULT.blurs, bg: 12 }, strokes: { ...DEFAULT.strokes, input: { width: 0.5, color: 'custom', customColor: '#2c407a' } } } as const
  update(appearanceMarks(config, 'light', true, false, true))
  for (const mark of ['p-bg-0', 'palette', 'dark', 'font', 'b-bg-12', 'w-input-1', 'c-input-custom', 'input-rh2']) assert.ok(dom.has(mark))
  update(appearanceMarks(NATIVE_DEFAULT, 'light', true, true))
  assert.ok(!dom.has('palette') && !dom.has('dark') && !dom.has('font') && !dom.has('b-bg-12') && !dom.has('input-rh2'))
  for (const part of SURFACES) assert.ok(dom.has(`p-${part}-100`))
  update(appearanceMarks(NATIVE_DEFAULT, 'dark', false, false))
  assert.equal(dom.size, 0)
})

test('auto takes only an available wallpaper boolean; explicit values and native fallback win', () => {
  for (const host of ['light', 'dark'] as const) for (const dark of [true, false, null, undefined]) {
    const expected = typeof dark === 'boolean' ? dark ? 'dark' : 'light' : host
    const marks = appearanceMarks(NATIVE_DEFAULT, host, true, false, false, dark)
    assert.equal(marks.at(-1), expected)
    assert.equal(marks.includes('tone'), expected !== host)
    assert.equal(marks.includes('scheme-override'), expected !== host)
    const explicit = appearanceMarks({ ...NATIVE_DEFAULT, schemeOverride: 'dark' }, host, true, false, false, dark)
    assert.equal(explicit.at(-1), 'dark')
    assert.ok(explicit.includes('scheme-override'))
  }
  const changed = { ...NATIVE_DEFAULT, opacities: { ...NATIVE_DEFAULT.opacities, bg: 0 }, blurs: { ...NATIVE_DEFAULT.blurs, bg: 40 },
    strokes: { ...NATIVE_DEFAULT.strokes, bg: { width: 1, color: 'white', customColor: '#ffffff' } as const } }
  assert.deepEqual(appearanceMarks(changed, 'light', false, false, false, true), ['stroke', 'w-bg-2', 'c-bg-white', 'light'])
  assert.deepEqual(appearanceMarks(NATIVE_DEFAULT, 'light', false, false, false, null, 'editorial'), ['font', 'font-editorial', 'light'])
  assert.deepEqual(appearanceMarks(NATIVE_DEFAULT, 'light', false, false, false, null, 'maple-medium'), [], 'bundled preset waits until WOFF2 font is loaded')
  assert.deepEqual(appearanceMarks(NATIVE_DEFAULT, 'light', false, false, true, null, 'maple-medium'), ['font', 'light'], 'loaded bundled font activates ThemeBackgroundLocal')
  assert.deepEqual(appearanceMarks(NATIVE_DEFAULT, 'light', false, false, true, null, 'editorial'), ['font', 'light'], 'local font wins over preset font')
  assert.deepEqual(appearanceMarks(undefined, 'light', false, false, true, true, 'editorial'), [], 'forced colors clears even outline and font')
})

test('Desktop host markers and native style win over an opposite OS preference', () => {
  const dataset: DOMStringMap = { theme: 'light' }, classes = new Set<string>()
  let colorScheme = 'light'
  const root = { dataset, classList: { contains: (value: string) => classes.has(value) },
    ownerDocument: { defaultView: { getComputedStyle: () => ({ colorScheme }) } } } as unknown as HTMLElement
  assert.equal(desktopHostScheme(root, true), 'light')
  delete dataset.theme; classes.add('dark')
  assert.equal(desktopHostScheme(root, false), 'dark')
  classes.clear()
  for (let pass = 0; pass < 10; pass++) {
    const host = desktopHostScheme(root, true)
    assert.equal(host, 'light')
    assert.ok(appearanceMarks(DEFAULT, host, true, false, false, true).includes('scheme-override'))
  }
  colorScheme = 'normal'
  assert.equal(desktopHostScheme(root, true), 'dark')
})

const mix = (front: string, back: string, opacity: number) => {
  const behind = hexToRgb(back)
  return rgbToHex(hexToRgb(front).map((channel, i) => channel * opacity + behind[i] * (1 - opacity)))
}
test('detail overlay retains readable text at zero and low card opacity in both schemes', () => {
  const css = readFileSync('src/web/web.css', 'utf8')
  assert.match(css, /--tb-card-overlay: color-mix\(in srgb, var\(--tb-surface\) max\(95%, var\(--tb-p-card\)\), transparent\)/)
  for (const scheme of ['light', 'dark'] as const) {
    const colors = paletteFor('#468abc', scheme)
    for (const opacity of [0, 0.05, 0.5, 1]) for (const wallpaper of ['#000000', '#ffffff']) {
      const shell = mix(colors.surface, wallpaper, Math.max(0.95, opacity))
      assert.ok(contrast(colors.text, shell) >= 4.5)
      assert.ok(contrast(colors.muted, shell) >= 4.5)
    }
  }
})

test('single built-in theme ships Soft Shadow Glass WebP, 5 bundled OFL WOFF2 fonts, WCAG AA accent, and crisp defaults; fresh defaults keep WCAG AA on worst-case wallpapers', () => {
  assert.equal(builtIn.length, 1)
  assert.deepEqual(builtIn.map(item => item.name), ['default'])
  assert.equal(DEFAULT.accent, null, 'fresh enable keeps native host accent until the user picks a theme')
  assert.deepEqual(DEFAULT.source, { kind: 'none' }, 'fresh enable does not force a built-in wallpaper')
  assert.equal(DEFAULT.schemeOverride, 'auto')
  assert.deepEqual(appearanceMarks(DEFAULT, 'dark', false, false), [])
  assert.deepEqual(appearanceMarks(DEFAULT, 'light', false, false), [])
  for (const fontId of BUNDLED_FONT_PRESETS) {
    const fontPath = BUNDLED_FONT_PATH(fontId)
    assert.ok(fontPath.startsWith('assets/fonts/'), `${fontPath} must sit under assets/fonts/`)
    const fontBytes = readFileSync(fontPath)
    assert.equal(fontBytes.subarray(0, 4).toString('ascii'), 'wOF2', `${fontPath} must be valid WOFF2`)
    assert.ok(fontBytes.length > 0 && fontBytes.length <= 16 * 1024 * 1024, `${fontPath} must stay within Host 16 MiB asset limit`)
  }
  for (const preset of builtIn) {
    const patch = presetPatch(preset)
    const assetPath = PRESET_ASSET_PATH(preset.name)
    assert.ok(assetPath.startsWith('assets/'), `${assetPath} must sit under assets/ for CodexHost public static asset serving`)
    const bytes = readFileSync(assetPath)
    assert.ok(bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP', `${assetPath} must be valid WebP`)
    assert.ok(!bytes.includes(Buffer.from('ANIM')), `${assetPath} must stay a static WebP for smooth frame pacing`)
    assert.ok(bytes.length <= 512 * 1024, `${assetPath} must stay within 512 KiB`)
    assert.deepEqual(patch.source, { kind: 'preset', id: preset.name })
    assert.equal(patch.font?.preset, preset.font)
    assert.ok(preset.accent && (preset.schemeOverride === 'light' || preset.schemeOverride === 'dark'))
    const colors = paletteFor(preset.accent, preset.schemeOverride)
    assert.equal(colors.accent, preset.accent, `${preset.name} accent already satisfies contrast without shifting`)
    for (const background of [colors.accent, mix(colors.accent, colors.text, 0.87), mix(colors.accent, colors.text, 0.76)]) {
      assert.ok(contrast(colors.onAccent, background) >= 4.5, `${preset.name} ${preset.schemeOverride} primary button`)
    }
    assert.deepEqual(preset.opacities, { bg: 35, sidebar: 25, card: 75, input: 50, settings: 90 })
    assert.deepEqual(preset.blurs, { bg: 0, sidebar: 0, card: 5, input: 0, settings: 0 })
    assert.equal(patch.opacities?.sidebar, preset.opacities.sidebar, `${preset.name} sidebar opacity aligns with 5% normalization grid`)
  }
  assert.equal(blankCustomDraft().appearance.opacities.sidebar, 45, 'new custom draft starts with readable translucent sidebar')
  assert.equal(blankCustomDraft().appearance.blurs.settings, 0, 'new custom draft avoids double settings backdrop-filter')
  const fresh = { ...NATIVE_DEFAULT, name: 'native host fallback' }
  const appearance = readAppearance(fresh)
  for (const host of ['light', 'dark'] as const) for (const wallpaper of [[0], [255], [0, 255]]) {
    const hostCanvas = paletteFor('#000000', host).canvas
    const pixels = wallpaper.map(value => mix(rgbToHex([value, value, value]), hostCanvas, appearance.opacity / 100))
    for (const dark of wallpaper.length === 2 ? [true, false] : [Number.parseInt(pixels[0].slice(1, 3), 16) < 128]) {
      const scheme = appearanceMarks(appearance, host, true, false, false, dark).at(-1) as 'light' | 'dark'
      const colors = paletteFor(appearance.accent ?? '#000000', scheme)
      for (const pixel of pixels) for (const part of SURFACES) {
        const under = part === 'bg' || part === 'settings' ? colors.canvas : part === 'sidebar' ? colors.sidebar : colors.surface
        const surface = mix(under, pixel, appearance.opacities[part] / 100)
        for (const color of [colors.text, colors.muted]) {
          assert.ok(contrast(color, surface) >= 4.5, `${fresh.name} ${scheme} ${part} ${color} on ${surface}`)
        }
      }
      for (const background of [colors.text, mix(colors.text, colors.canvas, 0.87), mix(colors.text, colors.text, 0.76)]) {
        assert.ok(contrast(colors.canvas, background) >= 4.5, `${fresh.name} ${scheme} primary button`)
      }
    }
  }
})

test('accent-tinted canvas, sidebar, surface and hover keep WCAG AA even for extreme accents', () => {
  const tints = {
    dark: { canvas: ['#111318', 0.03], sidebar: ['#14171d', 0.04], surface: ['#161920', 0.04], hover: ['#20242d', 0.08] },
    light: { canvas: ['#ffffff', 0.02], sidebar: ['#f6f7f9', 0.03], surface: ['#f9fafc', 0.03], hover: ['#eceff4', 0.07] },
  } as const
  for (const scheme of ['light', 'dark'] as const) {
    for (const hex of ['#ffffff', '#000000', '#22c55e', '#305f91', '#60114c', '#ffff00']) {
      const colors = paletteFor(hex, scheme), spec = tints[scheme]
      const toned = {
        canvas: mix(colors.accent, spec.canvas[0], spec.canvas[1]),
        sidebar: mix(colors.accent, spec.sidebar[0], spec.sidebar[1]),
        surface: mix(colors.accent, spec.surface[0], spec.surface[1]),
        hover: mix(colors.accent, spec.hover[0], spec.hover[1]),
      }
      for (const wp of ['#000000', '#ffffff']) {
        for (const [part, opacity] of [['canvas', 0.8], ['sidebar', 0.85], ['surface', 0.85]] as const) {
          const surface = mix(toned[part], wp, opacity)
          for (const ink of [colors.text, colors.muted]) {
            assert.ok(contrast(ink, surface) >= 4.5, `${scheme} ${hex} ${part} on ${wp}: ${contrast(ink, surface)}`)
          }
        }
      }
      for (const ink of [colors.text, colors.muted]) {
        assert.ok(contrast(ink, toned.hover) >= 4.5, `${scheme} ${hex} hover`)
      }
      const diffMarkers = scheme === 'light' ? ['#15653b', '#a42834'] : ['#8de6a8', '#ff9ea5']
      for (const marker of diffMarkers) {
        assert.ok(contrast(marker, toned.surface) >= 4.5, `${scheme} ${hex} diff marker ${marker}`)
      }
    }
  }
})

test('HSV and HSL round trip and image sampling ignores clear pixels', () => {
  const hsl = rgbToHsl(23, 113, 203)
  assert.equal(rgbToHex(hslToRgb(...hsl)), '#1771cb')
  assert.deepEqual(hslToRgb(...hsvToHsl(...hslToHsv(...hsl))), [23, 113, 203])
  let samples: number[] = []
  const doc = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(samples) }) }) }) } as unknown as Document
  const frame = {} as HTMLCanvasElement
  samples = [30, 110, 150, 255, 31, 111, 151, 255, 200, 200, 200, 0]
  assert.equal(extractWallpaperColor(frame, doc), '#1f6f97')
  assert.equal(analyzeFrameDark(frame, doc), true)
  samples = [255, 255, 255, 255, 0, 0, 0, 0]
  assert.equal(extractWallpaperColor(frame, doc), '#ffffff')
  assert.equal(analyzeFrameDark(frame, doc), false)
})

function chromeFixture(onAttribute = (_target: object, _attributeName: string) => {}) {
  type FakeEl = {
    tag: string
    name?: string
    content?: string
    textContent: string
    attrs: Map<string, string>
    styleMap: Map<string, string>
    children: FakeEl[]
    parent: FakeEl | null
    readonly isConnected: boolean
    style: { getPropertyValue(k: string): string; getPropertyPriority(k: string): string; setProperty(k: string, v: string, p?: string): void; removeProperty(k: string): void }
    getAttribute(k: string): string | null
    setAttribute(k: string, v: string): void
    removeAttribute(k: string): void
    hasAttribute(k: string): boolean
    appendChild(child: FakeEl): FakeEl
    insertBefore(child: FakeEl, ref: FakeEl | null): FakeEl
    querySelector(sel: string): FakeEl | null
    remove(): void
  }
  const makeEl = (tag: string): FakeEl => {
    const attrs = new Map<string, string>(), styleMap = new Map<string, string>(), children: FakeEl[] = []
    const el: FakeEl = {
      tag, textContent: '', attrs, styleMap, children, parent: null,
      get isConnected() { return this.parent !== null || this.tag === 'html' },
      style: {
        getPropertyValue: k => styleMap.get(k) ?? '',
        getPropertyPriority: () => '',
        setProperty: (k, v) => { styleMap.set(k, v) },
        removeProperty: k => { styleMap.delete(k) },
      },
      getAttribute: k => attrs.get(k) ?? null,
      setAttribute: (k, v) => { attrs.set(k, v); onAttribute(el, k) },
      removeAttribute: k => { if (attrs.delete(k)) onAttribute(el, k) },
      hasAttribute: k => attrs.has(k),
      appendChild(child) { child.remove(); child.parent = this; children.push(child); return child },
      insertBefore(child, ref) {
        child.remove(); child.parent = this
        const idx = ref ? children.indexOf(ref) : -1
        if (idx >= 0) children.splice(idx, 0, child); else children.push(child)
        return child
      },
      querySelector(sel) {
        if (sel === 'meta[name="theme-color"]') return children.find(c => c.tag === 'meta' && c.name === 'theme-color') ?? null
        return null
      },
      remove() {
        if (!this.parent) return
        const idx = this.parent.children.indexOf(this)
        if (idx >= 0) this.parent.children.splice(idx, 1)
        this.parent = null
      },
    }
    return el
  }

  const root = makeEl('html'), head = makeEl('head'), body = makeEl('body')
  root.appendChild(head); root.appendChild(body)
  root.setAttribute(THEME_SOURCE, 'system')
  root.setAttribute('data-windows-titlebar', '')
  const hostMeta = makeEl('meta'); hostMeta.name = 'theme-color'; hostMeta.content = '#ffffff'
  head.appendChild(hostMeta)

  const system = Object.assign(new EventTarget(), { matches: false })
  const win = Object.assign(new EventTarget(), {
    matchMedia: (query: string) => query === '(prefers-color-scheme: dark)' ? system : Object.assign(new EventTarget(), { matches: false }),
    setInterval: () => 1, clearInterval() {},
  })
  const doc = Object.assign(new EventTarget(), {
    documentElement: root, head, body, defaultView: win, visibilityState: 'visible',
    createElement: (tag: string) => makeEl(tag), querySelector: () => null, querySelectorAll: () => [],
  }) as unknown as Document
  return { root, head, body, hostMeta, doc, system }
}

test('Web window chrome syncs theme-color, data-ds-theme-source, and Windows titlebar probe without clobbering Host state', () => {
  assert.ok(contrast('#f1f2f4', titlebarTone('#5c9eff', 'dark')) >= 10)
  assert.ok(contrast('#191b20', titlebarTone('#b23262', 'light')) >= 10)
  const { root, head, body, hostMeta, doc } = chromeFixture()
  root.setAttribute(THEME_SOURCE, 'light')
  const chrome = createWindowChrome(doc)

  // Light Host + Dark theme override: syncs data-ds-dark-theme, theme-color, data-ds-theme-source, root color-scheme, and wakes WCO probe
  chrome.update({ active: true, effective: 'dark', hostScheme: 'light', accent: '#e5a952', allowThemeSource: true, schemeOverride: true })
  assert.equal(body.getAttribute(DARK_ATTR), 'tb')
  assert.equal(chrome.ownsDarkAttr('tb'), true)
  assert.equal(root.getAttribute(THEME_SOURCE), 'dark')
  assert.equal(root.style.getPropertyValue('color-scheme'), 'dark')
  assert.equal(chrome.ownsThemeSource('dark'), true)
  assert.equal(head.children[0].getAttribute('data-tb-theme-color'), '')
  assert.equal(head.children[0].content, titlebarTone('#e5a952', 'dark'))
  assert.equal(body.style.getPropertyValue('--tb-chrome-scheme'), 'dark')
  const wco = head.children.find(c => c.hasAttribute('data-tb-wco-sync'))
  assert.ok(wco && wco.textContent.includes('dark|'))

  // System-schedule mode must not hijack data-ds-theme-source, while still syncing body dark attribute
  chrome.update({ active: true, effective: 'dark', hostScheme: 'light', accent: '#e5a952', allowThemeSource: false })
  assert.equal(body.getAttribute(DARK_ATTR), 'tb')
  assert.equal(root.getAttribute(THEME_SOURCE), 'light')
  assert.equal(chrome.ownsThemeSource('light'), false)

  // Re-apply override, then Host itself switches to dark: stopping override must NOT revert Host back to light
  chrome.update({ active: true, effective: 'dark', hostScheme: 'light', accent: '#e5a952', allowThemeSource: true })
  assert.equal(root.getAttribute(THEME_SOURCE), 'dark')
  body.setAttribute(DARK_ATTR, '')
  chrome.noteHostDark('dark')
  chrome.update({ active: true, effective: 'dark', hostScheme: 'dark', accent: '#e5a952', allowThemeSource: true })
  assert.equal(body.getAttribute(DARK_ATTR), '')
  assert.equal(root.getAttribute(THEME_SOURCE), 'dark')

  // Host is dark ('dark'), override to light ('light') removes data-ds-dark-theme, then dispose restores Host's dark state cleanly
  chrome.update({ active: true, effective: 'light', hostScheme: 'dark', accent: '#ae5436', allowThemeSource: true })
  assert.equal(body.getAttribute(DARK_ATTR), null)
  assert.equal(chrome.ownsDarkAttr(null), true)
  assert.equal(root.getAttribute(THEME_SOURCE), 'light')
  chrome.dispose('dark')
  assert.equal(body.getAttribute(DARK_ATTR), '')
  assert.equal(root.getAttribute(THEME_SOURCE), 'dark')
  assert.equal(root.style.getPropertyValue('color-scheme'), '')
  assert.equal(body.style.getPropertyValue('--tb-chrome-scheme'), '')
  assert.deepEqual(head.children, [hostMeta])
})

for (const hostScheme of ['light', 'dark'] as const) {
  test(`system ${hostScheme}: chrome keeps native theme source untouched and restores body`, () => {
    let writes = 0
    const { root, body, doc, head, hostMeta } = chromeFixture((_target, attr) => { if (attr === THEME_SOURCE) writes++ })
    if (hostScheme === 'dark') body.setAttribute(DARK_ATTR, '')
    writes = 0
    const chrome = createWindowChrome(doc), effective = hostScheme === 'light' ? 'dark' : 'light'
    for (let i = 0; i < 4; i++) chrome.update({ active: true, effective, hostScheme, accent: null, allowThemeSource: true })
    assert.equal(root.getAttribute(THEME_SOURCE), 'system')
    assert.equal(writes, 0)
    assert.equal(chrome.ownsThemeSource('system'), false)
    assert.equal(body.getAttribute(DARK_ATTR), effective === 'dark' ? 'tb' : null)
    chrome.update({ active: false, effective: hostScheme, hostScheme, accent: null, allowThemeSource: true })
    assert.equal(body.getAttribute(DARK_ATTR), hostScheme === 'dark' ? '' : null)
    assert.equal(chrome.ownsDarkAttr(body.getAttribute(DARK_ATTR)), false)
    chrome.dispose(hostScheme)
    assert.equal(writes, 0)
    assert.deepEqual(head.children, [hostMeta])
  })
}

function observeChrome(context: TestContext) {
  const observers: Observer[] = [], pending = new Set<Observer>()
  class Observer {
    target?: object
    filter?: string[]
    records: MutationRecord[] = []
    callback: MutationCallback
    constructor(callback: MutationCallback) { this.callback = callback; observers.push(this) }
    observe(target: object, options: MutationObserverInit) { this.target = target; this.filter = options.attributeFilter }
    disconnect() { this.target = undefined; this.records = []; pending.delete(this) }
  }
  const f = chromeFixture((target, attributeName) => {
    for (const observer of observers) {
      if (observer.target === target && observer.filter?.includes(attributeName)) {
        observer.records.push({ attributeName } as MutationRecord)
        pending.add(observer)
      }
    }
  })
  for (const [name, value] of [['document', f.doc], ['MutationObserver', Observer]] as const) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
    context.after(() => { if (before) Object.defineProperty(globalThis, name, before); else Reflect.deleteProperty(globalThis, name) })
  }
  return { ...f, observers, flush() {
    let rounds = 0
    while (pending.size) {
      assert.ok(++rounds <= 8, 'theme observers must settle without a native theme feedback loop')
      for (const observer of [...pending]) {
        pending.delete(observer)
        const records = observer.records.splice(0)
        observer.callback(records, observer as unknown as MutationObserver)
      }
    }
  } }
}

for (const source of ['system', 'light', 'dark'] as const) for (const hostScheme of source === 'system' ? ['light', 'dark'] as const : [source]) {
  test(`Web activate: ${source}/${hostScheme} override settles, follows Host changes and disposes`, async context => {
    const f = observeChrome(context), signal = new AbortController()
    f.root.setAttribute(THEME_SOURCE, source)
    f.system.matches = hostScheme === 'dark'
    if (hostScheme === 'dark') f.body.setAttribute(DARK_ATTR, '')
    const effective = hostScheme === 'light' ? 'dark' : 'light'
    let changed!: Parameters<WebApi['storage']['onChange']>[0]
    const api: WebApi = {
      id: 'theme-background', apiVersion: 1, signal: signal.signal, track() {}, assets: { url: path => path },
      dom: { mount: () => undefined,
        mark: (el, name) => el.setAttribute(`data-cx-ext-theme-background-${name}`, ''),
        unmark: (el, name) => el.removeAttribute(`data-cx-ext-theme-background-${name}`),
      },
      storage: {
        async get() { return { theme: { ...NATIVE_DEFAULT, schemeOverride: effective } } },
        async set() { throw new Error('Web must never write Host settings') },
        onChange(fn) { changed = fn; return () => {} },
      },
    }
    const dispose = activate(api)
    try {
      await new Promise<void>(resolve => setImmediate(resolve))
      f.flush()
      assert.equal(f.root.getAttribute(THEME_SOURCE), source === 'system' ? 'system' : effective)
      assert.equal(f.body.getAttribute(DARK_ATTR), effective === 'dark' ? 'tb' : null)
      changed({ theme: NATIVE_DEFAULT }); f.flush()
      assert.equal(f.root.getAttribute(THEME_SOURCE), source)
      assert.equal(f.body.getAttribute(DARK_ATTR), hostScheme === 'dark' ? '' : null)
      changed({ theme: { ...NATIVE_DEFAULT, schemeOverride: effective } }); f.flush()
      if (source === 'system') {
        // Host writes root first, including when its body value already matches our light override.
        f.system.matches = effective === 'dark'
        f.root.setAttribute(THEME_SOURCE, 'system')
        if (effective === 'dark') f.body.setAttribute(DARK_ATTR, ''); else f.body.removeAttribute(DARK_ATTR)
        f.flush()
        assert.equal(f.body.getAttribute(DARK_ATTR), effective === 'dark' ? '' : null)
        assert.equal(f.root.getAttribute(THEME_SOURCE), 'system')
      }
    } finally { dispose(); signal.abort() }
    f.flush()
    assert.ok(f.observers.every(observer => !observer.target))
    assert.equal(f.root.getAttribute(THEME_SOURCE), source)
    assert.equal(f.body.getAttribute(DARK_ATTR), (source === 'system' ? effective : hostScheme) === 'dark' ? '' : null)
    assert.deepEqual(f.head.children, [f.hostMeta])
    assert.equal(f.body.styleMap.size, 0)
    assert.ok([...f.body.attrs.keys()].every(attr => !attr.startsWith('data-cx-ext-theme-background-')))
  })
}

test('light wallpaper mode solidifies translucent and pale gray text into opaque deep ink without adding halos or strokes', () => {
  const webCss = readFileSync('src/web/web.css', 'utf8')
  const desktopCss = readFileSync('src/desktop/desktop.css', 'utf8')
  const webLight = cssRule(webCss, 'html body[data-cx-ext-theme-background-backdrop][data-cx-ext-theme-background-light] {')
  assert.match(webLight, /--tb-text:\s*#0b0e14;/)
  assert.match(webLight, /--tb-muted:\s*#1b212c;/)
  assert.doesNotMatch(webLight, /text-shadow|-webkit-text-stroke/)
  assert.match(cssRule(webCss, 'html body[data-cx-ext-theme-background-backdrop][data-cx-ext-theme-background-light] [data-cx-region="sidebar"] :is([data-row-key], [role="treeitem"]) {'), /color:\s*var\(--tb-text\);/)
  assert.match(cssRule(webCss, 'html body[data-cx-ext-theme-background-backdrop][data-cx-ext-theme-background-light] :is(input, textarea):not([data-tb-page] *)::placeholder {'), /opacity:\s*1;/)

  const desktopLight = cssRule(desktopCss, ':root[data-cx-theme-background-backdrop][data-cx-theme-background-light] {')
  assert.match(desktopLight, /--tb-text:\s*#0b0e14;/)
  assert.match(desktopLight, /--tb-muted:\s*#1b212c;/)
  assert.doesNotMatch(desktopLight, /text-shadow|-webkit-text-stroke/)
  assert.match(cssRule(desktopCss, ':root[data-cx-theme-background-backdrop][data-cx-theme-background-light] nav[data-app-navigation-rail] :is([role="treeitem"], button, a):not(:disabled, [aria-disabled="true"]) {'), /color:\s*var\(--tb-text\);/)
  assert.match(cssRule(desktopCss, ':root[data-cx-theme-background-backdrop][data-cx-theme-background-light] :is(nav[data-app-navigation-rail], [data-app-shell-main-surface]) :is(input, textarea)::placeholder {'), /opacity:\s*1;/)

  assert.ok(contrast('#0b0e14', '#ffffff') >= 15)
  assert.ok(contrast('#1b212c', '#ffffff') >= 12)
})
