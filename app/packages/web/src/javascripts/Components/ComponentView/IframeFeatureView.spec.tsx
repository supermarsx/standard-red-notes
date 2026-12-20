/** @jest-environment jsdom */
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  ComponentViewerError,
  FeatureStatus,
  NativeFeatureIdentifier,
  type ComponentViewerInterface,
} from '@standardrednotes/snjs'
import IframeFeatureView from './IframeFeatureView'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import PlainNotePreview from '@/Components/ContentListView/PlainNotePreview'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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

const viewer = (
  featureIdentifier = 'org.standardnotes.standard-sheets',
  deprecated = false,
  deprecationMessage?: string,
) =>
  ({
    identifier: 'sheet-viewer',
    url: '/sheets/index.html',
    getComponentOrFeatureItem: () => ({
      displayName: 'Spreadsheet',
      uniqueIdentifier: { value: 'sheet' },
      featureIdentifier,
      featureDescription: { deprecated },
      deprecationMessage,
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
beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})
afterEach(() => {
  unmount()
  document.body.replaceChildren()
  jest.useRealTimers()
})

it('sends the writing direction and import notices to the same spreadsheet when the language changes', async () => {
  const container = mount(<IframeFeatureView componentViewer={viewer()} />)
  const iframe = container.querySelector('iframe')!
  expect(new URL(iframe.src).hash).toBe('#srn-sheets-locale=en-US')
  expect(iframe.title).toBe('Spreadsheet')
  expect(iframe.textContent?.trim()).toBe('Loading Spreadsheet…')
  const send = jest.spyOn(iframe.contentWindow!, 'postMessage')
  try {
    act(() => {
      iframe.dispatchEvent(new Event('load'))
    })
    await act(() => changeLanguage('ar'))
    expect(new URL(iframe.src).hash).toBe('#srn-sheets-locale=en-US')
    expect(iframe.title).toBe('جدول بيانات')
    expect(iframe.textContent?.trim()).toBe('جارٍ تحميل جدول بيانات…')
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: 'sn-sheets-direction',
        language: 'ar',
        direction: 'rtl',
        importOverwrite: expect.stringContaining('الاستيراد'),
        importSize: expect.stringContaining('Excel'),
        imageSaveError: 'تعذّر حفظ الصورة في جدول البيانات. حاول إدراجها مرة أخرى.',
      }),
      '*',
    )
    await act(() => changeLanguage('en-US'))
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: 'sn-sheets-direction',
        language: 'en-US',
        direction: 'ltr',
        importOverwrite: 'Importing will replace all existing spreadsheet data. Continue?',
      }),
      '*',
    )
    expect(container.querySelector('iframe')).toBe(iframe)
  } finally {
    send.mockRestore()
    await act(() => changeLanguage('en'))
  }
})

it('preserves the display name for an extension outside the editor catalogue', async () => {
  const componentViewer = viewer('com.example.custom-editor')
  const container = mount(<IframeFeatureView componentViewer={componentViewer} />)
  const iframe = container.querySelector('iframe')!
  try {
    await act(() => changeLanguage('fr'))
    expect(container.querySelector('iframe')).toBe(iframe)
    expect(iframe.title).toBe('Spreadsheet')
    expect(iframe.textContent?.trim()).toBe('Chargement de Spreadsheet…')
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it.each([
  {
    featureIdentifier: NativeFeatureIdentifier.TYPES.DeprecatedBoldEditor,
    deprecated: false,
    deprecationMessage: undefined,
  },
  { featureIdentifier: 'com.example.flagged-editor', deprecated: true, deprecationMessage: undefined },
  {
    featureIdentifier: 'com.example.custom-editor',
    deprecated: false,
    deprecationMessage: 'Publisher notice: use Custom Editor 2.',
  },
])(
  'localizes a deprecation warning without reloading $featureIdentifier',
  async ({ featureIdentifier, deprecated, deprecationMessage }) => {
    const componentViewer = viewer(featureIdentifier, deprecated, deprecationMessage)
    const requestReload = jest.fn()
    const container = mount(<IframeFeatureView componentViewer={componentViewer} requestReload={requestReload} />)
    const frame = container.querySelector('iframe')
    const notice = [...container.querySelectorAll('[role="status"]')].find((element) =>
      element.textContent?.includes('This extension is deprecated.'),
    )!
    expect(notice).toBeDefined()
    const publisherNote = notice.querySelector('[dir="auto"]')
    expect(publisherNote?.textContent).toBe(deprecationMessage)
    try {
      await act(() => changeLanguage('fr'))
      expect(notice.textContent).toContain('Cette extension est obsolète.')
      expect(publisherNote?.textContent).toBe(deprecationMessage)
      expect(container.querySelector('iframe')).toBe(frame)
      const dismiss = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Ignorer')
      expect(dismiss).toBeDefined()
      act(() => dismiss?.click())
      expect(notice.isConnected).toBe(false)
      expect(container.querySelector('iframe')).toBe(frame)
      expect(requestReload).not.toHaveBeenCalled()
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  },
)

it('relabels saved spreadsheet previews without changing identical text from a plain note', async () => {
  const preview = 'Created with Secure Spreadsheets'
  const container = mount(
    <>
      <div data-sheets-preview>
        <PlainNotePreview editorIdentifier="org.standardnotes.standard-sheets" preview={preview} />
      </div>
      <div data-plain-preview>
        <PlainNotePreview preview={preview} />
      </div>
    </>,
  )

  try {
    expect(container.querySelector('[data-sheets-preview]')?.textContent).toBe('Created with Standard Sheets')
    await act(() => changeLanguage('fr'))
    expect(container.querySelector('[data-sheets-preview]')?.textContent).toBe('Créé avec Standard Sheets')
    expect(container.querySelector('[data-plain-preview]')?.textContent).toBe(preview)
  } finally {
    await act(() => changeLanguage('en-US'))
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
      expect(container.textContent).toContain('Folha de cálculo')
    }
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})
