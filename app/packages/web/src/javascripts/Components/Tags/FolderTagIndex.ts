import type { WebApplication } from '@/Application/WebApplication'
import {
  ApplicationEvent,
  ContentType,
  DecryptedItem,
  isNote,
  SNFolder,
  SNNote,
  SNTag,
  VaultLockServiceEvent,
} from '@standardrednotes/snjs'
import { computed, observable, runInAction } from 'mobx'

/** One index and one set of protection/item observers for the whole sidebar tree. */
export class FolderTagIndex {
  private static readonly indexes = new WeakMap<WebApplication, FolderTagIndex>()

  static forApplication(application: WebApplication) {
    let index = this.indexes.get(application)
    if (!index) {
      index = new FolderTagIndex(application)
      this.indexes.set(application, index)
    }
    return index
  }

  private subscribers = 0
  private dispose?: () => void
  private readonly generation = observable.box(0)
  private noteVisibility = new Map<string, boolean>()
  readonly contents = computed(() => this.collect())

  constructor(private readonly application: WebApplication) {}

  private canShow(item: DecryptedItem): boolean {
    const options = this.application.vaultDisplayService.getOptions().getOptions()
    const vault = item.key_system_identifier
    const inScope =
      'exclusive' in options
        ? vault === options.exclusive
        : !vault || !(options.exclude.includes(vault) || options.locked.includes(vault))
    return inScope && this.application.isAuthorizedToRenderItem(item)
  }

  private canShowNote(note: SNNote | undefined): boolean {
    return !!note && isNote(note) && !note.trashed && !note.archived && !note.conflictOf && this.canShow(note)
  }

  private collect() {
    this.generation.get()
    const { items, navigationController } = this.application
    const tagsByFolder = new Map<string, SNTag[]>()
    const foldersByNote = new Map<string, Set<string>>()
    const noteVisibility = new Map<string, boolean>()
    const foldersByParent = new Map<string, SNFolder[]>()
    const visibleFolders: SNFolder[] = []
    for (const folder of navigationController.folders) {
      if (
        !this.canShow(folder) ||
        (!navigationController.showHiddenNavigationItems && navigationController.isFolderHidden(folder))
      ) {
        continue
      }
      if (folder.parentId) {
        const siblings = foldersByParent.get(folder.parentId) ?? []
        siblings.push(folder)
        foldersByParent.set(folder.parentId, siblings)
      } else {
        visibleFolders.push(folder)
      }
    }
    // Only descend through visible parents so a shortcut cannot expose a locked subtree.
    for (const folder of visibleFolders) {
      for (const child of foldersByParent.get(folder.uuid) ?? []) {
        visibleFolders.push(child)
      }
      tagsByFolder.set(folder.uuid, [])
      if (navigationController.isSearching) {
        continue
      }
      for (const { uuid } of folder.noteReferences) {
        let folders = foldersByNote.get(uuid)
        if (!folders) {
          folders = new Set()
          foldersByNote.set(uuid, folders)
        }
        folders.add(folder.uuid)
      }
    }
    for (const tag of navigationController.allLocalFlatTags) {
      if (items.isTemplateItem(tag) || !this.canShow(tag)) {
        continue
      }
      const foldersWithTag = new Set<string>()
      for (const { uuid } of tag.noteReferences) {
        const folders = foldersByNote.get(uuid)
        if (!folders) {
          continue
        }
        if (!noteVisibility.has(uuid)) {
          noteVisibility.set(uuid, this.canShowNote(items.findItem<SNNote>(uuid)))
        }
        if (noteVisibility.get(uuid)) {
          for (const folder of folders) {
            foldersWithTag.add(folder)
          }
        }
      }
      for (const folder of foldersWithTag) {
        tagsByFolder.get(folder)!.push(tag)
      }
    }
    this.noteVisibility = noteVisibility
    const foldersByTag = new Map<string, SNFolder[]>()
    for (const folder of visibleFolders) {
      for (const tag of tagsByFolder.get(folder.uuid)!) {
        const folders = foldersByTag.get(tag.uuid) ?? []
        folders.push(folder)
        foldersByTag.set(tag.uuid, folders)
      }
    }
    return { tagsByFolder, foldersByTag }
  }

  observe(): () => void {
    if (++this.subscribers === 1) {
      this.dispose = this.subscribe()
    }
    return () => {
      if (--this.subscribers === 0) {
        this.dispose?.()
        this.dispose = undefined
      }
    }
  }

  private subscribe(): () => void {
    const refresh = () => runInAction(() => this.generation.set(this.generation.get() + 1))
    const { items, vaultLocks } = this.application
    const disposeNotes = items.addObserver<SNNote>(ContentType.TYPES.Note, ({ changed, inserted, removed }) => {
      const changedVisibility = [...changed, ...inserted, ...removed].some(
        ({ uuid }) =>
          this.noteVisibility.has(uuid) &&
          this.canShowNote(items.findItem<SNNote>(uuid)) !== this.noteVisibility.get(uuid),
      )
      if (changedVisibility) {
        refresh()
      }
    })
    const disposeProtection = this.application.addEventObserver(async (event) => {
      if (event === ApplicationEvent.UnprotectedSessionBegan || event === ApplicationEvent.UnprotectedSessionExpired) {
        refresh()
      }
    })
    const disposeVaults = items.addObserver(ContentType.TYPES.VaultListing, refresh)
    const disposeLocks = vaultLocks.addEventObserver((event) => {
      if (event === VaultLockServiceEvent.VaultLocked || event === VaultLockServiceEvent.VaultUnlocked) {
        refresh()
      }
    })
    refresh()
    return () => {
      disposeNotes()
      disposeProtection()
      disposeVaults()
      disposeLocks()
    }
  }
}
