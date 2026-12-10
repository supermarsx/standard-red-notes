import { alertDialog, confirmDialog } from '@standardnotes/ui-services'
import { readNoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'

export const warnEditorChangeLocked = () => alertDialog({ text: () => readNoteTypePickerCopy('noteTypePickerLocked') })

export const confirmEditorFormatChange = () =>
  confirmDialog({
    text: () => readNoteTypePickerCopy('noteTypePickerFormatWarning'),
    title: () => readNoteTypePickerCopy('noteTypePickerConfirmTitle'),
    confirmButtonText: () => readNoteTypePickerCopy('noteTypePickerConfirmAction'),
  })
