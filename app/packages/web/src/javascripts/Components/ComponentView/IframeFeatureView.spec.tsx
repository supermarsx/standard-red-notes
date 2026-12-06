/** @jest-environment jsdom */
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ComponentViewerError, FeatureStatus, type ComponentViewerInterface } from '@standardnotes/snjs'
import IframeFeatureView from './IframeFeatureView'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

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

const viewer = (featureIdentifier = 'org.standardnotes.standard-sheets') =>
  ({
    identifier: 'sheet-viewer',
    url: '/sheets/index.html',
    getComponentOrFeatureItem: () => ({
      displayName: 'Spreadsheet',
      uniqueIdentifier: { value: 'sheet' },
      featureIdentifier,
    }),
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
beforeAll(() => {
  initializeI18n()
})
afterEach(() => {
  unmount()
  document.body.replaceChildren()
  jest.useRealTimers()
})

it('sends the active writing direction to the same loaded spreadsheet as the interface language changes', async () => {
  const container = mount(<IframeFeatureView componentViewer={viewer()} />)
  const iframe = container.querySelector('iframe')!
  const send = jest.spyOn(iframe.contentWindow!, 'postMessage')
  try {
    act(() => {
      iframe.dispatchEvent(new Event('load'))
    })
    await act(() => changeLanguage('ar'))
    expect(send).toHaveBeenLastCalledWith({ type: 'sn-sheets-direction', language: 'ar', direction: 'rtl' }, '*')
    await act(() => changeLanguage('en-US'))
    expect(send).toHaveBeenLastCalledWith({ type: 'sn-sheets-direction', language: 'en-US', direction: 'ltr' }, '*')
    expect(container.querySelector('iframe')).toBe(iframe)
  } finally {
    send.mockRestore()
    await act(() => changeLanguage('en'))
  }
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

it.each([
  [
    ComponentViewerError.OfflineRestricted,
    'This extension is set to run locally',
    'Esta extensão está configurada para funcionar localmente',
  ],
  [ComponentViewerError.MissingUrl, 'This extension is missing its URL.', 'O URL desta extensão está em falta.'],
])('relabels the %s notice without loading a frame or changing the component', async (error, en, pt) => {
  await act(() => changeLanguage('en-US'))
  const componentViewer = { ...viewer(), getError: () => error, shouldRender: () => false }
  const requestReload = jest.fn()
  const container = mount(<IframeFeatureView componentViewer={componentViewer} requestReload={requestReload} />)

  try {
    expect(container.textContent).toContain(en)
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain(pt)
    expect(container.querySelector('iframe')).toBeNull()
    expect(componentViewer.setWindow).not.toHaveBeenCalled()
    expect(requestReload).not.toHaveBeenCalled()
    if (error === ComponentViewerError.MissingUrl) {
      expect(container.textContent).toContain('Spreadsheet')
    }
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})
