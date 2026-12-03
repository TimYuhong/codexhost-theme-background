import type { Dispose } from '../host-api.ts'
import { isDocumentHidden, watchVisibility } from './visibility.ts'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Crisp 2.5D pixel-voxel CodexHost card-hanger otter & mini laptop screen paths (viewBox 0 0 34 24). */
export const OTTER_BODY_PATH = 'M 11 5 H 23 V 19 H 11 Z'
export const OTTER_ACCENT_PATH = 'M 3 12 H 4 V 13 H 5 V 14 H 6 V 15 H 7 V 16 H 6 V 15 H 5 V 14 H 4 V 13 H 3 Z'

const SPARKS = ['✦', '♥', '✧', '♪'] as const
const WORK_SPARKS = ['⚡', '✦', '✧'] as const
const DONE_HOLD_MS = 1800
const IDLE_MIN_MS = 11000
const IDLE_SPAN_MS = 7000

/**
 * 3x3 orbital dot-matrix and completion mark adapted for zero-dependency Vanilla TS/CSS from
 * DavidHDev/react-bits (commit e12c22192ac7b4b452c5e2feb9b586d74765d696, MIT + Commons Clause):
 * - src/ts-tailwind/Micro/LatticeLoader/LatticeLoader.tsx (orbit 3x3 pattern & done checkmark cells)
 */
const LATTICE_ORBIT_3: readonly (number | null)[] = [0, 1, 2, 7, null, 3, 6, 5, 4]
const LATTICE_DONE_3 = new Set([2, 3, 5, 7])
const LATTICE_STEP_MS = 108 // 90ms * 1.2 scale from LatticeLoader orbit-3 (cycle 864ms)

export type OtterMood = 'idle' | 'typing' | 'hop' | 'peek' | 'curious' | 'working' | 'celebrate'

export type OtterActivity = {
  active: boolean
  sessionKey?: string
  /** Optional host-observed elapsed milliseconds (e.g. when entering an already-running session). */
  elapsedMs?: number
}

export type OtterPetOptions = {
  detectActivity?: () => OtterActivity
}

export type OtterPetController = {
  sync(enabled: boolean): void
  isHealthy(): boolean
  hasLostHost(): boolean
  dispose(): void
}

/** Format elapsed duration matching LatticeLoader / ThoughtLine (e.g. "0.0s", "14.2s", "1m 23.4s", "1h 02m"). */
export function formatElapsedClock(ms: number): string {
  const ds = Math.max(0, Math.floor(ms / 100))
  if (ds < 600) return `${(ds / 10).toFixed(1)}s`
  if (ds < 36000) return `${Math.floor(ds / 600)}m ${((ds % 600) / 10).toFixed(1)}s`
  const h = Math.floor(ds / 36000)
  const m = Math.floor((ds % 36000) / 600)
  return `${h}h ${String(m).padStart(2, '0')}m`
}

/** Parse compact Host elapsed text (e.g. "12s", "1m 23s", "12秒", "1分23秒", "1小时2分3秒", "01:23") into ms. */
export function parseHostElapsedMs(text: string | null | undefined): number | undefined {
  if (!text) return undefined
  const colon = /\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/.exec(text)
  if (colon) {
    const h = colon[1] ? Number(colon[1]) : 0
    const m = Number(colon[2])
    const s = Number(colon[3])
    return (h * 3600 + m * 60 + s) * 1000
  }
  let total = 0
  let matched = false
  const h = /(\d+)\s*(?:h(?:ours?|rs?)?|小时|时)/i.exec(text)
  const m = /(\d+)\s*(?:m(?:in(?:ute)?s?)?|分钟|分)/i.exec(text)
  const s = /(\d+)\s*(?:s(?:ec(?:ond)?s?)?|秒)/i.exec(text)
  if (h) { total += Number(h[1]) * 3600; matched = true }
  if (m) { total += Number(m[1]) * 60; matched = true }
  if (s) { total += Number(s[1]); matched = true }
  return matched ? total * 1000 : undefined
}

function el<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string>,
  ...children: SVGElement[]
): SVGElementTagNameMap[K] {
  const node = doc.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  if (children.length) node.append(...children)
  return node
}

function px(doc: Document, x: number, y: number, width: number, height: number, fill: string, cls?: string) {
  const attrs: Record<string, string> = {
    x: String(x),
    y: String(y),
    width: String(width),
    height: String(height),
    fill,
  }
  if (cls) attrs.class = cls
  return el(doc, 'rect', attrs)
}

