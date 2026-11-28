const SVG_NS = 'http://www.w3.org/2000/svg'

export type IconName = 'profiles' | 'background' | 'colors' | 'interface' | 'font' | 'sparkles'

type Shape =
  | { tag: 'path'; d: string }
  | { tag: 'rect'; x: number; y: number; width: number; height: number; rx?: number }
  | { tag: 'circle'; cx: number; cy: number; r: number }

const ICON_SHAPES: Record<IconName, readonly Shape[]> = {
  profiles: [
    { tag: 'path', d: 'M8 2.25 13.75 5.5 8 8.75 2.25 5.5Z' },
    { tag: 'path', d: 'M2.25 8.5 8 11.75 13.75 8.5' },
    { tag: 'path', d: 'M2.25 11.25 8 14.5 13.75 11.25' },
  ],
  background: [
    { tag: 'rect', x: 2, y: 2.5, width: 12, height: 11, rx: 1.75 },
    { tag: 'circle', cx: 5.5, cy: 6, r: 1.1 },
    { tag: 'path', d: 'M2.5 11.5 6.2 8 9 10.6 11 8.8 13.5 11.5' },
  ],
  colors: [
    { tag: 'path', d: 'M8 2.25C8 2.25 3.5 7.05 3.5 10a4.5 4.5 0 1 0 9 0C12.5 7.05 8 2.25 8 2.25Z' },
    { tag: 'path', d: 'M6 10.2a2 2 0 0 0 2 2' },
  ],
  interface: [
    { tag: 'rect', x: 2, y: 2.5, width: 12, height: 11, rx: 1.75 },
    { tag: 'path', d: 'M6 2.5V13.5' },
    { tag: 'path', d: 'M6 7.75H14' },
  ],
  font: [
    { tag: 'path', d: 'M3 4.25V3h10v1.25' },
    { tag: 'path', d: 'M8 3v10' },
    { tag: 'path', d: 'M5.75 13h4.5' },
  ],
  sparkles: [
    { tag: 'path', d: 'M8 2.5 9.35 6.65 13.5 8 9.35 9.35 8 13.5 6.65 9.35 2.5 8 6.65 6.65Z' },
    { tag: 'path', d: 'M12.75 2.25v2.5M11.5 3.5H14' },
  ],
}

export function createIcon(doc: Document, name: IconName, size = 16): SVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.5')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  for (const shape of ICON_SHAPES[name]) {
    const el = doc.createElementNS(SVG_NS, shape.tag)
    if (shape.tag === 'path') {
      el.setAttribute('d', shape.d)
    } else if (shape.tag === 'rect') {
      el.setAttribute('x', String(shape.x))
      el.setAttribute('y', String(shape.y))
      el.setAttribute('width', String(shape.width))
      el.setAttribute('height', String(shape.height))
      if (shape.rx !== undefined) el.setAttribute('rx', String(shape.rx))
    } else {
      el.setAttribute('cx', String(shape.cx))
      el.setAttribute('cy', String(shape.cy))
      el.setAttribute('r', String(shape.r))
    }
    svg.append(el)
  }
  return svg
}
