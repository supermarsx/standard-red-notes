/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { useApplication } from '@/Components/ApplicationProvider'
import { ExportModalController } from '@/Controllers/ExportModal/ExportModalController'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ExportModal from './ExportModal'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))

jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, children }: { title: string; children: ReactNode }) => (
    <div role="dialog" aria-label={title}>
      {children}
    </div>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates an open export dialog and uses the active language when a backup finishes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const downloadBackup = jest.fn<Promise<void>, [boolean, () => string]>().mockResolvedValue(undefined)
  jest.mocked(useApplication).mockReturnValue({
    hasAccount: () => true,
    archiveService: { downloadBackup, formattedDateForExports: () => 'date' },
  } as never)
  const exportModalController = new ExportModalController({} as never)
  exportModalController.setIsVisible(true)
  try {
    await act(async () => {
      root.render(<ExportModal exportModalController={exportModalController} />)
    })
    expect(container.textContent).toContain('Encrypted backup')
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Cópia de segurança encriptada')
    expect(container.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Exportar')
    await act(async () => container.querySelector('button')!.click())
    expect(downloadBackup).toHaveBeenCalledTimes(1)
    const [encrypted, fileName] = downloadBackup.mock.calls[0]
    expect(encrypted).toBe(true)
    await act(() => changeLanguage('ru'))
    expect(fileName()).toBe('Зашифрованная копия и файл импорта Standard Red Notes - date.txt')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
