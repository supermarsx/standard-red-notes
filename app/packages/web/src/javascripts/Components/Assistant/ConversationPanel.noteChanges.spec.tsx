/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { NoteType } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ToolActivity, ToolEntry } from './ConversationPanel'

jest.mock('@/Components/Icon/Icon', () => ({ __esModule: true, default: () => <span /> }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('assistant note change activity', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('starts as a compact summary and expands the diff with guarded undo and redo controls', () => {
    const onApply = jest.fn()
    const tool: ToolEntry = {
      id: 'call-1',
      name: 'notes.update',
      args: { uuid: 'redacted' },
      outcome: 'succeeded',
      noteChangePosition: 'after',
      noteChange: {
        noteUuid: 'note-1',
        noteTitle: 'Plan',
        before: {
          title: 'Plan',
          text: 'old',
          previewPlain: 'old',
          noteType: NoteType.Plain,
        },
        after: {
          title: 'Plan',
          text: 'new',
          previewPlain: 'new',
          noteType: NoteType.Plain,
        },
        patch: 'diff --git a/note.md b/note.md\n--- a/note.md\n+++ b/note.md\n@@ -1,1 +1,1 @@\n-old\n+new',
        addedLines: 1,
        removedLines: 1,
        truncated: false,
      },
    }

    act(() => root.render(<ToolActivity tool={tool} onApplyNoteChange={onApply} />))

    const activity = container.querySelector('details')!
    expect(activity.open).toBe(false)
    expect(activity.querySelector('summary')?.textContent).toContain('+1')
    expect(activity.querySelector('summary')?.textContent).toContain('Completed')
    act(() => activity.querySelector('summary')!.click())
    expect(activity.open).toBe(true)
    const diff = activity.querySelector('details')!
    expect(diff.open).toBe(false)
    expect(container.querySelector('pre')).toBeNull()
    act(() => {
      diff.querySelector('summary')!.click()
      diff.dispatchEvent(new Event('toggle'))
    })
    expect(diff.open).toBe(true)
    expect(container.textContent).toContain('Changes · +1 −1')
    expect(container.querySelector('pre')?.textContent).toContain('-old+new')
    const [undo, redo] = Array.from(container.querySelectorAll('button'))
    expect(undo.disabled).toBe(false)
    expect(redo.disabled).toBe(true)
    act(() => undo.click())
    expect(onApply).toHaveBeenCalledWith('call-1', 'undo')
  })

  it('opens a failed edit with its reason', () => {
    act(() =>
      root.render(
        <ToolActivity
          tool={{
            id: 'patch',
            name: 'notes.patchBlocks',
            args: {},
            outcome: 'failed',
            describeFailure: () => 'Read the latest checklist before editing.',
          }}
          onApplyNoteChange={jest.fn()}
        />,
      ),
    )
    expect(container.querySelector('details')?.open).toBe(true)
    expect(container.textContent).toContain('Read the latest checklist before editing.')
  })

  it('localizes a restored failed action in the collapsed summary when the language changes', async () => {
    initializeI18n()
    await act(() => changeLanguage('en-US'))
    act(() =>
      root.render(
        <ToolActivity
          tool={{ id: 'failed', name: 'notes.read', args: {}, persistedLabel: 'Read note', outcome: 'failed' }}
          onApplyNoteChange={jest.fn()}
        />,
      ),
    )
    expect(container.querySelector('details')?.open).toBe(false)
    const summary = container.querySelector('summary')!
    expect(summary.textContent).toContain('Reading a note')
    expect(summary.textContent).toContain('Needs attention')
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(summary.textContent).toContain('A ler uma nota')
      await act(() => changeLanguage('ru'))
      expect(summary.textContent).toContain('Чтение заметки')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates activity descriptions in place while preserving the original note title', async () => {
    initializeI18n()
    await act(() => changeLanguage('en-US'))
    act(() =>
      root.render(
        <ToolActivity
          tool={{ id: 'edit', name: 'notes.update', args: { title: 'R&D <2027>' }, outcome: 'succeeded' }}
          onApplyNoteChange={jest.fn()}
        />,
      ),
    )
    expect(container.textContent).toContain('Updating “R&D <2027>”')
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(container.textContent).toContain('A atualizar “R&D <2027>”')
      await act(() => changeLanguage('ru'))
      expect(container.textContent).toContain('Обновление “R&D <2027>”')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})
