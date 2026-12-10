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
      note('third', 'Systematics', { isReference: true, kind: 'book' }),
      note('fourth', ' ', { isReference: true, kind: 'book' }),
    ])
    const application = {
      items: { getItems: itemSource, streamItems: jest.fn(() => () => undefined) },
      addEventObserver: jest.fn(() => () => undefined),
    } as unknown as WebApplication

    try {
      await act(async () => root.render(<ResearchView application={application} id="research" />))
      const visibleTitles = () =>
        [...container.querySelectorAll('tbody tr td:first-child')].map((cell) => cell.textContent)
      expect(visibleTitles()).toEqual(['Algebra', 'Botany', 'Systematics', 'Untitled'])
      const search = container.querySelector<HTMLInputElement>('input[aria-label="Search references"]')!
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      await act(() => {
        setValue?.call(search, 'Algebra')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(container.textContent).not.toContain('Botany')
      await act(() => container.querySelector<HTMLTableRowElement>('tbody tr')?.click())
      expect(container.querySelector('section[aria-label="Citation"]')).not.toBeNull()
      const stylePicker = container.querySelector<HTMLSelectElement>('section[aria-label="Citation"] select')!
      const styleOptions = () => [...stylePicker.options].map((option) => option.value)
      const originalStyles = styleOptions()
      expect(stylePicker.selectedOptions[0].textContent).toBe('APA (edition 7)')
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
      expect(container.querySelector('section[aria-label="Citação"] select')).toBe(stylePicker)
      expect(styleOptions()).toEqual(originalStyles)
      expect(stylePicker.value).toBe('apa')
      expect(stylePicker.selectedOptions[0].textContent).toBe('APA (7.ª edição)')
      expect(stylePicker.querySelector('[value="chicago-notes-bibliography"]')?.textContent).toBe(
        'Chicago (18.ª edição) · notas e bibliografia',
      )
      expect(container.textContent).toContain('Abrir nota')
      expect(container.textContent).toContain('Volume')
      expect(itemSource).toHaveBeenCalledTimes(readsBeforeLanguageChange)
      await act(() => {
        setValue?.call(search, '')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(visibleTitles()).toEqual(['Algebra', 'Botany', 'Sem título', 'Systematics'])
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
        'bibliografia-apa.html',
        'text/html;charset=utf-8',
      )
      expect(download.mock.calls[0][0]).toContain('<title>Bibliografia</title>')
      expect(download.mock.calls[0][0]).toContain('<main><p>Reference</p></main>')
    } finally {
      await act(() => root.unmount())
      await changeLanguage('en-US')
    }
  })

  it('downloads the reference CSV and BibTeX in the current language', async () => {
    initializeI18n()
    await changeLanguage('en-US')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const application = {
      items: {
        getItems: () => [
          note('first', ' ', { isReference: true, kind: 'book', containerTitle: 'Collected Works' }),
          note('second', 'Untitled', { isReference: true, kind: 'article' }),
        ],
        streamItems: jest.fn(() => () => undefined),
      },
      addEventObserver: jest.fn(() => () => undefined),
    } as unknown as WebApplication
    const downloads: string[] = []
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download)
    })
    const createObjectURL = jest.fn<string, [Blob]>(() => 'blob:research-export')
    const originalURL = window.URL
    window.URL = Object.assign(class extends originalURL {}, { createObjectURL, revokeObjectURL: jest.fn() })
    const readDownload = (index: number) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsText(createObjectURL.mock.calls[index][0])
      })

    try {
      await act(() => root.render(<ResearchView application={application} id="research" />))
      await act(() => changeLanguage('fr'))
      const csv = [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'CSV')
      const bib = container.querySelector<HTMLButtonElement>('button[aria-label="Exporter en BibTeX"]')
      expect(csv).toBeDefined()
      expect(bib).not.toBeNull()
      await act(() => {
        csv?.click()
        bib?.click()
      })

      expect(downloads).toEqual([
        expect.stringMatching(/^références-\d{4}-\d{2}-\d{2}\.csv$/),
        expect.stringMatching(/^références-\d{4}-\d{2}-\d{2}\.bib$/),
      ])
      const table = await readDownload(0)
      expect(table).toContain('Titre,Auteurs')
      expect(table).toContain('"Titre de la revue, du livre ou du site Web"')
      expect(table).toContain('Sans titre,,,Livre')
      expect(table).toContain('Untitled,,,Article')
      const bibtex = await readDownload(1)
      expect(bibtex).toContain('@book{Untitled,')
      expect(bibtex).toContain('title = {Sans titre}')
      expect(bibtex).toContain('title = {Untitled}')

      const search = container.querySelector<HTMLInputElement>('input[aria-label="Rechercher des références"]')!
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      await act(() => {
        setValue?.call(search, 'sans titre')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect([...container.querySelectorAll('tbody tr td:first-child')].map((cell) => cell.textContent)).toEqual([
        'Sans titre',
      ])
      await act(() => {
        setValue?.call(search, 'untitled')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect([...container.querySelectorAll('tbody tr td:first-child')].map((cell) => cell.textContent)).toEqual([
        'Untitled',
      ])
    } finally {
      window.URL = originalURL
      click.mockRestore()
      await act(() => root.unmount())
      container.remove()
      await changeLanguage('en-US')
    }
  })
})
