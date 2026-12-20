import { TitleMapName } from './CollaborationTitle'
import * as Y from 'yjs'
import { parseNoteChangeAuthor, type NoteChangeAuthor } from '../../NoteView/noteChangeAuthor'

/** Travels inside the encrypted Y.Doc; saving a peer's edit never makes the saver its author. */
export function trackCollaborationLastEditor(doc: Y.Doc, author: NoteChangeAuthor, ready: () => boolean) {
  const metadata = doc.getMap('sn-change-author')
  let unresolvedRemoteEdit = false
  const onTransaction = (transaction: Y.Transaction) => {
    const root = doc.share.get('root')
    const title = doc.share.get(TitleMapName)
    const edited = (root && transaction.changedParentTypes.has(root)) || (title && transaction.changed.has(title))
    const metadataType = doc.share.get('sn-change-author')
    const metadataChanged = metadataType !== undefined && transaction.changed.has(metadataType)
    if (metadataChanged) {
      unresolvedRemoteEdit = false
    }
    if (!transaction.local && edited && !metadataChanged) {
      unresolvedRemoteEdit = true
    }
    if (!transaction.local || !ready() || !edited) {
      return
    }
    const vector = Y.decodeStateVector(Y.encodeStateVector(doc))
    vector.set(doc.clientID, (vector.get(doc.clientID) ?? 0) + 1)
    metadata.set('author', { author, vector: [...vector] })
  }
  doc.on('afterTransaction', onTransaction)
  return {
    read: () => {
      const record = metadata.get('author') as { author?: unknown; vector?: Array<[number, number]> } | undefined
      if (
        unresolvedRemoteEdit ||
        !record ||
        !Array.isArray(record.vector) ||
        record.vector.length > 2048 ||
        record.vector.some(
          (pair) =>
            !Array.isArray(pair) ||
            pair.length !== 2 ||
            !pair.every((value) => Number.isSafeInteger(value) && value >= 0),
        )
      ) {
        return undefined
      }
      const current = Y.decodeStateVector(Y.encodeStateVector(doc))
      if (
        record.vector.length !== current.size ||
        record.vector.some(([client, clock]) => current.get(client) !== clock)
      ) {
        return undefined
      }
      return parseNoteChangeAuthor(record.author)
    },
    dispose: () => doc.off('afterTransaction', onTransaction),
  }
}
