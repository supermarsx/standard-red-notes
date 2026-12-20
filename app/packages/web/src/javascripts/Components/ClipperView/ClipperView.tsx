import { WebApplicationGroup } from '@/Application/WebApplicationGroup'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import { AccountMenuPane } from '../AccountMenu/AccountMenuPane'
import MenuPaneSelector from '../AccountMenu/MenuPaneSelector'
import { useApplication } from '../ApplicationProvider'
import Icon from '../Icon/Icon'
import Menu from '../Menu/Menu'
import MenuItem from '../Menu/MenuItem'
import { storage as extensionStorage, runtime, windows } from 'webextension-polyfill'
import sendMessageToActiveTab from '@/Clipper/sendMessageToActiveTab'
import { ClipPayload, RuntimeMessageTypes } from '@/Clipper/message'
import { confirmDialog } from '@standardrednotes/ui-services'
import {
  ApplicationEvent,
  ContentType,
  DecryptedItem,
  NativeFeatureIdentifier,
  FeatureStatus,
  NoteContent,
  NoteType,
  PrefKey,
  SNNote,
  SNTag,
  classNames,
} from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { getSuperJSONFromClipPayload } from './getSuperJSONFromClipHTML'
import ClippedNoteView from './ClippedNoteView'
import { useStateRef } from '@/Hooks/useStateRef'
import usePreference from '@/Hooks/usePreference'
import { decodeDataUrlBytes } from '@/Components/FilePreview/fetchBoundedSourceBytes'
import { MAX_LOCAL_FILE_SIZE } from '@/Constants/Constants'
import { createLinkFromItem } from '@/Utils/Items/Search/createLinkFromItem'
import ItemSelectionDropdown from '../ItemSelectionDropdown/ItemSelectionDropdown'
import LinkedItemBubble from '../LinkedItems/LinkedItemBubble'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import MenuSwitchButtonItem from '../Menu/MenuSwitchButtonItem'
import Spinner from '../Spinner/Spinner'

type CaptureMessage =
  | typeof RuntimeMessageTypes.GetSelection
  | typeof RuntimeMessageTypes.GetFullPage
  | typeof RuntimeMessageTypes.GetArticle

function showClipperError(key: 'clipperCaptureFailed' | 'clipperNoArticle' | 'clipperNoContent') {
  addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(key, { ns: 'notes' }) }))
}

