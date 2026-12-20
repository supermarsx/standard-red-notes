/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ContentType } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { homeWorkspace } from '@/Internationalization/Resources/en/homeWorkspace'
import HomeView from './HomeView'
import { loadHomeConfig, saveHomeConfig } from './homeConfigStorage'

jest.mock('@/Hooks/usePreference', () => ({ __esModule: true, default: () => false }))
jest.mock('../Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: jest.fn() }),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const untitled = { uuid: 'first', title: '', text: '', content_type: ContentType.TYPES.Note }
const note = {
  uuid: 'second',
  title: 'User’s note title',
  text: 'User’s note body',
  content_type: ContentType.TYPES.Note,
}
const topic = { uuid: 'topic', title: 'User’s topic', content_type: ContentType.TYPES.Tag }
const app = {
  items: {
    findItem: (uuid: string) => [untitled, note, topic].find((item) => item.uuid === uuid),
    getDisplayableNotes: () => [untitled, note],
    getDisplayableTags: () => [topic],
    streamItems: () => () => undefined,
  },
  navigationController: { smartViews: [] },
  paneController: { closeViewTab: jest.fn() },
  addEventObserver: () => () => undefined,
}

let container: HTMLDivElement
let root: Root
const mountHome = () => act(async () => root.render(<HomeView id="home-workspace" application={app as never} />))
const button = (text: string) =>
  [...container.querySelectorAll('button')].find((element) => element.textContent === text)!
const select = async (control: HTMLSelectElement, value: string) =>
  act(async () => {
    control.value = value
    control.dispatchEvent(new Event('change', { bubbles: true }))
  })

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  localStorage.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

it('provides Home and its workspace labels in every locale', async () => {
  const i18n = initializeI18n()
  for (const language of SUPPORTED_LOCALE_CODES) {
    await changeLanguage(language)
    for (const key of ['home', 'recentNotesUntitled', 'commandPaletteUntitled', ...Object.keys(homeWorkspace)]) {
      expect(i18n.getResource(language, 'settings', key)).toEqual(expect.any(String))
    }
    expect(i18n.getResource(language, 'notes', 'iconLabel')).toEqual(expect.any(String))
  }
})

it('updates the welcome page, translated titles and accessibility labels in place', async () => {
  await mountHome()
  const heading = container.querySelector('h1')
  const customize = button('Customize')
  expect(heading?.textContent).toBe('Welcome home')
  expect(customize.title).toBe('Customize home')
  expect(container.querySelector('[aria-label="Close home"]')).not.toBeNull()

  await act(async () => changeLanguage('de'))
  expect(container.querySelector('h1')).toBe(heading)
  expect(heading?.textContent).toBe('Willkommen')
  expect(container.textContent).toContain('Startseite')
  expect(customize.title).toBe('Startseite anpassen')
  expect(container.querySelector('[aria-label="Startseite schließen"]')).not.toBeNull()
})

it('preserves selected targets and draft or saved labels during a live switch', async () => {
  saveHomeConfig({ mode: 'cards', cards: [{ id: 'existing', kind: 'note', targetUuid: untitled.uuid }] })
  await mountHome()
  expect(container.textContent).toContain('Untitled note')
  await act(async () => button('Customize').click())
  const selectors = Array.from(container.querySelectorAll('select'))
  await select(selectors[2], note.uuid)
  const label = container.querySelector('input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(label, 'My own label')
    label.dispatchEvent(new Event('input', { bubbles: true }))
    container.querySelector<HTMLButtonElement>('[aria-label="Use star icon"]')?.click()
  })

  await act(async () => changeLanguage('pt-PT'))
  expect(container.querySelector('input')).toBe(label)
  expect(label.value).toBe('My own label')
  expect(selectors[2].value).toBe(note.uuid)
  expect(selectors[2].selectedOptions[0].textContent).toBe(note.title)
  expect(container.querySelector('[aria-label="Usar ícone de estrela"]')?.getAttribute('aria-pressed')).toBe('true')

  await act(async () => button('Adicionar cartão').click())
  expect(loadHomeConfig().cards[1]).toMatchObject({ label: 'My own label', targetUuid: note.uuid, icon: 'star' })
  await act(async () => button(initializeI18n().t('done')).click())
  expect(container.textContent).toContain('My own label')
  expect(container.textContent).not.toContain('Untitled note')
  expect(loadHomeConfig().cards[0].label).toBeUndefined()
})

it('renders user note content and the locally translated empty-state copy for pinned notes', async () => {
  saveHomeConfig({ mode: 'note', noteUuid: note.uuid, cards: [] })
  await mountHome()
  await act(async () => changeLanguage('uk'))
  expect(container.querySelector('article h1')?.textContent).toBe(note.title)
  expect(container.querySelector('article pre')?.textContent).toBe(note.text)
  expect(button('Відкрити в редакторі')).toBeDefined()

  await act(async () => root.render(null))
  saveHomeConfig({ mode: 'note', noteUuid: untitled.uuid, cards: [] })
  await mountHome()
  expect(container.querySelector('article h1')?.textContent).toBe('Нотатка без назви')
  expect(container.textContent).toContain('Ця нотатка порожня.')
})
