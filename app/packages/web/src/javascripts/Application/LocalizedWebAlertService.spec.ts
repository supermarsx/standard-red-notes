import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { LocalizedWebAlertService } from './LocalizedWebAlertService'

describe('account safety alerts', () => {
  it('uses the current interface language for an existing alert service', async () => {
    initializeI18n()
    const service = new LocalizedWebAlertService()
    const confirm = jest.spyOn(service, 'confirm').mockResolvedValue(false)
    const alert = jest.spyOn(service, 'alert').mockResolvedValue(undefined)

    await changeLanguage('en-US')
    await expect(service.confirmUnsyncedSignOut(1)).resolves.toBe(false)
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('Unsynced items: 1.'), 'Sign out', 'Sign out')

    await changeLanguage('pt-PT')
    await service.confirmUnsyncedSignOut(2)
    await service.notifySessionRevoked()
    expect(confirm).toHaveBeenLastCalledWith(
      expect.stringContaining('Itens por sincronizar: 2.'),
      'Terminar sessão',
      'Terminar sessão',
    )
    expect(alert).toHaveBeenLastCalledWith(
      'A sua sessão foi revogada e todos os dados locais foram removidos deste dispositivo.',
    )

    await changeLanguage('ru')
    await service.confirmUnsyncedSignOut(3)
    await service.notifySessionRevoked()
    expect(confirm).toHaveBeenLastCalledWith(
      expect.stringContaining('Несинхронизированные элементы: 3.'),
      'Выйти',
      'Выйти',
    )
    expect(alert).toHaveBeenLastCalledWith('Ваш сеанс был отозван, и все локальные данные удалены с этого устройства.')
  })
})
