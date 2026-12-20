import Spinner from '@/Components/Spinner/Spinner'
import { classNames } from '@standardrednotes/utils'
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconType, PrefKey, PrefDefaults, SNNote } from '@standardrednotes/snjs'
import Icon from '../Icon/Icon'
import { useApplication } from '../ApplicationProvider'
import { observer } from 'mobx-react-lite'
import { VisuallyHidden } from '@ariakit/react'
import Button from '../Button/Button'
import Popover from '../Popover/Popover'
import { getRelativeTimeString } from '@/Utils/GetRelativeTimeString'
import { useCollaborationStatus } from '../SuperEditor/Collaboration/useCollaborationStatus'
import { useCollaborationActivity } from './useCollaborationActivity'
import type { NoteViewController } from './Controller/NoteViewController'
import { CollaborationSaverRegistry } from '../SuperEditor/Collaboration/CollaborationSaverElection'
import { noteSaveReceiptKey } from './noteSaveReceipt'
import type noteSaveStatus from '@/Internationalization/Resources/en/noteSaveStatus'

type NoteSaveText = keyof typeof noteSaveStatus

type NoteStatusCopy = {
  message: NoteSaveText
  description?: NoteSaveText
  noteTitle?: string
}

export type NoteStatus = {
  type: 'saving' | 'saved' | 'error' | 'waiting'
  localFailure?: boolean
} & (
  | { translation: NoteStatusCopy; message?: never; description?: never }
  | { translation?: never; message: string; description?: ReactNode }
)

const IndicatorWithTooltip = ({
  className,
  onClick,
  icon,
  isTooltipVisible,
  setIsTooltipVisible,
  children,
  animateIcon = false,
  activity,
  label,
}: {
  className: string
  onClick: () => void
  icon: IconType
  isTooltipVisible: boolean
  setIsTooltipVisible: React.Dispatch<React.SetStateAction<boolean>>
  children: ReactNode
  animateIcon?: boolean
  activity?: boolean
  label?: string
}) => {
  const { t } = useTranslation('editor')
  const buttonRef = useRef<HTMLButtonElement>(null)

  return (
    <div className="note-status-tooltip-container">
      <button
        className={classNames('peer flex h-5 w-5 cursor-pointer items-center justify-center rounded-full', className)}
        onClick={onClick}
        ref={buttonRef}
      >
        {activity !== undefined ? (
          <span
            aria-hidden="true"
            data-collaboration-activity={activity ? 'pulsing' : 'idle'}
            className={classNames(
              'h-2 w-2 rounded-full bg-current transition-[opacity,transform] duration-200 motion-reduce:transition-none',
              activity ? 'scale-125 opacity-100' : 'scale-75 opacity-40',
            )}
          />
        ) : animateIcon ? (
          <Spinner className="h-3 w-3" />
        ) : (
          <Icon type={icon} size="small" />
        )}
        <VisuallyHidden>{label ?? t('noteSyncStatus')}</VisuallyHidden>
      </button>
      <Popover
        title={t('noteSyncStatus')}
        open={isTooltipVisible}
        togglePopover={() => setIsTooltipVisible((visible) => !visible)}
        className="px-3 py-2"
        containerClassName="!min-w-0 !w-auto max-w-[90vw]"
        anchorElement={buttonRef}
        side="bottom"
        align="center"
        offset={6}
        disableMobileFullscreenTakeover
        disableApplyingMobileWidth
      >
        {children}
      </Popover>
    </div>
  )
}

type Props = {
  note: SNNote
  status: NoteStatus | undefined
  syncTakingTooLong: boolean
  updateSavingIndicator?: boolean
  controller?: NoteViewController
}

