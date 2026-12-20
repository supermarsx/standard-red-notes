import type { LexicalEditor } from 'lexical'
import { useCallback, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

type Target = { key: string; label: string }
function makeChannel() {
  let target: Target | null = null
  let host: HTMLDivElement | null = null
  const listeners = new Set<() => void>()
  const publish = () => listeners.forEach((listener) => listener())
  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    target: () => target,
    destination: (key: string) => (target?.key === key ? host : null),
    select(next: Target | null) {
      if (next?.key === target?.key && next?.label === target?.label) {
        return
      }
      target = next
      publish()
    },
    mount(next: HTMLDivElement | null) {
      if (host === next) {
        return
      }
      host = next
      publish()
    },
  }
}

const channels = new WeakMap<LexicalEditor, ReturnType<typeof makeChannel>>()
function channel(editor: LexicalEditor) {
  let state = channels.get(editor)
  if (!state) {
    state = makeChannel()
    channels.set(editor, state)
  }
  return state
}

// Decorator inputs don't always change the Lexical selection. Listen at the
// owning root so nested editors and other split views keep their own target.
export function useObjectRibbon(editor: LexicalEditor, enabled: boolean) {
  const state = channel(editor)
  const target = useSyncExternalStore(state.subscribe, state.target, state.target)
  useEffect(() => {
    if (!enabled) {
      return
    }
    const activate = (event: Event) => {
      const element = event.target
      if (!(element instanceof Element)) {
        return
      }
      const owner = element.closest<HTMLElement>('[data-object-ribbon]')
      const key = owner?.dataset.objectRibbon
      const label = element.closest<HTMLElement>('[data-object-label]')?.dataset.objectLabel
      if (key && label && editor.getElementByKey(key)?.contains(element)) {
        state.select({ key, label })
      } else {
        state.select(null)
      }
    }
    const remove = editor.registerRootListener((root, old) => {
      for (const name of ['pointerdown', 'focusin', 'click']) {
        old?.removeEventListener(name, activate, true)
        root?.addEventListener(name, activate, true)
      }
    })
    return () => {
      remove()
      state.select(null)
    }
  }, [editor, state, enabled])
  return { target: enabled ? target : null, mount: state.mount }
}

// The commands stay in their widget's React tree. They share its current data,
// validation, undo history and callbacks even while displayed above the editor.
export function ObjectRibbon({
  editor,
  nodeKey,
  children,
}: {
  editor: LexicalEditor
  nodeKey: string
  children: ReactNode
}) {
  const state = channel(editor)
  const read = useCallback(() => state.destination(nodeKey), [nodeKey, state])
  const host = useSyncExternalStore(state.subscribe, read, read)
  useEffect(
    () => () => {
      if (state.target()?.key === nodeKey) {
        state.select(null)
      }
    },
    [state, nodeKey],
  )
  return host ? createPortal(children, host) : null
}

export function RibbonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="super-toolbar-group srn-object-group bg-contrast flex shrink-0 flex-col rounded-lg px-1 py-0.5"
    >
      <div className="super-ribbon-commands">{children}</div>
      <span
        aria-hidden
        className="text-passive-1 mt-px truncate px-1 text-center text-[10px] leading-none font-medium tracking-wide uppercase select-none"
      >
        {label}
      </span>
    </div>
  )
}
