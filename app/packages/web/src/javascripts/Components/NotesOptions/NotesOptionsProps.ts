import { SNNote } from '@standardrednotes/snjs'

export type NotesOptionsProps = {
  notes: SNNote[]
  requestDisableClickOutside?: (disabled: boolean) => void
  closeMenu: () => void
}
