import type { Dispose } from '../host-api.ts'
import { isDocumentHidden, watchVisibility } from './visibility.ts'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Crisp 2.5D pixel-voxel CodexHost card-hanger otter & mini laptop screen paths (viewBox 0 0 34 23). */
export const OTTER_BODY_PATH = 'M 11 5 H 23 V 19 H 11 Z'
export const OTTER_ACCENT_PATH = 'M 3 12 H 4 V 13 H 5 V 14 H 6 V 15 H 7 V 16 H 6 V 15 H 5 V 14 H 4 V 13 H 3 Z'

const SPARKS = ['✦', '♥', '✧', '♪'] as const
const WORK_SPARKS = ['⚡', '✦', '✧'] as const
const DONE_HOLD_MS = 1800
const IDLE_MIN_MS = 11000
const IDLE_SPAN_MS = 7000
const BUBBLE_SCOPE_SEL = '[data-composer-seat], [data-codex-composer-root], [data-cx-ext-theme-background-group-composer-dock]'
const BUBBLE_OBSTACLE_SEL = '[role="status"], [data-lulu-changes], .lulu-running-changes, button, a'
const BUBBLE_ENTER_GAP = 10
const BUBBLE_EXIT_GAP = 22
const BUBBLE_SIDE_OFFSET = 8
const BUBBLE_SIDE_BOTTOM = 13
const BUBBLE_ABOVE_GAP = 4
const BUBBLE_CLEARANCE_Y = 8

/**
 * 3x3 orbital dot-matrix and completion mark adapted for zero-dependency Vanilla TS/Canvas from
 * DavidHDev/react-bits (commit e12c22192ac7b4b452c5e2feb9b586d74765d696, MIT + Commons Clause):
 * - src/ts-tailwind/Micro/LatticeLoader/LatticeLoader.tsx (orbit 3x3 pattern & done checkmark cells)
 */
const LATTICE_ORBIT_3: readonly (number | null)[] = [0, 1, 2, 7, null, 3, 6, 5, 4]
const LATTICE_DONE_3 = new Set([2, 3, 5, 7])
const LATTICE_STEP_MS = 108

export type OtterMood = 'idle' | 'typing' | 'hop' | 'peek' | 'curious' | 'working' | 'celebrate'

export type OtterActivity = {
  active: boolean
  sessionKey?: string
  /** Optional host-observed elapsed milliseconds (e.g. when entering an already-running session). */
  elapsedMs?: number
  /** Small Host status element whose elapsed text can be mirrored without polling faster. */
  elapsedElement?: Element
}

export type OtterPetOptions = {
  detectActivity?: () => OtterActivity
}

export type OtterPetController = {
  sync(enabled: boolean, refreshStyle?: boolean): void
  isHealthy(): boolean
  hasLostHost(): boolean
  dispose(): void
}

/** Format compact elapsed duration at 1s cadence (e.g. "0s", "14s", "1m 23s", "1h 02m"). */
export function formatElapsedClock(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000))
  if (sec < 60) return `${sec}s`
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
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
  const backLegs = el(
    doc,
    'g',
    { class: 'tb-otter-back-legs' },
    px(doc, 23, 17, 2, 2, '#133d6b'),
    px(doc, 25, 17, 1, 2, '#0a2442'),
    px(doc, 24, 18, 2, 1, '#0c2a4d'),
  )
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
  const eyes = el(
    doc,
    'g',
    { class: 'tb-otter-eyes' },
    px(doc, 11, 7, 2, 2, '#091524'),
    px(doc, 18, 7, 2, 2, '#091524'),
  )
  const body = el(
    doc,
    'g',
    { class: 'tb-otter-torso' },
    leftEar,
    rightEar,
    el(doc, 'path', { class: 'tb-otter-body', d: OTTER_BODY_PATH, fill: '#2769ab' }),
    px(doc, 11, 5, 12, 1, '#4f97de'),
    px(doc, 23, 5, 3, 1, '#1f5791'),
    px(doc, 23, 6, 3, 13, '#144170'),
    px(doc, 23, 18, 3, 1, '#0c2c4f'),
    px(doc, 12, 13, 9, 5, '#ddebf7'),
    px(doc, 12, 18, 9, 1, '#a9c4dc'),
    px(doc, 8, 9, 3, 1, '#f4f9fe'),
    px(doc, 8, 10, 3, 4, '#e2eef8'),
    px(doc, 8, 13, 3, 1, '#b7cfe3'),
    px(doc, 11, 10, 1, 4, '#c7dced'),
    px(doc, 8, 10, 2, 1, '#091524'),
    px(doc, 8, 11, 1, 1, '#091524'),
    eyes,
  )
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

type OtterPose = {
  stageY: number
  torsoX: number
  torsoY: number
  tailY: number
  earLY: number
  earRY: number
  pawLY: number
  pawRY: number
  blink: boolean
  cursorOn: boolean
  cursorAltOn: boolean
  glowAlpha: number
  thought: number
  gazeX: number
}

