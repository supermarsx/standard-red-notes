/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ContentType } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import DisplayOptionsMenu from './DisplayOptionsMenu'
import type { DisplayOptionsMenuProps } from './DisplayOptionsMenuProps'

jest.mock('./NewNotePreferences', () => ({ __esModule: true, default: () => null }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('allows changing appearance for a topic without a subscription', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const topic = { uuid: 'topic', content_type: ContentType.TYPES.Tag, title: 'Topic' }
  const mutator: { preferences?: { hideDate?: boolean } } = {}
  const save = jest.fn(async (_item: unknown, apply: (draft: typeof mutator) => void) => apply(mutator))
  const application = {
    getPreference: (_key: unknown, fallback: unknown) => fallback,
    itemListController: { isRelevanceSortAvailable: false, relevanceSortActive: false },
    changeAndSaveItem: { execute: save },
  }
  const props = { application, selectedTag: topic, paneController: {} } as unknown as DisplayOptionsMenuProps
  try {
    await act(() => root.render(<DisplayOptionsMenu {...props} />))
    const showDate = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]')).find(
      (item) => item.textContent?.trim() === 'Show date',
    )
    expect(showDate?.disabled).toBe(false)
    await act(async () => showDate?.click())
    expect(save).toHaveBeenCalledWith(topic, expect.any(Function))
    expect(mutator.preferences).toEqual({ hideDate: true })
    expect(container.textContent).not.toContain('Upgrade')
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
})