const ClipperView = ({ applicationGroup }: { applicationGroup: WebApplicationGroup }) => {
  const application = useApplication()
  const { t } = useTranslation(['notes', 'account', 'auth', 'common', 'settings'])

  const [currentWindow, setCurrentWindow] = useState<Awaited<ReturnType<typeof windows.getCurrent>>>()
  useEffect(() => {
    windows
      .getCurrent({
        populate: true,
      })
      .then((window) => {
        setCurrentWindow(window)
      })
      .catch(console.error)
  }, [])
  const isFirefoxPopup = !!currentWindow && currentWindow.type === 'popup' && currentWindow.incognito === false

  const [user, setUser] = useState(() => application.sessions.getUser())
  const [isSyncing, setIsSyncing] = useState(false)
  const [hasSyncError, setHasSyncError] = useState(false)
  useEffect(() => {
    application.sessions.refreshSessionIfExpiringSoon().catch(console.error)
  }, [application.sessions])
  const [isEntitledToExtension, setIsEntitled] = useState(
    () =>
      application.features.getFeatureStatus(
        NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.Clipper).getValue(),
      ) === FeatureStatus.Entitled,
  )
  const isEntitledRef = useStateRef(isEntitledToExtension)
  useEffect(() => {
    return application.addEventObserver(async (event) => {
      switch (event) {
        case ApplicationEvent.SignedIn:
        case ApplicationEvent.SignedOut:
        case ApplicationEvent.UserRolesChanged:
          setUser(application.sessions.getUser())
          setIsEntitled(
            application.features.getFeatureStatus(
              NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.Clipper).getValue(),
            ) === FeatureStatus.Entitled,
          )
          break
        case ApplicationEvent.FeaturesAvailabilityChanged:
          setIsEntitled(
            application.features.getFeatureStatus(
              NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.Clipper).getValue(),
            ) === FeatureStatus.Entitled,
          )
          break
        case ApplicationEvent.SyncStatusChanged:
        case ApplicationEvent.FailedSync: {
          const status = application.sync.getSyncStatus()
          setIsSyncing(status.syncInProgress)
          setHasSyncError(status.hasError())
          break
        }
      }
    })
  }, [application])

  const defaultTagId = usePreference(PrefKey.ClipperDefaultTagUuid)
  const [defaultTag, setDefaultTag] = useState<SNTag | undefined>()
  const defaultTagRef = useStateRef(defaultTag)

  useEffect(() => {
    if (!defaultTagId) {
      setDefaultTag(undefined)
      return
    }

    const tag = application.items.findItem(defaultTagId) as SNTag | undefined
    setDefaultTag(tag)
  }, [defaultTagId, application])

  const selectTag = useCallback(
    (tag: DecryptedItem) => {
      void application.setPreference(PrefKey.ClipperDefaultTagUuid, tag.uuid)
    },
    [application],
  )

  const unselectTag = useCallback(async () => {
    void application.setPreference(PrefKey.ClipperDefaultTagUuid, undefined)
  }, [application])

  const [menuPane, setMenuPane] = useState<AccountMenuPane>()

  const activateRegisterPane = useCallback(() => {
    setMenuPane(AccountMenuPane.Register)
  }, [setMenuPane])

  const activateSignInPane = useCallback(() => {
    setMenuPane(AccountMenuPane.SignIn)
  }, [setMenuPane])

  const showSignOutConfirmation = useCallback(async () => {
    if (
      await confirmDialog({
        title: () => i18n.t('account:signOut'),
        text: () => i18n.t('notes:clipperSignOutConfirm'),
        confirmButtonText: () => i18n.t('account:signOut'),
        confirmButtonStyle: 'danger',
        cancelButtonText: () => i18n.t('common:cancel'),
      })
    ) {
      await application.user.signOut()
    }
  }, [application.user])

  const [isScreenshotMode, setIsScreenshotMode] = useState(false)
  useEffect(() => {
    void sendMessageToActiveTab({
      type: RuntimeMessageTypes.ToggleScreenshotMode,
      enabled: isScreenshotMode,
    }).catch(() => undefined)
  }, [isScreenshotMode])

  const [hasSelection, setHasSelection] = useState(false)
  useEffect(() => {
    if (!user) {
      return
    }

    void sendMessageToActiveTab({ type: RuntimeMessageTypes.HasSelection })
      .then((selection) => setHasSelection(Boolean(selection)))
      .catch(() => setHasSelection(false))
  }, [user])

  const [clipPayload, setClipPayload] = useState<ClipPayload>()
  const captureClip = async (type: CaptureMessage) => {
    try {
      const payload = await sendMessageToActiveTab({ type })
      if (!payload?.content) {
        showClipperError(type === RuntimeMessageTypes.GetArticle ? 'clipperNoArticle' : 'clipperNoContent')
        return
      }
      setClipPayload(payload)
    } catch {
      showClipperError('clipperCaptureFailed')
    }
  }

  const startElementSelection = async () => {
    try {
      await sendMessageToActiveTab({ type: RuntimeMessageTypes.StartNodeSelection })
      window.close()
    } catch {
      showClipperError('clipperCaptureFailed')
    }
  }

  useEffect(() => {
    const getClipFromStorage = async () => {
      const result = (await extensionStorage.local.get('clip')) as { clip?: ClipPayload }
      if (!result.clip) {
        return
      }
      setClipPayload(result.clip)
      void extensionStorage.local.remove('clip')
    }

    void getClipFromStorage()
  }, [])

  const clearClip = useCallback(() => {
    setClipPayload(undefined)
  }, [])

  const [clippedNote, setClippedNote] = useState<SNNote>()
  useEffect(() => {
    if (!isEntitledRef.current) {
      return
    }

    async function createNoteFromClip() {
      if (!clipPayload) {
        setClippedNote(undefined)
        return
      }
      if (!clipPayload.content) {
        showClipperError('clipperNoContent')
        return
      }
      if (clipPayload.isScreenshot) {
        /**
         * The screenshot arrives as a `data:` URL. Decoded in-process rather
         * than `fetch`ed: CSP `connect-src` does not admit `data:`, so the
         * fetch was blocked and the violation report printed the entire
         * screenshot into the console.
         */
        const bytes = decodeDataUrlBytes(clipPayload.content, MAX_LOCAL_FILE_SIZE)

        const title = clipPayload.title?.trim() ? clipPayload.title : i18n.t('notes:clipperScreenshotName')
        const file = new File([bytes as BlobPart], `${title} - ${clipPayload.url}.png`, {
          type: 'image/png',
        })
        bytes.fill(0)

        const uploadedFile = await application.filesController.uploadNewFile(file).catch(console.error)

        if (uploadedFile && defaultTagRef.current) {
          await application.linkingController.linkItems(uploadedFile, defaultTagRef.current)
        }

        return
      }

      const editorStateJSON = await getSuperJSONFromClipPayload(clipPayload, i18n.t('notes:clipperSourceLabel'))

      const note = application.items.createTemplateItem<NoteContent, SNNote>(ContentType.TYPES.Note, {
        title: clipPayload.title?.trim() ? clipPayload.title : i18n.t('settings:recentNotesUntitled'),
        text: editorStateJSON,
        editorIdentifier: NativeFeatureIdentifier.TYPES.SuperEditor,
        noteType: NoteType.Super,
        references: [],
      })

      const insertedNote = await application.mutator.insertItem(note)

      if (defaultTagRef.current) {
        await application.linkingController.linkItems(insertedNote, defaultTagRef.current)
      }

      setClippedNote(insertedNote as SNNote)

      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: i18n.t('notes:clipperSaved'),
      }))

      const syncRequest = await application.sync.getRawSyncRequestForExternalUse([insertedNote])

      if (syncRequest) {
        runtime
          .sendMessage({
            type: RuntimeMessageTypes.RunHttpRequest,
            payload: syncRequest,
          })
          .catch(console.error)
      }
    }

    createNoteFromClip().catch(console.error)
  }, [
    application.filesController,
    application.items,
    application.linkingController,
    application.mutator,
    application.sync,
    clipPayload,
    defaultTagRef,
    isEntitledRef,
  ])

  if (clippedNote) {
    return (
      <ClippedNoteView
        note={clippedNote}
        key={clippedNote.uuid}
        linkingController={application.linkingController}
        clearClip={clearClip}
        isFirefoxPopup={isFirefoxPopup}
      />
    )
  }

  if (!user) {
    return menuPane ? (
      <div className="py-1">
        <MenuPaneSelector
          mainApplicationGroup={applicationGroup}
          menuPane={menuPane}
          setMenuPane={setMenuPane}
          closeMenu={() => setMenuPane(undefined)}
        />
      </div>
    ) : (
      <Menu a11yLabel={t('clipperAccountMenu')}>
        <MenuItem onClick={activateRegisterPane}>
          <Icon type="user" className="text-neutral me-2 h-6 w-6 md:h-5 md:w-5" />
          {t('auth:createFreeAccount')}
        </MenuItem>
        <MenuItem onClick={activateSignInPane}>
          <Icon type="signIn" className="text-neutral me-2 h-6 w-6 md:h-5 md:w-5" />
          {t('account:signIn')}
        </MenuItem>
      </Menu>
    )
  }

  return (
    <div className="bg-contrast p-3">
      <Menu a11yLabel={t('clipperMenu')} className="border-border bg-default rounded border">
        {hasSelection && (
          <MenuItem
            className="border-border border-b"
            disabled={isScreenshotMode}
            onClick={() => captureClip(RuntimeMessageTypes.GetSelection)}
          >
            <Icon type="paragraph" className="text-info me-2" />
            {t('clipperSelection')}
          </MenuItem>
        )}
        <MenuItem onClick={() => captureClip(RuntimeMessageTypes.GetFullPage)}>
          <Icon type="notes-filled" className="text-info me-2" />
          {isScreenshotMode ? t('clipperCaptureVisible') : t('clipperFullPage')}
        </MenuItem>
        <MenuItem disabled={isScreenshotMode} onClick={() => captureClip(RuntimeMessageTypes.GetArticle)}>
          <Icon type="rich-text" className="text-info me-2" />
          {t('clipperArticle')}
        </MenuItem>
        <MenuItem onClick={startElementSelection}>
          <Icon type="dashboard" className="text-info me-2" />
          {isScreenshotMode ? t('clipperSelectToCapture') : t('clipperSelectToClip')}
        </MenuItem>
        <MenuSwitchButtonItem
          checked={isScreenshotMode}
          onChange={function (checked: boolean): void {
            setIsScreenshotMode(checked)
          }}
          className="flex-row-reverse gap-2"
          forceDesktopStyle={true}
        >
          {t('clipperScreenshot')}
        </MenuSwitchButtonItem>
        <div className="border-border text-foreground border-t px-3 py-3">
          {defaultTag && (
            <div className="flex items-center justify-between text-base">
              <LinkedItemBubble
                className="m-1 me-2 min-w-0"
                link={createLinkFromItem(defaultTag, 'linked')}
                unlinkItem={unselectTag}
                isBidirectional={false}
              />
              <StyledTooltip label={t('clipperRemoveDefaultTag')} gutter={2}>
                <button
                  type="button"
                  aria-label={t('clipperRemoveDefaultTag')}
                  className="text-neutral hover:bg-contrast hover:text-info rounded-full p-1"
                  onClick={unselectTag}
                >
                  <Icon type="clear-circle-filled" />
                </button>
              </StyledTooltip>
            </div>
          )}
          <ItemSelectionDropdown
            onSelection={selectTag}
            placeholder={t('clipperSelectTag')}
            contentTypes={[ContentType.TYPES.Tag]}
            className={{
              input: 'text-[0.85rem]',
            }}
            comboboxProps={{
              placement: 'top',
            }}
          />
        </div>
        <div className="border-border text-foreground flex items-center border-t">
          <Icon type="user" className="mx-2" />
          <bdi className="flex-grow py-2 text-sm font-semibold">{user.email}</bdi>
          <button
            type="button"
            aria-label={t('account:signOut')}
            className="border-border hover:bg-info-backdrop focus:bg-info-backdrop flex-shrink-0 border-s px-2 py-2 focus:shadow-none focus:outline-none"
            onClick={showSignOutConfirmation}
          >
            <Icon type="signOut" className="text-neutral" />
          </button>
        </div>
        {isSyncing || hasSyncError ? (
          <div className={classNames('border-border flex items-center border-t', hasSyncError && 'text-danger')}>
            {isSyncing && (
              <>
                <Spinner label={t('settings:syncWorking')} className="mx-2.5 h-4 w-4" />
                <div className="text-info flex-grow py-2 text-sm font-semibold">{t('settings:syncWorking')}</div>
              </>
            )}
            {hasSyncError && (
              <>
                <Icon type="warning" className="mx-2.5" />
                <div className="flex-grow py-2 text-sm font-semibold">{t('clipperSyncFailed')}</div>
              </>
            )}
          </div>
        ) : null}
      </Menu>
    </div>
  )
}

export default ClipperView
