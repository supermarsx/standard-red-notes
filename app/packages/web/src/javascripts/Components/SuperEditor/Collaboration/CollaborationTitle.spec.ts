import * as Y from 'yjs'
import type { WebApplication } from '@/Application/WebApplication'
import { bindRoomTitle, observeRoomTitle, roomTitle } from './CollaborationTitle'
import { trackCollaborationLastEditor } from './CollaborationLastEditor'

function participant(name: string) {
  const app = {} as WebApplication
  const doc = new Y.Doc()
  const checkpoint = jest.fn()
  const notify = jest.fn()
  const stop = observeRoomTitle(app, 'note', notify)
  const state = { lease: name, ready: true, editable: true }
  const author = trackCollaborationLastEditor(doc, { userUuid: name }, () => state.ready)
  const binding = bindRoomTitle(
    app,
    'note',
    () => state.lease,
    doc,
    () => state.ready,
    () => state.editable,
    checkpoint,
  )
  const title = roomTitle(app, 'note')!
  return {
    app,
    doc,
    title,
    author,
    notify,
    checkpoint,
    state,
    dispose() {
      binding.dispose()
      stop()
      author.dispose()
      doc.destroy()
    },
  }
}

it('relays a peer rename, including a deliberate clear, to the saver with authorship', () => {
  const peer = participant('peer')
  const saver = participant('saver')
  expect(saver.title.read()).toBeUndefined()
  expect(saver.checkpoint).not.toHaveBeenCalled()
  for (const text of ['Project minutes', '']) {
    expect(peer.title.write(text)).toBe(true)
    Y.applyUpdate(saver.doc, Y.encodeStateAsUpdate(peer.doc))
    expect(saver.title.read()).toBe(text)
    expect(saver.author.read()?.userUuid).toBe('peer')
  }
  expect(saver.checkpoint).toHaveBeenCalledTimes(2)
  expect(saver.notify).toHaveBeenCalledTimes(3)
  peer.dispose()
  saver.dispose()
})

it('converges on a complete rename after concurrent edits and retains it during a lease change', () => {
  const a = participant('a')
  const b = participant('b')
  a.title.write('Budget')
  b.title.write('Roadmap')
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
  expect(['Budget', 'Roadmap']).toContain(a.title.read())
  expect(a.title.read()).toEqual(b.title.read())
  a.state.ready = false
  expect(a.title.write('reconnecting')).toBe(false)
  a.state.lease = 'new-lease'
  a.state.ready = true
  expect(a.title.leaseId).toBe('new-lease')
  expect(a.title.read()).toEqual(b.title.read())
  a.state.editable = false
  expect(a.title.write('blocked')).toBe(false)
  a.dispose()
  expect(roomTitle(a.app, 'note')).toBeUndefined()
  b.dispose()
})
