/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import ApplicationProvider from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { DEFAULT_SEARCH_INDEX_SETTINGS } from '@/Utils/Items/Search/searchIndexSettings'
import SearchIndexing from './SearchIndexing'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
})

const renderPane = async (indexing: boolean, workerStopped = false) => {
  const purgeIndex = jest.fn()
  const killWorker = jest.fn()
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
      killWorker,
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
  return { container, button, cleanup, purgeIndex, killWorker, restartWorker }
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
  try {
    expect(container.textContent).toContain('O processo está parado.')
    await act(async () => button('Reiniciar processo')?.click())
    expect(restartWorker).toHaveBeenCalledTimes(1)

    const clear = button('Limpar índice')
    expect(clear).toBeDefined()
    await act(async () => clear?.click())
    const dialog = document.querySelector('.sk-modal')!
    expect(dialog.textContent).toContain(
      'Limpar o índice de pesquisa? A próxima pesquisa ou reconstrução volta a criá-lo.',
    )
    await act(() => changeLanguage('en-US'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Clear the search index? The next search or rebuild will recreate it.')
    await act(async () => dialog.querySelector<HTMLButtonElement>('#button-0')!.click())
    expect(purgeIndex).not.toHaveBeenCalled()
    await act(async () => button('Clear index')?.click())
    await act(async () => document.querySelector<HTMLButtonElement>('.sk-modal #button-1')!.click())
    expect(purgeIndex).toHaveBeenCalledTimes(1)
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    await cleanup()
  }
})

it('retranslates the open stop-worker confirmation before applying the action', async () => {
  await changeLanguage('en-US')
  const { button, cleanup, killWorker } = await renderPane(false)
  try {
    await act(async () => button('Stop worker')!.click())
    const dialog = document.querySelector('.sk-modal')!
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Parar o processo de indexação?')
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(confirm.textContent?.trim()).toBe('Confirmar')
    expect(killWorker).not.toHaveBeenCalled()
    await act(async () => confirm.click())
    expect(killWorker).toHaveBeenCalledTimes(1)
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    await cleanup()
    await changeLanguage('en-US')
  }
})
