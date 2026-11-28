import * as Y from 'yjs'
import { trackCollaborationLastEditor } from './CollaborationLastEditor'

it('attributes peer insertions and deletions to the editor, survives reload, and never credits the saver', () => {
  const a = new Y.Doc(),
    b = new Y.Doc()
  const alice = trackCollaborationLastEditor(a, { userUuid: 'alice' }, () => true)
  const bob = trackCollaborationLastEditor(b, { userUuid: 'bob' }, () => true)
  a.get('root', Y.XmlText).insert(0, 'Hello')
  expect(alice.read()?.userUuid).toBe('alice')
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  expect(bob.read()?.userUuid).toBe('alice')
  b.get('root', Y.XmlText).delete(0, 1)
  expect(bob.read()?.userUuid).toBe('bob')
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
  expect(alice.read()?.userUuid).toBe('bob')
  const reopened = new Y.Doc()
  Y.applyUpdate(reopened, Y.encodeStateAsUpdate(a))
  const reader = trackCollaborationLastEditor(reopened, { userUuid: 'saver' }, () => true)
  expect(reader.read()?.userUuid).toBe('bob')
  alice.dispose()
  bob.dispose()
  reader.dispose()
  a.destroy()
  b.destroy()
  reopened.destroy()
})

it('does not call bootstrapping, unrelated metadata, or an older peer update a new local edit', () => {
  const doc = new Y.Doc()
  let ready = false
  const tracker = trackCollaborationLastEditor(doc, { userUuid: 'alice' }, () => ready)
  doc.get('root', Y.XmlText).insert(0, 'Seed')
  expect(tracker.read()).toBeUndefined()
  ready = true
  doc.getMap('other').set('data', 'value')
  expect(tracker.read()).toBeUndefined()
  doc.get('root', Y.XmlText).insert(4, '!')
  expect(tracker.read()?.userUuid).toBe('alice')
  const oldPeer = new Y.Doc()
  Y.applyUpdate(oldPeer, Y.encodeStateAsUpdate(doc))
  oldPeer.get('root', Y.XmlText).delete(0, 1)
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(oldPeer))
  expect(tracker.read()).toBeUndefined()
  tracker.dispose()
  doc.destroy()
  oldPeer.destroy()
})
