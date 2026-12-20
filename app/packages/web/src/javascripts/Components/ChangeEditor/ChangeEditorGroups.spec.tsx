/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FeatureStatus, NativeFeatureIdentifier, NoteType, PrefKey, type SNNote } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import {
  CalendarEditorIdentifier,
  JsSandboxEditorIdentifier,
  WebSandboxEditorIdentifier,
} from '@/Constants/StructuredNoteEditors'
import ApplicationProvider from '../ApplicationProvider'
import NewNoteDefaults from '../Preferences/Panes/General/NewNoteDefaults'
import { parseSandboxDocument } from '../NoteView/SandboxEditor/SandboxDocument'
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
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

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
  changeAndSaveItem: { execute: jest.fn() },
  itemListController: { insertCurrentIfTemplate: jest.fn() },
  items: { streamItems: () => () => undefined },
})

let container: HTMLDivElement
let root: Root

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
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
  document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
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

  await act(async () => calendar?.click())
  const confirmation = document.querySelector('.sk-modal')
  expect(confirmation?.textContent).toContain('Switch to Calendar?')
  await act(() => changeLanguage('pt-PT'))
  expect(calendar?.closest('li')?.parentElement?.parentElement?.textContent).toContain('Planeamento')
  expect(calendar?.textContent).toBe('Calendário')
  expect(document.querySelector('.sk-modal')).toBe(confirmation)
  expect(confirmation?.textContent).toContain('substitui o conteúdo atual')
  expect(confirmation?.textContent).toContain('Mudar para Calendário?')
  expect(confirmation?.querySelector('#button-1')?.textContent?.trim()).toBe('Mudar para Calendário')
  await act(async () => confirmation?.querySelector<HTMLButtonElement>('#button-0')?.click())
  expect(application.changeAndSaveItem.execute).not.toHaveBeenCalled()
  expect(application.itemListController.insertCurrentIfTemplate).not.toHaveBeenCalled()
})

it.each([
  {
    language: 'ja',
    label: 'JavaScript サンドボックス',
    identifier: JsSandboxEditorIdentifier,
    html: '',
    instructions: '// JavaScript を書いて「実行」を押します。',
    consoleMessage: 'JavaScript サンドボックスからこんにちは',
  },
  {
    language: 'pt-PT',
    label: 'Ambiente isolado de aplicações Web',
    identifier: WebSandboxEditorIdentifier,
    html: '<h1>Olá, ambiente isolado</h1>',
    instructions: '<p>Edita os painéis de HTML, CSS e JavaScript.</p>',
    consoleMessage: 'O ambiente isolado de aplicações Web está pronto',
  },
  {
    language: 'ar',
    label: 'بيئة معزولة لتطبيقات الويب',
    identifier: WebSandboxEditorIdentifier,
    html: '<h1>مرحبًا، يا بيئة الاختبار</h1>',
    instructions: '<p>عدّل لوحات HTML وCSS وJavaScript.</p>',
    consoleMessage: 'بيئة اختبار تطبيقات الويب جاهزة',
  },
])('saves starter content in $language when selecting a sandbox editor', async (scenario) => {
  const application = makeApplication()
  const note = { noteType: NoteType.Plain, editorIdentifier: plain, text: '', locked: false } as SNNote
  const saved = { text: '', editorIdentifier: '' }
  application.changeAndSaveItem.execute.mockImplementation((_note, mutate: (value: typeof saved) => void) => {
    mutate(saved)
  })

  await act(async () => {
    root.render(
      <ChangeEditorMenu application={application as unknown as WebApplication} note={note} closeMenu={jest.fn()} />,
    )
  })
  await act(() => changeLanguage(scenario.language))

  const sandbox = [...container.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(
    (button) => button.textContent === scenario.label,
  )
  expect(sandbox).toBeDefined()
  await act(async () => sandbox?.click())

  expect(saved.editorIdentifier).toBe(scenario.identifier)
  const starter = parseSandboxDocument(saved.text)
  expect(starter.recovered).toBe(true)
  expect(starter.document.html).toContain(scenario.html)
  if (scenario.identifier === WebSandboxEditorIdentifier) {
    const markup = new DOMParser().parseFromString(starter.document.html, 'text/html')
    const section = markup.querySelector('section')
    expect(section?.lang).toBe(scenario.language)
    expect(section?.dir).toBe(scenario.language === 'ar' ? 'rtl' : 'ltr')
  }
  expect(starter.document.js).toContain(`console.log(${JSON.stringify(scenario.consoleMessage)})`)
  expect(starter.document.html || starter.document.js).toContain(scenario.instructions)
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
