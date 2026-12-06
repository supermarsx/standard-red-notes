/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Result } from '@standardnotes/domain-core'
import { alertDialog } from '@standardnotes/ui-services'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import DataBackups from './DataBackups'

jest.mock('@standardnotes/ui-services', () => ({
  ...jest.requireActual('@standardnotes/ui-services'),
  alertDialog: jest.fn(),
}))
jest.mock('@/Achievements', () => ({ achievements: { markEvent: jest.fn() }, METRICS: {} }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the backup settings and translates import and backup results', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const importData = jest.fn().mockResolvedValue(Result.ok({ encryptedItemUuids: ['note-1'], errorCount: 0 }))
  const unavailable = Result.fail(
    'Backup creation stopped because 2 items could not be read in full from local storage. No incomplete backup was created. Sync your data, resolve any errored items, and try again.',
  )
  const application = {
    hasAccount: () => true,
    hasPasscode: () => false,
    accountMenuController: {
      isBackupEncrypted: true,
      isEncryptionEnabled: true,
      setIsBackupEncrypted: jest.fn(),
      setIsEncryptionEnabled: jest.fn(),
      setEncryptionStatusString: jest.fn(),
    },
    encryption: { supportedVersions: () => ['004'] },
    createEncryptedBackupFile: { execute: jest.fn().mockResolvedValue(unavailable) },
    importData,
  } as never

  const selectBackup = async (version: string) => {
    const file = new File([], 'backup.txt')
    Object.defineProperty(file, 'text', { value: async () => JSON.stringify({ version, items: [] }) })
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  }

  try {
    await act(async () => root.render(<DataBackups application={application} />))
    expect(container.textContent).toContain('Download backup')
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Transferir cópia de segurança')
    expect(container.querySelector<HTMLInputElement>('input[type="radio"]')?.checked).toBe(true)
    await selectBackup('999')
    expect(importData).not.toHaveBeenCalled()
    expect(alertDialog).toHaveBeenLastCalledWith({
      text: 'Esta cópia usa uma versão incompatível. Atualize a aplicação e tente novamente.',
    })

    await act(() => changeLanguage('ru'))
    expect(container.textContent).toContain('Импортировать резервную копию')
    await selectBackup('004')
    expect(importData).toHaveBeenCalledWith({ version: '004', items: [] })
    expect(alertDialog).toHaveBeenLastCalledWith({
      text: 'Импорт завершён. Элементы, которые останутся зашифрованными до получения ключей: 1.',
    })

    await act(async () => container.querySelector('button')!.click())
    expect(alertDialog).toHaveBeenLastCalledWith({
      text: expect.stringContaining('Элементы, которые не удалось прочитать: 2.'),
    })

    for (const [locale, text] of [
      ['en-US', 'Backup import canceled.'],
      ['en-GB', 'Backup import cancelled.'],
    ]) {
      await act(() => changeLanguage(locale))
      importData.mockResolvedValueOnce(Result.fail('Import aborted due to canceled password prompt'))
      await selectBackup('004')
      expect(alertDialog).toHaveBeenLastCalledWith({ text })
    }
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
