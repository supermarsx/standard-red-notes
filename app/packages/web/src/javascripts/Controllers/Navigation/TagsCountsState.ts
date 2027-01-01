import { ItemManagerInterface, SNFolder, SNTag } from '@standardrednotes/snjs'
import { action, makeObservable, observable } from 'mobx'

export class TagsCountsState {
  // Each sidebar badge subscribes to its own UUID. A single note change
  // shouldn't copy the whole sidebar or invalidate unrelated rows.
  public readonly counts = observable.map<string, number>()
  public readonly folderCounts = observable.map<string, number>()

  public constructor(private items: ItemManagerInterface) {
    makeObservable(this, {
      update: action,
      updateFolders: action,
    })
  }

  public update(tags: SNTag[]) {
    for (const tag of tags) {
      this.counts.set(tag.uuid, this.items.countableNotesForTag(tag))
    }
  }

  public updateFolders(folders: SNFolder[]): void {
    for (const folder of folders) {
      this.folderCounts.set(folder.uuid, this.items.countableNotesForFolder(folder, false))
    }
  }
}
