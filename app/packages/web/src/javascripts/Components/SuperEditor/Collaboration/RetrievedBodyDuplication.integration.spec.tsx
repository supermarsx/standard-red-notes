/**
 * @jest-environment jsdom
 *
 * A note body retrieved over ordinary sync must never be written into a mounted
 * collaborative editor, attached or not. Replacing the editor state makes the
 * Lexical/Yjs binding delete every item this client knows and insert a fresh
 * copy of the whole body. When the transport returns, the CRDT operations that
 * produced the same edits arrive as well, and Yjs keeps both copies: every line
 * the retrieved body shares with a peer's own operations appears twice, and the
 * doubled body is then saved and retrieved again, so it compounds.
 *
 * These tests mount real Lexical editors with @lexical/react's
 * CollaborationPlugin, the production EncryptedYjsProvider, the production
 * ChangeContentCallbackPlugin that SuperEditor uses to apply a retrieved body,
 * and the production reconcileRetrievedNoteContent decision.
 */
import { act, createElement, useEffect } from 'react'
import { TextDecoder, TextEncoder } from 'node:util'
import { createRoot, Root } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { PlainTextPlugin } from '@lexical/react/LexicalPlainTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { CollaborationPlugin } from '@lexical/react/LexicalCollaborationPlugin'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $createParagraphNode, $createTextNode, $getRoot, LexicalEditor } from 'lexical'
import * as Y from 'yjs'
import type { Doc } from 'yjs'
import { EncryptedYjsProvider } from './EncryptedYjsProvider'
import type { RoomCipher } from './RoomCrypto'
import type { CollabChannel, CollabFrame } from './CollabChannel'
import { EphemeralLexicalCollaboration } from './CollaborationPlugin'
import {
  ChangeContentCallbackPlugin,
  type ChangeEditorFunction,
} from '../Plugins/ChangeContentCallback/ChangeContentCallback'
import { reconcileRetrievedNoteContent } from './RetrievedNoteReconciliation'

jest.mock('../../ApplicationProvider', () => {
  const application = {
    platform: 'web',
    keyboardService: {
      activeModifiers: new Set(),
      registerExternalKeyboardShortcutHelpItem: () => () => undefined,
    },
  }
  return { useApplication: () => application }
})
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'TextEncoder', { configurable: true, value: TextEncoder })
Object.defineProperty(globalThis, 'TextDecoder', { configurable: true, value: TextDecoder })

const createTestTransportCipher = (): RoomCipher => ({
  encrypt: async (plaintext) => Buffer.from(plaintext).toString('base64'),
  decrypt: async (payload) => new Uint8Array(Buffer.from(payload, 'base64')),
})

/** Gateway-mirroring loopback. `pause` models a transport loss: relayed frames queue until `resume`. */
class LoopbackHub {
  private readonly handlers = new Map<symbol, (frame: CollabFrame) => void>()
  private readonly rooms = new Map<string, Set<symbol>>()
  private paused = false
  private readonly queued: Array<{ member: symbol; frame: CollabFrame }> = []

  pause(): void {
    this.paused = true
  }

  resume(): void {
    this.paused = false
    for (const { member, frame } of this.queued.splice(0)) {
      this.handlers.get(member)?.(frame)
    }
  }

  channel(): CollabChannel {
    const id = Symbol('channel')
    return {
      isConnected: () => true,
      subscribe: (handler) => {
        this.handlers.set(id, handler)
        return () => this.handlers.delete(id)
      },
      send: (frame) => this.relay(id, frame),
      authorize: () => Promise.resolve('test-capability'),
    }
  }

  private relay(from: symbol, frame: CollabFrame): void {
    if (frame.t === 'room-join') {
      const members = this.rooms.get(frame.room) ?? new Set<symbol>()
      members.add(from)
      this.rooms.set(frame.room, members)
      this.handlers.get(from)?.({ t: 'room-joined', room: frame.room, requestId: frame.requestId })
      for (const member of members) {
        if (member !== from) {
          this.handlers.get(member)?.({ t: 'room-sync', room: frame.room })
        }
      }
      return
    }
    if (frame.t === 'room-leave') {
      this.rooms.get(frame.room)?.delete(from)
      return
    }
    for (const member of this.rooms.get(frame.room) ?? []) {
      if (member === from) {
        continue
      }
      if (this.paused) {
        this.queued.push({ member, frame })
      } else {
        this.handlers.get(member)?.(frame)
      }
    }
  }
}

type Peer = {
  editor: LexicalEditor
  provider: EncryptedYjsProvider
  changeEditor?: ChangeEditorFunction
  root: Root
}

function CapturePlugin({ onReady }: { onReady: (editor: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    onReady(editor)
  }, [editor, onReady])
  return null
}

