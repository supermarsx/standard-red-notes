/**
 * @jest-environment jsdom
 *
 * Render contract / vanish-guard for the Comment block's presentational view.
 * Per this repo's repeat "serializes green but never renders" failure, a node
 * that round-trips is NOT done until its UI is proven to reach the DOM. Because
 * `CommentView` doesn't need a LexicalComposer harness, so we
 * render it directly with sample props and assert its container, the comment
 * text, the author field, and the formatted timestamp all appear.
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { CommentView, formatCommentTimestamp } from './CommentNode'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLElement
let root: Root

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const CREATED_AT = 1_700_000_000_000

const render = (props?: Partial<Parameters<typeof CommentView>[0]>) => {
  act(() => {
    root.render(
      createElement(CommentView, {
        text: 'Please double-check this figure.',
        author: 'Alex',
        createdAt: CREATED_AT,
        onChangeText: () => undefined,
        onChangeAuthor: () => undefined,
        ...props,
      }),
    )
  })
}

describe('CommentView', () => {
  it('renders the comment container', () => {
    render()
    expect(container.querySelector('[data-comment-block="true"]')).not.toBeNull()
  })

  it('renders the comment text', () => {
    render()
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement
    expect(textarea).not.toBeNull()
    expect(textarea.value).toBe('Please double-check this figure.')
  })

  it('renders the author input with its current value', () => {
    render()
    const authorInput = container.querySelector('input[aria-label="Comment author"]') as HTMLInputElement
    expect(authorInput).not.toBeNull()
    expect(authorInput.value).toBe('Alex')
  })

  it('renders the formatted createdAt timestamp', () => {
    render()
    const stamp = container.querySelector('[data-comment-timestamp="true"]') as HTMLElement
    expect(stamp).not.toBeNull()
    expect(stamp.textContent).toBe(formatCommentTimestamp(CREATED_AT, 'en-US'))
    expect(stamp.textContent?.length).toBeGreaterThan(0)
  })

  it('invokes onChange callbacks on blur', () => {
    const onChangeText = jest.fn()
    const onChangeAuthor = jest.fn()
    render({ onChangeText, onChangeAuthor })

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement
    textarea.value = 'edited'
    act(() => {
      textarea.dispatchEvent(new Event('focusout', { bubbles: true }))
    })
    expect(onChangeText).toHaveBeenCalledWith('edited')

    const authorInput = container.querySelector('input[aria-label="Comment author"]') as HTMLInputElement
    authorInput.value = 'Sam'
    act(() => {
      authorInput.dispatchEvent(new Event('focusout', { bubbles: true }))
    })
    expect(onChangeAuthor).toHaveBeenCalledWith('Sam')
  })

  it('updates labels and the timestamp while preserving draft text, focus and selection', async () => {
    const onChangeText = jest.fn()
    const onChangeAuthor = jest.fn()
    render({ onChangeText, onChangeAuthor })

    const author = container.querySelector('input')!
    const comment = container.querySelector('textarea')!
    author.value = 'Sam'
    comment.value = 'Draft text'
    comment.focus()
    comment.setSelectionRange(2, 5)

    await act(() => changeLanguage('ru'))

    expect(author.getAttribute('aria-label')).toBe('Автор комментария')
    expect(author.placeholder).toBe('Автор')
    expect(comment.getAttribute('aria-label')).toBe('Текст комментария')
    expect(comment.placeholder).toBe('Комментарий…')
    expect(container.querySelector('[data-comment-timestamp]')?.textContent).toBe(
      formatCommentTimestamp(CREATED_AT, 'ru'),
    )
    expect(author.value).toBe('Sam')
    expect(comment.value).toBe('Draft text')
    expect(document.activeElement).toBe(comment)
    expect([comment.selectionStart, comment.selectionEnd]).toEqual([2, 5])
    expect(onChangeAuthor).not.toHaveBeenCalled()
    expect(onChangeText).not.toHaveBeenCalled()
  })
})
