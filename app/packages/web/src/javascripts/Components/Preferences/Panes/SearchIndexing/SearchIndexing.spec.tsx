/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import ApplicationProvider from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { DEFAULT_SEARCH_INDEX_SETTINGS } from '@/Utils/Items/Search/searchIndexSettings'
import SearchIndexing from './SearchIndexing'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
})

const renderPane = async (indexing: boolean, workerStopped = false) => {
  const purgeIndex = jest.fn()
  const restartWorker = jest.fn()
  const application = {
    searchIndexRunner: {
      settings: {
        ...DEFAULT_SEARCH_INDEX_SETTINGS,
        schedulerMode: 'interval',
        scope: { mode: 'include', tagIds: [] },
      },
      status: indexing ? 'indexing' : workerStopped ? 'stopped' : 'idle',
      isRunning: indexing,
      isIndexing: indexing,
      isWorkerKilled: workerStopped,
      currentJob: indexing ? { processed: 1250, total: 2500 } : undefined,
      purgeIndex,
      restartWorker,
    },
    itemListController: { searchIndexState: { isBuilt: indexing, size: 1250, isThreaded: false } },
    items: { getDisplayableTags: () => [] },
    getPreference: (_key: unknown, fallback: unknown) => fallback,
    addEventObserver: () => () => undefined,
  } as never

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <ApplicationProvider application={application}>
        <SearchIndexing application={application} />
      </ApplicationProvider>,
    )
  })

  const button = (label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent?.trim() === label)
  const cleanup = async () => {
    await act(async () => root.unmount())
    container.remove()
  }
  return { container, button, cleanup, purgeIndex, restartWorker }
}

it('updates progress, controls and field names while the pane is open', async () => {
  await changeLanguage('en-US')
  const { container, button, cleanup } = await renderPane(true)
  try {
    expect(container.textContent).toContain('Indexing notes: 1,250 / 2,500')
    expect(button('Rebuilding…')?.disabled).toBe(true)

    await act(() => changeLanguage('pt-PT'))
    const format = new Intl.NumberFormat('pt-PT')
    const progress = new Intl.NumberFormat('pt-PT', { style: 'percent' })
    expect(container.textContent).toContain(`A indexar notas: ${format.format(1250)} / ${format.format(2500)}`)
    expect(container.textContent).toContain(progress.format(0.5))
    expect(container.textContent).toContain('Tópicos selecionados: 0')
    expect(container.querySelector('input[type="number"][aria-label="Intervalo (minutos)"]')).not.toBeNull()
    expect(button('A reconstruir…')?.disabled).toBe(true)
  } finally {
    await cleanup()
  }
})

it('localizes worker recovery and requires confirmation before clearing the index', async () => {
  await changeLanguage('pt-PT')
  const { container, button, cleanup, purgeIndex, restartWorker } = await renderPane(false, true)
  const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  try {
    expect(container.textContent).toContain('O processo está parado.')
    await act(async () => button('Reiniciar processo')?.click())
    expect(restartWorker).toHaveBeenCalledTimes(1)

    const clear = button('Limpar índice')
    expect(clear).toBeDefined()
    await act(async () => clear?.click())
    expect(confirm).toHaveBeenCalledWith(
      'Limpar o índice de pesquisa? A próxima pesquisa ou reconstrução volta a criá-lo.',
    )
    expect(purgeIndex).not.toHaveBeenCalled()
    await act(async () => clear?.click())
    expect(purgeIndex).toHaveBeenCalledTimes(1)
  } finally {
    confirm.mockRestore()
    await cleanup()
  }
})
