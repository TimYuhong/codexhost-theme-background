import { dictionary } from '../src/page/i18n.ts'
import type { Ui } from '../src/page/ui.ts'

function toCamel(attr: string) {
  return attr.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase())
}

function matchSingleSelector(node: Element, sel: string): boolean {
  const s = sel.trim()
  if (!s) return false
  if (s.startsWith('.')) return node.className.split(/\s+/).includes(s.slice(1))
  const attrMatch = /^\[([a-z0-9-]+)(?:([$^]?=)"([^"]*)")?\]$/i.exec(s)
  if (attrMatch) {
    const [, name, op, val] = attrMatch
    const actual = name.startsWith('data-') ? node.dataset[toCamel(name.slice(5))] : node.attributes.get(name)
    if (actual === undefined) return false
    if (!op) return true
    if (op === '=') return actual === val
    if (op === '$=') return actual.endsWith(val)
    if (op === '^=') return actual.startsWith(val)
  }
  return node.tagName.toLowerCase() === s.toLowerCase()
}

export class Element extends EventTarget {
  tagName = 'DIV'
  namespaceURI = 'http://www.w3.org/1999/xhtml'
  id = ''
  tabIndex = 0
  type = ''
  placeholder = ''
  checked = false
  inert = false
  htmlFor = ''
  dataset: Record<string, string> = {}
  style: Record<string, unknown> = { setProperty(k: string, v: string) { this[k] = v } }
  children: Element[] = []
  readonly attributes = new Map<string, string>()
  parentElement?: Element
  ownerDocument?: unknown
  hidden = false
  disabled = false
  open = false
  value = ''
  valueAsNumber = 0
  textContent = ''
  files?: File[]
  isConnected = true
  className = ''
  naturalWidth = 1
  naturalHeight = 1
  videoWidth = 640
  videoHeight = 360
  width = 0
  height = 0
  src = ''
  classList = {
    add: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean))
      for (const n of names) set.add(n)
      this.className = [...set].join(' ')
    },
    remove: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean))
      for (const n of names) set.delete(n)
      this.className = [...set].join(' ')
    },
    toggle: (name: string, force?: boolean) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean))
      const has = set.has(name)
      if (force === true || (force === undefined && !has)) set.add(name)
      else set.delete(name)
      this.className = [...set].join(' ')
    },
    contains: (name: string) => this.className.split(/\s+/).includes(name),
  }
  constructor(tag = 'div', ns = 'http://www.w3.org/1999/xhtml') {
    super()
    this.tagName = ns === 'http://www.w3.org/1999/xhtml' ? tag.toUpperCase() : tag
    this.namespaceURI = ns
  }
  append(...nodes: (Element | string)[]) {
    for (const node of nodes) {
      if (typeof node === 'string') { this.textContent += node; continue }
      node.remove()
      this.children.push(node)
      node.parentElement = this
    }
  }
  prepend(...nodes: Element[]) {
    for (const node of [...nodes].reverse()) {
      node.remove()
      this.children.unshift(node)
      node.parentElement = this
    }
  }
  after(node: Element) { this.parentElement?.append(node) }
  remove() {
    if (!this.parentElement) return
    this.parentElement.children = this.parentElement.children.filter(c => c !== this)
    this.parentElement = undefined
  }
  replaceChildren() {
    for (const child of this.children) child.parentElement = undefined
    this.children = []
  }
  contains(node: Element | null | undefined): boolean {
    if (!node) return false
    let cur: Element | undefined = node
    while (cur) {
      if (cur === this) return true
      cur = cur.parentElement
    }
    return false
  }
  find(predicate: (node: Element) => boolean): Element | undefined {
    if (predicate(this)) return this
    for (const child of this.children) { const match = child.find(predicate); if (match) return match }
  }
  findAll(predicate: (node: Element) => boolean, out: Element[] = []): Element[] {
    if (predicate(this)) out.push(this)
    for (const child of this.children) child.findAll(predicate, out)
    return out
  }
  querySelector(selector: string): Element | null {
    return this.querySelectorAll(selector)[0] ?? null
  }
  querySelectorAll(selector: string): Element[] {
    const parts = selector.split(',').map(s => s.trim()).filter(Boolean)
    const out: Element[] = []
    const walk = (node: Element) => {
      for (const child of node.children) {
        if (parts.some(p => matchSingleSelector(child, p))) out.push(child)
        walk(child)
      }
    }
    walk(this)
    return out
  }
  getRootNode(): { activeElement: Element | null } {
    const doc = this.ownerDocument as { activeElement?: Element | null } | undefined
    return { activeElement: doc?.activeElement ?? null }
  }
  matches(selector: string) {
    if (selector === ':focus') return this.getRootNode().activeElement === this
    return matchSingleSelector(this, selector)
  }
  getAttribute(key: string) { return this.attributes.get(key) ?? null }
  hasAttribute(key: string) { return this.attributes.has(key) }
  setAttribute(key: string, value: string) { this.attributes.set(key, value) }
  removeAttribute(key: string) { this.attributes.delete(key) }
  toggleAttribute(key: string, force?: boolean) { if (force === false) this.attributes.delete(key); else this.attributes.set(key, '') }
  scrollIntoView() {}
  focus() {
    const doc = this.ownerDocument as { activeElement?: Element | null } | undefined
    if (doc) doc.activeElement = this
  }
  close() { this.open = false }
  pause() {}
  load() {}
  getContext() { return null }
  getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 } }
  async decode() {}
  click() { if (!this.disabled) this.dispatchEvent(new Event('click')) }
}

