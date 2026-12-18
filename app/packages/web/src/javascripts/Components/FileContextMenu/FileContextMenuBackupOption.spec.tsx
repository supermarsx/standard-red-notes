/** @jest-environment jsdom */

import type { FileItem } from '@standardnotes/snjs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { FileContextMenuBackupOption } from './FileContextMenuBackupOption'

const mockApplication = {
  fileBackups: {
    getFileBackupInfo: jest.fn(),
    getFileBackupAbsolutePath: jest.fn(),
    openFileBackup: jest.fn(),
  },
  openPreferences: jest.fn(),
}

jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApplication }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels backed-up and unbacked-up files without rereading them or changing their actions', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const saved = { uuid: 'saved' } as FileItem
  const unsaved = { uuid: 'unsaved' } as FileItem
  const backup = { backedUpOn: new Date('2026-01-03T11:15:00Z') }
  const path = 'D:\\Backups\\مستند.pdf'
  mockApplication.fileBackups.getFileBackupInfo.mockImplementation(async (file: FileItem) => {
    return file.uuid === saved.uuid ? backup : undefined
  })
  mockApplication.fileBackups.getFileBackupAbsolutePath.mockResolvedValue(path)

  try {
    await act(async () => {
      root.render(
        <div role="menu">
          <FileContextMenuBackupOption file={saved} />
          <FileContextMenuBackupOption file={unsaved} />
        </div>,
      )
    })
    const [backupItem, settingsItem] = container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    expect(backupItem.textContent).toContain('Backed up on')
    expect(settingsItem.textContent).toContain('File not backed up locally')

    await act(() => changeLanguage('ru'))
    const date = backup.backedUpOn.toLocaleString('ru', { dateStyle: 'medium', timeStyle: 'medium' })
    expect(backupItem.textContent).toContain(`Резервная копия создана ${date}`)
    expect(settingsItem.textContent).toContain('У файла нет локальной резервной копии.')

    await act(() => changeLanguage('ar'))
    expect(backupItem.querySelector('bdi[dir="ltr"]')?.textContent).toBe(path)
    expect(mockApplication.fileBackups.getFileBackupInfo).toHaveBeenCalledTimes(2)
    expect(mockApplication.fileBackups.getFileBackupAbsolutePath).toHaveBeenCalledTimes(1)
    act(() => {
      backupItem.click()
      settingsItem.click()
    })
    expect(mockApplication.fileBackups.openFileBackup).toHaveBeenCalledWith(backup)
    expect(mockApplication.openPreferences).toHaveBeenCalledWith('backups')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
