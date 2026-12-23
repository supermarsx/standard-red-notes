/** @jest-environment jsdom */
import { $createParagraphNode, $getRoot, createEditor } from 'lexical'
import type { Provider, SyncCursorPositionsFn } from '@lexical/yjs'
import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness'
import { trackChartPointers } from './ChartAwareness'

function mount(doc: Y.Doc, x: number, width: number, scale: number) {
  const root = document.body.appendChild(document.createElement('div'))
  const editor = createEditor()
  editor.setRootElement(root)
  let key = ''
  editor.update(
    () => {
      const p = $createParagraphNode()
      key = p.getKey()
      $getRoot().append(p)
    },
    { discrete: true },
  )
  const wrapper = editor.getElementByKey(key)!
  const frame = wrapper.appendChild(document.createElement('div'))
  frame.dataset.chartFrame = 'true'
  const grip = frame.appendChild(document.createElement('button'))
  grip.dataset.chartResize = 'true'
  const rect = () => new DOMRect(x, 10, width * scale, 100 * scale)
  frame.getBoundingClientRect = rect
  Object.defineProperties(frame, { offsetWidth: { get: () => width }, offsetHeight: { value: 100 } })
  const shared = doc.getXmlFragment('charts').get(0)
  const binding = {
    editor,
    doc,
    clientID: doc.clientID,
    collabNodeMap: new Map([[key, { getSharedType: () => shared }]]),
  } as unknown as Parameters<SyncCursorPositionsFn>[0]
  const awareness = new Awareness(doc)
  awareness.setLocalState({ name: 'Sam', color: '#123456', focusing: true })
  const overlay = document.body.appendChild(document.createElement('div'))
  const tracker = trackChartPointers(editor, awareness as unknown as Provider['awareness'], document, () => binding)
  const update = (remote: Awareness) => {
    applyAwarenessUpdate(awareness, encodeAwarenessUpdate(remote, [remote.clientID]), null)
    tracker.paint(binding, overlay, awareness.getStates() as ReturnType<Provider['awareness']['getStates']>)
    return overlay.querySelector<HTMLElement>('[data-chart-peer]')
  }
  return {
    key,
    frame,
    grip,
    awareness,
    update,
    overlay,
    tracker,
    resize: (next: number) => {
      width = next
    },
    dispose() {
      tracker.dispose()
      awareness.destroy()
      editor.setRootElement(null)
      doc.destroy()
      root.remove()
      overlay.remove()
    },
  }
}

function pointer(el: Element | Window, type: string, x: number, y: number) {
  el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }), { pointerId: 1 }))
  jest.advanceTimersByTime(20)
}

it('projects between two Yjs replicas with distinct node keys, zoom and size, without editing the shared document', () => {
  jest.useFakeTimers()
  const a = new Y.Doc()
  const b = new Y.Doc()
  a.getXmlFragment('charts').insert(0, [new Y.XmlElement('chart')])
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  const original = Y.encodeStateAsUpdate(a)
  const sender = mount(a, 20, 400, 0.5)
  const receiver = mount(b, 50, 300, 1.5)
  try {
    expect(sender.key).not.toEqual(receiver.key)
    pointer(sender.frame, 'pointermove', 70, 35)
    const marker = receiver.update(sender.awareness)!
    expect(marker.style.left).toBe('50px')
    expect((marker.firstElementChild as HTMLElement).style.left).toBe('112.5px')
    expect(marker.textContent).toBe('Sam')
    sender.frame.style.marginInlineStart = 'auto'
    sender.frame.style.marginInlineEnd = 'auto'
    pointer(sender.grip, 'pointerdown', 220, 60)
    sender.resize(500)
    pointer(window, 'pointermove', 270, 60)
    expect(receiver.update(sender.awareness)).toBe(marker)
    expect(marker.style.width).toBe('750px')
    expect(marker.style.left).toBe('-100px')
    expect(marker.style.height).toBe('150px')
    expect(marker.textContent).toContain('500 × 100')
    expect(Y.encodeStateAsUpdate(a)).toEqual(original)
    pointer(window, 'pointercancel', 270, 60)
    expect(receiver.update(sender.awareness)).toBeNull()
    expect(sender.awareness.getLocalState()?.name).toBe('Sam')
    pointer(sender.frame, 'pointermove', 50, 40)
    expect(receiver.update(sender.awareness)).not.toBeNull()
    b.getXmlFragment('charts').delete(0, 1)
    expect(receiver.update(sender.awareness)).toBeNull()
    jest.advanceTimersByTime(3100)
    expect(sender.awareness.getLocalState()?.chartPointer).toBeUndefined()
  } finally {
    sender.dispose()
    receiver.dispose()
    jest.useRealTimers()
  }
})

it('tracks the active Mermaid textarea selection by shared block and clears it on blur', () => {
  jest.useFakeTimers()
  const a = new Y.Doc()
  const b = new Y.Doc()
  a.getXmlFragment('charts').insert(0, [new Y.XmlElement('chart')])
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  const sender = mount(a, 20, 400, 0.5)
  const receiver = mount(b, 50, 300, 1.5)
  const input = (frame: HTMLElement) => {
    const field = frame.appendChild(document.createElement('textarea'))
    field.dataset.mermaidCodeInput = 'true'
    field.value = 'A --> B'
    field.getBoundingClientRect = () => new DOMRect(30, 10, 200, 100)
    return field
  }
  const original = document.createRange.bind(document)
  const geometry = jest.spyOn(document, 'createRange').mockImplementation(() =>
    Object.assign(original(), {
      getBoundingClientRect: () => new DOMRect(80, 40, 0, 20),
      getClientRects: () => [new DOMRect(80, 40, 30, 20)],
    }),
  )
  try {
    const from = input(sender.frame)
    const to = input(receiver.frame)
    from.focus()
    from.setSelectionRange(1, 6, 'backward')
    from.dispatchEvent(new Event('select', { bubbles: true }))
    jest.advanceTimersByTime(20)
    const pointer = sender.awareness.getLocalState()?.chartPointer
    expect(pointer).toMatchObject({ kind: 'mermaid', part: 'source', anchor: 6, focus: 1, length: 7 })
    expect(JSON.stringify(pointer)).not.toContain(from.value)
    const marker = receiver.update(sender.awareness)!
    expect(marker.textContent).toBe('Sam')
    expect(marker.children).toHaveLength(3)
    expect((marker.children[1] as HTMLElement).style.left).toBe('50px')
    to.value = 'stale'
    expect(receiver.update(sender.awareness)).toBeNull()
    from.setSelectionRange(3, 3)
    from.dispatchEvent(new Event('keyup', { bubbles: true }))
    jest.advanceTimersByTime(20)
    expect(sender.awareness.getLocalState()?.chartPointer).toMatchObject({ anchor: 3, focus: 3 })
    from.blur()
    expect(sender.awareness.getLocalState()?.chartPointer).toBeUndefined()
  } finally {
    geometry.mockRestore()
    sender.dispose()
    receiver.dispose()
    jest.useRealTimers()
  }
})
