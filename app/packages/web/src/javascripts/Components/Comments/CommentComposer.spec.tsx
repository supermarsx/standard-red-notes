/** @jest-environment jsdom */
import { act } from 'react'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { createRoot } from 'react-dom/client'
import { EditorControlsProvider } from '@/Components/SuperEditor/EditorControlsContext'
import CommentComposer from './CommentComposer'

jest.mock('@/Components/Icon/Icon', () => ({ __esModule: true, default: () => null }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

it('uses the shared-comment default until overridden and submits the same choice by keyboard or button', async () => {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const identity = {}
  const onSubmit = jest.fn()
  const render = (notify: boolean, shared = true) =>
    root.render(
      <EditorControlsProvider identity={identity}>
        <CommentComposer candidates={[]} showNotifyOthers={shared} defaultNotifyOthers={notify} onSubmit={onSubmit} />
      </EditorControlsProvider>,
    )
  const type = async () =>
    act(async () => {
      const textarea = container.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'Hello')
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
  await act(async () => render(false))
  expect(container.querySelector<HTMLInputElement>('[type="checkbox"]')!.checked).toBe(false)
  await act(async () => render(true))
  expect(container.querySelector<HTMLInputElement>('[type="checkbox"]')!.checked).toBe(true)
  await type()
  await act(async () =>
    container.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
  )
  expect(onSubmit).toHaveBeenLastCalledWith('Hello', true)
  await act(async () => container.querySelector<HTMLInputElement>('[type="checkbox"]')!.click())
  await act(async () => render(true))
  await type()
  await act(async () => container.querySelector<HTMLButtonElement>('button')!.click())
  expect(onSubmit).toHaveBeenLastCalledWith('Hello', false)
  await act(async () => render(true, false))
  expect(container.querySelector('[type="checkbox"]')).toBeNull()
  await type()
  await act(async () => container.querySelector<HTMLButtonElement>('button')!.click())
  expect(onSubmit).toHaveBeenLastCalledWith('Hello', false)
  await act(async () => root.unmount())
  container.remove()
})

it('retains a failed draft for retry and blocks duplicate submission while persistence is pending', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  let finish!: (saved: boolean) => void
  const onSubmit = jest.fn(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve
      }),
  )
  try {
    await act(async () =>
      root.render(
        <EditorControlsProvider identity={{}}>
          <CommentComposer candidates={[]} onSubmit={onSubmit} />
        </EditorControlsProvider>,
      ),
    )
    await act(async () => {
      const textarea = container.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'Keep this draft')
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      container.querySelector('button')!.click()
      container.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(container.querySelector('button')!.disabled).toBe(true)
    await act(async () => finish(false))
    expect(container.querySelector('textarea')!.value).toBe('Keep this draft')
    const draft = container.querySelector('textarea')!
    await act(async () => changeLanguage('pt-BR'))
    expect(container.querySelector('textarea')).toBe(draft)
    expect(draft.placeholder).toContain('use @ para mencionar')
    expect(draft.value).toBe('Keep this draft')
    await act(async () => container.querySelector('button')!.click())
    await act(async () => finish(true))
    expect(container.querySelector('textarea')!.value).toBe('')
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('keeps the active mention and authored name through a language change', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const onSubmit = jest.fn()
  try {
    await act(async () =>
      root.render(
        <EditorControlsProvider identity={{}}>
          <CommentComposer candidates={[{ userUuid: 'user-b', name: 'Élodie' }]} showNotifyOthers onSubmit={onSubmit} />
        </EditorControlsProvider>,
      ),
    )
    const draft = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(draft, 'Hi @É')
      draft.dispatchEvent(new Event('input', { bubbles: true }))
      container.querySelector<HTMLInputElement>('[type="checkbox"]')!.click()
    })
    expect(container.querySelector('[role="option"]')?.textContent).toBe('Élodie')
    await act(async () => changeLanguage('pt-BR'))
    expect(container.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('Pessoas para mencionar')
    expect(container.querySelector('textarea')).toBe(draft)
    expect(draft.value).toBe('Hi @É')
    const enter = () => draft.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await act(async () => {
      enter()
    })
    expect(draft.value).toContain('@[Élodie](user-b)')
    await act(async () => {
      enter()
    })
    expect(onSubmit).toHaveBeenCalledWith('Hi @[Élodie](user-b)', true)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
