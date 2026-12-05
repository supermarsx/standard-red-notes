/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FeatureStatus, NativeFeatureIdentifier, NoteType, PrefKey, type SNNote } from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { CalendarEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import ApplicationProvider from '../ApplicationProvider'
import NewNoteDefaults from '../Preferences/Panes/General/NewNoteDefaults'
import ChangeEditorMenu from './ChangeEditorMenu'
import ChangeEditorButton from './ChangeEditorButton'
import ChangeMultipleButton from './ChangeMultipleButton'

jest.mock('../Popover/Popover', () => ({ __esModule: true, default: () => null }))
jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) => (isOpen ? children : null),
}))
jest.mock('../SuperEditor/SuperNoteImporter', () => ({ SuperNoteImporter: () => null }))
jest.mock('../SuperEditor/SuperNoteConverter', () => ({ __esModule: true, default: () => null }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const plain = NativeFeatureIdentifier.TYPES.PlainEditor
const makeApplication = () => ({
  getPreference: (_key: unknown, fallback: unknown) => fallback,
  setPreference: jest.fn().mockResolvedValue(undefined),
  features: { isExperimentalFeature: () => false, getFeatureStatus: () => FeatureStatus.Entitled },
  componentManager: {
    getDefaultEditorIdentifier: () => plain,
    thirdPartyComponentsForArea: () => [],
    editorForNote: () => undefined,
  },
  alerts: { confirm: jest.fn().mockResolvedValue(false) },
  changeAndSaveItem: { execute: jest.fn() },
  itemListController: { insertCurrentIfTemplate: jest.fn() },
  items: { streamItems: () => () => undefined },
})

let container: HTMLDivElement
let root: Root

beforeAll(() => {
  initializeI18n()
  return changeLanguage('en-US')
})

beforeEach(() => {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  await changeLanguage('en-US')
})

it('updates the single-note and multi-note picker labels when the language changes', async () => {
  const commandRegistration = jest.fn(() => () => undefined)
  const application = {
    ...makeApplication(),
    notesController: {},
    commands: { addWithShortcut: commandRegistration },
    keyboardService: { keyboardShortcutForCommand: () => undefined },
  } as unknown as WebApplication

  await act(async () => {
    root.render(
      <ApplicationProvider application={application}>
        <ChangeEditorButton />
        <ChangeMultipleButton application={application} notesController={application.notesController} />
      </ApplicationProvider>,
    )
  })

  expect(container.querySelectorAll('button[aria-label="Change note type"]')).toHaveLength(2)
  await act(() => changeLanguage('de'))
  expect(container.querySelectorAll('button[aria-label="Notiztyp ändern"]')).toHaveLength(2)
  expect(commandRegistration).toHaveBeenLastCalledWith(
    expect.anything(),
    'Current note',
    'Notiztyp ändern',
    expect.any(Function),
    'notes',
  )
})

it('preserves the non-empty note confirmation from the Planning group across a language switch', async () => {
  const application = makeApplication()
  const note = { noteType: NoteType.Plain, editorIdentifier: plain, text: 'Keep my writing', locked: false } as SNNote
  await act(async () => {
    root.render(
      <ChangeEditorMenu application={application as unknown as WebApplication} note={note} closeMenu={jest.fn()} />,
    )
  })

  const selected = container.querySelector('[role="menuitemradio"][aria-checked="true"]')
  expect(selected?.textContent).toContain('Plain Text')
  const calendar = [...container.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(
    (button) => button.textContent === 'Calendar',
  )
  expect(calendar?.closest('li')?.parentElement?.parentElement?.textContent).toContain('Planning')

  await act(() => changeLanguage('pt-PT'))
  expect(calendar?.closest('li')?.parentElement?.parentElement?.textContent).toContain('Planeamento')
  expect(calendar?.textContent).toBe('Calendário')
  await act(async () => calendar?.click())
  expect(application.alerts.confirm).toHaveBeenCalledWith(
    expect.stringContaining('substitui o conteúdo atual'),
    'Mudar para Calendário?',
    'Mudar para Calendário',
  )
  expect(application.changeAndSaveItem.execute).not.toHaveBeenCalled()
  expect(application.itemListController.insertCurrentIfTemplate).not.toHaveBeenCalled()
})

it('selects a structured default through the grouped settings dropdown', async () => {
  const fixture = makeApplication()
  const application = fixture as unknown as WebApplication
  await act(async () => {
    root.render(
      <ApplicationProvider application={application}>
        <NewNoteDefaults />
      </ApplicationProvider>,
    )
  })
  const picker = [...container.querySelectorAll<HTMLElement>('[role="combobox"]')].find(
    (combobox) => combobox.textContent === 'Plain Text',
  )
  expect(picker).toBeDefined()
  await act(() => changeLanguage('pt-PT'))
  expect(picker?.textContent).toBe('Texto simples')
  await act(async () => picker?.click())
  const calendar = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (option) => option.textContent === 'Calendário',
  )
  expect(calendar?.closest('[role="group"]')?.textContent).toContain('Planeamento')
  await act(async () => calendar?.click())
  expect(fixture.setPreference).toHaveBeenCalledWith(PrefKey.DefaultEditorIdentifier, CalendarEditorIdentifier)
  expect(picker?.textContent).toBe('Calendário')
})
