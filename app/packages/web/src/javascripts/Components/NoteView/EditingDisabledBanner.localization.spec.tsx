/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import ListItemFlagIcons from '@/Components/ContentListView/ListItemFlagIcons'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import EditingDisabledBanner from './EditingDisabledBanner'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the locked-note banner and list tooltip without replacing the banner action', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const allowEditing = jest.fn()

  try {
    act(() => {
      root.render(
        <>
          <EditingDisabledBanner onClick={allowEditing} noteLocked />
          <ListItemFlagIcons item={{ locked: true, archived: false, pinned: false, starred: false, trashed: false }} />
        </>,
      )
    })
    const banner = host.firstElementChild as HTMLElement
    const flag = host.querySelector('[title="Editing Disabled"]')
    expect(banner.textContent).toBe('Editing Disabled')
    expect(flag).not.toBeNull()

    for (const [locale, status] of [
      ['ko', '편집이 비활성화됨'],
      ['ru', 'Редактирование отключено'],
      ['zh-CN', '编辑已禁用'],
    ] as const) {
      await act(() => changeLanguage(locale))
      expect(banner.textContent).toBe(status)
      expect(flag?.getAttribute('title')).toBe(status)
    }

    act(() => banner.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
    expect(banner.textContent).toBe('允许编辑')
    await act(() => changeLanguage('pt-PT'))
    expect(host.firstElementChild).toBe(banner)
    expect(banner.textContent).toBe('Permitir edição')

    act(() => banner.click())
    expect(allowEditing).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
