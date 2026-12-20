import { getNoteTypePickerMetadata, readNoteTypePickerCopy, useNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'
import { confirmDialog } from '@standardrednotes/ui-services'
import { ContentType, NoteContent, NoteType, SNNote, isUIFeatureAnIframeFeature } from '@standardrednotes/snjs'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  const { t: translateStatus } = useTranslation('editor')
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

  const [preview, setPreview] = useState<{
    format: typeof format
    source: string
    content: string | null
  } | null>(null)
  const isSeamlessConvert = note.text.length === 0
  const currentPreview = preview?.format === format && preview.source === note.text ? preview : null
  const convertedContent = isSeamlessConvert ? '' : (currentPreview?.content ?? null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'failed'>('idle')
  const saving = useRef(false)
  const autoConvertStarted = useRef(false)

  useEffect(() => {
    const source = note.text
    if (source.length === 0) {
      return
    }

    let active = true
    const loadPreview = async () => {
      try {
        const content = await new HeadlessSuperConverter().convertSuperStringToOtherFormat(source, format)
        if (active) {
          setPreview({ format, source, content })
        }
      } catch (error) {
        console.error(error)
        if (active) {
          setPreview({ format, source, content: null })
        }
      }
    }
    void loadPreview()
    return () => {
      active = false
    }
  }, [format, note.text])

  const componentViewer = useMemo(() => {
    if (convertedContent === null || !uiFeature || !isUIFeatureAnIframeFeature(uiFeature)) {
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
    if (convertedContent === null || saving.current) {
      return
    }
    saving.current = true
    setSaveState('saving')
    try {
      await performConvert(convertedContent)
      onComplete()
      closeDialog()
    } catch (error) {
      console.error(error)
      setSaveState('failed')
    } finally {
      saving.current = false
    }
  }, [closeDialog, convertedContent, onComplete, performConvert])

  useEffect(() => {
    if (isSeamlessConvert && !autoConvertStarted.current) {
      autoConvertStarted.current = true
      void confirmConvert()
    }
  }, [isSeamlessConvert, confirmConvert])

  const convertAsIs = useCallback(async () => {
    const confirmed = await confirmDialog({
      text: () => readNoteTypePickerCopy('noteTypePickerExportAsIsHelp'),
      title: () => readNoteTypePickerCopy('noteTypePickerAreYouSure'),
    })
    if (!confirmed) {
      return
    }

    closeDialog()

    await performConvert(note.text)

    onComplete()
  }, [closeDialog, note, onComplete, performConvert])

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
        disabled: convertedContent === null || saveState === 'saving',
      },
      {
        label: copy('noteTypePickerConvertAsIs'),
        onClick: convertAsIs,
        type: 'secondary',
        disabled: saveState === 'saving',
      },
    ],
    [closeDialog, confirmConvert, convertAsIs, convertedContent, copy, saveState, t],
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
          <Icon type="warning" className="me-2 flex-shrink-0" />
          {copy('noteTypePickerExportLossy')}
        </div>
      ) : null}
      {!isSeamlessConvert && currentPreview === null && (
        <p role="status" className="text-passive-0 px-4 py-2 text-sm">
          {translateStatus('markdownConversionPreparing')}
        </p>
      )}
      {!isSeamlessConvert && currentPreview?.content === null && (
        <p role="alert" className="text-danger px-4 py-2 text-sm">
          {translateStatus('markdownConversionPreviewFailed')}
        </p>
      )}
      {saveState === 'saving' && (
        <p role="status" className="text-passive-0 px-4 py-2 text-sm">
          {translateStatus('markdownConversionSaving')}
        </p>
      )}
      {saveState === 'failed' && (
        <p role="alert" className="text-danger px-4 py-2 text-sm">
          {translateStatus('markdownConversionSaveFailed')}
        </p>
      )}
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
            value={convertedContent ?? ''}
          />
        </div>
      )}
    </Modal>
  )
}

export default SuperNoteConverter
