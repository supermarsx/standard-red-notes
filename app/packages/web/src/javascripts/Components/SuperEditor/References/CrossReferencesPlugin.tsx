import { useEffect } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $isLinkNode, LinkNode } from '@lexical/link'
import { $getNodeByKey, HISTORY_MERGE_TAG, RootNode } from 'lexical'
import { ContentType, type SNNote } from '@standardrednotes/snjs'
import { getNoteBookmarks } from '@/Bookmarks/bookmarks'
import { useApplication } from '@/Components/ApplicationProvider'
import { scrollDocumentTarget } from '../Layout/pageViewNavigation'
import {
  $crossReferenceTargetAtUrl,
  $getCrossReference,
  $refreshCrossReferences,
  isCrossReferenceUrl,
} from './crossReferences'

export function CrossReferencesPlugin({ noteUuid }: { noteUuid?: string }) {
  const [editor] = useLexicalComposerContext()
  const application = useApplication()

  useEffect(() => {
    const readBookmarks = () => {
      const current = noteUuid ? application.items.findItem<SNNote>(noteUuid) : undefined
      return current ? getNoteBookmarks(current) : []
    }
    let bookmarks = readBookmarks()
    let bookmarkSignature = JSON.stringify(bookmarks)

    const links = new Set<string>()
    const stopMutation = editor.registerMutationListener(
      LinkNode,
      (updates) => {
        editor.getEditorState().read(
          () => {
            for (const [key, action] of updates) {
              const node = $getNodeByKey(key)
              if (action === 'destroyed' || !$isLinkNode(node) || !$getCrossReference(node)) {
                links.delete(key)
              } else {
                links.add(key)
              }
            }
          },
          { editor },
        )
      },
      { skipInitialization: false },
    )

    const refresh = () => {
      const attached = [...links].flatMap((key) => {
        const node = $getNodeByKey(key)
        return $isLinkNode(node) ? [node] : []
      })
      if (attached.length) {
        $refreshCrossReferences(bookmarks, attached)
      }
    }
    // Refresh labels in the same Lexical edit that changes their target. Remote
    // collaboration changes already contain the originating writer's refresh.
    const stopTransform = editor.registerNodeTransform(RootNode, () => {
      if (editor.isEditable()) {
        refresh()
      }
    })
    const stopObserver = application.items.addObserver?.([ContentType.TYPES.Note], ({ changed }) => {
      if (!changed.some((note) => note.uuid === noteUuid)) {
        return
      }
      const current = readBookmarks()
      const signature = JSON.stringify(current)
      if (signature === bookmarkSignature) {
        return
      }
      bookmarks = current
      bookmarkSignature = signature
      if (links.size && editor.isEditable()) {
        editor.update(refresh, { tag: HISTORY_MERGE_TAG })
      }
    })

    const followReference = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.altKey || event.shiftKey) {
        return
      }
      const link = event.target.closest('a')
      const url = link?.getAttribute('href') ?? ''
      if (!isCrossReferenceUrl(url)) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const key = editor.getEditorState().read(() => $crossReferenceTargetAtUrl(url, bookmarks), { editor })
      const target = key ? editor.getElementByKey(key) : undefined
      if (target) {
        scrollDocumentTarget(target, { behavior: 'instant', block: 'center' })
      }
    }
    const root = { current: editor.getRootElement() }
    const stopRoot = editor.registerRootListener((element, previous) => {
      previous?.removeEventListener('click', followReference)
      element?.addEventListener('click', followReference)
      root.current = element
    })

    return () => {
      stopRoot()
      root.current?.removeEventListener('click', followReference)
      stopObserver?.()
      stopTransform()
      stopMutation()
    }
  }, [editor, application, noteUuid])

  return null
}