function CollabEditor(props: {
  hub: LoopbackHub
  room: string
  lifetimeKey: string
  bootstrap: boolean
  lines?: string[]
  peer: Peer
}) {
  const { hub, room, lifetimeKey, bootstrap, lines, peer } = props
  const providerFactory = (id: string, docMap: Map<string, Doc>) => {
    let doc = docMap.get(id)
    if (!doc) {
      doc = new Y.Doc()
      docMap.set(id, doc)
    }
    peer.provider = new EncryptedYjsProvider(doc, room, hub.channel(), createTestTransportCipher())
    return peer.provider
  }
  return createElement(
    LexicalComposer,
    {
      initialConfig: {
        namespace: 'RetrievedBodyDuplication',
        editorState: null,
        onError: (error: Error) => {
          throw error
        },
      },
    },
    createElement(PlainTextPlugin, {
      contentEditable: createElement(ContentEditable, {}),
      placeholder: null,
      ErrorBoundary: LexicalErrorBoundary,
    }),
    createElement(
      EphemeralLexicalCollaboration,
      { lifetimeKey },
      createElement(CollaborationPlugin, {
        id: room,
        providerFactory,
        shouldBootstrap: bootstrap,
        initialEditorState: lines
          ? () => {
              const root = $getRoot()
              root.clear()
              for (const line of lines) {
                root.append($createParagraphNode().append($createTextNode(line)))
              }
            }
          : undefined,
      }),
    ),
    createElement(ChangeContentCallbackPlugin, {
      providerCallback: (changeEditor: ChangeEditorFunction) => {
        peer.changeEditor = changeEditor
        return () => {
          if (peer.changeEditor === changeEditor) {
            peer.changeEditor = undefined
          }
        }
      },
    }),
    createElement(CapturePlugin, { onReady: (editor: LexicalEditor) => (peer.editor = editor) }),
  )
}

let peerCount = 0

async function mountPeer(hub: LoopbackHub, room: string, bootstrap: boolean, lines?: string[]): Promise<Peer> {
  const peer = {} as Peer
  const lifetimeKey = `${room}:peer-${(peerCount += 1)}`
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    peer.root = createRoot(container)
    peer.root.render(createElement(CollabEditor, { hub, room, lifetimeKey, bootstrap, lines, peer }))
  })
  return peer
}

async function flush(...peers: Peer[]): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await Promise.all(peers.map((peer) => peer.provider.flush()))
      await Promise.resolve()
    })
  }
}

async function unmount(...peers: Peer[]): Promise<void> {
  await act(async () => {
    for (const peer of peers) {
      peer.root.unmount()
    }
  })
}

function linesOf(peer: Peer): string[] {
  let lines: string[] = []
  peer.editor.getEditorState().read(() => {
    lines = $getRoot()
      .getChildren()
      .map((child) => child.getTextContent())
  })
  return lines
}

const bodyOf = (peer: Peer): string => JSON.stringify(peer.editor.getEditorState().toJSON())

function appendLine(peer: Peer, text: string): void {
  act(() => {
    peer.editor.update(() => $getRoot().append($createParagraphNode().append($createTextNode(text))), {
      discrete: true,
    })
  })
}

/**
 * What SuperEditor's retrieved-note observer hands the reconciler when the
 * collaboration lease is mounted but its transport is down (or not yet
 * canonical), and nothing was typed locally since the last durable revision.
 */
function deliverRetrievedWhileDetached(
  peer: Peer,
  input: { text: string; durableText: string; durableRevision: number; revision: number; preserve?: jest.Mock },
): string {
  let outcome = ''
  act(() => {
    outcome = reconcileRetrievedNoteContent({
      text: input.text,
      serverUpdatedAtTimestamp: input.revision,
      collaboration: { isAttached: () => false },
      collaborationHasLocalDivergence: () => false,
      currentCollaborativeText: () => bodyOf(peer),
      currentEditorText: () => bodyOf(peer),
      durableState: { serverUpdatedAtTimestamp: input.durableRevision, text: input.durableText },
      ...(input.preserve ? { preserveDivergentRetrieved: input.preserve } : {}),
      editorHasPendingChanges: () => false,
      flushEditorSerialize: () => undefined,
      changeEditor: peer.changeEditor,
      ignoreNextChangeRef: { current: undefined },
    })
  })
  return outcome
}

const occurrences = (lines: string[], line: string): number => lines.filter((candidate) => candidate === line).length

