/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import DeferredNoteDialogs, { NOTE_DIALOG_LOADERS } from './DeferredNoteDialogs'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('does no closed-dialog work, caches loaded code, unmounts on close and uses the current note on reopening', async () => {
  const loaders = Object.keys(NOTE_DIALOG_LOADERS).map((key) =>
    jest.spyOn(NOTE_DIALOG_LOADERS, key as keyof typeof NOTE_DIALOG_LOADERS),
  )
  const close = jest.fn(),
    mounted = jest.fn()
  const fakeDialog = ({ note, close: onClose }: { note: { uuid: string }; close: () => void }) => {
    mounted(note.uuid)
    return createElement('button', { onClick: onClose }, note.uuid)
  }
  // Only the module factory is replaced. React.lazy and Suspense remain real.
  const narrationLoader = loaders[0]
  narrationLoader.mockResolvedValue({ default: fakeDialog } as never)
  const container = document.createElement('div'),
    root = createRoot(container)
  const application = { filesController: {} } as never
  const render = async (uuid: string, open: boolean) => {
    await act(async () =>
      root.render(
        createElement(DeferredNoteDialogs, {
          application,
          note: { uuid } as never,
          singleNote: true,
          open: { narration: open },
          onClose: close,
        }),
      ),
    )
  }
  try {
    await render('first', false)
    expect(loaders.every((loader) => loader.mock.calls.length === 0)).toBe(true)
    expect(mounted).not.toHaveBeenCalled()
    await render('first', true)
    expect(container.textContent).toBe('first')
    act(() => container.querySelector('button')!.click())
    expect(close).toHaveBeenCalledWith('narration')
    await render('first', false)
    expect(container.textContent).toBe('')
    await render('second', true)
    expect(container.textContent).toBe('second')
    expect(narrationLoader).toHaveBeenCalledTimes(1)
    expect(loaders.slice(1).every((loader) => loader.mock.calls.length === 0)).toBe(true)
  } finally {
    act(() => root.unmount())
    loaders.forEach((loader) => loader.mockRestore())
  }
})
