/** @jest-environment jsdom */
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { confirmAssistantWebRequest } from './confirmAssistantWebRequest'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
})

afterEach(async () => {
  document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
  await changeLanguage('en-US')
})

it('updates an open web search disclosure while preserving the exact query as text', async () => {
  const query = 'notes <2026> & indexing'
  const decision = confirmAssistantWebRequest('search', query, 'research-topic')
  const dialog = document.querySelector('.sk-modal')!
  const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
  expect(dialog.textContent).toContain(query)
  await changeLanguage('pt-PT')
  expect(document.querySelector('.sk-modal')).toBe(dialog)
  expect(dialog.textContent).toContain('Pesquisar na Web para esta investigação?')
  expect(dialog.textContent).toContain(`Consulta de pesquisa: ${query}`)
  expect(dialog.textContent).toContain('fora da encriptação de ponta a ponta')
  expect(dialog.textContent).toContain('A consulta de pesquisa não inclui conteúdo de notas.')
  expect(dialog.querySelector('#button-1')?.textContent?.trim()).toBe('Pesquisar')
  expect(document.activeElement).toBe(cancel)
  cancel.click()
  await expect(decision).resolves.toBe(false)
})

it('updates the web read confirmation without altering the URL or the result of approval', async () => {
  const address = 'https://example.test/guide'
  const decision = confirmAssistantWebRequest('fetch', address)
  const dialog = document.querySelector('.sk-modal')!
  const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
  await changeLanguage('ru')
  expect(document.querySelector('.sk-modal')).toBe(dialog)
  expect(dialog.textContent).toContain('Прочитать эту веб-страницу?')
  expect(dialog.textContent).toContain(`Адрес страницы: ${address}`)
  expect(dialog.textContent).toContain('Полученный текст отправляется поставщику ИИ.')
  expect(confirm.textContent?.trim()).toBe('Прочитать страницу')
  confirm.click()
  await expect(decision).resolves.toBe(true)
})