describe('a retrieved body never duplicates the lines of a mounted collaborative editor', () => {
  jest.setTimeout(30000)

  it('originates a durable MCP edit only on the saver and converges without a duplicate on replay', async () => {
    const hub = new LoopbackHub()
    const room = 'retrieved-mcp'
    const saver = await mountPeer(hub, room, true, ['Base'])
    const peer = await mountPeer(hub, room, false)
    try {
      await flush(saver, peer)
      const base = bodyOf(saver)
      const next = JSON.parse(base)
      next.root.children.push(JSON.parse(JSON.stringify(next.root.children[0])))
      next.root.children[1].children[0].text = 'MCP'
      const text = JSON.stringify(next)
      const preserve = jest.fn()
      const receive = (editor: Peer, role: 'saver' | 'peer') => {
        const durableState = { serverUpdatedAtTimestamp: 10, text: base }
        return () =>
          reconcileRetrievedNoteContent({
            text,
            serverUpdatedAtTimestamp: 11,
            durableState,
            collaboration: { isAttached: () => true },
            externalChange: {
              body: true,
              previousText: base,
              role: () => role,
              matchesLiveBody: (body) => bodyOf(editor) === body,
            },
            currentCollaborativeText: () => bodyOf(editor),
            changeEditor: editor.changeEditor,
            editorHasPendingChanges: () => false,
            flushEditorSerialize: () => undefined,
            ignoreNextChangeRef: { current: undefined },
            preserveDivergentRetrieved: preserve,
          })
      }
      const receiveSaver = receive(saver, 'saver')
      const receivePeer = receive(peer, 'peer')
      act(() => {
        expect(receivePeer()).toBe('preserved-collaboration')
        expect(receiveSaver()).toBe('applied')
      })
      await flush(saver, peer)
      appendLine(peer, 'After')
      await flush(saver, peer)
      act(() => {
        expect(receiveSaver()).toBe('preserved-collaboration')
        expect(receivePeer()).toBe('preserved-collaboration')
      })
      await flush(saver, peer)
      expect(linesOf(saver)).toEqual(['Base', 'MCP', 'After'])
      expect(linesOf(peer)).toEqual(linesOf(saver))
      expect(preserve).not.toHaveBeenCalled()
    } finally {
      await unmount(saver, peer)
    }
  })

  it('keeps a peer edit once when its saved body arrives over sync while this editor is detached', async () => {
    const hub = new LoopbackHub()
    const room = 'retrieved-duplication-detached'
    const a = await mountPeer(hub, room, true, ['L1', 'L2', 'L3'])
    const b = await mountPeer(hub, room, false)
    await flush(a, b)
    expect(linesOf(b)).toEqual(['L1', 'L2', 'L3'])
    const durableText = bodyOf(b)

    hub.pause()
    appendLine(a, 'A4')
    deliverRetrievedWhileDetached(b, { text: bodyOf(a), durableText, durableRevision: 100, revision: 200 })
    hub.resume()
    await flush(a, b)

    expect(linesOf(a)).toEqual(['L1', 'L2', 'L3', 'A4'])
    expect(linesOf(b)).toEqual(['L1', 'L2', 'L3', 'A4'])
    await unmount(a, b)
  })

  it('does not compound when several detached editors retrieve the same body round after round', async () => {
    const hub = new LoopbackHub()
    const room = 'retrieved-duplication-compounding'
    const a = await mountPeer(hub, room, true, ['L1', 'L2', 'L3'])
    const b = await mountPeer(hub, room, false)
    const author = await mountPeer(hub, room, false)
    await flush(a, b, author)
    const preserve = jest.fn().mockResolvedValue(true)
    const expected = ['L1', 'L2', 'L3']

    for (let round = 0; round < 3; round++) {
      const durableText = bodyOf(a)
      hub.pause()
      appendLine(author, `C${round}`)
      expected.push(`C${round}`)
      const saved = bodyOf(author)
      deliverRetrievedWhileDetached(a, {
        text: saved,
        durableText,
        durableRevision: 100 * (round + 1),
        revision: 100 * (round + 2),
        preserve,
      })
      deliverRetrievedWhileDetached(b, {
        text: saved,
        durableText,
        durableRevision: 100 * (round + 1),
        revision: 100 * (round + 2),
        preserve,
      })
      hub.resume()
      await flush(a, b, author)

      for (const peer of [a, b, author]) {
        expect(linesOf(peer)).toEqual(expected)
      }
    }
    await unmount(a, b, author)
  })

  it('does not seed a joining editor from a retrieved body before the room delivers its document', async () => {
    const hub = new LoopbackHub()
    const room = 'retrieved-duplication-joining'
    const a = await mountPeer(hub, room, true, ['L1', 'L2', 'L3'])
    await flush(a)

    hub.pause()
    const b = await mountPeer(hub, room, false)
    expect(linesOf(b)).not.toContain('L1')
    const outcome = deliverRetrievedWhileDetached(b, {
      text: bodyOf(a),
      durableText: bodyOf(a),
      durableRevision: 100,
      revision: 200,
    })
    expect(outcome).not.toBe('applied')
    hub.resume()
    await flush(a, b)

    expect(linesOf(a)).toEqual(['L1', 'L2', 'L3'])
    expect(linesOf(b)).toEqual(['L1', 'L2', 'L3'])
    expect(occurrences(linesOf(b), 'L1')).toBe(1)
    await unmount(a, b)
  })
})
