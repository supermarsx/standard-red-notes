/**
 * @jest-environment jsdom
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { NoteReferenceKey, type ReferenceMetadata } from '@/References/references'
import CitationPanel from './CitationPanel'
import ResearchView from './ResearchView'

jest.mock('../Panes/ResponsivePaneProvider', () => ({ useResponsiveAppPane: () => ({ presentPane: jest.fn() }) }))

jest.mock('@/References/citationEngine', () => ({
  formatReferences: () => ({
    reference: { text: 'Reference', html: '<p>Reference</p>' },
    citation: { text: 'Citation', html: '<p>Citation</p>' },
  }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const note = (uuid: string, title: string, reference: ReferenceMetadata) => ({
  uuid,
  title,
  trashed: false,
  getAppDomainValue: (key: string) => (key === (NoteReferenceKey as unknown as string) ? reference : undefined),
})

describe('ResearchView localization', () => {
  it('updates the library, selected work, and open bibliography without losing the query or selection', async () => {
    initializeI18n()
    await changeLanguage('en-US')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const itemSource = jest.fn(() => [
      note('first', 'Algebra', { isReference: true, kind: 'book', volume: 'II' }),
      note('second', 'Botany', { isReference: true, kind: 'article' }),
    ])
    const application = {
      items: { getItems: itemSource, streamItems: jest.fn(() => () => undefined) },
      addEventObserver: jest.fn(() => () => undefined),
    } as unknown as WebApplication

    try {
      await act(async () => root.render(<ResearchView application={application} id="research" />))
      const search = container.querySelector<HTMLInputElement>('input[aria-label="Search references"]')!
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      await act(() => {
        setValue?.call(search, 'Algebra')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(container.textContent).not.toContain('Botany')
      await act(() => container.querySelector<HTMLTableRowElement>('tbody tr')?.click())
      expect(container.querySelector('section[aria-label="Citation"]')).not.toBeNull()
      const bibliographyButton = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent === 'Bibliography',
      )
      await act(async () => bibliographyButton?.click())
      const readsBeforeLanguageChange = itemSource.mock.calls.length

      await act(() => changeLanguage('pt-PT'))
      expect(container.querySelector('input[aria-label="Pesquisar referências"]')).toBe(search)
      expect(search.value).toBe('Algebra')
      expect(container.textContent).not.toContain('Botany')
      expect(container.querySelector('tbody tr')?.textContent).toContain('Livro')
      expect(container.querySelector('h3')?.textContent).toBe('Bibliografia')
      expect(container.querySelector('section[aria-label="Citação"]')).not.toBeNull()
      expect(container.textContent).toContain('Abrir nota')
      expect(container.textContent).toContain('Volume')
      expect(itemSource).toHaveBeenCalledTimes(readsBeforeLanguageChange)
    } finally {
      await act(() => {
        root.unmount()
      })
      container.remove()
      await changeLanguage('en-US')
    }
  })

  it('exports the bibliography HTML with the active locale and localized document title', async () => {
    initializeI18n()
    await changeLanguage('pt-PT')
    const container = document.createElement('div')
    const root = createRoot(container)
    const download = jest.fn()
    try {
      await act(async () => {
        root.render(<CitationPanel items={[]} style="apa" setStyle={jest.fn()} bibliography onDownload={download} />)
      })
      const html = Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('HTML'),
      )
      expect(html).toBeDefined()
      await act(() => html?.click())
      expect(download).toHaveBeenCalledWith(
        expect.stringContaining('<html lang="pt-PT" dir="ltr">'),
        'bibliography-apa.html',
        'text/html;charset=utf-8',
      )
      expect(download.mock.calls[0][0]).toContain('<title>Bibliografia</title>')
      expect(download.mock.calls[0][0]).toContain('<main><p>Reference</p></main>')
    } finally {
      await act(() => root.unmount())
      await changeLanguage('en-US')
    }
  })
})
