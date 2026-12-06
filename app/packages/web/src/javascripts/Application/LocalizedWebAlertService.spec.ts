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

  it('localizes protection progress, upgrade outcomes, and storage recovery', async () => {
    initializeI18n()
    await changeLanguage('pt-PT')
    const service = new LocalizedWebAlertService()
    const dismiss = jest.fn()
    const blockingDialog = jest.spyOn(service, 'blockingDialog').mockReturnValue(dismiss)
    const alert = jest.spyOn(service, 'alert').mockResolvedValue(undefined)

    expect(service.showProtectionProgress('upgradeLocalEncryption')).toBe(dismiss)
    expect(blockingDialog).toHaveBeenLastCalledWith(
      'Mantenha a aplicação aberta até o processo terminar.',
      'A atualizar a encriptação local…',
    )
    await service.notifyEncryptionUpgradeOutcome('failed')
    expect(alert).toHaveBeenLastCalledWith('Não foi possível atualizar a encriptação. Tente novamente.')

    await changeLanguage('ru')
    service.showProtectionProgress('addPasscode')
    expect(blockingDialog).toHaveBeenLastCalledWith(
      'Не закрывайте приложение до завершения операции.',
      'Установка кода доступа…',
    )
    await service.notifyEncryptionUpgradeOutcome('accountUpgraded')
    expect(alert).toHaveBeenLastCalledWith(expect.stringContaining('На других устройствах'))
    await service.notifyStorageDecryptionFailed()
    expect(alert).toHaveBeenLastCalledWith(expect.stringContaining('help@standardnotes.com'), 'Ошибка хранилища')
  })
})
