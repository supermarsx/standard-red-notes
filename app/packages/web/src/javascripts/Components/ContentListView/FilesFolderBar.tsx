import { observer } from 'mobx-react-lite'
import { FunctionComponent, useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { classNames, FileItem, SNFolder } from '@standardrednotes/snjs'
import { KeyboardKey } from '@standardrednotes/ui-services'
import Icon from '../Icon/Icon'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'

export const FilesFolderFilterAll = 'all'
export const FilesFolderFilterNone = 'none'

/**
 * The active Files-section folder filter:
 *  - 'all'  → every file
 *  - 'none' → virtual "No folder" entry: files not referenced by any folder
 *  - a folder uuid → files referenced by that folder
 */
export type FilesFolderFilter = typeof FilesFolderFilterAll | typeof FilesFolderFilterNone | string

type FolderListEntry = {
  folder: SNFolder
  depth: number
}

type Props = {
  navigationController: NavigationController
  activeFilter: FilesFolderFilter
  onChange: (filter: FilesFolderFilter) => void
}

const FilesFolderBar: FunctionComponent<Props> = ({ navigationController, activeFilter, onChange }) => {
  const { t } = useTranslation('notes')
  const [isCreating, setIsCreating] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const folderEntries = useMemo<FolderListEntry[]>(() => {
    const entries: FolderListEntry[] = []
    const visit = (folder: SNFolder, depth: number) => {
      entries.push({ folder, depth })
      for (const child of navigationController.getFolderChildren(folder)) {
        visit(child, depth + 1)
      }
    }
    for (const root of navigationController.allLocalRootFolders) {
      visit(root, 0)
    }
    return entries
  }, [navigationController, navigationController.folders, navigationController.allLocalRootFolders])

  const submitCreate = useCallback(
    async (title: string) => {
      const trimmed = title.trim()
      setIsCreating(false)
      if (trimmed.length === 0) {
        return
      }
      await navigationController.createFolder(trimmed)
    },
    [navigationController],
  )

  const chipClass = (active: boolean) =>
    classNames(
      // Comfortable tap target on touch screens (min-h ~40px); compact on desktop.
      'flex min-h-[2.25rem] flex-shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm pointer-coarse:min-h-[2.5rem]',
      active ? 'border-info bg-info text-info-contrast' : 'border-border bg-default text-text hover:bg-contrast',
    )

  return (
    <div className="border-border flex items-center gap-2 overflow-x-auto overscroll-x-contain border-b px-3 py-2">
      <button
        className={chipClass(activeFilter === FilesFolderFilterAll)}
        onClick={() => onChange(FilesFolderFilterAll)}
      >
        {/*
          `Icon` falls back to rendering the type string itself as an emoji label when the
          name is not in IconNameToSvgMapping, and `VectorIconNameOrEmoji` accepts any
          string — so a name that does not exist typechecks and silently renders as text.
          There is no `files` icon; `attachment-file` is the app's Files glyph (see ViewTab).
        */}
        <Icon type="attachment-file" className="h-4 w-4" />
        {t('allFiles')}
      </button>
      <button
        className={chipClass(activeFilter === FilesFolderFilterNone)}
        onClick={() => onChange(FilesFolderFilterNone)}
      >
        <Icon type="close" className="h-4 w-4" />
        {t('noFolder')}
      </button>
      {folderEntries.map(({ folder, depth }) => (
        <button
          key={folder.uuid}
          className={chipClass(activeFilter === folder.uuid)}
          onClick={() => onChange(folder.uuid)}
          title={folder.title}
        >
          <span style={{ width: `${depth * 0.5}rem` }} className="flex-shrink-0" aria-hidden />
          <Icon type="folder" className="h-4 w-4" />
          <span className="max-w-[10rem] overflow-hidden overflow-ellipsis whitespace-nowrap">{folder.title}</span>
        </button>
      ))}
      {isCreating ? (
        <input
          ref={inputRef}
          className="border-info bg-default min-h-[2.25rem] flex-shrink-0 rounded-full border px-3 py-1 text-sm pointer-coarse:min-h-[2.5rem]"
          placeholder={t('folderNamePlaceholder')}
          autoFocus
          onKeyDown={(event) => {
            if (event.key === KeyboardKey.Enter) {
              event.preventDefault()
              void submitCreate(event.currentTarget.value)
            } else if (event.key === KeyboardKey.Escape) {
              setIsCreating(false)
            }
          }}
          onBlur={(event) => {
            void submitCreate(event.currentTarget.value)
          }}
        />
      ) : (
        <button
          className="border-border text-neutral hover:bg-contrast flex min-h-[2.25rem] flex-shrink-0 items-center gap-1.5 rounded-full border border-dashed px-3 py-1 text-sm pointer-coarse:min-h-[2.5rem]"
          onClick={() => setIsCreating(true)}
          title={t('createNewFolder')}
        >
          <Icon type="add" className="h-4 w-4" />
          {t('newFolder')}
        </button>
      )}
    </div>
  )
}

/** Filter a list of items by the active Files-section folder filter (client-side, "No folder" is virtual). */
export const filterItemsByFolder = (
  items: { uuid: string }[],
  filter: FilesFolderFilter,
  navigationController: NavigationController,
): { uuid: string }[] => {
  if (filter === FilesFolderFilterAll) {
    return items
  }

  const unfiled = filter === FilesFolderFilterNone
  let folders = navigationController.folders
  if (!unfiled) {
    const folder = folders.find((candidate) => candidate.uuid === filter)
    if (!folder) {
      return items
    }
    folders = [folder]
  }

  // SNFolder.isReferencingItem scans references by UUID. Index them once
  // per pass, so moving a file never leaves a cached membership behind.
  const referenced = new Set<string>()
  const indirect: SNFolder[] = []
  for (const folder of folders) {
    const references = folder.references
    if (!references) {
      indirect.push(folder)
      continue
    }
    for (const reference of references) {
      referenced.add(reference.uuid)
    }
  }
  return items.filter((item) => {
    if (unfiled && !(item instanceof FileItem)) {
      return true
    }
    const member = referenced.has(item.uuid) || indirect.some((folder) => folder.isReferencingItem(item))
    return unfiled ? !member : member
  })
}

export default observer(FilesFolderBar)
