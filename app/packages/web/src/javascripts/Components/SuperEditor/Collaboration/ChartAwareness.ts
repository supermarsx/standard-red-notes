import type { Provider, SyncCursorPositionsFn } from '@lexical/yjs'
import { $getNearestNodeFromDOMNode, type LexicalEditor } from 'lexical'
import * as Y from 'yjs'
import { sharedNodeKey } from './CollaborationSelectionGeometry'
import { collaboratorColor } from './collaboratorColor'

type Binding = Parameters<SyncCursorPositionsFn>[0]
type Awareness = Provider['awareness']
type ChartPointer = {
  client: number
  clock: number
  kind: 'chart' | 'mermaid'
  part: 'frame' | 'svg' | 'resize'
  x: number
  y: number
  width: number
  height: number
  anchor: number
}

const chart = '[data-chart-frame="true"]'
const mermaid = '[data-chart-preview="true"]'
const svg = '[data-mermaid-svg-host="true"]'
const basis = 10000
const normalized = (fraction: number) => Math.round(Math.max(0, Math.min(1, fraction)) * basis)

function sharedId(binding: Binding, frame: HTMLElement) {
  return binding.editor.read(() => {
    const node = $getNearestNodeFromDOMNode(frame)
    if (!node || !binding.editor.getElementByKey(node.getKey())?.contains(frame)) {
      return
    }
    const type =
      'collabNodeMap' in binding
        ? binding.collabNodeMap.get(node.getKey())?.getSharedType()
        : binding.mapping.getSharedType(node)
    if (!type || type.doc !== binding.doc) {
      return
    }
    return Y.createRelativePositionFromTypeIndex(type, 0).type
  })
}

// Express the grip in local CSS pixels, independent of editor zoom. 0, 1, 2
// keep the physical left edge, centre or right edge stationary.
function resizeAnchor(frame: HTMLElement) {
  const block = frame.closest<HTMLElement>('[data-mermaid-block]') ?? frame
  const style = block.style
  if (style.marginInlineStart === 'auto' && style.marginInlineEnd === 'auto') {
    return 1
  }
  if (style.marginLeft === 'auto') {
    return style.marginRight === 'auto' ? 1 : 2
  }
  const rtl = block.ownerDocument.defaultView!.getComputedStyle(block).direction === 'rtl'
  return (style.marginInlineStart === 'auto') !== rtl ? 2 : 0
}