export function buildOtterSvg(doc: Document): SVGSVGElement {
  // Card top border sits at y = 19; y = 19..23 hangs down ONTO the front face of the card!

  // Mini open coding laptop sitting right on the card rim (y = 12..19)
  const laptop = el(
    doc,
    'g',
    { class: 'tb-otter-laptop' },
    px(doc, 1, 12, 1, 1, '#93a0b0'),
    px(doc, 2, 13, 1, 1, '#93a0b0'),
    px(doc, 3, 14, 1, 1, '#93a0b0'),
    px(doc, 4, 15, 1, 1, '#7f8c9c'),
    px(doc, 5, 16, 1, 1, '#7f8c9c'),
    el(doc, 'path', { class: 'tb-otter-gem', d: OTTER_ACCENT_PATH, fill: '#19a785' }),
    px(doc, 3, 13, 1, 1, '#a0ffe6', 'tb-otter-cursor'),
    px(doc, 5, 15, 1, 1, '#a0ffe6', 'tb-otter-cursor-alt'),
    px(doc, 5, 17, 5, 1, '#a0adbe'),
    px(doc, 6, 17, 2, 1, '#4ae3ba', 'tb-otter-keyglow'),
    px(doc, 5, 18, 5, 1, '#616e80'),
  )

  // Chunky 2.5D voxel otter tail extending from the right back & bobbing softly
  const tail = el(
    doc,
    'g',
    { class: 'tb-otter-tail' },
    px(doc, 26, 14, 3, 1, '#3e84c9'),
    px(doc, 26, 15, 3, 2, '#1a528c'),
    px(doc, 26, 17, 3, 1, '#0d2f54'),
    px(doc, 29, 15, 2, 1, '#2b6eb0'),
    px(doc, 29, 16, 2, 1, '#123c69'),
    px(doc, 31, 14, 2, 1, '#448bd1'),
    px(doc, 31, 15, 2, 1, '#184b80'),
  )

  // Rear tucked hind foot resting neatly behind on the card top edge (y = 17..19)
  const backLegs = el(
    doc,
    'g',
    { class: 'tb-otter-back-legs' },
    px(doc, 23, 17, 2, 2, '#133d6b'),
    px(doc, 25, 17, 1, 2, '#0a2442'),
    px(doc, 24, 18, 2, 1, '#0c2a4d'),
  )

  // Short cute wide-set pixel otter ears (y = 4)
  const leftEar = el(
    doc,
    'g',
    { class: 'tb-otter-ear-l' },
    px(doc, 11, 4, 2, 1, '#3f86cc'),
    px(doc, 13, 4, 1, 1, '#164575'),
  )
  const rightEar = el(
    doc,
    'g',
    { class: 'tb-otter-ear-r' },
    px(doc, 21, 4, 2, 1, '#3f86cc'),
    px(doc, 23, 4, 1, 1, '#164575'),
  )

  // Minimalist crisp square pixel eyes (blinkable)
  const eyes = el(
    doc,
    'g',
    { class: 'tb-otter-eyes' },
    px(doc, 11, 7, 2, 2, '#091524'),
    px(doc, 18, 7, 2, 2, '#091524'),
  )

  // Main 2.5D voxel otter cube resting its tummy on the top edge (y = 5..19)
  const body = el(
    doc,
    'g',
    { class: 'tb-otter-torso' },
    leftEar,
    rightEar,
    el(doc, 'path', { class: 'tb-otter-body', d: OTTER_BODY_PATH, fill: '#2769ab' }),
    // Bright top bevel
    px(doc, 11, 5, 12, 1, '#4f97de'),
    px(doc, 23, 5, 3, 1, '#1f5791'),
    // Shaded 3D right extrusion face
    px(doc, 23, 6, 3, 13, '#144170'),
    px(doc, 23, 18, 3, 1, '#0c2c4f'),
    // Cream otter belly resting snugly along the rim
    px(doc, 12, 13, 9, 5, '#ddebf7'),
    px(doc, 12, 18, 9, 1, '#a9c4dc'),
    // Protruding 2.5D cream otter snout facing left toward the laptop
    px(doc, 8, 9, 3, 1, '#f4f9fe'),
    px(doc, 8, 10, 3, 4, '#e2eef8'),
    px(doc, 8, 13, 3, 1, '#b7cfe3'),
    px(doc, 11, 10, 1, 4, '#c7dced'),
    // Dark pixel otter button nose
    px(doc, 8, 10, 2, 1, '#091524'),
    px(doc, 8, 11, 1, 1, '#091524'),
    eyes,
  )

  // Two clearly visible chunky pixel hands HOOKED OVER the top border (y = 19) onto the card bezel (y = 19..22)!
  const leftHand = el(
    doc,
    'g',
    { class: 'tb-otter-paw-l' },
    px(doc, 10, 22, 4, 1, 'rgba(0,0,0,0.4)'),
    px(doc, 10, 17, 3, 1, '#22609e'),
    px(doc, 13, 17, 1, 1, '#113963'),
    px(doc, 10, 18, 3, 1, '#66aef2'),
    px(doc, 13, 18, 1, 1, '#1a4f85'),
    px(doc, 10, 19, 3, 1, '#2b70b5'),
    px(doc, 13, 19, 1, 3, '#113963'),
    px(doc, 10, 20, 1, 2, '#dcebf7'),
    px(doc, 11, 20, 1, 2, '#0d2b4d'),
    px(doc, 12, 20, 1, 2, '#dcebf7'),
  )

  const rightHand = el(
    doc,
    'g',
    { class: 'tb-otter-paw-r' },
    px(doc, 17, 22, 4, 1, 'rgba(0,0,0,0.4)'),
    px(doc, 17, 17, 3, 1, '#22609e'),
    px(doc, 20, 17, 1, 1, '#113963'),
    px(doc, 17, 18, 3, 1, '#66aef2'),
    px(doc, 20, 18, 1, 1, '#1a4f85'),
    px(doc, 17, 19, 3, 1, '#2b70b5'),
    px(doc, 20, 19, 1, 3, '#113963'),
    px(doc, 17, 20, 1, 2, '#dcebf7'),
    px(doc, 18, 20, 1, 2, '#0d2b4d'),
    px(doc, 19, 20, 1, 2, '#dcebf7'),
  )

  return el(
    doc,
    'svg',
    {
      viewBox: '0 0 34 23',
      class: 'tb-otter-svg',
      'shape-rendering': 'crispEdges',
      'aria-hidden': 'true',
      focusable: 'false',
    },
    laptop,
    tail,
    backLegs,
    body,
    leftHand,
    rightHand,
  )
}

