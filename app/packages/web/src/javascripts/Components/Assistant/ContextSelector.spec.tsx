/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ContentType, FolderContentType } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ContextSelector from './ContextSelector'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

it('keeps context configuration collapsed behind its abbreviated scope', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const onChange = jest.fn()
  const application = { items: { getItems: () => [], getTagLongTitle: () => '' } }
  try {
    await act(async () =>
      root.render(
        <ContextSelector
          application={application as never}
          selection={{ scope: 'topic', topicQuery: 'work' }}
          onChange={onChange}
        />,
      ),
    )
    const button = host.querySelector<HTMLButtonElement>('button[aria-label="Assistant context"]')!
    expect(button.textContent).toBe('Topic')
    expect(button.title).toContain('Topic / search')
    expect(document.querySelector('[aria-label="Topic search query"]')).toBeNull()
    await act(async () => button.click())
    const query = document.querySelector<HTMLInputElement>('[aria-label="Topic search query"]')!
    expect(query.value).toBe('work')
    expect(document.querySelector('[aria-label="Choose assistant context"]')).not.toBeNull()
    await act(() => changeLanguage('es'))
    expect(button.textContent).toBe('Tema')
    expect(button.title).toContain('Tema o búsqueda')
    expect(document.querySelector('[aria-label="Consulta de búsqueda por tema"]')).toBe(query)
    expect(query.value).toBe('work')
    expect(onChange).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})

it('relocalizes the open collection menu and keeps original collection names and note IDs', async () => {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const data = new Map<string, { uuid: string; title: string }[]>([
    [FolderContentType, [{ uuid: 'folder-id', title: 'Release notes' }]],
    [ContentType.TYPES.Note, [{ uuid: 'note-id', title: '' }]],
  ])
  const application = { items: { getItems: (type: string) => data.get(type) ?? [] } }
  const onChange = jest.fn()

  try {
    await act(async () =>
      root.render(
        <ContextSelector
          application={application as never}
          selection={{ scope: 'collection', collection: { type: 'folder', uuid: 'folder-id' } }}
          onChange={onChange}
        />,
      ),
    )
    const button = host.querySelector<HTMLButtonElement>('button[aria-label="Assistant context"]')!
    expect(button.textContent).toBe('Set')
    await act(async () => button.click())
    const folder = [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Release notes'))!
    await act(async () => folder.click())
    const pickNotes = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (option) => option.textContent === 'Pick specific notes…',
    )!

    await act(() => changeLanguage('es'))
    expect(button.textContent).toBe('Colección')
    expect(folder.textContent).toContain('Release notes')
    expect(pickNotes.textContent).toBe('Elegir notas específicas…')
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => pickNotes.click())
    const note = [...document.querySelectorAll('button')].find((item) => item.textContent === 'Nota sin título')!
    await act(async () => note.click())
    expect(onChange).toHaveBeenCalledWith({ scope: 'collection', collection: { type: 'notes', uuids: ['note-id'] } })
  } finally {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})

it.each([
  ['no-note', 'None'],
  ['new-note', 'New'],
] as const)('renders %s compactly without reading existing notes', async (scope, label) => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const getItems = jest.fn(() => {
    throw new Error('Must not read notes')
  })
  try {
    await act(async () =>
      root.render(
        <ContextSelector application={{ items: { getItems } } as never} selection={{ scope }} onChange={jest.fn()} />,
      ),
    )
    expect(host.querySelector('button[aria-label="Assistant context"]')?.textContent).toBe(label)
    expect(getItems).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
  }
})
