/** @jest-environment jsdom */
import { confirmDialog } from '@standardnotes/ui-services'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { confirmAssistantWebRequest } from './confirmAssistantWebRequest'

jest.mock('@standardnotes/ui-services', () => ({
  configureAlertActionLabels: jest.fn(),
  confirmDialog: jest.fn(),
}))

it('localizes consent disclosures and preserves the exact search query as text', async () => {
  initializeI18n()
  await changeLanguage('pt-PT')
  jest.mocked(confirmDialog).mockResolvedValue(false)

  await expect(confirmAssistantWebRequest('search', 'notes <2026> & indexing', 'research-topic')).resolves.toBe(false)
  expect(confirmDialog).toHaveBeenLastCalledWith({
    title: 'Pesquisar na Web para esta investigação?',
    text: expect.stringContaining('Consulta de pesquisa: notes &lt;2026&gt; &amp; indexing'),
    confirmButtonText: 'Pesquisar',
  })
  expect(jest.mocked(confirmDialog).mock.lastCall?.[0].text).toContain('fora da encriptação de ponta a ponta')
  expect(jest.mocked(confirmDialog).mock.lastCall?.[0].text).toContain(
    'A consulta de pesquisa não inclui conteúdo de notas.',
  )

  await changeLanguage('ru')
  jest.mocked(confirmDialog).mockResolvedValue(true)
  await expect(confirmAssistantWebRequest('fetch', 'https://example.test/guide')).resolves.toBe(true)
  expect(confirmDialog).toHaveBeenLastCalledWith({
    title: 'Прочитать эту веб-страницу?',
    text: expect.stringContaining('Адрес страницы: https://example.test/guide'),
    confirmButtonText: 'Прочитать страницу',
  })
  expect(jest.mocked(confirmDialog).mock.lastCall?.[0].text).toContain('Полученный текст отправляется поставщику ИИ.')
})
