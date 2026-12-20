/**
 * @jest-environment jsdom
 *
 * UI-render guard for the ImportModal InitialPage import-source additions (t46):
 * the Word and OpenDocument import buttons must actually render.
 * This repo has twice shipped menu/toolbar entries that were silently filtered
 * out of the DOM (MEMORY: "verify UI render paths"), so we render the real
 * component and assert both buttons are present.
 */
import { createElement, act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { FeatureStatus } from '@standardrednotes/snjs'
import ApplicationProvider from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import InitialPage from './InitialPage'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeFakeApp = () =>
  ({
    features: {
      getFeatureStatus: () => FeatureStatus.Entitled,
    },
    showPremiumModal: () => undefined,
    addEventObserver: () => () => undefined,
  }) as never

let container: HTMLElement
let root: Root

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const render = (selectFiles: (service?: string) => Promise<void> = () => Promise.resolve()) => {
  act(() => {
    root.render(
      createElement(ApplicationProvider, {
        application: makeFakeApp(),
        children: createElement(InitialPage, {
          setFiles: () => undefined,
          selectFiles,
        }),
      }),
    )
  })
}

describe('ImportModal InitialPage docx/odt sources', () => {
  it('renders the Word document import button', () => {
    render()
    expect(container.textContent).toContain('Word document (.docx)')
  })

  it('renders the OpenDocument text import button', () => {
    render()
    expect(container.textContent).toContain('OpenDocument text (.odt)')
  })

  it('renders the Super note and HTML sources', () => {
    render()
    expect(container.textContent).toContain('Super note (JSON)')
    expect(container.textContent).toContain('HTML')
  })

  it('updates format labels while retaining the import actions', async () => {
    const selectFiles = jest.fn(async (_service?: string) => undefined)
    render(selectFiles)
    const wordButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Word document (.docx)',
    )
    expect(wordButton).toBeDefined()
    try {
      await act(() => changeLanguage('fr'))
      expect(wordButton?.textContent).toBe('Document Word (.docx)')
      expect(container.textContent).toContain('Texte OpenDocument (.odt)')
      expect(container.textContent).toContain('Note Super (JSON)')
      await act(async () => wordButton?.click())
      expect(selectFiles).toHaveBeenCalledWith('docx')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})
