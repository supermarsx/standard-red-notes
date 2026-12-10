import { ASSISTANT_PRIVACY_REMINDER_DELAY_DAYS } from '@/Assistant/assistantLocalSettings'
import { useAssistantCopy } from './useAssistantCopy'
import Button from '../Button/Button'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'

export type AssistantNoticeDismissalMode = 'once' | '15-days' | 'never'

type Props = {
  onSelect: (mode: AssistantNoticeDismissalMode) => void
  onClose: () => void
}

/** Presentation only: the parent owns the reminder policy and its persistence. */
export function AssistantNoticeDismissal({ onSelect, onClose }: Props) {
  const copy = useAssistantCopy()
  const select = (mode: AssistantNoticeDismissalMode) => {
    onSelect(mode)
    onClose()
  }
  return (
    <ModalOverlay
      isOpen
      close={onClose}
      modal
      aria-label={copy('assistantHidePrivacyReminder')}
      aria-modal="true"
      className="border-border !m-4 !h-auto !max-h-[85vh] !max-w-sm rounded border"
    >
      <Modal
        title={copy('assistantHidePrivacyReminder')}
        close={onClose}
        actions={[{ label: copy('assistantCancel'), type: 'cancel', onClick: onClose, mobileSlot: 'left' }]}
      >
        <div className="space-y-3 p-4">
          <p className="text-passive-0 text-sm">{copy('assistantPrivacyReminderTiming')}</p>
          <div className="flex flex-col gap-2">
            <Button type="button" fullWidth onClick={() => select('once')}>
              {copy('assistantJustThisTime')}
            </Button>
            <Button type="button" fullWidth onClick={() => select('15-days')}>
              {copy('assistantRemind15Days', { days: ASSISTANT_PRIVACY_REMINDER_DELAY_DAYS })}
            </Button>
            <Button type="button" fullWidth onClick={() => select('never')}>
              {copy('assistantSuppressReminder')}
            </Button>
          </div>
        </div>
      </Modal>
    </ModalOverlay>
  )
}

export default AssistantNoticeDismissal