const REST_POSE: OtterPose = {
  stageY: 0, torsoX: 0, torsoY: 0, tailY: 0, earLY: 0, earRY: 0,
  pawLY: 0, pawRY: 0, blink: false, cursorOn: true, cursorAltOn: false, glowAlpha: 1, thought: 0, gazeX: 0,
}

const OTTER_SCALE = 2
const OTTER_HEADROOM = 6 // Keep jumps inside each 68x58 sprite frame.

function drawOtterFrame(ctx: CanvasRenderingContext2D, pose: OtterPose, gemColor: string) {
  ctx.clearRect(0, 0, 34 * OTTER_SCALE, (23 + OTTER_HEADROOM) * OTTER_SCALE)
  const rect = (x: number, y: number, w: number, h: number, fill: string, alpha = 1) => {
    ctx.fillStyle = fill
    if (alpha !== 1) ctx.globalAlpha = alpha
    // Keep motion fractional; rounding offsets makes even a high frame rate look stepped.
    ctx.fillRect(x * OTTER_SCALE, (y + OTTER_HEADROOM + pose.stageY) * OTTER_SCALE, w * OTTER_SCALE, h * OTTER_SCALE)
    if (alpha !== 1) ctx.globalAlpha = 1
  }

  // Mini open coding laptop resting on the rim (y = 12..19)
  rect(1, 12, 1, 1, '#93a0b0')
  rect(2, 13, 1, 1, '#93a0b0')
  rect(3, 14, 1, 1, '#93a0b0')
  rect(4, 15, 1, 1, '#7f8c9c')
  rect(5, 16, 1, 1, '#7f8c9c')
  for (let i = 0; i < 4; i++) rect(3 + i, 12 + i, 1, 1, gemColor, pose.glowAlpha)
  if (pose.cursorOn) rect(3, 13, 1, 1, '#a0ffe6')
  else rect(3, 13, 1, 1, '#a0ffe6', 0.15)
  if (pose.cursorAltOn) rect(5, 15, 1, 1, '#a0ffe6')
  rect(5, 17, 5, 1, '#a0adbe')
  rect(6, 17, 2, 1, '#4ae3ba', pose.glowAlpha)
  rect(5, 18, 5, 1, '#616e80')

  // Tail
  const ty = pose.tailY
  rect(26, 14 + ty, 3, 1, '#3e84c9')
  rect(26, 15 + ty, 3, 2, '#1a528c')
  rect(26, 17 + ty, 3, 1, '#0d2f54')
  rect(29, 15 + ty, 2, 1, '#2b6eb0')
  rect(29, 16 + ty, 2, 1, '#123c69')
  rect(31, 14 + ty, 2, 1, '#448bd1')
  rect(31, 15 + ty, 2, 1, '#184b80')

  // Rear tucked hind foot
  rect(23, 17, 2, 2, '#133d6b')
  rect(25, 17, 1, 2, '#0a2442')
  rect(24, 18, 2, 1, '#0c2a4d')

  // Torso + ears + face
  const bx = pose.torsoX, by = pose.torsoY
  rect(11 + bx, 4 + by + pose.earLY, 2, 1, '#3f86cc')
  rect(13 + bx, 4 + by + pose.earLY, 1, 1, '#164575')
  rect(21 + bx, 4 + by + pose.earRY, 2, 1, '#3f86cc')
  rect(23 + bx, 4 + by + pose.earRY, 1, 1, '#164575')
  rect(11 + bx, 5 + by, 12, 14, '#2769ab')
  rect(11 + bx, 5 + by, 12, 1, '#4f97de')
  rect(23 + bx, 5 + by, 3, 1, '#1f5791')
  rect(23 + bx, 6 + by, 3, 13, '#144170')
  rect(23 + bx, 18 + by, 3, 1, '#0c2c4f')
  rect(12 + bx, 13 + by, 9, 5, '#ddebf7')
  rect(12 + bx, 18 + by, 9, 1, '#a9c4dc')
  rect(8 + bx, 9 + by, 3, 1, '#f4f9fe')
  rect(8 + bx, 10 + by, 3, 4, '#e2eef8')
  rect(8 + bx, 13 + by, 3, 1, '#b7cfe3')
  rect(11 + bx, 10 + by, 1, 4, '#c7dced')
  rect(8 + bx, 10 + by, 2, 1, '#091524')
  rect(8 + bx, 11 + by, 1, 1, '#091524')
  if (pose.blink) {
    rect(11 + bx + pose.gazeX, 8 + by, 2, 1, '#091524')
    rect(18 + bx + pose.gazeX, 8 + by, 2, 1, '#091524')
  } else {
    rect(11 + bx + pose.gazeX, 7 + by, 2, 2, '#091524')
    rect(18 + bx + pose.gazeX, 7 + by, 2, 2, '#091524')
  }

  // Left paw hooked over card bezel
  const ply = pose.pawLY
  rect(10, 22 + ply, 4, 1, 'rgba(0,0,0,0.4)')
  rect(10, 17 + ply, 3, 1, '#22609e')
  rect(13, 17 + ply, 1, 1, '#113963')
  rect(10, 18 + ply, 3, 1, '#66aef2')
  rect(13, 18 + ply, 1, 1, '#1a4f85')
  rect(10, 19 + ply, 3, 1, '#2b70b5')
  rect(13, 19 + ply, 1, 3, '#113963')
  rect(10, 20 + ply, 1, 2, '#dcebf7')
  rect(11, 20 + ply, 1, 2, '#0d2b4d')
  rect(12, 20 + ply, 1, 2, '#dcebf7')

  // Right paw hooked over card bezel
  const pry = pose.pawRY
  rect(17, 22 + pry, 4, 1, 'rgba(0,0,0,0.4)')
  rect(17, 17 + pry, 3, 1, '#22609e')
  rect(20, 17 + pry, 1, 1, '#113963')
  rect(17, 18 + pry, 3, 1, '#66aef2')
  rect(20, 18 + pry, 1, 1, '#1a4f85')
  rect(17, 19 + pry, 3, 1, '#2b70b5')
  rect(20, 19 + pry, 1, 3, '#113963')
  rect(17, 20 + pry, 1, 2, '#dcebf7')
  rect(18, 20 + pry, 1, 2, '#0d2b4d')
  rect(19, 20 + pry, 1, 2, '#dcebf7')
  if (pose.thought > 0) {
    rect(25, 1 - pose.thought, 1, 1, gemColor, pose.thought * 0.65)
    rect(28, -1 - pose.thought, 0.5, 0.5, gemColor, pose.thought * 0.8)
  }
}

