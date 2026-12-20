/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ReviewTools } from './ReviewTools'
import { mutatePrivateNoteComments } from '@/Comments/PrivateNoteComments'
import { COMMENT_INDICATORS_PREF_KEY } from '@/Comments/CommentPreferences'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { confirmDialog } from '@standardrednotes/ui-services'
import type { ToolbarButtonProps } from './ToolbarButton'

let mockOwner = false
let mockAuthorized = true
let mockReadOnly = false
let mockShared = false
const mockUser = { uuid: 'self' }
const mockIdentity = { noteUuid: 'note', userUuid: 'self' }
const mockNote = { uuid: 'note', locked: false, trashed: false, getAppDomainValue: () => undefined }
const mockApplication = {
  items: { findItem: () => mockNote },
  sessions: { getUser: () => mockUser, isCurrentSessionReadOnly: () => false },
  isAuthorizedToRenderItem: () => mockAuthorized,
  vaults: { getItemVault: () => (mockShared ? { isSharedVaultListing: () => true } : undefined) },
  vaultUsers: { isCurrentUserReadonlyVaultMember: () => mockReadOnly },
  setPreference: jest.fn(),
  notesController: { purgeNoteComments: jest.fn() },
  historyModalController: { openModal: jest.fn() },
}
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))
jest.mock('@standardrednotes/ui-services', () => ({
  ...jest.requireActual('@standardrednotes/ui-services'),
  confirmDialog: jest.fn(),
}))

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Components/NotesOptions/DeferredNoteDialogs', () => ({
  __esModule: true,
  default: ({
    note,
    open,
    onClose,
  }: {
    note: { uuid: string }
    open: Record<string, boolean>
    onClose: () => void
  }) => (
    <button aria-label="Close sharing" onClick={onClose}>
      {note.uuid}:{Object.keys(open).join(',')}
    </button>
  ),
}))
jest.mock('@/Hooks/usePreference', () => ({ __esModule: true, default: () => undefined }))
jest.mock('@/Comments/CommentPermissions', () => ({ canPurgeAllNoteComments: () => mockOwner }))
jest.mock('../../Collaboration/CollaborationKeyDerivation', () => ({
  resolveNoteEncryptionIdentity: () => mockIdentity,
}))
jest.mock('@/Comments/PrivateNoteComments', () => ({ mutatePrivateNoteComments: jest.fn() }))
jest.mock('@/Comments/useNoteComments', () => ({
  useNoteComments: () => {
    throw new Error('Review must not start a collaboration room')
  },
}))
jest.mock('@lexical/react/LexicalComposerContext', () => ({
  useLexicalComposerContext: () => [{ dispatchCommand: () => {}, isEditable: () => true }],
}))
jest.mock('../../EditorControlsContext', () => ({ useEditorControlsState: () => ({ openComments: () => {} }) }))
jest.mock('./ToolbarButton', () => ({
  __esModule: true,
  default: ({ name, children, onSelect, active: _active, ...props }: ToolbarButtonProps) => (
    <button {...props} onClick={onSelect}>
      {children ?? name}
    </button>
  ),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en')
  mockOwner = false
  mockAuthorized = true
  mockReadOnly = false
  mockShared = false
  jest.mocked(confirmDialog).mockReset().mockResolvedValue(true)
  mockApplication.setPreference.mockResolvedValue(undefined)
  mockApplication.notesController.purgeNoteComments.mockResolvedValue([])
  jest.mocked(mutatePrivateNoteComments).mockResolvedValue(undefined)
})

it('gives captions, cross-references, note forks, and proofreading their own labelled command groups', async () => {
  const view = await mount()
  try {
    for (const [label, command] of [
      ['Manage captions', 'Manage captions'],
      ['Cross-references', 'Insert cross-reference'],
      ['Note forks', 'Fork note'],
      ['Proofreading and accessibility', 'Proofreading and accessibility'],
    ]) {
      const group = view.element.querySelector(`[role="group"][aria-label="${label}"]`)
      const commands = group?.querySelector('.super-ribbon-commands')
      expect(
        Array.from(commands?.querySelectorAll('button') ?? []).some((button) => button.textContent === command),
      ).toBe(true)
      expect(group?.querySelector(':scope > [aria-hidden="true"]')?.textContent?.trim()).toBe(label)
    }
  } finally {
    await view.close()
  }
})

async function mount() {
  const element = document.createElement('div')
  const root = createRoot(element)
  await act(async () => root.render(<ReviewTools note={mockNote as never} />))
  return {
    element,
    close: async () => act(async () => root.unmount()),
    click: async (label: string) => {
      const button = element.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
      if (!button) {
        throw new Error(`Missing ${label}`)
      }
      await act(async () => button.click())
    },
  }
}

it('opens Review without joining a room and hides owner-only purge from members', async () => {
  const view = await mount()
  try {
    expect(view.element.querySelector('[aria-label="Purge all comments"]')).toBeNull()
    await view.click('Show comment indicators')
    expect(mockApplication.setPreference).toHaveBeenCalledWith(COMMENT_INDICATORS_PREF_KEY, false)
  } finally {
    await view.close()
  }
})

it('pairs every visible Review action with a compact decorative icon and visible label', async () => {
  mockOwner = true
  const view = await mount()
  try {
    for (const label of [
      'Show comments panel',
      'New comment on selection',
      'Show comment indicators',
      'Purge my comments',
      'Purge all comments',
      'Manage note access…',
      'Create share link',
    ]) {
      const button = view.element.querySelector(`button[aria-label="${label}"]`)
      const icon = button?.querySelector('.super-toolbar-icon')
      expect(icon).not.toBeNull()
      expect(icon?.getAttribute('aria-hidden')).toBe('true')
      expect(icon?.classList.contains('shrink-0')).toBe(true)
      expect(button?.textContent?.trim().length).toBeGreaterThan(0)
      expect(icon?.parentElement?.classList.contains('gap-1.5')).toBe(true)
    }
  } finally {
    await view.close()
  }
})

it('keeps purge actions in one Comments group, stacking on narrow screens and using three ribbon rows at sm+', async () => {
  mockOwner = true
  const view = await mount()
  try {
    const group = view.element.querySelector('[role="group"][aria-label="Comments"]')!
    expect(group.querySelectorAll('button')).toHaveLength(5)
    expect(group.querySelector('[aria-label="Purge my comments"]')).not.toBeNull()
    expect(group.querySelector('[aria-label="Purge all comments"]')).not.toBeNull()
    expect(group.firstElementChild?.classList.contains('grid-cols-1')).toBe(true)
    expect(group.firstElementChild?.classList.contains('sm:grid-flow-col')).toBe(true)
    expect(group.firstElementChild?.classList.contains('sm:grid-cols-none')).toBe(true)
    expect(group.firstElementChild?.classList.contains('sm:grid-rows-3')).toBe(true)
    expect(group.lastElementChild?.textContent?.trim()).toBe('Comments')
    expect(view.element.querySelector('[aria-label="Remove comments"]')).toBeNull()
  } finally {
    await view.close()
  }
})

it('updates a visible Review error and the distinct purge confirmations in the active language', async () => {
  mockOwner = true
  const view = await mount()
  try {
    mockApplication.setPreference.mockRejectedValueOnce(new Error('Unavailable'))
    await view.click('Show comment indicators')
    const alert = () => view.element.querySelector('[role="alert"]')?.textContent
    expect(alert()).toBe('Comment display preference could not be saved.')

    await act(() => changeLanguage('pt-PT'))
    expect(alert()).toBe('Não foi possível guardar a preferência de apresentação dos comentários.')

    const actualConfirm =
      jest.requireActual<typeof import('@standardrednotes/ui-services')>('@standardrednotes/ui-services').confirmDialog
    jest.mocked(confirmDialog).mockImplementationOnce(actualConfirm)
    await view.click('Eliminar os meus comentários')
    const dialog = document.querySelector('.sk-modal')
    expect(dialog?.textContent).toContain('As respostas de outras pessoas são mantidas.')
    expect(dialog?.textContent).toContain('Eliminar os seus comentários nesta nota?')

    await act(() => changeLanguage('en-US'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog?.textContent).toContain('Replies written by other people are kept.')
    expect(dialog?.querySelector('#button-1')?.textContent?.trim()).toBe('Purge comments')
    await act(async () => dialog?.querySelector<HTMLButtonElement>('#button-0')?.click())

    jest.mocked(confirmDialog).mockImplementationOnce(actualConfirm)
    await view.click('Purge all comments')
    const ownerDialog = document.querySelector('.sk-modal')
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(ownerDialog)
    expect(ownerDialog?.textContent).toContain('Os comentários privados de outras pessoas são mantidos.')
    expect(ownerDialog?.textContent).toContain('Eliminar todos os comentários nesta nota?')
    expect(ownerDialog?.querySelector('#button-1')?.textContent?.trim()).toBe('Eliminar comentários')
    await act(async () => ownerDialog?.querySelector<HTMLButtonElement>('#button-0')?.click())
    expect(mutatePrivateNoteComments).not.toHaveBeenCalled()
  } finally {
    await act(async () => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await view.close()
    await changeLanguage('en-US')
  }
})

it('opens both sharing dialogs for the note in Review', async () => {
  const view = await mount()
  try {
    const group = view.element.querySelector('[role="group"][aria-label="Share"]')
    expect(group?.querySelectorAll('button')).toHaveLength(2)
    await view.click('Manage note access…')
    expect(view.element.textContent).toContain('note:noteAccess')
    await view.click('Close sharing')
    await view.click('Create share link')
    expect(view.element.textContent).toContain('note:share')
  } finally {
    await view.close()
  }
})

it('opens note history and compare mode from the Revisions group and rechecks access on click', async () => {
  const view = await mount()
  try {
    const group = view.element.querySelector('[role="group"][aria-label="Revisions"]')
    expect(group?.querySelectorAll('button')).toHaveLength(2)
    await view.click('Revision history')
    await view.click('Compare changes')
    expect(mockApplication.historyModalController.openModal.mock.calls).toEqual([
      [mockNote, false],
      [mockNote, true],
    ])
    mockAuthorized = false
    await view.click('Compare changes')
    expect(mockApplication.historyModalController.openModal).toHaveBeenCalledTimes(2)
  } finally {
    await view.close()
  }
})

it('keeps access details available to a shared reader and disables creating a link', async () => {
  mockShared = true
  mockReadOnly = true
  const view = await mount()
  try {
    expect(view.element.querySelector('button[aria-label="Create share link"]')).toHaveProperty('disabled', true)
    await view.click('Manage note access…')
    expect(view.element.textContent).toContain('note:noteAccess')
  } finally {
    await view.close()
  }
})

it('requires confirmation and independently removes private and authored shared comments', async () => {
  const view = await mount()
  try {
    jest.mocked(confirmDialog).mockResolvedValueOnce(false)
    await view.click('Purge my comments')
    expect(mutatePrivateNoteComments).not.toHaveBeenCalled()
    expect(mockApplication.notesController.purgeNoteComments).not.toHaveBeenCalled()
    await view.click('Purge my comments')
    expect(mutatePrivateNoteComments).toHaveBeenCalledWith(mockApplication, 'note', expect.any(Function))
    const clear = jest.mocked(mutatePrivateNoteComments).mock.calls[0][2]
    expect(clear([{} as never])).toEqual([])
    expect(mockApplication.notesController.purgeNoteComments).toHaveBeenCalledWith(mockNote, 'mine', mockIdentity)
  } finally {
    await view.close()
  }
})

it('rechecks ownership and access after the confirmation dialog', async () => {
  mockOwner = true
  const view = await mount()
  try {
    jest.mocked(confirmDialog).mockImplementationOnce(async () => {
      mockOwner = false
      return true
    })
    await view.click('Purge all comments')
    expect(mutatePrivateNoteComments).not.toHaveBeenCalled()
    expect(mockApplication.notesController.purgeNoteComments).not.toHaveBeenCalled()
    expect(view.element.querySelector('[role="alert"]')?.textContent).toContain('could not be removed')
  } finally {
    await view.close()
  }
})

it('the owner can purge all shared comments while clearing only their own private storage', async () => {
  mockOwner = true
  const view = await mount()
  try {
    await view.click('Purge all comments')
    expect(mockApplication.notesController.purgeNoteComments).toHaveBeenCalledWith(mockNote, 'all', mockIdentity)
    const { text } = jest.mocked(confirmDialog).mock.calls[0][0]
    expect(typeof text === 'function' && text()).toContain('Other people’s private comments are kept')
  } finally {
    await view.close()
  }
})
