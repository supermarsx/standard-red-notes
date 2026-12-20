import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { NoteType, type SNNote } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { splitNoteContent, type SplitNoteOptions } from '@/Utils/NoteSplitting/splitNoteContent'
import type { ModalAction } from '../Modal/Modal'
import SplitNoteModal from './SplitNoteModal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Keep the real form controls and their submission callbacks, without the portal and responsive layout.
jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) => (isOpen ? children : null),
}))
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, actions, children }: { title: string; actions: ModalAction[]; children: ReactNode }) => (
    <section>
      <h1>{title}</h1>
      {children}
      {actions.map((action) => (
        <button key={action.type} type="button" disabled={action.disabled} onClick={action.onClick}>
          {action.label}
        </button>
      ))}
    </section>
  ),
}))

it('relocalizes CLDR counts and failure feedback while retaining the exact delimiter and chosen options', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const note = { noteType: NoteType.Plain, text: 'Intro≠Alpha≠Beta≠Gamma≠End' } as SNNote
  const previewSplitNote = jest.fn((source: SNNote, options: Omit<SplitNoteOptions, 'noteType'>) =>
    splitNoteContent(source.text, { ...options, noteType: source.noteType }),
  )
  const splitNote = jest.fn().mockRejectedValue(new Error('private storage failure detail'))
  const application = { notesController: { previewSplitNote, splitNote } } as unknown as WebApplication
  const close = jest.fn()

  try {
    await act(() => root.render(<SplitNoteModal application={application} note={note} isOpen close={close} />))
    expect(container.querySelector('h1')?.textContent).toBe('Split note')
    const delimiterRadio = container.querySelectorAll<HTMLInputElement>('input[type=radio]')[2]
    act(() => delimiterRadio.click())
    const delimiter = container.querySelector<HTMLInputElement>('input[placeholder]')!
    const linkNotes = container.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[1]
    act(() => linkNotes.click())
    act(() => {
      delimiter.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(delimiter, '≠')
      delimiter.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(container.querySelector('[role=status]')?.textContent).toBe('This will create 5 notes.')
    expect(container.querySelector('[role=status] strong')?.textContent).toBe('5')

    await act(() => changeLanguage('ru'))
    expect(container.querySelector('h1')?.textContent).toBe('Разделить заметку')
    expect(container.querySelector('[role=status]')?.textContent).toBe('Будет создано 5 заметок.')
    expect(container.querySelector<HTMLInputElement>('input[placeholder]')).toBe(delimiter)
    expect(delimiter.labels?.[0].textContent).toBe('Разделитель')
    expect(delimiter.value).toBe('≠')
    expect(document.activeElement).toBe(delimiter)
    expect(delimiterRadio.checked).toBe(true)
    expect(linkNotes.checked).toBe(false)

    const submit = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Разделить на 5 заметок',
    )!
    await act(async () => submit.click())
    expect(splitNote).toHaveBeenCalledWith(note, {
      mode: 'delimiter',
      delimiter: '≠',
      inheritTags: true,
      keepOriginal: true,
      linkParts: false,
    })
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Не удалось завершить разделение.')
    expect(container.textContent).not.toContain('private storage failure detail')
    await act(() => changeLanguage('en-US'))
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Could not finish splitting the note.')
    expect(close).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
