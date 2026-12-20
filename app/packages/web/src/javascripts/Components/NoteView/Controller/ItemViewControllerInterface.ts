import { SNNote, FileItem } from '@standardrednotes/models'

export interface ItemViewControllerInterface {
  item: SNNote | FileItem

  deinit: () => void
  initialize(addTagHierarchy?: boolean): Promise<void>
}
