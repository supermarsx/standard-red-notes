import { FunctionComponent, useCallback, useRef } from 'react'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import { WebApplicationGroup } from '@/Application/WebApplicationGroup'
import { isDesktopApplication } from '@/Utils'
import { NoteViewController } from '../NoteView/Controller/NoteViewController'
import Button from '@/Components/Button/Button'
import Icon from '../Icon/Icon'
import AlertDialog from '../AlertDialog/AlertDialog'
import HorizontalSeparator from '../Shared/HorizontalSeparator'
import { useTranslation } from 'react-i18next'

type Props = {
  application: WebApplication
  applicationGroup: WebApplicationGroup
}

const ConfirmSignoutModal: FunctionComponent<Props> = ({ application, applicationGroup }) => {
  const { t } = useTranslation('settings')
  const hasAccount = application.hasAccount()
  const hasAnyBackupsEnabled =
    application.fileBackups?.isFilesBackupsEnabled() ||
    application.fileBackups?.isPlaintextBackupsEnabled() ||
    application.fileBackups?.isTextBackupsEnabled()

  const cancelRef = useRef<HTMLButtonElement>(null)
  const closeDialog = useCallback(() => {
    application.accountMenuController.setSigningOut(false)
  }, [application.accountMenuController])

  const workspaces = applicationGroup.getDescriptors()
  const showWorkspaceWarning = workspaces.length > 1 && isDesktopApplication()

  /**
   * Standard Red Notes (last-edit-loss fix — logout): an edit typed within the Super
   * editor's ~1s debounce window is not yet dirty, so signOut()'s clearAllData would
   * wipe it before it ever reached IndexedDB (and signOut's own getDirtyItems warning
   * would not see it). FLUSH every open note editor's pending serialize and AWAIT local
   * propagation BEFORE calling signOut, so the edit becomes dirty + persisted and is
   * correctly included in signOut's unsaved-changes accounting.
   */
  const flushPendingEditorSaves = useCallback(async () => {
    try {
      const controllers = application.itemControllerGroup.itemControllers
      await Promise.all(
        controllers.map((controller) => {
          return controller instanceof NoteViewController ? controller.flushAndAwaitPendingSave() : Promise.resolve()
        }),
      )
    } catch (error) {
      console.error(error)
    }
  }, [application])

  const confirm = useCallback(() => {
    closeDialog()

    void (async () => {
      await flushPendingEditorSaves()
      application.user.signOut().catch(console.error)
    })()
  }, [application, closeDialog, flushPendingEditorSaves])

  return (
    <AlertDialog closeDialog={closeDialog}>
      <div className="flex items-center justify-between text-lg font-bold">
        {t(hasAccount ? 'signOutWorkspaceQuestion' : 'clearWorkspaceQuestion')}
        <button
          className="hover:bg-contrast rounded p-1 font-bold"
          onClick={closeDialog}
          aria-label={t('common:close')}
        >
          <Icon type="close" />
        </button>
      </div>
      <div className="sk-panel-row">
        <div>
          <p className="text-foreground text-base lg:text-sm">{t('workspaceRemovalConfirmation')}</p>
          {showWorkspaceWarning && (
            <>
              <br />
              <p className="text-foreground text-base lg:text-sm">
                {t('workspaceRemovalOtherSessions', {
                  signOutAll: t('auth:signOutAllWorkspaces'),
                  switchWorkspace: t('account:switchWorkspace'),
                })}
              </p>
            </>
          )}
        </div>
      </div>

      {hasAnyBackupsEnabled && (
        <>
          <HorizontalSeparator classes="my-2" />
          <div className="flex">
            <div className="sk-panel-row"></div>
            <div>
              <p className="text-foreground text-base lg:text-sm">{t('workspaceRemovalBackups')}</p>
              <button
                className="sk-a mt-2 cursor-pointer rounded p-0 capitalize lg:text-sm"
                onClick={() => {
                  void application.fileBackups?.openAllDirectoriesContainingBackupFiles()
                }}
              >
                {t('workspaceRemovalViewBackups')}
              </button>
            </div>
          </div>
        </>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <Button ref={cancelRef} onClick={closeDialog}>
          {t('common:cancel')}
        </Button>
        <Button primary colorStyle="danger" onClick={confirm}>
          {t(hasAccount ? 'account:signOut' : 'clearWorkspace')}
        </Button>
      </div>
    </AlertDialog>
  )
}

ConfirmSignoutModal.displayName = 'ConfirmSignoutModal'

const ConfirmSignoutContainer = (props: Props) => {
  if (!props.application.accountMenuController.signingOut) {
    return null
  }
  return <ConfirmSignoutModal {...props} />
}

export default observer(ConfirmSignoutContainer)
