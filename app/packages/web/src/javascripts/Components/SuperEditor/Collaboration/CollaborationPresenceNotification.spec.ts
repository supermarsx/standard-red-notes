import { addToast, toastStore, ToastType, updateToast } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { showCollaborationPresenceActivity } from './CollaborationPresenceNotification'

jest.mock('@standardrednotes/toast', () => ({
  addToast: jest.fn(),
  updateToast: jest.fn(),
  toastStore: { listen: jest.fn() },
  ToastType: { Regular: 'regular' },
}))

const listeners = new Set<Parameters<typeof toastStore.listen>[0]>()

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  jest.mocked(toastStore.listen).mockImplementation((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  })
})

afterEach(() => {
  listeners.forEach((listener) => listener([], undefined))
})

describe('showCollaborationPresenceActivity', () => {
  it('suppresses other sessions belonging to this account, without comparing display names', () => {
    showCollaborationPresenceActivity({ action: 'joined', label: 'Me', userUuid: 'self' }, 'self')
    showCollaborationPresenceActivity({ action: 'left', label: 'Me', userUuid: 'self' }, 'self')
    expect(addToast).not.toHaveBeenCalled()
    showCollaborationPresenceActivity({ action: 'joined', label: 'Me', userUuid: 'another-user' }, 'self')
    expect(addToast).toHaveBeenCalledTimes(1)
  })
  it('relocalizes joined and left activity without replacing the notifications', async () => {
    jest.mocked(addToast).mockReturnValueOnce('joined').mockReturnValueOnce('left')
    showCollaborationPresenceActivity({ action: 'joined', label: 'Alice' })
    showCollaborationPresenceActivity({ action: 'left', label: 'Alice' })

    expect(addToast).toHaveBeenNthCalledWith(1, {
      type: ToastType.Regular,
      message: 'Alice joined this note.',
    })
    expect(addToast).toHaveBeenNthCalledWith(2, {
      type: ToastType.Regular,
      message: 'Alice left this note.',
    })
    await changeLanguage('pt-PT')
    expect(updateToast).toHaveBeenCalledWith('joined', { message: 'Alice entrou nesta nota.' })
    expect(updateToast).toHaveBeenCalledWith('left', { message: 'Alice saiu desta nota.' })
    expect(addToast).toHaveBeenCalledTimes(2)
  })
})