const NoteStatusIndicator = ({
  note,
  status,
  syncTakingTooLong,
  updateSavingIndicator = PrefDefaults[PrefKey.UpdateSavingStatusIndicator],
  controller,
}: Props) => {
  const application = useApplication()
  const { t, i18n } = useTranslation(['editor', 'settings'])
  const locale = i18n.resolvedLanguage
  const translation = status?.translation
  const values =
    translation && 'noteTitle' in translation
      ? { title: translation.noteTitle || t('settings:recentNotesUntitled') }
      : {}
  const message = translation ? t(translation.message, values) : status?.message
  const description = translation?.description ? t(translation.description, values) : status?.description
  const collaboration = useCollaborationStatus(note.uuid)
  const collaborationActive = collaboration?.status.kind === 'active'
  const collaborationActivity = useCollaborationActivity(note.uuid, collaborationActive)
  const [isTooltipVisible, setIsTooltipVisible] = useState(false)
  const [, refreshReceipt] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const [retryFailed, setRetryFailed] = useState(false)
  useEffect(() => {
    if (!controller) {
      return
    }
    const refresh = () => refreshReceipt((revision) => revision + 1)
    const stopNote = controller.addNoteInnerValueChangeObserver(refresh)
    const stopRoom = CollaborationSaverRegistry.subscribe(note.uuid, refresh)
    return () => {
      stopNote()
      stopRoom()
    }
  }, [controller, note.uuid])

  const toggleTooltip = useCallback(() => {
    setIsTooltipVisible((visible) => !visible)
  }, [])

  const toggleShowPreference = useCallback(() => {
    void application.setPreference(PrefKey.UpdateSavingStatusIndicator, !updateSavingIndicator)
  }, [application, updateSavingIndicator])

  if (controller && updateSavingIndicator && !controller.dealloced) {
    const current = controller.item ?? note
    const localState = controller.saveReceiptStateForView
    const deviceOnly = !!current.localOnly || application.sessions.isSignedOut()
    const pendingRoom = collaborationActive && !CollaborationSaverRegistry.isDurabilityConfirmed(note.uuid)
    const key = noteSaveReceiptKey({
      localState,
      localError: status?.localFailure === true,
      syncError: status?.type === 'error',
      syncTakingTooLong,
      pendingRoom,
      draft: controller.isTemplateNote,
      deviceOnly,
      dirty: !!current.dirty,
      neverSynced: current.neverSynced,
    })
    const isFailure = key === 'saveReceiptFailed' || key === 'saveReceiptDelayed'
    const isWorking = key === 'saveReceiptWriting'
    return (
      <IndicatorWithTooltip
        className={isFailure ? 'bg-danger text-danger-contrast' : 'bg-contrast text-info'}
        onClick={toggleTooltip}
        icon={isFailure ? 'warning' : key === 'saveReceiptQueued' || pendingRoom ? 'clock' : 'check'}
        animateIcon={isWorking}
        activity={collaborationActive && !isFailure && !isWorking ? collaborationActivity : undefined}
        label={t(key)}
        isTooltipVisible={isTooltipVisible}
        setIsTooltipVisible={setIsTooltipVisible}
      >
        <div className="text-sm font-bold">{t(key)}</div>
        {key === 'saveReceiptSynced' && current.lastSyncEnd && (
          <div className="mt-1 text-xs">{current.lastSyncEnd.toLocaleString(locale)}</div>
        )}
        {isFailure && description && <div className="mt-1 text-xs">{description}</div>}
        {retryFailed && (
          <p role="alert" className="text-danger mt-1 text-xs">
            {t('saveReceiptRetryFailed')}
          </p>
        )}
        {(isFailure || pendingRoom || key === 'saveReceiptQueued') && application.items.findItem(note.uuid) && (
          <Button
            small
            className="mt-1"
            disabled={retrying}
            onClick={async () => {
              setRetrying(true)
              setRetryFailed(false)
              try {
                await controller.retrySaveReceipt()
              } catch {
                setRetryFailed(true)
              } finally {
                setRetrying(false)
              }
            }}
          >
            {t('saveReceiptRetry')}
          </Button>
        )}
      </IndicatorWithTooltip>
    )
  }

  if (updateSavingIndicator && !status && !collaborationActive) {
    return null
  }

  if (status && status.type === 'error') {
    return (
      <IndicatorWithTooltip
        className="bg-danger text-danger-contrast"
        onClick={toggleTooltip}
        icon="warning"
        isTooltipVisible={isTooltipVisible}
        setIsTooltipVisible={setIsTooltipVisible}
      >
        <div className="text-danger text-sm font-bold">{message}</div>
        {description && <div className="mt-0.5">{description}</div>}
      </IndicatorWithTooltip>
    )
  }

  if (syncTakingTooLong) {
    return (
      <IndicatorWithTooltip
        className="bg-warning text-warning-contrast"
        onClick={toggleTooltip}
        icon={status && status.type === 'saving' ? 'sync' : 'warning'}
        isTooltipVisible={isTooltipVisible}
        setIsTooltipVisible={setIsTooltipVisible}
      >
        {status ? (
          <>
            <div className="text-warning text-sm font-bold">{message}</div>
            {description && <div className="mt-0.5">{description}</div>}
          </>
        ) : (
          <div className="text-warning text-sm font-bold">{t('noteSyncTakingTooLong')}</div>
        )}
      </IndicatorWithTooltip>
    )
  }

  if (collaborationActive && (!status || status.type === 'saving' || status.type === 'saved')) {
    return (
      <IndicatorWithTooltip
        className="text-info"
        onClick={toggleTooltip}
        icon="check"
        activity={collaborationActivity}
        isTooltipVisible={isTooltipVisible}
        setIsTooltipVisible={setIsTooltipVisible}
      >
        <div className="text-sm font-bold">{message ?? t('noteSyncLiveCollaboration')}</div>
        {description && <div className="mt-0.5">{description}</div>}
        <div className="mt-0.5">{t('noteSyncActivityDescription')}</div>
      </IndicatorWithTooltip>
    )
  }

  if (updateSavingIndicator && status) {
    return (
      <IndicatorWithTooltip
        className={classNames(
          status.type === 'saving' && 'bg-contrast',
          status.type === 'saved' && 'bg-success text-success-contrast',
          status.type === 'waiting' && 'bg-warning text-warning-contrast',
        )}
        onClick={toggleTooltip}
        icon={status.type === 'saving' ? 'sync' : status.type === 'waiting' ? 'clock' : 'check'}
        animateIcon={status.type === 'saving'}
        isTooltipVisible={isTooltipVisible}
        setIsTooltipVisible={setIsTooltipVisible}
      >
        <div className="text-sm font-bold">{message}</div>
        {description && <div className="mt-0.5">{description}</div>}
        {status.type === 'waiting' && note.lastSyncEnd && (
          <div className="mt-0.5">
            {t('noteSyncLastSynced', { time: getRelativeTimeString(note.lastSyncEnd, locale) })}
          </div>
        )}
        {status.type === 'waiting' ? (
          <Button
            small
            className="mt-1"
            onClick={() => {
              application.sync.sync().catch(console.error)
              toggleTooltip()
            }}
          >
            {t('settings:syncNowButton')}
          </Button>
        ) : (
          <Button small className="mt-1" onClick={toggleShowPreference}>
            {t('noteSyncDisableStatusUpdates')}
          </Button>
        )}
      </IndicatorWithTooltip>
    )
  }

  return (
    <IndicatorWithTooltip
      className="bg-contrast text-passive-1"
      onClick={toggleTooltip}
      icon="info"
      isTooltipVisible={isTooltipVisible}
      setIsTooltipVisible={setIsTooltipVisible}
    >
      <div className="text-sm font-bold">{t('noteSyncStatusUpdatesDisabled')}</div>
      <Button small className="mt-1" onClick={toggleShowPreference}>
        {t('noteSyncEnableStatusUpdates')}
      </Button>
    </IndicatorWithTooltip>
  )
}

export default observer(NoteStatusIndicator)