export function fixtures(signal: AbortSignal, locale = 'en') {
  const doc = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    activeElement: null as Element | null,
    defaultView: Object.assign(new EventTarget(), {
      matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    }),
    createElement: (tag: string) => Object.assign(new Element(tag), { ownerDocument: doc }),
    createElementNS: (ns: string, tag: string) => Object.assign(new Element(tag, ns), { ownerDocument: doc }),
  })
  const root = Object.assign(new Element('div'), { ownerDocument: doc })
  const choices = new Map<string, (key: string) => void>()
  const make = (tag: string, parent?: Element, className = '') => {
    const node = Object.assign(new Element(tag), { className, ownerDocument: doc })
    parent?.append(node)
    return node
  }
  let words = dictionary(locale)
  const t = (key: keyof typeof words) => words[key]
  const text = (node: Element, key: keyof typeof words) => { node.dataset.tbText = key; node.textContent = t(key); return node }
  const label = (node: Element, key: keyof typeof words) => { node.dataset.tbLabel = key; node.setAttribute('aria-label', t(key)) }
  const button = (parent: Element, key: keyof typeof words, run: () => void, style?: string) => {
    const node = text(make('button', parent, style), key)
    node.type = 'button'
    node.addEventListener('click', () => { if (!signal.aborted) run() })
    return node
  }
  const ui = {
    doc, make, button, text, t, label, prefix: 'tb-fixture',
    value(node: Element, value: string) { node.value = value },
    localize(nextLocale: string) {
      words = dictionary(nextLocale)
      for (const node of root.findAll(n => 'tbText' in n.dataset)) text(node, node.dataset.tbText as keyof typeof words)
      for (const node of root.findAll(n => 'tbLabel' in n.dataset)) label(node, node.dataset.tbLabel as keyof typeof words)
    },
    on(node: Element, event: string, run: EventListener) { node.addEventListener(event, run, { signal }) },
    check: (parent: Element) => make('input', make('label', parent, 'tb-field tb-switch')),
    input: (parent: Element, key?: keyof typeof words, type?: string) => {
      const wrap = make('label', parent, 'tb-field')
      if (key) text(make('span', wrap), key)
      const el = make('input', wrap)
      if (type) el.type = type
      return el
    },
    select: (parent: Element) => make('select', make('label', parent, 'tb-field')),
    slider: (parent: Element, key?: keyof typeof words) => {
      const row = make('div', parent, 'tb-range')
      if (key) text(make('label', row), key)
      const range = make('input', row)
      range.type = 'range'
      return { row, range, set(v: number) { range.value = String(v); range.valueAsNumber = v } }
    },
    card: (parent: Element, _title: string, style: string) => make('section', parent, style),
    choices(parent: Element, title: string, _keys: string[], select: (key: string) => void) {
      choices.set(title, select)
      return { group: make('div', parent), set() {} }
    },
    dialog(_title: keyof typeof words, content: (panel: Element, finish: (accepted: boolean) => void) => Element) {
      const returnFocus = doc.activeElement
      const panel = make('dialog', root, 'tb-dialog')
      return new Promise<boolean>(resolve => {
        const focusTarget = content(panel, accepted => {
          panel.remove()
          if (returnFocus?.isConnected) returnFocus.focus()
          resolve(accepted)
        })
        focusTarget.focus()
      })
    },
  } as unknown as Ui
  return { ui, doc, root, make, choices, panel: (className: string) => make('section', root, className) as unknown as HTMLElement }
}
