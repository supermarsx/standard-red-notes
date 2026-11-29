/** @jest-environment jsdom */
import { refreshApplication } from './refreshApplication'

class Worker extends EventTarget {
  state: ServiceWorkerState = 'installed'
  postMessage = jest.fn()
  transition(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}
function fixture() {
  const worker = new Worker()
  const registration = { waiting: worker, installing: null, update: jest.fn().mockResolvedValue(undefined) }
  const container = Object.assign(new EventTarget(), {
    controller: null as Worker | null,
    getRegistration: jest.fn().mockResolvedValue(registration),
  })
  const reload = jest.fn()
  return { worker, registration, container, reload, environment: { serviceWorker: container as never, reload } }
}
const settle = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}
beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

it('activates the waiting worker before reloading once, coalescing repeat clicks', async () => {
  const { worker, container, reload, environment } = fixture()
  const pending = refreshApplication(environment)
  expect(refreshApplication(environment)).toBe(pending)
  await settle()
  expect(worker.postMessage).toHaveBeenCalledWith('SKIP_WAITING')
  expect(reload).not.toHaveBeenCalled()
  container.controller = worker
  container.dispatchEvent(new Event('controllerchange'))
  await pending
  expect(reload).toHaveBeenCalledTimes(1)
  expect(jest.getTimerCount()).toBe(0)
})
it('checks for an update and waits for an installing worker', async () => {
  const { worker, registration, reload, environment } = fixture()
  registration.waiting = null as never
  registration.installing = worker as never
  worker.state = 'installing'
  const pending = refreshApplication(environment)
  await settle()
  expect(reload).not.toHaveBeenCalled()
  worker.transition('installed')
  expect(worker.postMessage).toHaveBeenCalledWith('SKIP_WAITING')
  worker.transition('activated')
  await pending
  expect(reload).toHaveBeenCalledTimes(1)
})
it('reloads without delay when no worker is registered or available', async () => {
  const reload = jest.fn()
  await refreshApplication({ reload })
  expect(reload).toHaveBeenCalledTimes(1)
  const { container, environment } = fixture()
  container.getRegistration.mockResolvedValue(undefined)
  await refreshApplication(environment)
  expect(environment.reload).toHaveBeenCalledTimes(1)
})
it('bounds stalled worker activation and removes its listeners', async () => {
  const { worker, container, reload, environment } = fixture()
  const remove = jest.spyOn(worker, 'removeEventListener'),
    removeController = jest.spyOn(container, 'removeEventListener')
  const pending = refreshApplication(environment)
  await settle()
  await jest.advanceTimersByTimeAsync(8_000)
  await pending
  expect(reload).toHaveBeenCalledTimes(1)
  expect(remove).toHaveBeenCalled()
  expect(removeController).toHaveBeenCalled()
  worker.transition('activated')
  expect(reload).toHaveBeenCalledTimes(1)
})
it('does not attach listeners after a stalled update eventually resolves', async () => {
  const { worker, registration, reload, environment } = fixture()
  registration.waiting = null as never
  let finish!: () => void
  registration.update.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )
  const pending = refreshApplication(environment)
  await settle()
  await jest.advanceTimersByTimeAsync(8_000)
  await pending
  registration.waiting = worker
  finish()
  await settle()
  expect(worker.postMessage).not.toHaveBeenCalled()
  expect(reload).toHaveBeenCalledTimes(1)
})
