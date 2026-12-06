/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import WhatsNew from './WhatsNew'

jest.mock('@/Utils', () => ({ ...jest.requireActual('@/Utils'), isDesktopApplication: () => true }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the release headings without refetching the changelog or changing its download link', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const release = {
    version: '2.0.0',
    title: 'Release notes',
    date: null,
    body: '',
    parsed: { Features: ['Improved inline links'], 'Bug Fixes': ['Fixed a rendering issue'] },
  }
  const downloadUrl = 'https://example.com/downloads/2.0.0'
  const changelogService = {
    getChangelog: jest.fn().mockResolvedValue({
      title: 'Release notes',
      description: '',
      versions: [release, { ...release, version: '1.0.0' }],
    }),
    markAsRead: jest.fn(),
    getLastReadVersion: () => '1.0.0',
    getDesktopDownloadsUrl: () => downloadUrl,
  }
  const application = { version: '1.0.0', changelogService } as unknown as WebApplication
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<WhatsNew application={application} />))
    const download = container.querySelector('a')!
    download.focus()
    expect(container.textContent).toContain('Latest version')
    expect(container.textContent).toContain('Your version')
    expect(download.textContent).toBe('Open downloads')

    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Versão mais recente')
    expect(container.textContent).toContain('Funcionalidades')
    expect(container.textContent).toContain('Correções de erros')
    expect(container.textContent).toContain('Improved inline links')
    expect(container.querySelector('a')).toBe(download)
    expect(document.activeElement).toBe(download)
    expect(download.textContent).toBe('Abrir transferências')
    expect(download.href).toBe(downloadUrl)
    expect(changelogService.getChangelog).toHaveBeenCalledTimes(1)
    expect(changelogService.markAsRead).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
