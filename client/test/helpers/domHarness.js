import path from 'node:path'
import { fileURLToPath } from 'node:url'
import React from '../../node_modules/react/index.js'
import { createServer } from '../../node_modules/vite/dist/node/index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CLIENT_ROOT = path.resolve(__dirname, '../..')

let cachedCreateRoot = null

class DomNode {
  constructor(nodeType, ownerDocument) {
    this.nodeType = nodeType
    this.ownerDocument = ownerDocument
    this.childNodes = []
    this.parentNode = null
    this._listeners = new Map()
  }

  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    this.childNodes.push(child)
    return child
  }

  insertBefore(child, ref) {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    const index = ref ? this.childNodes.indexOf(ref) : -1
    if (index === -1) this.childNodes.push(child)
    else this.childNodes.splice(index, 0, child)
    return child
  }

  removeChild(child) {
    const index = this.childNodes.indexOf(child)
    if (index !== -1) this.childNodes.splice(index, 1)
    child.parentNode = null
    return child
  }

  get firstChild() {
    return this.childNodes[0] || null
  }

  get textContent() {
    return this.childNodes.map((child) => child.textContent).join('')
  }

  set textContent(value) {
    this.childNodes = value === '' || value == null
      ? []
      : [new DomText(String(value), this.ownerDocument)]
  }

  addEventListener(type, listener, options = false) {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    const key = `${type}:${capture}`
    if (!this._listeners.has(key)) this._listeners.set(key, new Set())
    this._listeners.get(key).add(listener)
  }

  removeEventListener(type, listener, options = false) {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    this._listeners.get(`${type}:${capture}`)?.delete(listener)
  }

  dispatchEvent(event) {
    if (!event.target) event.target = this
    const pathNodes = []
    for (let cursor = this; cursor; cursor = cursor.parentNode) {
      pathNodes.push(cursor)
    }

    const invoke = (node, phaseKey) => {
      event.currentTarget = node
      const set = node._listeners.get(phaseKey)
      if (!set) return
      for (const listener of Array.from(set)) {
        listener.call(node, event)
      }
    }

    for (let index = pathNodes.length - 1; index >= 0; index -= 1) {
      invoke(pathNodes[index], `${event.type}:true`)
    }
    const maxBubble = event.bubbles ? pathNodes.length : 1
    for (let index = 0; index < maxBubble; index += 1) {
      invoke(pathNodes[index], `${event.type}:false`)
    }
    return !event.defaultPrevented
  }
}

class DomText extends DomNode {
  constructor(text, ownerDocument) {
    super(3, ownerDocument)
    this.nodeValue = String(text)
    this.data = this.nodeValue
  }

  get textContent() {
    return this.nodeValue
  }

  set textContent(value) {
    this.nodeValue = String(value ?? '')
    this.data = this.nodeValue
  }
}

class DomElement extends DomNode {
  constructor(tagName, ownerDocument) {
    super(1, ownerDocument)
    this.tagName = tagName.toUpperCase()
    this.nodeName = this.tagName
    this.attributes = {}
    this.style = {}
    this.namespaceURI = 'http://www.w3.org/1999/xhtml'
    this.disabled = false
    this.selected = false
    this.defaultSelected = false
  }

  get text() {
    return this.textContent
  }

  get value() {
    return this._value ?? this.attributes.value ?? this.textContent
  }

  set value(next) {
    this._value = String(next ?? '')
    this.attributes.value = this._value
  }

  setAttribute(name, value) {
    const normalized = String(value)
    this.attributes[name] = normalized
    if (name === 'id') this.id = normalized
    if (name === 'type') this.type = normalized
    if (name === 'disabled') this.disabled = normalized !== 'false'
  }

  removeAttribute(name) {
    delete this.attributes[name]
    if (name === 'disabled') this.disabled = false
  }

  getAttribute(name) {
    return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null
  }

