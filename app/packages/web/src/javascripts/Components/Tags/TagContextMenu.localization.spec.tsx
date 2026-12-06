import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { SNFolder, SNTag } from '@standardnotes/snjs'
import { confirmDialog } from '@standardnotes/ui-services'
import ApplicationProvider from '@/Components/ApplicationProvider'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { formatDateForContextMenu } from '@/Utils/DateUtils'
import TagContextMenu from './TagContextMenu'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Keep the menu, inputs, and actions real while isolating positioning and unrelated pickers.
jest.mock('../Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) => {
    return open ? <section aria-label={title}>{children}</section> : null
  },
}))
jest.mock('../Icon/IconPicker', () => ({ __esModule: true, default: () => null }))
jest.mock('./AutoVaultRuleControl', () => ({ __esModule: true, default: () => null }))
jest.mock('@standardnotes/ui-services', () => ({
  ...jest.requireActual('@standardnotes/ui-services'),
  confirmDialog: jest.fn(),
}))

const originalMatchMedia = window.matchMedia
const created = new Date('2026-03-20T14:40:00Z')
const modified = new Date('2026-04-03T08:18:00Z')
const tag = {
  uuid: '0eb2d8ab-6e8f-4274-84b6-16aede97eaf9',
  title: 'Untouched topic title',
  iconString: 'hashtag',
  created_at: created,
  userModifiedDate: modified,
} as SNTag

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  window.matchMedia = (query) => ({
    matches: true,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => true,
  })
})

afterEach(async () => {
  window.matchMedia = originalMatchMedia
  await changeLanguage('en-US')
})

it('relabels the open menu and dates while preserving the name draft and saving it only on action', async () => {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const save = jest.fn().mockResolvedValue(undefined)
  const setContextMenuOpen = jest.fn()
  const setAddingSubtagTo = jest.fn()
  const controller = {
    contextMenuOpen: true,
    contextMenuClickLocation: { left: 20, top: 20 },
    isTagHidden: () => false,
    tagOrFolderHasAnyLocalOnlyNotes: () => false,
    canEnableLocalOnlyForTagOrFolder: () => false,
    save,
    setAddingSubtagTo,
    setContextMenuOpen,
  } as unknown as NavigationController
  const application = { featuresController: { isVaultsEnabled: () => false } } as never

  try {
    await act(async () =>
      root.render(
        <ApplicationProvider application={application}>
          <TagContextMenu navigationController={controller} selectedTag={tag} />
        </ApplicationProvider>,
      ),
    )
    const input = container.querySelector<HTMLInputElement>('input')!
    const menu = container.querySelector('menu')!
    const name = '  Draft unchanged — 文  '
    input.focus()
    input.value = name
    input.setSelectionRange(2, 7)
    expect(container.textContent).toContain(formatDateForContextMenu(created, 'en-US'))
    expect(menu.getAttribute('aria-label')).toBe('Topic context menu')
    expect(input.labels?.[0]?.textContent).toBe('Name')
    expect(container.querySelector('bdi[dir="ltr"]')?.textContent).toBe(tag.uuid)

    await act(async () => changeLanguage('pt-PT'))
    expect(container.querySelector('[aria-label="Opções do tópico"]')).not.toBeNull()
    expect(container.querySelector('[aria-label="Menu de contexto do tópico"]')).toBe(menu)
    expect(input.labels?.[0]?.textContent).toBe('Nome')
    expect(container.textContent).toContain(formatDateForContextMenu(created, 'pt-PT'))
    expect(container.textContent).toContain(formatDateForContextMenu(modified, 'pt-PT'))
    expect(container.querySelector('input')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe(name)
    expect([input.selectionStart, input.selectionEnd]).toEqual([2, 7])
    expect(save).not.toHaveBeenCalled()
    expect(setContextMenuOpen).not.toHaveBeenCalled()

    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(tag, name.trim())
    expect(setContextMenuOpen).toHaveBeenCalledWith(false)

    const add = [...menu.querySelectorAll('button')].find((item) => item.textContent === 'Adicionar subtópico')
    await act(async () => add?.click())
    expect(setAddingSubtagTo).toHaveBeenCalledWith(tag)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('localizes direct topic and folder delete confirmations and escapes the unchanged title', async () => {
  await changeLanguage('pt-PT')
  jest.mocked(confirmDialog).mockResolvedValue(false)
  const deleteItem = jest.fn()
  const controller = { mutator: { deleteItem } } as unknown as NavigationController
  const title = '<untouched&title>'
  await NavigationController.prototype.remove.call(controller, { ...tag, title } as SNTag, true)
  await NavigationController.prototype.removeFolder.call(controller, { title } as SNFolder, true)

  expect(confirmDialog).toHaveBeenNthCalledWith(1, {
    title: 'Eliminar «&lt;untouched&amp;title&gt;»?',
    text: 'Ao eliminar este tópico, os seus subtópicos e notas são mantidos.',
    confirmButtonStyle: 'danger',
  })
  expect(confirmDialog).toHaveBeenNthCalledWith(2, {
    title: 'Eliminar «&lt;untouched&amp;title&gt;»?',
    text: 'Ao eliminar esta pasta, as suas subpastas e notas são mantidas.',
    confirmButtonStyle: 'danger',
  })
  expect(deleteItem).not.toHaveBeenCalled()
})
