/** @jest-environment jsdom */

import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { WebApplication } from '@/Application/WebApplication'
import PdfPreview, { PdfPage } from './PdfPreview'
import { getPdfjs } from './pdfjs'
import { ServerOcrResponseError } from './pdfOcr'
import { runPdfOcr } from './runPdfOcr'
import { runServerPdfOcr } from './runServerPdfOcr'
import { PdfOcrPageRenderError, renderPdfOcrPage } from './renderPdfOcrPage'

jest.mock('@/Components/Spinner/Spinner', () => ({ __esModule: true, default: () => 'spinner' }))
jest.mock('./pdfjs', () => ({ getPdfjs: jest.fn() }))
jest.mock('./runPdfOcr', () => ({ runPdfOcr: jest.fn() }))
jest.mock('./runServerPdfOcr', () => ({ runServerPdfOcr: jest.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('PdfPage viewport loading', () => {
  let container: HTMLElement
  let root: Root
  let originalIntersectionObserver: typeof IntersectionObserver | undefined
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext
  let renderPage: jest.Mock
  let page: import('pdfjs-dist').PDFPageProxy
  let pdfjs: { TextLayer: new () => { render: () => Promise<void>; cancel: () => void } }

  beforeAll(() => {
    initializeI18n()
  })

  beforeEach(async () => {
    await changeLanguage('en-US')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    originalIntersectionObserver = globalThis.IntersectionObserver
    originalGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = jest.fn(
      () => ({}),
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext
    renderPage = jest.fn(() => ({ promise: Promise.resolve(), cancel: jest.fn() }))
    page = {
      pageNumber: 1,
      getViewport: jest.fn(() => ({ width: 100, height: 120 })),
      getTextContent: jest.fn(async () => ({ items: [] })),
      render: renderPage,
      streamTextContent: jest.fn(() => ({})),
    } as unknown as import('pdfjs-dist').PDFPageProxy
    pdfjs = {
      TextLayer: class {
        render = jest.fn(async () => undefined)
        cancel = jest.fn()
      },
    }
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    HTMLCanvasElement.prototype.getContext = originalGetContext
    ;(globalThis as { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver =
      originalIntersectionObserver
  })

  const render = async () => {
    await act(async () => {
      root.render(
        createElement(PdfPage, {
          pdfjs,
          page,
          pageNumber: 1,
          scale: 1,
          searchQuery: '',
          matchCase: false,
          isActiveMatchPage: false,
          registerContainer: jest.fn(),
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  it('allows manual page loading and ignores a later observer callback', async () => {
    let intersectionCallback!: IntersectionObserverCallback
    const disconnect = jest.fn()
    ;(globalThis as { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver = class {
      readonly root = null
      readonly rootMargin = '800px 0px'
      readonly thresholds = [0]
      constructor(callback: IntersectionObserverCallback) {
        intersectionCallback = callback
      }
      observe = jest.fn()
      disconnect = disconnect
      unobserve = jest.fn()
      takeRecords = jest.fn(() => [])
    } as unknown as typeof IntersectionObserver

    await render()
    expect(renderPage).not.toHaveBeenCalled()

    const loadButton = container.querySelector('button')!
    expect(loadButton.textContent).toBe('Load PDF page 1')
    await act(() => changeLanguage('pt-PT'))
    expect(loadButton.textContent).toBe('Carregar página 1 do PDF')
    expect(renderPage).not.toHaveBeenCalled()
    await act(async () => {
      loadButton.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(renderPage).toHaveBeenCalledTimes(1)
    expect(disconnect).toHaveBeenCalledTimes(1)

    await act(async () => {
      intersectionCallback(
        [{ isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      )
      await Promise.resolve()
    })
    expect(renderPage).toHaveBeenCalledTimes(1)
  })

  it('fails open when IntersectionObserver is unavailable', async () => {
    ;(globalThis as { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver = undefined

    await render()

    expect(renderPage).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['PasswordException', 'This PDF requires a password.', 'Este PDF requer uma palavra-passe.'],
    ['InvalidPDFException', 'This file could not be read as a PDF.', 'Não foi possível ler este ficheiro como PDF.'],
  ])('localizes a %s without retrying PDF parsing on a language change', async (name, english, portuguese) => {
    const getDocument = jest.fn(() => ({
      promise: Promise.reject(Object.assign(new Error('PDF.js internal detail'), { name })),
      destroy: jest.fn(),
    }))
    jest.mocked(getPdfjs).mockReturnValue({ ...pdfjs, getDocument } as unknown as ReturnType<typeof getPdfjs>)
    const logError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await act(async () => root.render(createElement(PdfPreview, { bytes: new Uint8Array([1]) })))
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(english)
      await act(() => changeLanguage('pt-PT'))
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(portuguese)
      expect(getDocument).toHaveBeenCalledTimes(1)
    } finally {
      logError.mockRestore()
    }
  })

  it('accepts localized page digits and keeps an unsubmitted page number through a language change', async () => {
    const getDocument = jest.fn(() => ({
      promise: Promise.resolve({ numPages: 3, getPage: async () => page }),
      destroy: jest.fn(),
    }))
    jest.mocked(getPdfjs).mockReturnValue({ ...pdfjs, getDocument } as unknown as ReturnType<typeof getPdfjs>)
    await act(async () => root.render(createElement(PdfPreview, { bytes: new Uint8Array([1]) })))

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Page number"]')!
    const targetPage = container.querySelector<HTMLElement>('[data-pdf-page="2"]')!
    const scrollToTarget = jest.fn()
    targetPage.scrollIntoView = scrollToTarget
    await act(() => changeLanguage('ar'))
    const digits = new Intl.NumberFormat('ar')
    expect(input.value).toBe(digits.format(1))
    expect(input.parentElement?.textContent).toContain(digits.format(3))

    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => input.focus())
    for (const [typed, expected] of [
      ['３', 3],
      ['۱', 1],
      ['٢', 2],
    ] as const) {
      act(() => {
        setInputValue.call(input, typed)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(input.value).toBe(digits.format(expected))
    }
    expect(scrollToTarget).not.toHaveBeenCalled()

    await act(() => changeLanguage('en-US'))
    expect(container.querySelector('input[aria-label="Page number"]')).toBe(input)
    expect(input.value).toBe('2')
    expect(document.activeElement).toBe(input)
    act(() => input.blur())
    expect(scrollToTarget).toHaveBeenCalledTimes(1)
    expect(container.querySelector('button[aria-label="Previous page"]')?.matches(':disabled')).toBe(false)
    expect(getDocument).toHaveBeenCalledTimes(1)
  })

  it('updates the visible and accessible server OCR disclosures before any upload', async () => {
    const ocrConfigRequest = jest.fn(async () => ({ clientOcrEnabled: true, available: true, defaultLanguage: 'eng' }))
    const application = { ocrConfigRequest } as unknown as WebApplication
    const getDocument = jest.fn(() => ({
      promise: Promise.resolve({ numPages: 1, getPage: async () => page }),
      destroy: jest.fn(),
    }))
    jest.mocked(getPdfjs).mockReturnValue({ ...pdfjs, getDocument } as unknown as ReturnType<typeof getPdfjs>)

    await act(async () => root.render(createElement(PdfPreview, { application, bytes: new Uint8Array([1]) })))
    const button = container.querySelector('button[aria-label^="Run OCR on the server"]')!
    const highlightedDisclosure = [...container.querySelectorAll('strong')].find(
      (element) => element.textContent === 'leaves end-to-end encryption',
    )!
    expect(button).not.toBeNull()
    expect(highlightedDisclosure).toBeDefined()

    for (const [locale, action, disclosure, readable] of [
      [
        'ko',
        '서버에서 OCR 실행',
        '전송에는 종단 간 암호화가 적용되지 않습니다.',
        '서버와 서버를 관리하는 사람이 내용을 읽을 수 있습니다.',
      ],
      [
        'ru',
        'Распознать на сервере',
        'без сквозного шифрования',
        'Сервер и те, кто им управляет, могут прочитать их содержимое.',
      ],
      ['zh-CN', '在服务器上运行 OCR', '此传输不受端到端加密保护。', '服务器及其管理者可以读取内容。'],
    ] as const) {
      await act(() => changeLanguage(locale))
      expect(button.textContent).toBe(action)
      expect(highlightedDisclosure.textContent).toBe(disclosure)
      expect(highlightedDisclosure.parentElement?.textContent).toContain(readable)
    }

    expect(button.getAttribute('aria-label')).toBe(
      '在服务器上运行 OCR（将页面图像发送到服务器，传输不受端到端加密保护）',
    )
    expect(ocrConfigRequest).toHaveBeenCalledTimes(1)
    expect(getDocument).toHaveBeenCalledTimes(1)
    expect(runServerPdfOcr).not.toHaveBeenCalled()
  })

  it('identifies the affected page when OCR cannot render it', async () => {
    const cause = new Error('Canvas failed')
    renderPage.mockReturnValueOnce({ promise: Promise.reject(cause) })

    await expect(renderPdfOcrPage(page, 2)).rejects.toMatchObject({
      pageNumber: 1,
      cause,
    })
  })

  it('carries the recognized issue data from the OCR response to the preview', async () => {
    const runner = jest.requireActual<typeof import('./runServerPdfOcr')>('./runServerPdfOcr')
    const canvasData = jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,abc')
    const error = { tag: 'ocr-image-too-large', params: { page: 1, bytes: 99, limit: 10 } }
    try {
      await expect(
        runner.runServerPdfOcr({
          pages: [page],
          language: 'eng',
          post: async () => ({ status: 413, ok: false, data: { error } }),
        }),
      ).rejects.toMatchObject({ status: 413, ...error })
    } finally {
      canvasData.mockRestore()
    }
  })

  it.each([
    {
      button: 'Extract text with OCR in your browser',
      operation: runPdfOcr,
      error: new PdfOcrPageRenderError(7, new Error('Canvas failed')),
      english: 'Could not prepare PDF page 7 for text recognition.',
      portuguese: 'Não foi possível preparar a página 7 do PDF para o reconhecimento de texto.',
      showDetails: false,
    },
    {
      button: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
      operation: runServerPdfOcr,
      error: new PdfOcrPageRenderError(7, new Error('Canvas failed')),
      english: 'Could not prepare PDF page 7 for text recognition.',
      portuguese: 'Não foi possível preparar a página 7 do PDF para o reconhecimento de texto.',
      showDetails: false,
    },
    {
      button: 'Extract text with OCR in your browser',
      operation: runPdfOcr,
      error: new Error('Engine failed\nwith status 3'),
      english: 'OCR failed. The language data may have failed to download.',
      portuguese: 'O OCR falhou. Os dados de idioma podem não ter sido transferidos.',
      showDetails: false,
    },
    {
      button: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
      operation: runServerPdfOcr,
      error: new Error('Engine failed\nwith status 3'),
      english: 'Server OCR failed.',
      portuguese: 'O OCR no servidor falhou.',
      showDetails: true,
    },
    {
      button: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
      operation: runServerPdfOcr,
      error: new ServerOcrResponseError(
        403,
        'ocr-server-not-allowed',
        'Server-side OCR is not enabled for your account.',
      ),
      english: 'Server OCR is unavailable for your account.',
      portuguese: 'O OCR no servidor não está disponível para a sua conta.',
      showDetails: false,
    },
    {
      button: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
      operation: runServerPdfOcr,
      error: new ServerOcrResponseError(502),
      english: 'The OCR request failed (HTTP 502).',
      portuguese: 'O pedido de OCR falhou (HTTP 502).',
      showDetails: false,
    },
    {
      button: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
      operation: runServerPdfOcr,
      error: new ServerOcrResponseError(403, 'ocr-server-disabled', 'Server-side OCR is disabled on this server.'),
      english: 'OCR is disabled on this server.',
      portuguese: 'O OCR está desativado neste servidor.',
      showDetails: false,
    },
    {
      button: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
      operation: runServerPdfOcr,
      error: new ServerOcrResponseError(413, undefined, 'Too many pages.'),
      english: 'The pages exceeded the server’s OCR limits or contained an empty image.',
      portuguese: 'As páginas ultrapassaram os limites de OCR do servidor ou continham uma imagem vazia.',
      showDetails: false,
    },
    {
      button: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
      operation: runServerPdfOcr,
      error: new ServerOcrResponseError(400, undefined, 'Missing image for page at index 6.'),
      english: 'Page 7 has no image for OCR.',
      portuguese: 'A página 7 não tem uma imagem para reconhecer.',
      showDetails: false,
    },
    {
      button: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
      operation: runServerPdfOcr,
      error: new ServerOcrResponseError(413, 'ocr-too-many-pages', undefined, { count: 15, limit: 10 }),
      english: 'The request included 15 pages. The server allows up to 10 per request.',
      portuguese: 'O pedido incluiu 15 páginas. O servidor permite até 10 por pedido.',
      showDetails: false,
    },
  ])('relocalizes this visible OCR error: $english', async (scenario) => {
    const app = {
      ocrConfigRequest: jest.fn(async () => ({ clientOcrEnabled: true, available: true, defaultLanguage: 'eng' })),
    } as unknown as WebApplication
    const loadingTask = {
      promise: Promise.resolve({ numPages: 1, getPage: async () => page }),
      destroy: jest.fn(),
    }
    jest.mocked(getPdfjs).mockReturnValue({
      ...pdfjs,
      getDocument: () => loadingTask,
    } as unknown as ReturnType<typeof getPdfjs>)
    const operation = jest.mocked(scenario.operation)
    operation.mockRejectedValueOnce(scenario.error)
    const logError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await act(async () => root.render(createElement(PdfPreview, { application: app, bytes: new Uint8Array([1]) })))
      const trigger = [...container.querySelectorAll('button')].find(
        (button) => button.getAttribute('aria-label') === scenario.button,
      )
      expect(trigger).toBeDefined()
      await act(async () => trigger?.click())
      const notice = container.querySelector('[role="alert"]')
      expect(notice?.textContent).toBe(scenario.english)
      const details = notice?.parentElement?.querySelector('details')
      if (scenario.showDetails) {
        expect(details?.open).toBe(false)
        expect(details?.querySelector('summary')?.textContent).toBe('Technical details')
        expect(details?.querySelector('bdi')?.textContent).toBe('Engine failed with status 3')
        act(() => details?.querySelector('summary')?.click())
        expect(details?.open).toBe(true)
      } else {
        expect(details).toBeNull()
      }

      await act(() => changeLanguage('pt-PT'))
      expect(container.querySelector('[role="alert"]')).toBe(notice)
      expect(notice?.textContent).toBe(scenario.portuguese)
      if (scenario.showDetails) {
        expect(details?.querySelector('summary')?.textContent).toBe('Detalhes técnicos')
        expect(details?.querySelector('bdi')?.textContent).toBe('Engine failed with status 3')
        expect(details?.open).toBe(true)
      }
      expect(operation).toHaveBeenCalledTimes(1)
    } finally {
      logError.mockRestore()
    }
  })
})
