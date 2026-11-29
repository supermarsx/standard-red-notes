/** @jest-environment jsdom */
import { registerServiceWorker } from './registerServiceWorker'
import { requestServedBuildCheck, watchServedBuild } from './Services/UpdateCheck/ServedBuildWatcher'
jest.mock('./Services/UpdateCheck/ServedBuildWatcher', () => ({
  requestServedBuildCheck: jest.fn(),
  watchServedBuild: jest.fn(),
}))

it('requests revision verification on activation instead of falsely announcing another refresh for a current tab', async () => {
  const installing = Object.assign(new EventTarget(), { state: 'installing' })
  const registration = Object.assign(new EventTarget(), { waiting: null, installing })
  const serviceWorker = Object.assign(new EventTarget(), {
    controller: {},
    register: jest.fn().mockResolvedValue(registration),
  })
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker })
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true })
  const state = jest.spyOn(document, 'readyState', 'get').mockReturnValue('complete')
  try {
    registerServiceWorker()
    await Promise.resolve()
    expect(watchServedBuild).toHaveBeenCalled()
    expect(serviceWorker.register).toHaveBeenCalledWith('/service-worker.js', { scope: '/', updateViaCache: 'none' })
    installing.state = 'installed'
    installing.dispatchEvent(new Event('statechange'))
    serviceWorker.dispatchEvent(new Event('controllerchange'))
    expect(requestServedBuildCheck).toHaveBeenCalledTimes(2)
  } finally {
    state.mockRestore()
    Reflect.deleteProperty(navigator, 'serviceWorker')
    Reflect.deleteProperty(window, 'isSecureContext')
  }
})
