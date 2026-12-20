/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { TrustedContactInterface } from '@standardrednotes/models'
import LastEditedByBadge from './LastEditedByBadge'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
jest.mock('../Icon/Icon', () => ({ __esModule: true, default: () => null }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('retains the attribution slot when empty and exposes full names despite visual truncation', () => {
  const container = document.createElement('div'),
    root = createRoot(container)
  const measure = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 43 } as DOMRect)
  const contact = { name: 'A very long collaborator name', uuid: 'alice' } as TrustedContactInterface
  try {
    act(() => root.render(createElement(LastEditedByBadge, { contact })))
    const badge = container.querySelector('[data-last-edited-badge]')!
    expect(badge.getAttribute('title')).toBe('lastEditedBy: A very long collaborator name')
    expect(badge.textContent).toBe(contact.name)
    act(() => root.render(createElement(LastEditedByBadge)))
    expect(container.querySelector('[data-last-edited-badge]')).toBe(badge)
    expect(badge.getAttribute('aria-hidden')).toBe('true')
    expect(badge.textContent).toBe('')
    expect(badge.getAttribute('title')).toBeNull()
    expect((badge as HTMLElement).style.width).toBe('43px')
    act(() =>
      root.render(createElement(LastEditedByBadge, { contact: { name: 'Jo', uuid: 'jo' } as TrustedContactInterface })),
    )
    expect((badge as HTMLElement).style.width).toBe('')
    expect(badge.classList.contains('w-auto')).toBe(true)
    expect(badge.classList.contains('w-24')).toBe(false)
  } finally {
    act(() => root.unmount())
    measure.mockRestore()
  }
})

it('only measures attribution when its displayed content changes, not on contact model refreshes', () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  const measure = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 43 } as DOMRect)
  const renderContact = (name: string) =>
    act(() =>
      root.render(createElement(LastEditedByBadge, { contact: { name, uuid: 'alice' } as TrustedContactInterface })),
    )
  try {
    renderContact('Alice')
    for (let refresh = 0; refresh < 100; refresh++) {
      renderContact('Alice')
    }
    expect(measure).toHaveBeenCalledTimes(1)
    renderContact('Alice Updated')
    expect(measure).toHaveBeenCalledTimes(2)
    act(() => root.render(createElement(LastEditedByBadge)))
    expect(measure).toHaveBeenCalledTimes(2)
    renderContact('Alice Updated')
    expect(measure).toHaveBeenCalledTimes(3)
  } finally {
    act(() => root.unmount())
    measure.mockRestore()
  }
})
