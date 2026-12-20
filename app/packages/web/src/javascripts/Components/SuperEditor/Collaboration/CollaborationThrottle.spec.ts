import { addToast } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { showCollaborationThrottle } from './CollaborationThrottle'

jest.mock('@standardrednotes/toast', () => ({
  addToast: jest.fn(),
  updateToast: jest.fn(),
  toastStore: { listen: () => () => undefined },
  ToastType: { Regular: 'regular' },
}))

it('coalesces a burst across collaboration consumers and allows a later reminder', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.useFakeTimers().setSystemTime(100_000)
  showCollaborationThrottle()
  showCollaborationThrottle()
  expect(addToast).toHaveBeenCalledTimes(1)
  expect(addToast).toHaveBeenCalledWith(
    expect.objectContaining({ message: expect.stringContaining('temporarily throttled') }),
  )
  jest.advanceTimersByTime(30_000)
  showCollaborationThrottle()
  expect(addToast).toHaveBeenCalledTimes(2)
  jest.useRealTimers()
})
