/** @jest-environment jsdom */
import type { SNTag } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { isValidFutureSiblings } from './Utils'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

it('keeps the duplicate-topic notice translated and displays the topic name as text', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const topic = { title: '<b>Journal</b>' } as SNTag
  const sibling = { title: topic.title } as SNTag

  try {
    expect(isValidFutureSiblings([], topic)).toBe(true)
    expect(document.querySelector('.sk-modal')).toBeNull()
    expect(isValidFutureSiblings([sibling], topic)).toBe(false)
    const dialog = document.querySelector('.sk-modal')
    const message = dialog?.querySelector('[data-alert-message]')
    expect(message?.textContent).toContain('A topic named “<b>Journal</b>” already exists')
    expect(message?.querySelector('b')).toBeNull()

    await changeLanguage('fr')
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(message?.textContent).toContain('Un sujet nommé « <b>Journal</b> » existe déjà')
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    await changeLanguage('en-US')
  }
})
