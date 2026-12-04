import { BUNDLED_FONT_PATH, isBundledFontPreset } from './config.ts'
import type { BundledFontPreset, ThemeFont } from './config.ts'
import { sniffFont } from './media-db.ts'
import type { MediaRecord } from './media-db.ts'

export type FontState = 'idle' | 'loading' | 'ready' | 'missing' | 'error'
export type AssetFontLoader = (path: string) => Promise<ArrayBuffer | string | undefined>

function decodeBase64(encoded: string): ArrayBuffer {
  const binary = atob(encoded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out.buffer
}

async function resolveAssetBuffer(source: ArrayBuffer | string, signal: AbortSignal): Promise<ArrayBuffer> {
  if (source instanceof ArrayBuffer) return source
  if (source.startsWith('data:')) {
    const comma = source.indexOf(',')
    if (comma < 0 || !source.slice(0, comma).includes(';base64')) throw new Error('Invalid font data URL')
    return decodeBase64(source.slice(comma + 1))
  }
  const res = await fetch(source, { signal })
  if (!res.ok) throw new Error(`Font asset HTTP ${res.status}`)
  return await res.arrayBuffer()
}

function isWoff2(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false
  const h = new Uint8Array(buffer, 0, 4)
  return h[0] === 0x77 && h[1] === 0x4f && h[2] === 0x46 && h[3] === 0x32
}

async function loadFontFace(doc: Document, family: string, file: Blob, signal: AbortSignal) {
  const Face = doc.defaultView!.FontFace
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer()
    signal.throwIfAborted()
    return await new Face(family, buffer).load()
  }
  const url = URL.createObjectURL(file)
  const abort = () => URL.revokeObjectURL(url)
  signal.addEventListener('abort', abort, { once: true })
  try {
    return await new Face(family, `url("${url}")`).load()
  } finally {
    signal.removeEventListener('abort', abort)
    if (!signal.aborted) URL.revokeObjectURL(url)
  }
}

export async function validateFont(file: Blob, doc: Document, signal: AbortSignal) {
  const mime = await sniffFont(file, signal)
  try {
    await loadFontFace(doc, 'ThemeBackgroundValidation', file, signal)
    signal.throwIfAborted()
    return mime
  } catch (error) {
    signal.throwIfAborted()
    throw new DOMException(String(error), 'EncodingError')
  }
}

export function createFontLoader(doc: Document, signal: AbortSignal, get: (id: string) => Promise<MediaRecord | undefined>,
  change: (state: FontState) => void, family = 'ThemeBackgroundLocal', loadAsset?: AssetFontLoader) {
  let active = !signal.aborted, generation = 0, config: ThemeFont | undefined, activeKey = ''
  let face: FontFace | undefined, url: string | undefined
  let state: FontState = 'idle'
  const assetBuffers = new Map<string, Promise<ArrayBuffer | undefined>>()
  function report(next: FontState) {
    if (state === next) return
    state = next
    change(next)
  }
  function release() {
    generation++
    if (face) { doc.fonts.delete(face); face = undefined }
    if (url) { URL.revokeObjectURL(url); url = undefined }
  }
  async function loadLocal(id: string, mime: ThemeFont['mime'], ticket: number) {
    try {
      const media = await get(id)
      if (!active || ticket !== generation) return
      if (!media || media.kind !== 'font' || media.mime !== mime) { report('missing'); return }
      if (await sniffFont(media.blob, signal) !== mime) throw new Error('Font signature changed')
      if (!active || ticket !== generation) return
      const Face = doc.defaultView!.FontFace
      let next: FontFace
      if (typeof media.blob.arrayBuffer === 'function') {
        const buffer = await media.blob.arrayBuffer()
        if (!active || ticket !== generation) return
        next = await new Face(family, buffer).load()
      } else {
        url = URL.createObjectURL(media.blob)
        next = await new Face(family, `url("${url}")`).load()
      }
      if (!active || ticket !== generation) return
      doc.fonts.add(next)
      face = next
      report('ready')
    } catch {
      if (!active || ticket !== generation) return
      release()
      report('error')
    }
  }
  function getAssetBuffer(path: string): Promise<ArrayBuffer | undefined> {
    let cached = assetBuffers.get(path)
    if (!cached && loadAsset) {
      cached = loadAsset(path).then(raw => raw ? resolveAssetBuffer(raw, signal) : undefined).catch(() => {
        assetBuffers.delete(path)
        return undefined
      })
      assetBuffers.set(path, cached)
    }
    return cached ?? Promise.resolve(undefined)
  }
  async function loadBundled(preset: BundledFontPreset, ticket: number) {
    try {
      const buffer = await getAssetBuffer(BUNDLED_FONT_PATH(preset))
      if (!active || ticket !== generation) return
      if (!buffer || !isWoff2(buffer)) throw new Error('Invalid bundled WOFF2 font')
      const Face = doc.defaultView!.FontFace
      const next = await new Face(family, buffer).load()
      if (!active || ticket !== generation) return
      doc.fonts.add(next)
      face = next
      report('ready')
    } catch {
      if (!active || ticket !== generation) return
      release()
      report('error')
    }
  }
  function keyFor(next: ThemeFont | undefined): string {
    if (next?.enabled && next.mediaId) return `local:${next.mediaId}:${next.mime ?? ''}`
    if (!next?.enabled && isBundledFontPreset(next?.preset) && loadAsset) return `bundled:${next.preset}`
    return ''
  }
  function update(next: ThemeFont | undefined, retry = false) {
    if (!active) return
    const nextKey = keyFor(next)
    if (!retry && nextKey === activeKey) return
    config = next
    activeKey = nextKey
    release()
    if (!nextKey) { report('idle'); return }
    report('loading')
    if (next?.enabled && next.mediaId) {
      void loadLocal(next.mediaId, next.mime, generation)
    } else if (isBundledFontPreset(next?.preset)) {
      void loadBundled(next.preset, generation)
    }
  }
  function dispose() {
    if (!active) return
    active = false
    activeKey = ''
    assetBuffers.clear()
    signal.removeEventListener('abort', dispose)
    release()
  }
  if (active) signal.addEventListener('abort', dispose, { once: true })
  return { update, retry: () => update(config, true), dispose, get state() { return state } }
}
