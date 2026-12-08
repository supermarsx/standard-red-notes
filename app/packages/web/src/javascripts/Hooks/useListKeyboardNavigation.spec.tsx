/** @jest-environment jsdom */
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useListKeyboardNavigation } from './useListKeyboardNavigation'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function List() {
  const [container, setContainer] = useState<HTMLElement | null>(null)
  useListKeyboardNavigation(container, { shouldAutoFocus: true })
  return (
    <menu ref={setContainer}>
      <button>First</button>
      <button data-selected="true">Selected</button>
      <button>Last</button>
    </menu>
  )
}

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const button = (label: string) =>
  Array.from(container.querySelectorAll('button')).find((element) => element.textContent === label)!

it('moves focus to the selected item shortly after the list opens', async () => {
  act(() => root.render(<List />))
  await wait(50)
  expect(document.activeElement).toBe(button('Selected'))
})

it('keeps focus that moved into the list before the deferred autofocus ran', async () => {
  act(() => root.render(<List />))
  act(() => button('Last').focus())
  await wait(50)
  expect(document.activeElement).toBe(button('Last'))
})

it('still autofocuses when focus is outside the list', async () => {
  const outside = document.body.appendChild(document.createElement('button'))
  try {
    act(() => root.render(<List />))
    act(() => outside.focus())
    await wait(50)
    expect(document.activeElement).toBe(button('Selected'))
  } finally {
    outside.remove()
  }
})
