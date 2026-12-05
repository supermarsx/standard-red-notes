import { getNoteTypePickerMetadata, useNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'
import { ContentType, NoteContent, NoteType, SNNote, isUIFeatureAnIframeFeature } from '@standardnotes/snjs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApplication } from '../ApplicationProvider'
import IframeFeatureView from '../ComponentView/IframeFeatureView'
import Icon from '../Icon/Icon'
import Modal, { ModalAction } from '../Modal/Modal'
import { EditorMenuItem } from '../NotesOptions/EditorMenuItem'
import { NoteViewController } from '../NoteView/Controller/NoteViewController'
import { HeadlessSuperConverter } from './Tools/HeadlessSuperConverter'

const SuperNoteConverter = ({
  note,
  convertTo,
  closeDialog,
  onComplete,
}: {
  note: SNNote
  convertTo: EditorMenuItem
  closeDialog: () => void
  onComplete: () => void
}) => {
  const application = useApplication()
  const { uiFeature } = convertTo
  const { t, copy } = useNoteTypePickerCopy()
  const type = getNoteTypePickerMetadata(uiFeature.featureIdentifier, { label: uiFeature.displayName }, copy).label

  const format = useMemo(() => {
    if (uiFeature) {
      const fileType = uiFeature.fileType
      if (fileType) {
        return fileType
      }
    }

    if (uiFeature.noteType === NoteType.Markdown) {
      return 'md'
    }

    if (uiFeature.noteType === NoteType.RichText) {
      return 'html'
    }

    if (uiFeature.noteType === NoteType.Plain) {
      return 'txt'
    }

    return 'json'
  }, [uiFeature])

  const [convertedContent, setConvertedContent] = useState<string>('')

  useEffect(() => {
    const convertContent = async () => {
      if (note.text.length === 0) {
        return note.text
      }

      try {
        return new HeadlessSuperConverter().convertSuperStringToOtherFormat(note.text, format)
      } catch (error) {
        console.error(error)
      }

      return note.text
    }
    convertContent().then(setConvertedContent).catch(console.error)
  }, [format, note])

  const componentViewer = useMemo(() => {
    if (!uiFeature || !isUIFeatureAnIframeFeature(uiFeature)) {
      return undefined
    }

    const templateNoteForRevision = application.items.createTemplateItem<NoteContent, SNNote>(ContentType.TYPES.Note, {
      title: note.title,
      text: convertedContent,
      references: note.references,
    })

    const componentViewer = application.componentManager.createComponentViewer(uiFeature, {
      readonlyItem: templateNoteForRevision,
    })

    return componentViewer
  }, [application.componentManager, application.items, uiFeature, convertedContent, note.references, note.title])

  useEffect(() => {
    return () => {
      if (componentViewer) {
        application.componentManager.destroyComponentViewer(componentViewer)
      }
    }
  }, [application.componentManager, componentViewer])

  const performConvert = useCallback(
    async (text: string) => {
      const controller = new NoteViewController(
        note,
        application.items,
        application.mutator,
        application.sync,
        application.sessions,
        application.preferences,
        application.componentManager,
        application.alerts,
        application.isNativeMobileWebUseCase,
      )
      await controller.initialize()
      await controller.saveAndAwaitLocalPropagation({
        text,
        isUserModified: true,
        bypassDebouncer: true,
      })
    },
    [application, note],
  )

  const confirmConvert = useCallback(async () => {
    await performConvert(convertedContent)
    onComplete()
    closeDialog()
  }, [closeDialog, convertedContent, onComplete, performConvert])

  const isSeamlessConvert = note.text.length === 0
  useEffect(() => {
    if (isSeamlessConvert) {
      void confirmConvert()
    }
  }, [isSeamlessConvert, confirmConvert])

  const convertAsIs = useCallback(async () => {
    const confirmed = await application.alerts.confirm(
      copy('noteTypePickerExportAsIsHelp'),
      copy('noteTypePickerAreYouSure'),
    )
    if (!confirmed) {
      return
    }

    closeDialog()

    await performConvert(note.text)

    onComplete()
  }, [closeDialog, application, note, onComplete, performConvert, copy])

  const modalActions = useMemo(
    (): ModalAction[] => [
      {
        label: t('common:cancel'),
        onClick: closeDialog,
        type: 'cancel',
        mobileSlot: 'left',
      },
      {
        label: copy('noteTypePickerConvert'),
        onClick: confirmConvert,
        mobileSlot: 'right',
        type: 'primary',
      },
      {
        label: copy('noteTypePickerConvertAsIs'),
        onClick: convertAsIs,
        type: 'secondary',
      },
    ],
    [closeDialog, confirmConvert, convertAsIs, copy, t],
  )

  return (
    <Modal
      title={copy('noteTypePickerConvertTo', { type })}
      close={closeDialog}
      actions={modalActions}
      className="flex flex-col !overflow-hidden"
    >
      {format === 'txt' || format === 'md' ? (
        <div className="border-border flex items-start border-b p-4 text-sm">
          <Icon type="warning" className="mr-2 flex-shrink-0" />
          {copy('noteTypePickerExportLossy')}
        </div>
      ) : null}
      {componentViewer ? (
        <div className="component-view min-h-0">
          <IframeFeatureView
            usedInModal
            readonly={true}
            key={componentViewer.identifier}
            componentViewer={componentViewer}
          />
        </div>
      ) : (
        <div className="h-full min-h-0 overflow-hidden">
          <textarea
            aria-label={copy('noteTypePickerConversionPreview')}
            readOnly={true}
            className="font-editor bg-default text-editor text-text h-full w-full resize-none border-0 p-4"
            value={convertedContent}
          />
        </div>
      )}
    </Modal>
  )
}

export default SuperNoteConverter
