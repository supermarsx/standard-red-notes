import { observer } from 'mobx-react-lite'
import { useCallback, useMemo, useState } from 'react'
import Modal, { ModalAction } from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import { ExportModalController } from '@/Controllers/ExportModal/ExportModalController'
import { useApplication } from '../ApplicationProvider'
import Button from '../Button/Button'
import Spinner from '../Spinner/Spinner'
import { ToastType } from '@standardrednotes/toast'
import { exportAllNotesAsMarkdown, MarkdownExportError } from '@/Utils/exportAllNotesAsMarkdown'
import i18n from '@/Internationalization/i18n'
import { useTranslation } from 'react-i18next'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { localizedArchiveFileName, localizedBackupEntryNames } from '@/Utils/localizedExportFileNames'
import { describeBackupCreationFailure } from '@/Utils/describeBackupCreationFailure'

type ExportKind = 'encrypted' | 'decrypted' | 'markdown'

const ExportModal = ({ exportModalController }: { exportModalController: ExportModalController }) => {
  const { t } = useTranslation('editor')
  const application = useApplication()
  const { isVisible, close } = exportModalController
  const [busy, setBusy] = useState<ExportKind | null>(null)

  const hasAccount = application.hasAccount()

  const runExport = useCallback(
    async (kind: ExportKind) => {
      setBusy(kind)
      try {
        if (kind !== 'markdown') {
          const encrypted = kind === 'encrypted'
          let locale: string | undefined
          const archiveLocale = () => (locale ??= i18n.resolvedLanguage ?? i18n.language)
          await application.archiveService.downloadBackup(
            encrypted,
            () =>
              localizedArchiveFileName(
                encrypted ? 'exportEncryptedBackupName' : 'exportDecryptedBackupName',
                undefined,
                archiveLocale(),
              ),
            () => localizedBackupEntryNames(archiveLocale()),
          )
        } else {
          const count = await exportAllNotesAsMarkdown(application)
          if (count === 0) {
            addLocalizedToast({ type: ToastType.Regular }, () => ({ message: i18n.t('editor:exportNoNotes') }))
          }
        }
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => {
          if (kind !== 'markdown') {
            return { message: describeBackupCreationFailure(error) }
          }
          return {
            message:
              error instanceof MarkdownExportError ? error.localizedMessage() : i18n.t('editor:exportNotesFailed'),
          }
        })
      } finally {
        setBusy(null)
      }
    },
    [application],
  )

  const modalActions: ModalAction[] = useMemo(
    () => [
      {
        label: t('common:done'),
        type: 'cancel',
        onClick: close,
        mobileSlot: 'left',
      },
    ],
    [close, t],
  )

  const options: { kind: ExportKind; title: string; description: string; disabled?: boolean; disabledHint?: string }[] =
    [
      {
        kind: 'encrypted',
        title: t('exportEncryptedBackup'),
        description: t('exportEncryptedBackupInfo'),
        disabled: !hasAccount,
        disabledHint: t('exportEncryptedBackupSignIn'),
      },
      {
        kind: 'decrypted',
        title: t('exportDecryptedBackup'),
        description: t('exportDecryptedBackupInfo'),
      },
      {
        kind: 'markdown',
        title: 'Markdown',
        description: t('exportAllMarkdownInfo'),
      },
    ]

  return (
    <ModalOverlay isOpen={isVisible} close={close}>
      <Modal title={t('common:export')} close={close} actions={modalActions} className="flex flex-col">
        <div className="divide-border min-h-0 flex-grow divide-y overflow-y-auto px-4 py-2">
          {options.map((option) => (
            <div key={option.kind} className="flex items-center justify-between gap-4 py-3.5">
              <div className="flex flex-col pr-2">
                <div className="text-base font-semibold lg:text-sm">{option.title}</div>
                <div className="text-passive-0 mt-1 text-sm lg:text-xs">
                  {option.disabled && option.disabledHint ? option.disabledHint : option.description}
                </div>
              </div>
              <Button
                primary
                small
                disabled={option.disabled || busy !== null}
                disabledReason={option.disabled ? option.disabledHint : undefined}
                onClick={() => runExport(option.kind)}
                className="flex items-center whitespace-nowrap"
              >
                {busy === option.kind ? <Spinner className="my-1" /> : t('common:export')}
              </Button>
            </div>
          ))}
        </div>
      </Modal>
    </ModalOverlay>
  )
}

export default observer(ExportModal)
