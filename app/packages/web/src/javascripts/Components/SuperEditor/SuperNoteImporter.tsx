import { readNoteTypePickerCopy, useNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'
import { confirmDialog } from '@standardrednotes/ui-services'
import { WebApplication } from '@/Application/WebApplication'
import { EditorLineHeightValues, LocalPrefKey, NoteType, SNNote } from '@standardrednotes/snjs'
import { CSSProperties, FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { ErrorBoundary } from '@/Utils/ErrorBoundary'
import ImportPlugin from './Plugins/ImportPlugin/ImportPlugin'
import { NoteViewController } from '../NoteView/Controller/NoteViewController'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import { BlocksEditor } from './BlocksEditor'
import { BlocksEditorComposer } from './BlocksEditorComposer'
import { useLocalPreference } from '@/Hooks/usePreference'
import { useResponsiveEditorFontSize } from '@/Utils/getPlaintextFontSize'

const NotePreviewCharLimit = 160

type Props = {
  application: WebApplication
  note: SNNote
  closeDialog: () => void
  onComplete: () => void
}

function isValidJson(string: string) {
  try {
    JSON.parse(string)
  } catch {
    return false
  }
  return true
}

export const SuperNoteImporter: FunctionComponent<Props> = ({ note, application, closeDialog, onComplete }) => {
  const { t, copy } = useNoteTypePickerCopy()
  const isSeamlessConvert = note.text.length === 0
  const canBeConvertedAsIs = isValidJson(note.text)
  const [lastValue, setLastValue] = useState({ text: '', previewPlain: '' })

  const format =
    !note.noteType || [NoteType.Plain, NoteType.Markdown, NoteType.Code, NoteType.Task].includes(note.noteType)
      ? 'md'
      : 'html'

  const handleChange = useCallback((value: string, preview: string) => {
    setLastValue({ text: value, previewPlain: preview })
  }, [])

  const performConvert = useCallback(
    async (text: string, previewPlain: string) => {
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
        text: text,
        previews: { previewPlain: previewPlain, previewHtml: undefined },
        isUserModified: true,
        bypassDebouncer: true,
      })
    },
    [application, note],
  )

  const confirmConvert = useCallback(async () => {
    closeDialog()

    await performConvert(lastValue.text, lastValue.previewPlain)

    onComplete()
  }, [closeDialog, performConvert, onComplete, lastValue])

  useEffect(() => {
    if (isSeamlessConvert) {
      void confirmConvert()
    }
  }, [isSeamlessConvert, confirmConvert])

  const convertAsIs = useCallback(async () => {
    const confirmed = await confirmDialog({
      text: () => readNoteTypePickerCopy('noteTypePickerImportAsIsHelp'),
      title: () => readNoteTypePickerCopy('noteTypePickerAreYouSure'),
    })
    if (!confirmed) {
      return
    }

    closeDialog()

    await performConvert(note.text, note.preview_plain)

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
      },
      {
        label: copy('noteTypePickerConvertAsIs'),
        onClick: convertAsIs,
        type: 'secondary',
        hidden: !canBeConvertedAsIs,
      },
    ],
    [canBeConvertedAsIs, closeDialog, confirmConvert, convertAsIs, copy, t],
  )

  const [lineHeight] = useLocalPreference(LocalPrefKey.EditorLineHeight)
  const [fontSize] = useLocalPreference(LocalPrefKey.EditorFontSize)
  const responsiveFontSize = useResponsiveEditorFontSize(fontSize, false)

  if (isSeamlessConvert) {
    return null
  }

  return (
    <Modal
      title={copy('noteTypePickerConvertTo', { type: copy('noteTypePickerRed') })}
      close={closeDialog}
      actions={modalActions}
    >
      <div className="border-border text-neutral border-b px-4 py-4 text-sm font-normal md:py-3">
        {copy('noteTypePickerImportPreviewHelp')}
      </div>
      <div
        className="relative w-full px-4 py-4"
        style={
          {
            '--line-height': EditorLineHeightValues[lineHeight],
            '--font-size': responsiveFontSize,
          } as CSSProperties
        }
      >
        <ErrorBoundary>
          <BlocksEditorComposer readonly initialValue={undefined}>
            <BlocksEditor
              readonly
              onChange={handleChange}
              ignoreFirstChange={false}
              className="relative resize-none text-base focus:shadow-none focus:outline-none"
              previewLength={NotePreviewCharLimit}
              spellcheck={note.spellcheck}
            >
              <ImportPlugin text={note.text} format={format} onChange={handleChange} />
            </BlocksEditor>
          </BlocksEditorComposer>
        </ErrorBoundary>
      </div>
    </Modal>
  )
}