  focus() {
    this.ownerDocument.activeElement = this
    this.dispatchEvent(createDomEvent('focus', { bubbles: false }))
    this.dispatchEvent(createDomEvent('focusin', { bubbles: true }))
  }
}
DomElement.prototype.oninput = null
DomElement.prototype.onchange = null

class DomControlElement extends DomElement {
  constructor(tagName, ownerDocument) {
    super(tagName, ownerDocument)
    this._value = ''
    this._defaultValue = ''
    this.type = tagName.toLowerCase() === 'textarea'
      ? 'textarea'
      : tagName.toLowerCase() === 'select'
        ? 'select-one'
        : 'text'
  }

  get options() {
    const collect = (node, acc = []) => {
      for (const child of node.childNodes || []) {
        if (child.tagName === 'OPTION') acc.push(child)
        else collect(child, acc)
      }
      return acc
    }
    return collect(this)
  }

  get value() {
    return this._value
  }

  set value(next) {
    this._value = String(next ?? '')
  }

  get defaultValue() {
    return this._defaultValue
  }

  set defaultValue(next) {
    this._defaultValue = String(next ?? '')
    this._value = this._defaultValue
  }
}

class DomIFrameElement extends DomElement {}

function createDomEvent(type, { bubbles = true, cancelable = true, ...extra } = {}) {
  return {
    type,
    bubbles,
    cancelable,
    defaultPrevented: false,
    preventDefault() {
      if (this.cancelable) this.defaultPrevented = true
    },
    stopPropagation() {},
    ...extra,
  }
}

export async function createClientViteLoader() {
  const server = await createServer({
    root: CLIENT_ROOT,
    logLevel: 'silent',
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  })
  return {
    load(modulePath) {
      return server.ssrLoadModule(modulePath)
    },
    async close() {
      await server.close()
    },
  }
}

export async function createDomEnvironment() {
  const saved = {
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
    document: globalThis.document,
    window: globalThis.window,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    HTMLSelectElement: globalThis.HTMLSelectElement,
    HTMLIFrameElement: globalThis.HTMLIFrameElement,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  }

  const realSetTimeout = globalThis.setTimeout
  const realClearTimeout = globalThis.clearTimeout
  const pendingTimers = new Set()

  const doc = {
    nodeType: 9,
    documentElement: null,
    body: null,
    activeElement: null,
    defaultView: null,
    fullscreenElement: null,
    oninput: null,
    onchange: null,
    createElement(tag) {
      const lower = tag.toLowerCase()
      if (lower === 'input' || lower === 'textarea' || lower === 'select') {
        return new DomControlElement(tag, doc)
      }
      if (lower === 'iframe') {
        return new DomIFrameElement(tag, doc)
      }
      return new DomElement(tag, doc)
    },
    createElementNS(namespaceURI, tag) {
      const element = new DomElement(tag, doc)
      element.namespaceURI = namespaceURI
      return element
    },
    createTextNode(text) {
      return new DomText(text, doc)
    },
    createComment() {
      return new DomNode(8, doc)
    },
    addEventListener(type, listener, options) {
      doc.documentElement.addEventListener(type, listener, options)
    },
    removeEventListener(type, listener, options) {
      doc.documentElement.removeEventListener(type, listener, options)
    },
    exitFullscreen: async () => {},
  }
  doc.documentElement = new DomElement('html', doc)
  doc.body = new DomElement('body', doc)
  doc.documentElement.appendChild(doc.body)

  const win = {
    document: doc,
    location: { href: 'http://localhost:5173/?page=studio' },
    innerWidth: 1280,
    addEventListener(type, listener, options) {
      doc.documentElement.addEventListener(type, listener, options)
    },
    removeEventListener(type, listener, options) {
      doc.documentElement.removeEventListener(type, listener, options)
    },
    matchMedia: () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }),
    getSelection: () => ({}),
    HTMLIFrameElement: DomIFrameElement,
    Element: DomElement,
    HTMLElement: DomElement,
    Node: DomNode,
  }
  doc.defaultView = win

  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    document: doc,
    window: win,
    Node: DomNode,
    Element: DomElement,
    HTMLElement: DomElement,
    HTMLInputElement: DomControlElement,
    HTMLTextAreaElement: DomControlElement,
    HTMLSelectElement: DomControlElement,
    HTMLIFrameElement: DomIFrameElement,
    setTimeout(callback, delay, ...args) {
      const id = realSetTimeout(() => {
        pendingTimers.delete(id)
        callback(...args)
      }, delay)
      pendingTimers.add(id)
      return id
    },
    clearTimeout(id) {
      pendingTimers.delete(id)
      return realClearTimeout(id)
    },
  })

  const container = doc.createElement('div')
  doc.body.appendChild(container)
  if (!cachedCreateRoot) {
    ;({ createRoot: cachedCreateRoot } = await import('../../node_modules/react-dom/client.js'))
  }
  const root = cachedCreateRoot(container)

  return {
    container,
    document: doc,
    window: win,
    async render(element) {
      await React.act(async () => {
        root.render(element)
      })
    },
    async unmount() {
      for (const timerId of pendingTimers) {
        realClearTimeout(timerId)
      }
      pendingTimers.clear()
      await React.act(async () => {
        root.unmount()
      })
      for (const timerId of pendingTimers) {
        realClearTimeout(timerId)
      }
      pendingTimers.clear()
      Object.assign(globalThis, saved)
    },
  }
}