export function createOtterPet(
  doc: Document,
  selector: string | readonly string[],
  mountTarget: (host: HTMLElement) => { container: HTMLElement; dispose: Dispose } | undefined,
  eventSelector?: string,
  options?: OtterPetOptions,
): OtterPetController {
  const selectors = typeof selector === 'string' ? [selector] : selector
  const inputSelector = eventSelector ?? selectors.at(-1) ?? ''
  const detectActivity = options?.detectActivity
  const win = doc.defaultView
  let host: HTMLElement | null = null
  let eventTarget: HTMLElement | null = null
  let mounted: { container: HTMLElement; dispose: Dispose } | undefined
  let petLife: AbortController | undefined
  let moodTimer: number | undefined
  let sparkTimer: number | undefined
  let idleTimer: number | undefined
  let clockTimer: number | undefined
  let doneTimer: number | undefined
  let probeTimer: number | undefined
  let scrollTimer: number | undefined
  let sparkIndex = 0
  let disposed = false

  // Active-task tracking persists across anchor migrations (e.g. composer <-> queue-dock) within the same session
  let working = false
  let activeSessionKey: string | undefined
  let startedAt: number | undefined
  let finishedElapsedMs: number | undefined
  let syncBubbleView: (() => void) | undefined

  function resolveHost(): HTMLElement | null {
    for (const sel of selectors) {
      const found = doc.querySelector<HTMLElement>(sel)
      if (found) return found
    }
    return null
  }

  function clearTimeoutRef(ref: number | undefined) {
    if (ref !== undefined) win?.clearTimeout(ref)
    return undefined
  }

  function clearClock() {
    if (clockTimer !== undefined) {
      win?.clearInterval?.(clockTimer)
      clockTimer = undefined
    }
  }

  function clearTimers() {
    moodTimer = clearTimeoutRef(moodTimer)
    sparkTimer = clearTimeoutRef(sparkTimer)
    idleTimer = clearTimeoutRef(idleTimer)
    doneTimer = clearTimeoutRef(doneTimer)
    probeTimer = clearTimeoutRef(probeTimer)
    scrollTimer = clearTimeoutRef(scrollTimer)
    clearClock()
  }

  function unmount() {
    clearTimers()
    syncBubbleView = undefined
    petLife?.abort()
    petLife = undefined
    mounted?.dispose()
    mounted = undefined
    host = null
    eventTarget = null
  }

  function sync(enabled: boolean) {
    if (disposed) return
    if (!enabled) {
      working = false
      startedAt = undefined
      finishedElapsedMs = undefined
      activeSessionKey = undefined
      unmount()
      return
    }
    const target = resolveHost()
    if (!target) {
      unmount()
      return
    }
    const listenerTarget = (inputSelector
      ? (target.matches?.(inputSelector)
        ? target
        : target.closest?.<HTMLElement>(inputSelector) ?? doc.querySelector<HTMLElement>(inputSelector))
      : null) ?? target
    if (host === target && eventTarget === listenerTarget && host.isConnected && mounted?.container.isConnected) {
      mounted.container.toggleAttribute('data-tb-pet-hidden', isDocumentHidden(doc))
      syncBubbleView?.()
      return
    }
    unmount()
    const next = mountTarget(target)
    if (!next) return
    host = target
    eventTarget = listenerTarget
    mounted = next
    const life = petLife = new AbortController()
    const { container } = next
    container.classList.add('tb-otter-pet')
    container.setAttribute('aria-hidden', 'true')
    container.dataset.tbPetMood = working ? 'working' : 'idle'
    container.toggleAttribute('data-tb-pet-hidden', isDocumentHidden(doc))

    const stage = doc.createElement('span')
    stage.className = 'tb-otter-stage'
    const shadow = doc.createElement('span')
    shadow.className = 'tb-otter-shadow'
    const spark = doc.createElement('span')
    spark.className = 'tb-otter-spark'
    spark.hidden = true
    const svg = buildOtterSvg(doc)
    stage.append(svg)

    // Compact bubbling timer beside the otter: LatticeLoader 3x3 pixel matrix + tabular clock
    const bubble = doc.createElement('div')
    bubble.className = 'tb-otter-bubble'
    bubble.hidden = true
    const pill = doc.createElement('div')
    pill.className = 'tb-otter-pill'
    const lattice = doc.createElement('span')
    lattice.className = 'tb-otter-lattice'
    const latticeRun = doc.createElement('span')
    latticeRun.className = 'tb-otter-lattice-run'
    const latticeMark = doc.createElement('span')
    latticeMark.className = 'tb-otter-lattice-mark'
    LATTICE_ORBIT_3.forEach((unit, idx) => {
      const runCell = doc.createElement('span')
      runCell.className = unit === null ? 'tb-otter-cell tb-otter-cell-hole' : 'tb-otter-cell tb-otter-cell-lit'
      if (unit !== null && runCell.style) runCell.style.animationDelay = `${Math.round(unit * LATTICE_STEP_MS)}ms`
      latticeRun.append(runCell)

      const markCell = doc.createElement('span')
      markCell.className = LATTICE_DONE_3.has(idx) ? 'tb-otter-cell tb-otter-cell-done' : 'tb-otter-cell'
      latticeMark.append(markCell)
    })
    lattice.append(latticeRun, latticeMark)

    const clock = doc.createElement('span')
    clock.className = 'tb-otter-time'
    clock.textContent = '0.0s'
    pill.append(lattice, clock)

    const trailMd = doc.createElement('span')
    trailMd.className = 'tb-otter-trail tb-otter-trail-md'
    const trailSm = doc.createElement('span')
    trailSm.className = 'tb-otter-trail tb-otter-trail-sm'
    bubble.append(pill, trailMd, trailSm)

    // Keep children[0]=shadow, children[1]=stage, children[2]=spark, children[3]=bubble
    container.append(shadow, stage, spark, bubble)

    const baseMood = (): OtterMood => (working ? 'working' : 'idle')

    const scheduleIdleQuirk = () => {
      idleTimer = clearTimeoutRef(idleTimer)
      if (!detectActivity || life.signal.aborted || !win || isDocumentHidden(doc) || working) return
      const delay = IDLE_MIN_MS + Math.floor(Math.random() * IDLE_SPAN_MS)
      idleTimer = win.setTimeout(() => {
        idleTimer = undefined
        if (life.signal.aborted || isDocumentHidden(doc) || working) return
        if (container.dataset.tbPetMood === 'idle') setMood('curious', 960)
        scheduleIdleQuirk()
      }, delay)
    }

    let typingExtended = false

    const setMood = (mood: OtterMood, durationMs = 0) => {
      if (life.signal.aborted || isDocumentHidden(doc)) return
      moodTimer = clearTimeoutRef(moodTimer)
      if (mood !== 'typing') typingExtended = false
      if (container.dataset.tbPetMood !== mood) container.dataset.tbPetMood = mood
      if (durationMs > 0 && win) {
        moodTimer = win.setTimeout(() => {
          moodTimer = undefined
          if (life.signal.aborted) return
          if (mood === 'typing' && typingExtended) {
            typingExtended = false
            setMood('typing', durationMs)
            return
          }
          container.dataset.tbPetMood = baseMood()
          if (!working) scheduleIdleQuirk()
        }, durationMs)
      }
    }

    const triggerSpark = (glyph?: string) => {
      if (life.signal.aborted || !win || isDocumentHidden(doc)) return
      sparkTimer = clearTimeoutRef(sparkTimer)
      const pool = working ? WORK_SPARKS : SPARKS
      spark.textContent = glyph ?? pool[sparkIndex++ % pool.length]
      spark.hidden = false
      spark.classList.remove('tb-otter-spark-pop')
      void spark.offsetWidth
      spark.classList.add('tb-otter-spark-pop')
      sparkTimer = win.setTimeout(() => {
        sparkTimer = undefined
        if (!life.signal.aborted) { spark.hidden = true; spark.classList.remove('tb-otter-spark-pop') }
      }, 950)
    }

    const renderClock = () => {
      if (working && startedAt !== undefined) {
        const nextText = formatElapsedClock(Date.now() - startedAt)
        if (clock.textContent !== nextText) clock.textContent = nextText
      } else if (finishedElapsedMs !== undefined) {
        const nextText = formatElapsedClock(finishedElapsedMs)
        if (clock.textContent !== nextText) clock.textContent = nextText
      }
    }

    const syncClockInterval = () => {
      clearClock()
      if (!working || scrollTimer !== undefined || isDocumentHidden(doc) || !win?.setInterval || life.signal.aborted) return
      const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      const stepMs = reduced ? 1000 : 100
      let probeTicks = 0
      clockTimer = win.setInterval(() => {
        if (life.signal.aborted || isDocumentHidden(doc) || !working) { clearClock(); return }
        probeTicks++
        if (detectActivity && (reduced || probeTicks % 10 === 0)) {
          const next = detectActivity()
          if (!next.active || (next.sessionKey !== undefined && next.sessionKey !== activeSessionKey)) {
            syncActivity()
            return
          }
        }
        renderClock()
      }, stepMs)
    }

    const showBubble = (state: 'working' | 'done') => {
      bubble.dataset.tbBubbleState = state
      renderClock()
      bubble.hidden = false
    }

    const hideBubble = () => {
      bubble.hidden = true
      delete bubble.dataset.tbBubbleState
    }

    const syncActivity = () => {
      if (!detectActivity || scrollTimer !== undefined || life.signal.aborted) return
      const now = Date.now()
      const info = detectActivity()
      const sessionChanged = info.sessionKey !== undefined && activeSessionKey !== undefined && info.sessionKey !== activeSessionKey

      if (info.active) {
        doneTimer = clearTimeoutRef(doneTimer)
        finishedElapsedMs = undefined
        if (!working || sessionChanged) {
          working = true
          activeSessionKey = info.sessionKey
          startedAt = info.elapsedMs !== undefined ? now - Math.max(0, info.elapsedMs) : now
        } else if (info.elapsedMs !== undefined && startedAt !== undefined && info.elapsedMs > (now - startedAt) + 2500) {
          // Only catch forward to a newer Host clock so elapsed time stays monotonic within one session.
          startedAt = now - info.elapsedMs
        }
        idleTimer = clearTimeoutRef(idleTimer)
        if (!isDocumentHidden(doc)) {
          if (container.dataset.tbPetMood !== 'hop' && container.dataset.tbPetMood !== 'typing') {
            moodTimer = clearTimeoutRef(moodTimer)
            container.dataset.tbPetMood = 'working'
          }
          showBubble('working')
          syncClockInterval()
        } else {
          clearClock()
        }
      } else {
        const wasWorking = working
        const elapsed = startedAt !== undefined ? Math.max(0, now - startedAt) : 0
        working = false
        startedAt = undefined
        activeSessionKey = info.sessionKey
        clearClock()

        if (wasWorking && !sessionChanged && elapsed >= 1000 && !isDocumentHidden(doc) && win) {
          finishedElapsedMs = elapsed
          showBubble('done')
          setMood('celebrate', 920)
          triggerSpark('✓')
          doneTimer = clearTimeoutRef(doneTimer)
          doneTimer = win.setTimeout(() => {
            doneTimer = undefined
            finishedElapsedMs = undefined
            if (!life.signal.aborted && !working) hideBubble()
          }, DONE_HOLD_MS)
        } else {
          doneTimer = clearTimeoutRef(doneTimer)
          finishedElapsedMs = undefined
          hideBubble()
          if (container.dataset.tbPetMood === 'working') {
            container.dataset.tbPetMood = 'idle'
          }
          scheduleIdleQuirk()
        }
      }
    }

    syncBubbleView = syncActivity

    const scheduleSubmitProbe = () => {
      if (!detectActivity || !win || life.signal.aborted || isDocumentHidden(doc)) return
      probeTimer = clearTimeoutRef(probeTimer)
      probeTimer = win.setTimeout(() => {
        probeTimer = undefined
        if (!life.signal.aborted) syncActivity()
      }, 320)
    }

    const onPetClick = (event: Event) => {
      event.stopPropagation()
      setMood('hop', 720)
      triggerSpark()
    }
    const onInput = () => {
      if (life.signal.aborted || isDocumentHidden(doc) || container.dataset.tbPetMood === 'hop') return
      if (container.dataset.tbPetMood === 'typing' && moodTimer !== undefined) {
        typingExtended = true
        return
      }
      typingExtended = false
      setMood('typing', 1100)
    }
    const onKeydown = (event: Event) => {
      if ((event as KeyboardEvent).key === 'Enter') scheduleSubmitProbe()
    }
    const onFocusIn = () => {
      if (container.dataset.tbPetMood === 'idle') setMood('peek', 640)
    }
    const onComposerClick = (event: Event) => {
      const target = event.target as Element | null
      if (!target || typeof target.closest !== 'function' || target.closest('button')) scheduleSubmitProbe()
    }
    const onScroll = (event: Event) => {
      if (!detectActivity || !win || life.signal.aborted || isDocumentHidden(doc)) return
      // Host tail-follow also scrolls; only wheel intent starts muting, then scroll extends it.
      if (event.type === 'scroll' && scrollTimer === undefined) return
      clearClock()
      scrollTimer = clearTimeoutRef(scrollTimer)
      scrollTimer = win.setTimeout(() => {
        scrollTimer = undefined
        if (!life.signal.aborted && !isDocumentHidden(doc)) syncActivity()
      }, 180)
    }
    const scrollOpts = { passive: true, capture: true, signal: life.signal } as const
    const watchScrolling = (hidden: boolean) => {
      for (const type of ['scroll', 'wheel']) {
        if (hidden) doc.removeEventListener(type, onScroll, scrollOpts)
        else doc.addEventListener(type, onScroll, scrollOpts)
      }
    }
    const onVis = () => {
      const hidden = isDocumentHidden(doc)
      container.toggleAttribute('data-tb-pet-hidden', hidden)
      watchScrolling(hidden)
      if (hidden) {
        clearTimers()
        container.dataset.tbPetMood = 'idle'
        spark.hidden = true
        spark.classList.remove('tb-otter-spark-pop')
      } else {
        if (detectActivity) syncActivity()
        else if (working) {
          container.dataset.tbPetMood = 'working'
          showBubble('working')
          syncClockInterval()
        }
      }
    }

    const opts = { signal: life.signal, passive: true } as const
    container.addEventListener('click', onPetClick, { signal: life.signal })
    container.addEventListener('pointerdown', e => e.stopPropagation(), { signal: life.signal })
    listenerTarget.addEventListener('input', onInput, opts)
    listenerTarget.addEventListener('keydown', onKeydown, opts)
    listenerTarget.addEventListener('focusin', onFocusIn, opts)
    if (detectActivity) listenerTarget.addEventListener('click', onComposerClick, opts)
    watchScrolling(isDocumentHidden(doc))
    watchVisibility(doc, onVis, life.signal)
    syncActivity()
    if (!working) scheduleIdleQuirk()
  }

  return {
    sync,
    isHealthy: () => !!host && host.isConnected && !!mounted?.container.isConnected,
    hasLostHost: () => !!host && (!host.isConnected || !mounted?.container.isConnected),
    dispose() {
      if (disposed) return
      disposed = true
      working = false
      startedAt = undefined
      finishedElapsedMs = undefined
      activeSessionKey = undefined
      unmount()
    },
  }
}
