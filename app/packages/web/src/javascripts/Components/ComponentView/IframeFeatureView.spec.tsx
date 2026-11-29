/** @jest-environment jsdom */
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FeatureStatus, type ComponentViewerInterface } from '@standardnotes/snjs'
import IframeFeatureView from './IframeFeatureView'

jest.mock('../ApplicationProvider', () => {
  const application = {
    subscriptions: { addEventObserver: () => () => {} },
    isNativeMobileWeb: () => false,
  }
  return { useApplication: () => application }
})
jest.mock('./pluginsSameOrigin', () => ({
  usePluginsSameOriginConfig: () => undefined,
  rewriteComponentUrlForSameOrigin: (url: string) => url,
}))

const viewer = () =>
  ({
    identifier: 'sheet-viewer',
    url: '/sheets/index.html',
    getComponentOrFeatureItem: () => ({ displayName: 'Spreadsheet', uniqueIdentifier: { value: 'sheet' } }),
    getFeatureStatus: () => FeatureStatus.Entitled,
    getError: () => undefined,
    shouldRender: () => true,
    setReadonly: jest.fn(),
    addEventObserver: () => () => {},
    addActionObserver: () => () => {},
    setWindow: jest.fn(),
  }) as unknown as ComponentViewerInterface

let root: Root | undefined
function mount(element: ReactElement) {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() => root!.render(element))
  return container
}
function unmount() {
  act(() => root?.unmount())
  root = undefined
}
beforeEach(() => {
  jest.useFakeTimers()
})
afterEach(() => {
  unmount()
  document.body.replaceChildren()
  jest.useRealTimers()
})

it('lets a slow frame finish and keeps an explicit retry available while it loads', () => {
  const componentViewer = viewer()
  const onLoad = jest.fn()
  const requestReload = jest.fn()
  const container = mount(
    <IframeFeatureView componentViewer={componentViewer} requestReload={requestReload} onLoad={onLoad} />,
  )
  const iframe = container.querySelector('iframe')!
  act(() => {
    jest.advanceTimersByTime(5000)
  })
  const retry = container.querySelector('button')!
  expect(retry.textContent).toBe('Reload')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(requestReload).not.toHaveBeenCalled()
  expect(container.querySelector('iframe')).toBe(iframe)
  act(() => retry.click())
  expect(requestReload).toHaveBeenCalledWith(componentViewer)
  act(() => {
    iframe.dispatchEvent(new Event('load'))
  })
  act(() => {
    jest.advanceTimersByTime(100)
  })
  expect(componentViewer.setWindow).toHaveBeenCalledWith(iframe.contentWindow)
  expect(onLoad).toHaveBeenCalledTimes(1)
  expect(container.querySelector('button')).toBeNull()
})

it('cancels the pending load callback when switching away', () => {
  const onLoad = jest.fn()
  const container = mount(<IframeFeatureView componentViewer={viewer()} onLoad={onLoad} />)
  act(() => {
    container.querySelector('iframe')!.dispatchEvent(new Event('load'))
  })
  unmount()
  act(() => {
    jest.advanceTimersByTime(5000)
  })
  expect(onLoad).not.toHaveBeenCalled()
})
