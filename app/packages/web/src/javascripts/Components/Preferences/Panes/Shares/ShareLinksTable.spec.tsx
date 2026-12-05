/** @jest-environment jsdom */
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import ShareLinksTable, { ShareLinkRow } from './ShareLinksTable'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const now = Date.parse('2026-11-29T12:00:00Z')
const share = (index: number, patch: Partial<ShareLinkRow> = {}): ShareLinkRow => ({
  uuid: `share-${index}`,
  nickname: `Document ${index}`,
  type: 'note',
  revoked: false,
  createdAt: new Date(now - index * 60_000).toISOString(),
  ...patch,
})
let container: HTMLDivElement, root: Root
beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})
const rows = () => [...container.querySelectorAll('tbody tr')]
const click = (text: string) =>
  act(() => {
    const button = [...container.querySelectorAll('button')].find((button) => button.textContent?.startsWith(text))!
    button.click()
  })
const change = (label: string, value: string) =>
  act(() => {
    const field = container.querySelector(`[aria-label="${label}"]`) as HTMLInputElement | HTMLSelectElement
    const prototype = field.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, value)
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })

it('preserves filters, entered text and revoke targets when translating a mounted history table', async () => {
  const onRevoke = jest.fn()
  act(() =>
    root.render(createElement(ShareLinksTable, { shares: [share(1), share(2, { type: 'tag' })], now, onRevoke })),
  )
  change('Share link type', 'note')
  change('Search share links', 'Document')
  const search = container.querySelector<HTMLInputElement>('input[type=search]')!
  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('input[type=search]')).toBe(search)
  expect(search.value).toBe('Document')
  expect(search.getAttribute('aria-label')).toBe('Pesquisar ligações de partilha')
  const type = container.querySelector<HTMLSelectElement>('select[aria-label="Tipo de ligação de partilha"]')!
  expect(type.value).toBe('note')
  expect(type.selectedOptions[0].textContent).toBe('Nota')
  expect(rows()).toHaveLength(1)
  expect(rows()[0].textContent).toContain('Document 1')
  expect(rows()[0].textContent).toContain(new Date(now - 60_000).toLocaleString('pt-PT'))
  act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Revogar Document 1"]')!.click())
  expect(onRevoke).toHaveBeenCalledWith('share-1')
})

it('combines status, type, policy and search filters, with clear filters restoring history', () => {
  const shares = [
    share(1),
    share(2, { type: 'tag', oneTimeView: true }),
    share(3, { viewExpiresMinutes: 5, firstOpenedAt: new Date(now - 600_000).toISOString() }),
    share(4, { revoked: true }),
    share(5, { oneTimeView: true, firstOpenedAt: new Date(now).toISOString() }),
  ]
  act(() => root.render(createElement(ShareLinksTable, { shares, now, onRevoke: jest.fn() })))
  expect(rows()).toHaveLength(5)
  click('Active (2)')
  expect(rows()).toHaveLength(2)
  change('Share link type', 'tag')
  change('Share link access policy', 'one-time')
  expect(rows()).toHaveLength(1)
  change('Search share links', 'missing')
  expect(rows()).toHaveLength(0)
  expect(container.textContent).toContain('No links match')
  click('Clear filters')
  change('Search share links', 'share-4')
  expect(rows()[0].textContent).toContain('Revoked')
  click('Clear filters')
  click('Used once (1)')
  expect(rows()[0].textContent).toContain('Document 5')
  click('Expired (1)')
  expect(rows()[0].textContent).toContain('Document 3')
})

it('paginates, sorts and resets the page on filtering; revokes only active rows by ID', () => {
  const onRevoke = jest.fn(),
    shares = Array.from({ length: 43 }, (_, i) => share(i))
  act(() => root.render(createElement(ShareLinksTable, { shares, now, onRevoke })))
  expect(rows()).toHaveLength(20)
  click('Next')
  expect(rows()[0].textContent).toContain('Document 20')
  change('Search share links', 'Document 42')
  expect(rows()).toHaveLength(1)
  expect(container.textContent).toContain('Page 1 of 1')
  act(() => (container.querySelector('button[aria-label="Revoke Document 42"]') as HTMLButtonElement).click())
  expect(onRevoke).toHaveBeenCalledWith('share-42')
  click('Clear filters')
  change('Sort share links', 'oldest')
  expect(rows()[0].textContent).toContain('Document 42')
  change('Share links per page', '50')
  expect(rows()).toHaveLength(43)
  act(() => root.render(createElement(ShareLinksTable, { shares: [share(1, { revoked: true })], now, onRevoke })))
  expect(container.querySelector('button[aria-label^="Revoke "]')).toBeNull()
})