export function trackChartPointers(
  editor: LexicalEditor,
  awareness: Awareness,
  doc: Document,
  binding: () => Binding | undefined,
) {
  const view = doc.defaultView!
  let active: { frame: HTMLElement; pointerId: number; resize: boolean; x: number; y: number } | undefined
  let raf: number | undefined
  let idle: number | undefined
  const clear = () => {
    active = undefined
    if (raf !== undefined) {
      view.cancelAnimationFrame(raf)
    }
    raf = undefined
    view.clearTimeout(idle)
    const local = awareness.getLocalState()
    if (local?.chartPointer) {
      const next = { ...local }
      delete next.chartPointer
      awareness.setLocalState(next)
    }
  }
  const publish = () => {
    raf = undefined
    const b = binding()
    if (
      !active ||
      !b ||
      !editor.isEditable() ||
      !editor.getRootElement()?.contains(active.frame) ||
      !awareness.getLocalState()
    ) {
      clear()
      return
    }
    const { frame, resize, x, y } = active
    const id = sharedId(b, frame)
    if (!id) {
      clear()
      return
    }
    const host = !resize && frame.querySelector<HTMLElement>(svg)
    const image = host && host.getBoundingClientRect()
    const useImage = image && x >= image.left && x <= image.right && y >= image.top && y <= image.bottom
    const rect = useImage ? image : frame.getBoundingClientRect()
    if (!rect.width || !rect.height) {
      clear()
      return
    }
    const pointer: ChartPointer = {
      client: id.client,
      clock: id.clock,
      kind: frame.matches(mermaid) ? 'mermaid' : 'chart',
      part: resize ? 'resize' : useImage ? 'svg' : 'frame',
      x: normalized((x - rect.left) / rect.width),
      y: normalized((y - rect.top) / rect.height),
      width: resize ? Math.min(32768, frame.offsetWidth || Math.round(rect.width)) : 0,
      height: resize ? Math.min(32768, frame.offsetHeight || Math.round(rect.height)) : 0,
      anchor: resize ? resizeAnchor(frame) : 0,
    }
    if (JSON.stringify(awareness.getLocalState()?.chartPointer) !== JSON.stringify(pointer)) {
      awareness.setLocalStateField('chartPointer', pointer)
    }
  }
  const move = (event: PointerEvent) => {
    if (active?.resize && event.pointerId !== active.pointerId) {
      return
    }
    const target = event.target instanceof Element ? event.target : null
    const frame = active?.resize ? active.frame : target?.closest<HTMLElement>(chart + ',' + mermaid)
    if (!frame || !editor.getRootElement()?.contains(frame) || !editor.isEditable()) {
      if (active) {
        clear()
      }
      return
    }
    const resize =
      !!active?.resize ||
      (event.type === 'pointerdown' && event.button === 0 && !!target?.closest('[data-chart-resize]'))
    active = { frame, pointerId: event.pointerId, resize, x: event.clientX, y: event.clientY }
    // Measure after the drag handlers and React have updated their preview.
    if (raf === undefined) {
      raf = view.requestAnimationFrame(publish)
    }
    view.clearTimeout(idle)
    idle = view.setTimeout(clear, resize ? 15000 : 3000)
  }
  const end = (event: PointerEvent) => {
    if (active?.pointerId === event.pointerId) {
      clear()
    }
  }
  const leave = (event: PointerEvent) => {
    if (
      active &&
      !active.resize &&
      (!(event.relatedTarget instanceof Node) || !active.frame.contains(event.relatedTarget))
    ) {
      end(event)
    }
  }
  const escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && active) {
      clear()
    }
  }
  view.addEventListener('keydown', escape, true)
  view.addEventListener('lostpointercapture', end, true)
  view.addEventListener('pointermove', move, true)
  view.addEventListener('pointerdown', move, true)
  view.addEventListener('pointerup', end, true)
  view.addEventListener('pointercancel', end, true)
  view.addEventListener('pointerout', leave, true)
  view.addEventListener('blur', clear)
  doc.addEventListener('visibilitychange', clear)

  const markers = new Map<number, HTMLElement>()
  // A large document can have thousands of mapped nodes. Only walk it on
  // a target change. Revalidate the cached key against the shared Yjs item.
  const keys = new Map<number, string>()
  function lookup(b: Binding, client: number, pointer: ChartPointer) {
    const cached = keys.get(client)
    if (cached && 'collabNodeMap' in b) {
      const type = b.collabNodeMap.get(cached)?.getSharedType()
      const item = type?._item
      if (item && !item.deleted && item.id.client === pointer.client && item.id.clock === pointer.clock) {
        return cached
      }
    }
    try {
      const key = sharedNodeKey(
        b,
        Y.createRelativePositionFromJSON({ type: { client: pointer.client, clock: pointer.clock }, assoc: 0 }),
      )
      if (key) {
        keys.set(client, key)
      }
      return key
    } catch {
      // Awareness can arrive before the corresponding document update.
      return undefined
    }
  }
  function paint(b: Binding | undefined, overlay: HTMLElement | null, states: ReturnType<Awareness['getStates']>) {
    if (active && (!editor.isEditable() || !editor.getRootElement()?.contains(active.frame))) {
      clear()
    }
    const visible = new Set<number>()
    if (b && overlay) {
      for (const [client, state] of states) {
        if (!state.chartPointer || client === b.clientID || visible.size >= 32) {
          continue
        }
        const pointer = state.chartPointer as ChartPointer
        const key = lookup(b, client, pointer)
        const wrapper = key ? editor.getElementByKey(key) : null
        const frame = wrapper?.querySelector<HTMLElement>(pointer.kind === 'chart' ? chart : mermaid)
        if (!frame || !editor.getRootElement()?.contains(frame)) {
          continue
        }
        const resize = pointer.part === 'resize'
        const target = pointer.part === 'svg' ? frame.querySelector<HTMLElement>(svg) : frame
        if (!target) {
          continue
        }
        const rect = target.getBoundingClientRect()
        if (!rect.width || !rect.height) {
          continue
        }
        const available = resize ? frame.parentElement?.getBoundingClientRect().width : undefined
        const width = resize
          ? Math.min(available || Infinity, (pointer.width * rect.width) / (frame.offsetWidth || rect.width))
          : rect.width
        const height = resize ? (pointer.height * rect.height) / (frame.offsetHeight || rect.height) : rect.height
        const left = rect.left + ((rect.width - width) * pointer.anchor) / 2
        const x = left + (width * pointer.x) / basis
        const y = rect.top + (height * pointer.y) / basis
        if (pointer.part === 'svg') {
          const clip = frame.getBoundingClientRect()
          if (x < clip.left || x > clip.right || y < clip.top || y > clip.bottom) {
            continue
          }
        }
        let marker = markers.get(client)
        if (!marker) {
          marker = doc.createElement('span')
          marker.dataset.chartPeer = String(client)
          marker.style.cssText = 'position:absolute;pointer-events:none;box-sizing:border-box;'
          const tag = doc.createElement('span')
          tag.style.cssText =
            'position:absolute;white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis;padding:2px 6px;border-radius:0 6px 6px 6px;font:12px/16px sans-serif;color:white;'
          const point = doc.createElement('span')
          point.style.cssText =
            'position:absolute;width:9px;height:9px;border-radius:50%;border:1px solid white;transform:translate(-50%,-50%);box-shadow:0 1px 3px #0005'
          marker.append(tag, point)
          markers.set(client, marker)
        }
        if (marker.parentElement !== overlay) {
          overlay.append(marker)
        }
        const color = /^#[0-9a-f]{6}$/i.test(state.color) ? state.color : collaboratorColor(String(client))
        const tag = marker.firstElementChild as HTMLElement
        tag.textContent = resize ? state.name + ' · ' + pointer.width + ' × ' + pointer.height : state.name
        Object.assign(marker.style, {
          left: left + 'px',
          top: rect.top + 'px',
          width: width + 'px',
          height: height + 'px',
          outline: resize ? '2px dashed ' + color : 'none',
        })
        const location = { left: x - left + 'px', top: y - rect.top + 'px', backgroundColor: color }
        Object.assign(tag.style, location, {
          transform: `translate(${pointer.x > 5000 ? 'calc(-100% - 6px)' : '6px'},${pointer.y > 5000 ? 'calc(-100% - 6px)' : '6px'})`,
        })
        Object.assign((marker.lastElementChild as HTMLElement).style, location)
        visible.add(client)
      }
    }
    for (const client of keys.keys()) {
      if (!visible.has(client)) {
        keys.delete(client)
      }
    }
    for (const [client, marker] of markers) {
      if (!visible.has(client)) {
        marker.remove()
        markers.delete(client)
      }
    }
  }
  return {
    paint,
    dispose() {
      view.removeEventListener('keydown', escape, true)
      view.removeEventListener('lostpointercapture', end, true)
      view.removeEventListener('pointermove', move, true)
      view.removeEventListener('pointerdown', move, true)
      view.removeEventListener('pointerup', end, true)
      view.removeEventListener('pointercancel', end, true)
      view.removeEventListener('pointerout', leave, true)
      view.removeEventListener('blur', clear)
      doc.removeEventListener('visibilitychange', clear)
      clear()
      markers.forEach((marker) => marker.remove())
      markers.clear()
    },
  }
}
