/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { NoteType, type SNNote } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ForkManager } from './ForkManager'
import { canMergeFork, listForkRelations, mergeForkSelection, readForkPair } from './noteFork'

const source = {
  uuid: 'source',
  title: 'Release notes',
  text: 'Old first\nBetween\nOld last',
  noteType: NoteType.Plain,
}
const fork = { uuid: 'fork', title: 'Proposal', text: 'New first\nBetween\nNew last', noteType: NoteType.Plain }
const unsubscribe = () => undefined
const mockApplication = {
  sessions: { getUser: () => undefined },
  items: {
    addObserver: () => unsubscribe,
    findItem: (uuid: string) => [source, fork].find((item) => item.uuid === uuid),
  },
  vaultLocks: { addEventObserver: () => unsubscribe },
  addEventObserver: () => unsubscribe,
}

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Components/Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({
    children,
    actions,
  }: {
    children: ReactNode
    actions: { label: string; disabled?: boolean; onClick: () => void }[]
  }) => (
    <div>
      {children}
      {actions.map(({ label, disabled, onClick }) => (
        <button key={label} disabled={disabled} onClick={onClick}>
          {label}
        </button>
      ))}
    </div>
  ),
}))
jest.mock('./noteFork', () => ({
  canMergeFork: jest.fn(),
  listForkRelations: jest.fn(),
  mergeForkSelection: jest.fn(),
  readForkPair: jest.fn(),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes selected differences and merge confirmation while keeping the source and selections', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const pair = { source, fork }
  jest.mocked(listForkRelations).mockReturnValue({ source: undefined, forks: [fork as SNNote] })
  jest.mocked(canMergeFork).mockReturnValue(true)
  jest.mocked(readForkPair).mockResolvedValue(pair)
  jest.mocked(mergeForkSelection).mockResolvedValue(true)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((item) => item.textContent === label)!

  try {
    await act(async () => root.render(<ForkManager note={source as SNNote} close={() => undefined} />))
    await act(async () => button('Compare').click())
    const [first, second] = container.querySelectorAll('input[type="checkbox"]')
    await act(async () => (first as HTMLInputElement).click())
    expect(button('Apply 1 difference').disabled).toBe(false)

    await act(() => changeLanguage('es'))
    expect(first.closest('label')?.textContent).toBe('Seleccionar diferencia 1')
    expect((first as HTMLInputElement).checked).toBe(true)
    expect(container.textContent).toContain('Elige las diferencias que quieras aplicar a la nota de origen.')
    await act(async () => (second as HTMLInputElement).click())
    await act(async () => button('Aplicar 2 diferencias').click())

    expect(mergeForkSelection).toHaveBeenCalledWith(mockApplication, pair, new Set([0, 1]))
    const status = container.querySelector('[role="status"]')
    expect(status?.textContent).toBe('Se aplicaron las diferencias seleccionadas a la nota de origen.')

    await act(() => changeLanguage('de'))
    expect(container.querySelector('[role="status"]')).toBe(status)
    expect(status?.textContent).toBe('Die ausgewählten Unterschiede wurden in die Ursprungsnotiz übernommen.')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
