/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { ApplicationDescriptor } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import WorkspaceMenuItem from './WorkspaceMenuItem'

jest.mock('@/Components/Icon/Icon', () => () => null)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('localizes workspace actions and the active rename field without changing its value', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const descriptor: ApplicationDescriptor = {
    identifier: 'workspace' as ApplicationDescriptor['identifier'],
    label: 'My personal workspace',
    primary: true,
  }
  const activate = jest.fn()

  try {
    await act(() =>
      root.render(
        <WorkspaceMenuItem
          descriptor={descriptor}
          onClick={activate}
          onDelete={jest.fn()}
          renameDescriptor={jest.fn()}
          hideOptions={false}
        />,
      ),
    )
    act(() => container.querySelector<HTMLElement>('[aria-label="Rename"]')!.click())
    const field = container.querySelector<HTMLInputElement>('[aria-label="Workspace name"]')!
    expect(field.value).toBe(descriptor.label)
    expect(document.activeElement).toBe(field)

    await act(() => changeLanguage('zh-CN'))
    expect(container.querySelector('[aria-label="工作区名称"]')).toBe(field)
    expect(container.querySelector('[aria-label="退出此工作区"]')).not.toBeNull()
    expect(container.querySelector('[role="menuitemradio"]')?.getAttribute('aria-label')).toBe(descriptor.label)
    expect(field.value).toBe(descriptor.label)
    expect(document.activeElement).toBe(field)
    expect(activate).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
