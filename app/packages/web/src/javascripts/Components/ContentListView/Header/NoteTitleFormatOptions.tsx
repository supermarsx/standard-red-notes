import { NewNoteTitleFormat } from '@standardrednotes/snjs'
import type { NoteTypePickerCopy } from '@/Utils/noteTypePickerCopy'

export const noteTitleFormatOptions = (copy: NoteTypePickerCopy) => [
  {
    label: copy('noteTypePickerCurrentDateTime'),
    value: NewNoteTitleFormat.CurrentDateAndTime,
  },
  {
    label: copy('noteTypePickerCurrentCount'),
    value: NewNoteTitleFormat.CurrentNoteCount,
  },
  {
    label: copy('noteTypePickerCustomTitle'),
    value: NewNoteTitleFormat.CustomFormat,
  },
  {
    label: copy('noteTypePickerEmptyTitle'),
    value: NewNoteTitleFormat.Empty,
  },
]
