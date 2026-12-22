/** @jest-environment jsdom */
import { ApplicationEvent } from '@standardrednotes/snjs'
import { ClientSyncDiagnostics } from './ClientSyncDiagnostics'

const original = globalThis.IntersectionObserver
const observers = new Set<FakeObserver>()
class FakeObserver {
  targets = new Set<Element>()
  constructor(private callback: IntersectionObserverCallback) {
    observers.add(this)
  }
  observe(element: Element) {
    this.targets.add(element)
  }
  unobserve(element: Element) {
    this.targets.delete(element)
  }
  disconnect() {
    this.targets.clear()
  }
  intersect(element: Element, width: number) {
    this.callback(
      [{ target: element, isIntersecting: true, intersectionRect: { width, height: 10 } } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    )
  }
}

let now: number
let diagnostics: ClientSyncDiagnostics
let online: boolean
beforeEach(() => {
  now = 100
  online = false
  jest.spyOn(performance, 'now').mockImplementation(() => now)
  globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
  diagnostics = new ClientSyncDiagnostics(() => online)
})
afterEach(() => {
  diagnostics.startupTimings.stop()
  document.body.replaceChildren()
  globalThis.IntersectionObserver = original
  observers.clear()
  jest.restoreAllMocks()
})

function intersect(element: Element, width = 10) {
  const observer = [...observers].find((candidate) => candidate.targets.has(element))
  expect(observer).toBeDefined()
  observer?.intersect(element, width)
}

it('records independent first completions, excluding local-only sync and incremental loading', async () => {
  const timings = diagnostics.startupTimings
  await diagnostics.observe(ApplicationEvent.LocalDataIncrementalLoad)
  await diagnostics.observe(ApplicationEvent.WillSync)
  await diagnostics.observe(ApplicationEvent.CompletedInitialSync)
  await diagnostics.observe(ApplicationEvent.FailedSync)
  expect(timings.snapshot()).toEqual({})
  now = 151.7
  await diagnostics.observe(ApplicationEvent.LocalDataLoaded)
  online = true
  now = 190
  await diagnostics.observe(ApplicationEvent.CompletedInitialSync)
  now = 500
  await diagnostics.observe(ApplicationEvent.CompletedInitialSync)
  await diagnostics.observe(ApplicationEvent.LocalDataLoaded)
  expect(timings.snapshot()).toEqual({ localLoadComplete: 52, syncReady: 90 })
  await diagnostics.observe(ApplicationEvent.SignedOut)
  await diagnostics.observe(ApplicationEvent.CompletedInitialSync)
  expect(timings.snapshot()).toEqual({})
})

it('shares one observer across virtualized rows and ignores discarded, clipped and background rows', () => {
  const timings = diagnostics.startupTimings
  const row = document.createElement('div')
  row.className = 'content-list-item'
  const title = row.appendChild(document.createElement('div'))
  const discarded = document.createElement('div')
  document.body.append(row, discarded)
  const dispose = timings.observeRow(discarded)
  timings.observeRow(title)
  expect(observers.size).toBe(1)
  dispose?.()
  const observer = [...observers][0]
  observer.intersect(discarded, 10)
  intersect(row, 0)
  const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  intersect(row)
  expect(timings.snapshot()).toEqual({})
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  now = 127
  intersect(row)
  expect(observer.targets.size).toBe(0)
  expect(timings.snapshot()).toEqual({ firstVisibleNote: 27 })
  expect(timings.observeRow(row)).toBeUndefined()
})

it('waits for the actual Super editor after suspense and a later collaboration unlock', async () => {
  const timings = diagnostics.startupTimings
  const body = document.createElement('div')
  document.body.append(body)
  body.innerHTML = '<div>Loading</div>'
  timings.observeEditor(body, 'super', true)
  expect([...observers][0].targets.size).toBe(0)
  body.innerHTML = '<div id="super-editor-content" contenteditable="false"></div>'
  await Promise.resolve()
  const editor = body.firstElementChild!
  now = 113
  intersect(editor)
  expect(timings.snapshot()).toEqual({ firstVisibleNote: 13 })
  editor.setAttribute('contenteditable', 'true')
  await Promise.resolve()
  now = 145
  intersect(editor)
  expect(timings.snapshot()).toEqual({ firstVisibleNote: 13, firstEditableNote: 45 })
  expect([...observers][0].targets.size).toBe(0)
})

it('counts preview visibility separately from an enabled plain editor', async () => {
  const body = document.body.appendChild(document.createElement('div'))
  body.innerHTML = '<div class="markdown-preview"></div>'
  const timings = diagnostics.startupTimings
  timings.observeEditor(body, 'plain', true)
  intersect(body.firstElementChild!)
  expect(timings.snapshot()).toEqual({ firstVisibleNote: 0 })
  now = 171
  body.innerHTML = '<textarea id="note-text-editor"></textarea>'
  await Promise.resolve()
  intersect(body.firstElementChild!)
  expect(timings.snapshot()).toEqual({ firstVisibleNote: 0, firstEditableNote: 71 })
})

it('excludes locked and disabled plain editors and cancels pending observations on sign-out', async () => {
  const timings = diagnostics.startupTimings
  const body = document.createElement('div')
  document.body.append(body)
  body.innerHTML = '<textarea id="note-text-editor"></textarea>'
  const editor = body.querySelector('textarea')!
  timings.observeEditor(body, 'plain', false)
  intersect(editor)
  editor.disabled = true
  timings.observeEditor(body, 'plain', true)
  intersect(editor)
  expect(timings.snapshot()).toEqual({ firstVisibleNote: 0 })
  await diagnostics.observe(ApplicationEvent.SignedOut)
  editor.disabled = false
  await Promise.resolve()
  expect([...observers].every((observer) => !observer.targets.size)).toBe(true)
  expect(timings.snapshot()).toEqual({})
})