function drawLatticeFrame(ctx: CanvasRenderingContext2D, state: 'working' | 'done', phase: number, accent: string) {
  ctx.clearRect(0, 0, 26, 26)
  if (state === 'done') {
    for (let idx = 0; idx < 9; idx++) {
      const gx = idx % 3, gy = Math.floor(idx / 3)
      ctx.fillStyle = '#16a34a'
      ctx.globalAlpha = LATTICE_DONE_3.has(idx) ? 1 : 0.14
      ctx.fillRect(gx * 9, gy * 9, 7, 7)
    }
    ctx.globalAlpha = 1
    return
  }
  ctx.fillStyle = accent
  // A gentle activity rhythm, not a measure of progress or model reasoning.
  for (let i = 0; i < 5; i++) {
    const pulse = 0.5 + 0.5 * Math.sin(phase * 0.45 - i * 0.8)
    const height = 4 + (18 - Math.abs(i - 2) * 4) * pulse
    ctx.globalAlpha = 0.5 + 0.5 * pulse
    ctx.fillRect(i * 5.5, (26 - height) / 2, 4, height)
  }
  ctx.globalAlpha = 1
}

function poseForMood(mood: OtterMood, elapsedMs: number, hovered: boolean): OtterPose {
  const t = Math.max(0, elapsedMs) / 1000
  if (mood === 'typing') {
    const s = Math.sin(t * 22)
    return {
      ...REST_POSE,
      torsoX: -0.25 * (1 + s),
      torsoY: Math.sin(t * 16) * 0.5,
      tailY: Math.sin(t * 14) * 1.1,
      pawLY: -Math.max(0, s) * 1.8,
      pawRY: -Math.max(0, -s) * 1.8,
      cursorOn: (elapsedMs % 420) < 210,
      cursorAltOn: (elapsedMs % 420) >= 210,
    }
  }
  if (mood === 'working') {
    const s = Math.sin(t * 14)
    const cycle = elapsedMs % 14000
    const thought = cycle >= 3400 && cycle < 5800 ? Math.sin((cycle - 3400) / 2400 * Math.PI) ** 2 : 0
    const glance = cycle >= 9600 && cycle < 11800 ? Math.sin((cycle - 9600) / 2200 * Math.PI) ** 2 : 0
    const greeting = elapsedMs < 1100 ? Math.sin(t / 1.1 * Math.PI) ** 2 : 0
    const hello = hovered ? 1 : Math.max(greeting, glance)
    const typing = (1 - thought) * (1 - hello)
    return {
      ...REST_POSE,
      torsoX: -0.25 * (1 + s) * typing + hello * 0.5,
      torsoY: Math.sin(t * 6) * 0.3 - thought * 0.6 - hello * 0.5,
      tailY: Math.sin(t * 5) * (0.7 + hello * 0.5),
      earLY: -thought * 0.7,
      earRY: -hello * 0.6,
      blink: (cycle > 2100 && cycle < 2240) || (cycle > 10800 && cycle < 10980),
      pawLY: -Math.max(0, s) * 1.6 * typing,
      pawRY: -Math.max(0, -s) * 1.6 * typing - thought * 5 - hello * (5 + Math.sin(t * 9) * 0.7),
      gazeX: hello * 0.8,
      cursorOn: (elapsedMs % 560) < 280,
      cursorAltOn: (elapsedMs % 560) >= 280,
      glowAlpha: 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 5.2)),
      thought,
    }
  }
  if (mood === 'hop') {
    const u = Math.min(1, t / 0.68)
    const stageY = u < 0.14
      ? Math.sin((u / 0.14) * Math.PI) * 0.8
      : u < 0.78
        ? -Math.sin(((u - 0.14) / 0.64) * Math.PI) * 5.6
        : -Math.sin(((u - 0.78) / 0.22) * Math.PI) * 1.4
    return { ...REST_POSE, stageY, tailY: Math.sin(t * 28) * 1.4, earLY: stageY < -2 ? -0.5 : 0, earRY: stageY < -2 ? -0.5 : 0 }
  }
  if (mood === 'celebrate') {
    const u = Math.min(1, t / 0.9)
    const stageY = u < 0.48
      ? -Math.sin((u / 0.48) * Math.PI) * 5.4
      : -Math.sin(((u - 0.48) / 0.52) * Math.PI) * 4.0
    return { ...REST_POSE, stageY, tailY: Math.sin(t * 32) * 1.6, earLY: -0.5, earRY: -0.5 }
  }
  if (mood === 'peek') {
    const u = Math.min(1, t / 0.56)
    return { ...REST_POSE, stageY: -Math.sin(u * Math.PI) * 2.8, earLY: -1, earRY: -1 }
  }
  if (mood === 'curious') {
    const u = Math.min(1, t / 0.96)
    return { ...REST_POSE, stageY: -Math.sin(u * Math.PI) * 1.4, earLY: -Math.sin(u * Math.PI) * 1.1, earRY: -Math.sin(u * Math.PI) * 1.1 }
  }
  if (hovered) {
    return {
      ...REST_POSE,
      torsoY: Math.sin(t * 9) * 0.8,
      tailY: Math.sin(t * 14) * 1.2,
      cursorOn: (elapsedMs % 700) < 350,
    }
  }
  const blinkCycle = elapsedMs % 4800
  const earCycle = elapsedMs % 6600
  return {
    ...REST_POSE,
    torsoY: Math.sin(t * 1.55) * 0.48,
    tailY: Math.sin(t * 2.05) * 0.65,
    blink: blinkCycle > 4520 && blinkCycle < 4670,
    earRY: earCycle > 6260 && earCycle < 6440 ? -1 : 0,
    cursorOn: (elapsedMs % 1100) < 550,
  }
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
  let clockObserver: MutationObserver | undefined
  let clockElement: Element | undefined
  let animFrame: number | undefined
  let animTimer: number | undefined
  let layoutFrame: number | undefined
  let resizeObserver: ResizeObserver | undefined
  let observedNodes = new Set<Element>()
  let doneTimer: number | undefined
  let probeTimer: number | undefined
  let scrollTimer: number | undefined
  let sparkIndex = 0
  let disposed = false

  // Active-task tracking persists across anchor migrations (e.g. composer <-> queue-dock) within the same session
  let working = false
  let activeSessionKey: string | undefined
  let startedAt: number | undefined
  let hostElapsedMs: number | undefined
  let finishedElapsedMs: number | undefined
  let syncBubbleView: ((refreshStyle?: boolean) => void) | undefined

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

  function clearIntervalRef(ref: number | undefined) {
    if (ref !== undefined) win?.clearInterval?.(ref)
    return undefined
  }

  function clearAnimTimer() {
    animTimer = clearIntervalRef(animTimer)
    if (animFrame !== undefined) win?.cancelAnimationFrame(animFrame)
    animFrame = undefined
  }

  function disconnectClock() {
    clockObserver?.disconnect()
    clockObserver = undefined
    clockElement = undefined
  }

  function clearLayoutCheck() {
    if (layoutFrame !== undefined) win?.cancelAnimationFrame(layoutFrame)
    layoutFrame = undefined
  }

  function disconnectResize() {
    clearLayoutCheck()
    resizeObserver?.disconnect()
    resizeObserver = undefined
    observedNodes.clear()
  }

  function clearTimers() {
    moodTimer = clearTimeoutRef(moodTimer)
    sparkTimer = clearTimeoutRef(sparkTimer)
    idleTimer = clearTimeoutRef(idleTimer)
    doneTimer = clearTimeoutRef(doneTimer)
    probeTimer = clearTimeoutRef(probeTimer)
    scrollTimer = clearTimeoutRef(scrollTimer)
    clockTimer = clearIntervalRef(clockTimer)
    disconnectClock()
    clearLayoutCheck()
    clearAnimTimer()
  }

  function unmount() {
    clearTimers()
    disconnectResize()
    syncBubbleView = undefined
    petLife?.abort()
    petLife = undefined
    try { host?.removeAttribute?.('data-tb-otter-host') } catch { /* detached */ }
    mounted?.dispose()
    mounted = undefined
    host = null
    eventTarget = null
  }

  function sync(enabled: boolean, refreshStyle = true) {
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
      syncBubbleView?.(refreshStyle)
      return
    }
    unmount()
    const next = mountTarget(target)
    if (!next) return
    host = target
    eventTarget = listenerTarget
    mounted = next
    target.setAttribute?.('data-tb-otter-host', '')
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

    // Keep the drawable surface small; wide animated strips regressed scrolling in 1.1.7.
    const otterCanvas = doc.createElement('canvas')
    const otterCtx = typeof otterCanvas.getContext === 'function' ? otterCanvas.getContext('2d') : null
    if (otterCtx) {
      otterCanvas.className = 'tb-otter-canvas'
      otterCanvas.width = 34 * OTTER_SCALE
      otterCanvas.height = (23 + OTTER_HEADROOM) * OTTER_SCALE
      otterCanvas.setAttribute('aria-hidden', 'true')
      stage.append(otterCanvas)
    } else {
      stage.append(buildOtterSvg(doc))
    }

    // Compact bubbling timer beside the otter: LatticeLoader 3x3 pixel matrix + tabular clock
    const bubble = doc.createElement('div')
    bubble.className = 'tb-otter-bubble'
    bubble.hidden = true
    const pill = doc.createElement('div')
    pill.className = 'tb-otter-pill'
    const lattice = doc.createElement('span')
    lattice.className = 'tb-otter-lattice'
    const latticeCanvas = doc.createElement('canvas')
    const latticeCtx = typeof latticeCanvas.getContext === 'function' ? latticeCanvas.getContext('2d') : null
    if (latticeCtx) {
      latticeCanvas.className = 'tb-otter-lattice-canvas'
      latticeCanvas.width = 26
      latticeCanvas.height = 26
      latticeCanvas.setAttribute('aria-hidden', 'true')
      lattice.append(latticeCanvas)
    } else {
      const latticeRun = doc.createElement('span')
      latticeRun.className = 'tb-otter-lattice-run'
      const latticeMark = doc.createElement('span')
      latticeMark.className = 'tb-otter-lattice-mark'
      LATTICE_ORBIT_3.forEach((unit, idx) => {
        const runCell = doc.createElement('span')
        runCell.className = unit === null ? 'tb-otter-cell tb-otter-cell-hole' : 'tb-otter-cell tb-otter-cell-lit'
        latticeRun.append(runCell)
        const markCell = doc.createElement('span')
        markCell.className = LATTICE_DONE_3.has(idx) ? 'tb-otter-cell tb-otter-cell-done' : 'tb-otter-cell'
        latticeMark.append(markCell)
      })
      lattice.append(latticeRun, latticeMark)
    }

    const clock = doc.createElement('span')
    clock.className = 'tb-otter-time'
    clock.textContent = '0s'
    const status = doc.createElement('span')
    status.className = 'tb-otter-status'
    const copy = doc.createElement('span')
    copy.className = 'tb-otter-copy'
    // Animate one tiny HTML wrapper around the unified trail + plane SVG like a tethered kite.
    const flight = doc.createElement('span')
    flight.className = 'tb-otter-flight'
    flight.append(el(doc, 'svg', { viewBox: '0 0 46 12', 'aria-hidden': 'true', focusable: 'false' },
      el(doc, 'path', { d: 'M1 8C11 8 12 3 28 5', 'stroke-dasharray': '2 3' }),
      el(doc, 'path', { d: 'M32 4L44 1L40 10L37 6L32 4Z M37 6L44 1' }),
    ))
    copy.append(flight, status)
    pill.append(lattice, copy, clock)
    const chinese = (doc.documentElement?.lang || win?.navigator?.language || 'zh').toLowerCase().startsWith('zh')

    const trailMd = doc.createElement('span')
    trailMd.className = 'tb-otter-trail tb-otter-trail-md'
    const trailSm = doc.createElement('span')
    trailSm.className = 'tb-otter-trail tb-otter-trail-sm'
    bubble.append(pill, trailMd, trailSm)

    // Keep children[0]=shadow, children[1]=stage, children[2]=spark, children[3]=bubble
    container.append(shadow, stage, spark, bubble)

    const baseMood = (): OtterMood => (working ? 'working' : 'idle')
    const motion = win?.matchMedia?.('(prefers-reduced-motion: reduce)')
    let reducedMotion = motion?.matches ?? false
    const isReduced = () => reducedMotion
    let hovered = false
    let moodStartedAt = Date.now()
    let cachedAccent = '#19a785'
    let composing = false, inputUntil = 0

    const refreshAccent = () => {
      if (!win?.getComputedStyle) return
      try {
        const val = win.getComputedStyle(pill).getPropertyValue('--ll-color').trim()
        if (val) cachedAccent = val
      } catch { /* ignore */ }
    }

    const paintFrame = () => {
      const now = Date.now()
      const reduced = isReduced()
      if (otterCtx) {
        const mood = (container.dataset.tbPetMood as OtterMood) || 'idle'
        const pose = reduced ? REST_POSE : poseForMood(mood, now - moodStartedAt, hovered)
        drawOtterFrame(otterCtx, pose, cachedAccent)
      }
      if (latticeCtx && !bubble.hidden) {
        const state = bubble.dataset.tbBubbleState === 'done' ? 'done' : 'working'
        const phase = reduced || state === 'done' ? 0 : (now - moodStartedAt) / LATTICE_STEP_MS
        drawLatticeFrame(latticeCtx, state, phase, cachedAccent)
      }
    }

    const syncAnimLoop = () => {
      paintFrame()
      if ((!otterCtx && !latticeCtx) || !win?.requestAnimationFrame || life.signal.aborted || isDocumentHidden(doc) || isReduced()) {
        clearAnimTimer()
        return
      }
      if (animTimer !== undefined) return
      let lastPaint = -1
      const tick = () => {
        if (life.signal.aborted || isDocumentHidden(doc) || isReduced()) { clearAnimTimer(); return }
        const now = Date.now(), fps = composing || now < inputUntil ? 30 : 60
        const frame = Math.floor(now * fps / 1000)
        if (frame === lastPaint || animFrame !== undefined) return
        lastPaint = frame
        animFrame = win.requestAnimationFrame(() => {
          animFrame = undefined
          if (!life.signal.aborted && !isDocumentHidden(doc) && !isReduced()) paintFrame()
        })
      }
      // A short timer avoids waking the full page at 144 Hz just to skip most paints.
      animTimer = win.setInterval(tick, 1000 / 60)
      tick()
    }

    const scheduleIdleQuirk = () => {
      idleTimer = clearTimeoutRef(idleTimer)
      if (!detectActivity || life.signal.aborted || !win || isDocumentHidden(doc) || working || isReduced()) return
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
      const changed = container.dataset.tbPetMood !== mood
      if (changed) {
        container.dataset.tbPetMood = mood
        moodStartedAt = Date.now()
        // Let the existing frame loop paint typing; do not draw inside the editor's input event.
        if (mood !== 'typing') syncAnimLoop()
      }
      if (durationMs > 0 && win) {
        moodTimer = win.setTimeout(() => {
          moodTimer = undefined
          if (life.signal.aborted) return
          if (mood === 'typing' && typingExtended) {
            typingExtended = false
            setMood('typing', durationMs)
            return
          }
          const nextMood = baseMood()
          if (container.dataset.tbPetMood !== nextMood) {
            container.dataset.tbPetMood = nextMood
            moodStartedAt = Date.now()
            syncAnimLoop()
          }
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
      const nextStatus = working ? (chinese ? '正在执行' : 'Working') : (chinese ? '已结束' : 'Finished')
      if (status.textContent !== nextStatus) status.textContent = nextStatus
      if (working && startedAt !== undefined) {
        const nextText = formatElapsedClock(hostElapsedMs ?? Date.now() - startedAt)
        if (clock.textContent !== nextText) clock.textContent = nextText
      } else if (finishedElapsedMs !== undefined) {
        const nextText = formatElapsedClock(finishedElapsedMs)
        if (clock.textContent !== nextText) clock.textContent = nextText
      }
    }

    const adoptHostElapsed = (elapsed: number | undefined) => {
      hostElapsedMs = elapsed
      if (elapsed !== undefined) startedAt = Date.now() - elapsed
    }
    const watchHostClock = (element: Element | undefined) => {
      if (clockElement === element) return
      disconnectClock()
      if (!element || !win) return
      clockElement = element
      clockObserver = new win.MutationObserver(() => {
        if (clockElement !== element || !working || life.signal.aborted || isDocumentHidden(doc)) return
        adoptHostElapsed(parseHostElapsedMs(element.textContent))
        renderClock()
      })
      clockObserver.observe(element, { childList: true, characterData: true, subtree: true })
    }

    const syncClockInterval = () => {
      clockTimer = clearIntervalRef(clockTimer)
      if (!working || scrollTimer !== undefined || isDocumentHidden(doc) || !win?.setInterval || life.signal.aborted) return
      clockTimer = win.setInterval(() => {
        if (life.signal.aborted || isDocumentHidden(doc) || !working) { clockTimer = clearIntervalRef(clockTimer); return }
        if (detectActivity) {
          const next = detectActivity()
          if (!next.active || (next.sessionKey !== undefined && next.sessionKey !== activeSessionKey)) {
            syncActivity()
            return
          }
          adoptHostElapsed(next.elapsedMs)
          watchHostClock(next.elapsedElement)
        }
        renderClock()
      }, 1000)
    }

    const clearBubblePlacement = () => {
      if ('tbBubblePlacement' in bubble.dataset) delete bubble.dataset.tbBubblePlacement
      bubble.style?.removeProperty?.('--tb-bubble-lift')
    }

    const syncObservedNodes = (nodes: Iterable<Element>) => {
      if (!resizeObserver) return
      const nextSet = new Set<Element>()
      for (const el of nodes) nextSet.add(el)
      for (const el of observedNodes) {
        if (!nextSet.has(el)) resizeObserver.unobserve(el)
      }
      for (const el of nextSet) {
        if (!observedNodes.has(el)) resizeObserver.observe(el)
      }
      observedNodes = nextSet
    }

    const updateBubblePlacement = () => {
      if (life.signal.aborted || bubble.hidden || isDocumentHidden(doc) || !host) return
      if (typeof container.getBoundingClientRect !== 'function') return
      const petRect = container.getBoundingClientRect()
      const pillRect = typeof pill.getBoundingClientRect === 'function' ? pill.getBoundingClientRect() : null
      const pillW = pill.offsetWidth || pillRect?.width || 0
      const pillH = pill.offsetHeight || pillRect?.height || 0
      if (!petRect || petRect.width <= 0 || pillW <= 0 || pillH <= 0) return

      const scope = (typeof host.closest === 'function' ? host.closest<HTMLElement>(BUBBLE_SCOPE_SEL) : null) ?? host.parentElement
      const watchTargets: Element[] = [host, pill]
      if (scope && scope !== host) watchTargets.push(scope)

      // Measure relative to the virtual default (left-of-otter) box so lifting above never oscillates.
      const isAbove = bubble.dataset.tbBubblePlacement === 'above'
      const gap = isAbove ? BUBBLE_EXIT_GAP : BUBBLE_ENTER_GAP
      const sideRight = petRect.left - BUBBLE_SIDE_OFFSET
      const sideLeft = sideRight - pillW
      const sideBottom = petRect.bottom - BUBBLE_SIDE_BOTTOM
      const sideTop = sideBottom - pillH

      let collide = false
      let highestObstacleTop = Number.POSITIVE_INFINITY
      const scopeRect = scope && typeof scope.getBoundingClientRect === 'function' ? scope.getBoundingClientRect() : null
      if (scopeRect && scopeRect.width > 0 && sideLeft < scopeRect.left + (isAbove ? 18 : 6)) {
        collide = true
      }
      if (scope && typeof scope.querySelectorAll === 'function') {
        for (const el of scope.querySelectorAll<HTMLElement>(BUBBLE_OBSTACLE_SEL)) {
          if (el === host || el === container || host.contains?.(el) || el.contains?.(host) || container.contains?.(el)) continue
          if (typeof el.closest === 'function' && el.closest('[hidden]')) continue
          if (typeof el.getBoundingClientRect !== 'function') continue
          const r = el.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          if (r.bottom <= sideTop - 4 || r.top >= sideBottom + 4) continue
          watchTargets.push(el)
          if (r.right + gap > sideLeft && r.left - gap < sideRight) {
            collide = true
            if (r.top < highestObstacleTop) highestObstacleTop = r.top
          }
        }
      }
      syncObservedNodes(watchTargets)

      if (collide) {
        if (!isAbove) bubble.dataset.tbBubblePlacement = 'above'
        const defaultAboveBottom = petRect.top - BUBBLE_ABOVE_GAP
        const lift = Number.isFinite(highestObstacleTop)
          ? Math.max(0, Math.ceil(defaultAboveBottom - (highestObstacleTop - BUBBLE_CLEARANCE_Y)))
          : 0
        if (lift > 0) bubble.style?.setProperty?.('--tb-bubble-lift', `${lift}px`)
        else bubble.style?.removeProperty?.('--tb-bubble-lift')
      } else if (isAbove) {
        clearBubblePlacement()
      }
    }

    const scheduleBubblePlacement = () => {
      if (life.signal.aborted || bubble.hidden || isDocumentHidden(doc)) return
      if (!win?.requestAnimationFrame) { updateBubblePlacement(); return }
      if (layoutFrame !== undefined) return
      layoutFrame = win.requestAnimationFrame(() => {
        layoutFrame = undefined
        updateBubblePlacement()
      })
    }

    const ensureResizeObserver = () => {
      if (resizeObserver || life.signal.aborted || !host) return
      const RO = (win as (Window & { ResizeObserver?: typeof ResizeObserver }) | null)?.ResizeObserver
      if (typeof RO !== 'function') return
      resizeObserver = new RO(() => {
        if (!bubble.hidden) scheduleBubblePlacement()
      })
      const scope = (typeof host.closest === 'function' ? host.closest<HTMLElement>(BUBBLE_SCOPE_SEL) : null) ?? host.parentElement
      const initial: Element[] = [host, pill]
      if (scope && scope !== host) initial.push(scope)
      syncObservedNodes(initial)
    }

    const showBubble = (state: 'working' | 'done') => {
      const stateChanged = bubble.dataset.tbBubbleState !== state || bubble.hidden
      if (bubble.dataset.tbBubbleState !== state) bubble.dataset.tbBubbleState = state
      renderClock()
      if (bubble.hidden) bubble.hidden = false
      ensureResizeObserver()
      updateBubblePlacement()
      if (stateChanged) {
        refreshAccent()
        syncAnimLoop()
      }
    }

    const hideBubble = () => {
      const wasVisible = !bubble.hidden
      if (wasVisible) bubble.hidden = true
      if ('tbBubbleState' in bubble.dataset) delete bubble.dataset.tbBubbleState
      clearLayoutCheck()
      clearBubblePlacement()
      if (wasVisible) syncAnimLoop()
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
        }
        adoptHostElapsed(info.elapsedMs)
        idleTimer = clearTimeoutRef(idleTimer)
        if (!isDocumentHidden(doc)) {
          if (container.dataset.tbPetMood !== 'hop' && container.dataset.tbPetMood !== 'typing') {
            moodTimer = clearTimeoutRef(moodTimer)
            if (container.dataset.tbPetMood !== 'working') {
              container.dataset.tbPetMood = 'working'
              moodStartedAt = now
            }
          }
          showBubble('working')
          watchHostClock(info.elapsedElement)
          syncClockInterval()
          syncAnimLoop()
        } else {
          clockTimer = clearIntervalRef(clockTimer)
          disconnectClock()
          clearAnimTimer()
        }
      } else {
        const wasWorking = working
        const elapsed = startedAt !== undefined ? Math.max(0, now - startedAt) : 0
        working = false
        hostElapsedMs = undefined
        startedAt = undefined
        activeSessionKey = info.sessionKey
        clockTimer = clearIntervalRef(clockTimer)
        disconnectClock()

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
            moodStartedAt = now
            syncAnimLoop()
          }
          scheduleIdleQuirk()
        }
      }
    }

    syncBubbleView = (refreshStyle = true) => {
      if (refreshStyle) refreshAccent()
      syncActivity()
      if (!bubble.hidden) updateBubblePlacement()
      if (!detectActivity) paintFrame()
    }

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
    const onHover = (nextHover: boolean) => {
      if (hovered === nextHover) return
      hovered = nextHover
      moodStartedAt = Date.now()
      syncAnimLoop()
    }
    const onInput = () => {
      if (life.signal.aborted || isDocumentHidden(doc)) return
      inputUntil = Date.now() + 160
      if (container.dataset.tbPetMood === 'hop') return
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
      // Mute DOM clock writes and activity probes while scrolling; keep canvas playback continuous.
      if (event.type === 'scroll' && scrollTimer === undefined) return
      if (scrollTimer === undefined) container.setAttribute('data-tb-pet-scrolling', '')
      clockTimer = clearIntervalRef(clockTimer)
      disconnectClock()
      scrollTimer = clearTimeoutRef(scrollTimer)
      scrollTimer = win.setTimeout(() => {
        scrollTimer = undefined
        container.removeAttribute('data-tb-pet-scrolling')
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
      container.removeAttribute('data-tb-pet-scrolling')
      container.toggleAttribute('data-tb-pet-hidden', hidden)
      watchScrolling(hidden)
      if (hidden) {
        clearTimers()
        composing = false
        inputUntil = 0
        container.dataset.tbPetMood = 'idle'
        spark.hidden = true
        spark.classList.remove('tb-otter-spark-pop')
      } else {
        refreshAccent()
        moodStartedAt = Date.now()
        if (detectActivity) syncActivity()
        else if (working) {
          container.dataset.tbPetMood = 'working'
          showBubble('working')
          syncClockInterval()
        }
        if (!bubble.hidden) updateBubblePlacement()
        syncAnimLoop()
      }
    }

    const opts = { signal: life.signal, passive: true } as const
    container.addEventListener('click', onPetClick, { signal: life.signal })
    container.addEventListener('pointerdown', e => e.stopPropagation(), { signal: life.signal })
    container.addEventListener('pointerenter', () => onHover(true), opts)
    container.addEventListener('pointerleave', () => onHover(false), opts)
    // Lexical stops input propagation at the editor root, before ancestor bubble listeners.
    const inputOpts = { ...opts, capture: true }
    listenerTarget.addEventListener('input', onInput, inputOpts)
    listenerTarget.addEventListener('compositionstart', () => { composing = true }, inputOpts)
    listenerTarget.addEventListener('compositionend', () => { composing = false; inputUntil = Date.now() + 160 }, inputOpts)
    listenerTarget.addEventListener('keydown', onKeydown, opts)
    listenerTarget.addEventListener('focusin', onFocusIn, opts)
    if (detectActivity) listenerTarget.addEventListener('click', onComposerClick, opts)
    watchScrolling(isDocumentHidden(doc))
    watchVisibility(doc, onVis, life.signal)
    motion?.addEventListener?.('change', () => { reducedMotion = motion.matches; syncAnimLoop() }, { signal: life.signal })
    refreshAccent()
    syncActivity()
    syncAnimLoop()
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
