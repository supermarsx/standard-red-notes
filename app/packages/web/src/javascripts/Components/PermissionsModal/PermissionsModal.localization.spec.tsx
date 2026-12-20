/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ComponentAction, type ComponentPermission } from '@standardrednotes/features'
import { ContentType, type ComponentInterface, type PermissionDialog } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import PermissionsModalWrapper from './PermissionsModalWrapper'

jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) => {
    return isOpen ? <div role="dialog">{children}</div> : null
  },
}))
jest.mock('../Modal/ModalAndroidBackHandler', () => ({ __esModule: true, default: () => null }))
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
}))
jest.mock('@/Hooks/useSafeAreaPadding', () => ({ useAvailableSafeAreaPadding: () => ({}) }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const component = { displayName: 'Research <Plugin>' } as ComponentInterface
let root: Root
let container: HTMLDivElement

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  await changeLanguage('en-US')
})

const showPrompt = async (permissions: ComponentPermission[]) => {
  const setPermissionDialogUIHandler = jest.fn<void, [(request: PermissionDialog) => void]>()
  const application = {
    componentManager: { setPermissionDialogUIHandler },
    isStarted: () => true,
    addEventObserver: jest.fn(() => () => undefined),
  }
  await act(async () => root.render(<PermissionsModalWrapper application={application as never} />))
  expect(setPermissionDialogUIHandler).toHaveBeenCalledTimes(1)
  const callback = jest.fn()
  const request: PermissionDialog = {
    component,
    permissions,
    permissionsString: 'Legacy English permission sentence',
    actionBlock: jest.fn(),
    callback,
  }
  await act(async () => setPermissionDialogUIHandler.mock.calls[0][0](request))
  return { callback, setPermissionDialogUIHandler }
}

const button = (label: string) => [...container.querySelectorAll('button')].find((item) => item.textContent === label)!

it('shows structured note and FileSafe scopes and preserves the same unanswered request when the language changes', async () => {
  const permissions = [
    { name: ComponentAction.StreamContextItem },
    {
      name: ComponentAction.StreamItems,
      content_types: [
        ContentType.TYPES.FilesafeCredentials,
        ContentType.TYPES.FilesafeFileMetadata,
        ContentType.TYPES.FilesafeIntegration,
      ],
    },
    { name: ComponentAction.StreamItems, content_types: [ContentType.TYPES.FilesafeCredentials] },
  ]
  const exactRequestedScopes = JSON.stringify(permissions)
  const { callback, setPermissionDialogUIHandler } = await showPrompt(permissions)
  const dialog = container.querySelector('[role="dialog"]')!
  expect(dialog.textContent).toContain('Plugin permissions')
  expect(dialog.querySelector('bdi')?.textContent).toBe(component.displayName)
  expect(dialog.textContent).toContain('Read notes opened with this plugin')
  expect(dialog.textContent).toContain('create or edit these items')
  expect(dialog.textContent).toContain('Deletions require separate confirmation.')
  expect(dialog.textContent).toContain('FileSafe file metadata')
  expect(dialog.textContent).toContain('FileSafe integrations')
  expect([...dialog.querySelectorAll('li')].filter((item) => item.textContent === 'FileSafe credentials')).toHaveLength(
    1,
  )
  expect(dialog.textContent).not.toContain('Legacy English permission sentence')

  const allow = button('Allow access')
  allow.focus()
  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[role="dialog"]')).toBe(dialog)
  expect(dialog.textContent).toContain('Permissões da extensão')
  expect(dialog.textContent).toContain('Credenciais do FileSafe')
  expect(dialog.textContent).toContain('Metadados de ficheiros do FileSafe')
  expect(dialog.textContent).toContain('A eliminação exige confirmação separada.')
  expect(allow.textContent).toBe('Permitir acesso')
  expect(document.activeElement).toBe(allow)
  expect(setPermissionDialogUIHandler).toHaveBeenCalledTimes(1)
  expect(callback).not.toHaveBeenCalled()
  expect(JSON.stringify(permissions)).toBe(exactRequestedScopes)

  await act(async () => allow.click())
  expect(callback).toHaveBeenCalledTimes(1)
  expect(callback).toHaveBeenCalledWith(true)
  expect(container.querySelector('[role="dialog"]')).toBeNull()
})

it('keeps bulk-only scope distinct from note access and declines when Cancel is clicked', async () => {
  const { callback } = await showPrompt([
    { name: ComponentAction.StreamItems, content_types: [ContentType.TYPES.FilesafeFileMetadata] },
  ])
  expect(container.textContent).toContain('FileSafe file metadata')
  expect(container.textContent).not.toContain('Read notes opened with this plugin')
  await act(async () => button('Cancel').click())
  expect(callback).toHaveBeenCalledTimes(1)
  expect(callback).toHaveBeenCalledWith(false)
  expect(container.querySelector('[role="dialog"]')).toBeNull()
})

it('shows unidentified scopes as identifiers', async () => {
  await showPrompt([
    { name: ComponentAction.StreamItems, content_types: ['org.example.type'] },
    { name: 'future-action' as ComponentAction },
  ])
  expect(container.textContent).toContain('Items of type org.example.type')
  expect(container.textContent).toContain('Permission identifier future-action')
})
