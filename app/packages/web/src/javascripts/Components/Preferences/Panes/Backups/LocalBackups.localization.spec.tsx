import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ClassicFileReader } from '@standardnotes/filepicker'
import type { BackupServiceInterface } from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ApplicationProvider from '@/Components/ApplicationProvider'
import BackupsDropZone from './Files/BackupsDropZone'
import FileBackupsDesktop from './Files/FileBackupsDesktop'
import PlaintextBackupsDesktop from './PlaintextBackups/PlaintextBackupsDesktop'
import TextBackupsDesktop from './TextBackups/TextBackupsDesktop'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeAll(() => initializeI18n())

beforeEach(async () => {
  await changeLanguage('en-US')
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  await changeLanguage('en-US')
})

const button = (label: string) =>
  Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)!

it('relabels desktop backup settings without toggling them or opening backup folders', async () => {
  const saveDesktopBackup = jest.fn()
  const openTextBackupsLocation = jest.fn()
  const changeTextBackupsLocation = jest.fn()
  const disableTextBackups = jest.fn()
  const application = { desktopManager: { saveDesktopBackup } } as unknown as WebApplication
  const backupPath = 'C:\\User folders\\Private archive'
  const backupsService = {
    isTextBackupsEnabled: () => true,
    isPlaintextBackupsEnabled: () => false,
    isFilesBackupsEnabled: () => true,
    getTextBackupsLocation: () => backupPath,
    getPlaintextBackupsLocation: () => undefined,
    getFilesBackupsLocation: () => 'D:\\Encrypted',
    openTextBackupsLocation,
    changeTextBackupsLocation,
    disableTextBackups,
  } as unknown as BackupServiceInterface
  await act(async () =>
    root.render(
      <ApplicationProvider application={application}>
        <TextBackupsDesktop backupsService={backupsService} />
        <PlaintextBackupsDesktop backupsService={backupsService} />
        <FileBackupsDesktop backupsService={backupsService} />
      </ApplicationProvider>,
    ),
  )

  const encrypted = container.querySelector<HTMLInputElement>('input[aria-label="Automatic encrypted text backups"]')!
  const run = button('Back up now')
  run.focus()

  await act(async () => changeLanguage('pt-PT'))
  expect(container.textContent).toContain(backupPath)
  expect(container.textContent).toContain('Cópias de segurança automáticas em texto simples')
  expect(container.textContent).toContain('Cópias de segurança automáticas de ficheiros')
  expect(encrypted.getAttribute('aria-label')).toBe('Cópias de segurança automáticas de texto cifrado')
  expect(encrypted.checked).toBe(true)
  expect(document.activeElement).toBe(run)
  expect(run.textContent).toBe('Fazer cópia agora')
  expect(openTextBackupsLocation).not.toHaveBeenCalled()
  expect(changeTextBackupsLocation).not.toHaveBeenCalled()
  expect(disableTextBackups).not.toHaveBeenCalled()
  expect(saveDesktopBackup).not.toHaveBeenCalled()

  await act(async () => run.click())
  expect(saveDesktopBackup).toHaveBeenCalledTimes(1)
})

it('keeps the selected restore files and relabels a save in progress without repeating decryption', async () => {
  const metadata = { file: { uuid: 'local-backup' } }
  const binaryFile = { name: 'file.encrypted' }
  const fileName = 'owner <example>.pdf'
  const decryptBackupMetadataFile = jest.fn(async () => ({ name: fileName }))
  const selectFile = jest.fn(async () => binaryFile)
  let finishSave: (value: string) => void = () => undefined
  const readBackupFileAndSaveDecrypted = jest.fn(() => new Promise<string>((resolve) => (finishSave = resolve)))
  const alert = jest.fn()
  const application = {
    alerts: { alert },
    files: {
      isFileNameFileBackupRelated: () => 'metadata',
      decryptBackupMetadataFile,
      readBackupFileAndSaveDecrypted,
      selectFile,
    },
  } as unknown as WebApplication
  jest
    .spyOn(ClassicFileReader, 'selectFiles')
    .mockResolvedValue([{ name: 'metadata.sn.json', text: async () => JSON.stringify(metadata) } as File])
  await act(async () => root.render(<BackupsDropZone application={application} />))
  expect(container.querySelector('code')?.textContent).toBe('metadata.sn.json')
  await act(async () => button('Select metadata file').click())
  await act(async () => button('Choose file').click())
  expect(container.textContent).toContain('local-backup/file.encrypted')
  const save = button('Save')
  await act(async () => save.click())

  await act(async () => changeLanguage('pt-PT'))
  expect(save.disabled).toBe(true)
  expect(save.getAttribute('aria-label')).toBe('A guardar o ficheiro decifrado…')
  expect(container.textContent).toContain('local-backup/file.encrypted')
  expect(decryptBackupMetadataFile).toHaveBeenCalledTimes(1)
  expect(selectFile).toHaveBeenCalledTimes(1)
  expect(readBackupFileAndSaveDecrypted).toHaveBeenCalledTimes(1)

  await act(async () => finishSave('success'))
  expect(alert).toHaveBeenCalledWith(
    'O ficheiro owner &lt;example&gt;.pdf foi decifrado e guardado na pasta selecionada.',
  )
})