export function findAll(root, predicate, acc = []) {
  if (predicate(root)) acc.push(root)
  for (const child of root.childNodes || []) {
    findAll(child, predicate, acc)
  }
  return acc
}

export function findByText(root, matcher, tagName = null) {
  return findAll(root, (node) => {
    if (tagName && node.tagName !== tagName.toUpperCase()) return false
    const text = node.textContent || ''
    return typeof matcher === 'string' ? text.includes(matcher) : matcher.test(text)
  })
}

export function findButton(root, matcher) {
  const buttons = findAll(root, (node) => node.tagName === 'BUTTON')
  return buttons.find((button) => {
    const label = button.getAttribute?.('aria-label') || ''
    const title = button.getAttribute?.('title') || ''
    const text = button.textContent || ''
    const combined = `${text} ${label} ${title}`
    return typeof matcher === 'string' ? combined.includes(matcher) : matcher.test(combined)
  }) || null
}

export function findByLabelText(root, labelMatcher) {
  const labels = findAll(root, (node) => node.tagName === 'LABEL')
  const matchedLabel = labels.find((label) => {
    const text = label.textContent || ''
    return typeof labelMatcher === 'string' ? text.includes(labelMatcher) : labelMatcher.test(text)
  })
  if (!matchedLabel) return null
  const targetId = matchedLabel.getAttribute('for')
  if (!targetId) return null
  return findAll(root, (node) => node.id === targetId)[0] || null
}

export async function clickElement(element) {
  await React.act(async () => {
    element.dispatchEvent(createDomEvent('click', { bubbles: true, cancelable: true }))
  })
}

export async function focusElement(element) {
  await React.act(async () => {
    element.focus()
  })
}

export async function changeControlValue(control, nextValue) {
  const prototypeSetter = Object.getOwnPropertyDescriptor(DomControlElement.prototype, 'value').set
  prototypeSetter.call(control, nextValue)
  await React.act(async () => {
    control.dispatchEvent(createDomEvent('input', { bubbles: true, cancelable: true }))
    control.dispatchEvent(createDomEvent('change', { bubbles: true, cancelable: true }))
  })
}

export async function flushAsyncUpdates(ticks = 4) {
  await React.act(async () => {
    for (let index = 0; index < ticks; index += 1) {
      await Promise.resolve()
    }
  })
}

export { React }
