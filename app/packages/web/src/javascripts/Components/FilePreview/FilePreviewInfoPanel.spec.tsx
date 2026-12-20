/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import type { FileItem } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import FilePreviewInfoPanel from './FilePreviewInfoPanel'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('@/Components/Icon/Icon', () => () => null)

const createFile = (description?: string) =>
  ({
    uuid: 'file-1',
    mimeType: 'text/plain',
    decryptedSize: 1536,
    encryptedSize: 2304,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    userModifiedDate: new Date('2026-01-02T00:00:00.000Z'),
    description,
  }) as FileItem

let container: HTMLElement
let root: Root

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('FilePreviewInfoPanel description', () => {
  it('renders the optional description as inert, whitespace-preserving text', () => {
    const description = 'First line\n<img src=x onerror=alert(1)>'

    act(() => root.render(createElement(FilePreviewInfoPanel, { file: createFile(description) })))

    const paragraph = container.querySelector('p')
    expect(paragraph?.textContent).toBe(description)
    expect(paragraph?.className).toContain('whitespace-pre-wrap')
    expect(container.querySelector('img')).toBeNull()
  })

  it('omits the description row for legacy files without the optional field', () => {
    act(() => root.render(createElement(FilePreviewInfoPanel, { file: createFile() })))

    expect(container.querySelector('p')).toBeNull()
  })
})

it('formats both timestamps in the active interface language', async () => {
  const file = createFile()
  act(() => root.render(createElement(FilePreviewInfoPanel, { file })))
  expect(container.textContent).toContain(file.created_at.toLocaleString('en-US'))
  await act(() => changeLanguage('ja'))
  expect(container.textContent).toContain(file.created_at.toLocaleString('ja'))
  expect(container.textContent).toContain(file.userModifiedDate.toLocaleString('ja'))
  expect(container.textContent).not.toContain(file.created_at.toLocaleString('en-US'))
})

it('formats encrypted and decrypted sizes in the selected language', async () => {
  act(() => root.render(createElement(FilePreviewInfoPanel, { file: createFile() })))
  expect(container.textContent).toContain('1.50')
  expect(container.textContent).toContain('2.25')
  await act(() => changeLanguage('fr'))
  expect(container.textContent).toContain('1,50')
  expect(container.textContent).toContain('2,25')
  expect(container.textContent).toContain('ko')
})

it('relabels file metadata in place and isolates MIME types and identifiers from right-to-left labels', async () => {
  const file = createFile()
  act(() => root.render(createElement(FilePreviewInfoPanel, { file })))
  const [type, identifier] = container.querySelectorAll('bdi')

  for (const [locale, decrypted, modified] of [
    ['ko', '복호화 후 크기:', '마지막 수정일:'],
    ['ru', 'Размер после расшифровки:', 'Последнее изменение:'],
    ['zh-CN', '解密后大小：', '最后修改时间：'],
    ['ar', 'الحجم بعد فك التشفير:', 'آخر تعديل:'],
  ] as const) {
    await act(() => changeLanguage(locale))
    expect(container.textContent).toContain(decrypted)
    expect(container.textContent).toContain(modified)
  }

  expect(Array.from(container.querySelectorAll('bdi'))).toEqual([type, identifier])
  expect(type.textContent).toBe(file.mimeType)
  expect(identifier.textContent).toBe(file.uuid)
  expect(type.dir).toBe('ltr')
  expect(identifier.dir).toBe('ltr')
})
