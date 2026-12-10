/** @jest-environment jsdom */

import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { WebApplication } from '@/Application/WebApplication'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { TodoScheduleEditor } from './TodoView'
import { checklistDueAtToLocalInput } from '../SuperEditor/Checklist/checklistDueDate'
import { createChecklistRecurrence, type ChecklistRecurrence } from '../SuperEditor/Checklist/checklistRecurrence'
import type { SuperChecklistTodoPatch, SuperChecklistTodoTarget } from './superChecklistDocument'
import type { TodoItem } from './allTodos'

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

/**
 * Render-path coverage for a schedule entered as a DATE with no time. A green
 * type-check and green parser tests do not prove the form can express a missing
 * time at all, so the editor is driven here through its real DOM.
 *
 * The form lives in a Popover (the todo row is a table cell that clips its
 * overflow), so its fields render into a portal on document.body rather than
 * inside the mounted container — the queries below reflect that.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stubApplication = () =>
  ({
    addAndroidBackHandlerEventListener: () => () => undefined,
    setAndroidBackHandlerFallbackListener: () => undefined,
    addNativeMobileEventListener: () => () => undefined,
  }) as unknown as WebApplication

/** jsdom ships neither ResizeObserver nor Element.animate, which the real Popover uses. */
class ImmediateResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    this.callback([{ target, contentRect: target.getBoundingClientRect() } as ResizeObserverEntry], this as never)
  }
  unobserve() {}
  disconnect() {}
}

let originalResizeObserver: typeof ResizeObserver
let originalAnimate: typeof HTMLElement.prototype.animate

beforeEach(() => {
  originalResizeObserver = globalThis.ResizeObserver
  originalAnimate = HTMLElement.prototype.animate
  window.matchMedia = ((query: string) => ({
    matches: query === '(min-width: 768px)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  globalThis.ResizeObserver = ImmediateResizeObserver as unknown as typeof ResizeObserver
  HTMLElement.prototype.animate = (() =>
    ({
      currentTime: 0,
      finished: Promise.resolve(),
      cancel: () => undefined,
    }) as unknown as Animation) as typeof HTMLElement.prototype.animate
})

afterEach(() => {
  globalThis.ResizeObserver = originalResizeObserver
  HTMLElement.prototype.animate = originalAnimate
})

const item: TodoItem = {
  id: 'todo-milk',
  todoId: 'todo-milk',
  locator: '0.0',
  text: 'Buy milk',
  checked: false,
  depth: 0,
}
const target: SuperChecklistTodoTarget = { todoId: 'todo-milk', locator: '0.0', text: 'Buy milk', checked: false }

const mountEditor = async (
  onSave: (patch: SuperChecklistTodoPatch) => Promise<boolean>,
  schedule?: { item: TodoItem; target: SuperChecklistTodoTarget },
) => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const application = stubApplication()
  const editedItem = schedule?.item ?? item
  const editedTarget = schedule?.target ?? target
  act(() => {
    root.render(
      createElement(ApplicationProvider, {
        application,
        children: createElement(AndroidBackHandlerProvider, {
          application,
          children: createElement(TodoScheduleEditor, {
            item: editedItem,
            target: editedTarget,
            busy: false,
            onOpen: () => Promise.resolve(editedTarget),
            onSave: (patch: SuperChecklistTodoPatch) => onSave(patch),
          }),
        }),
      }),
    )
  })
  // Opening the panel awaits the durable target, so the fields only exist once
  // the microtask queue has drained.
  const trigger = container.querySelector('button') as HTMLButtonElement
  await act(async () => {
    trigger.click()
  })
  return {
    container,
    date: document.querySelector<HTMLInputElement>('input[type="date"]') as HTMLInputElement,
    time: document.querySelector<HTMLInputElement>('input[type="time"]') as HTMLInputElement,
    save: Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent === 'Save',
    ) as HTMLButtonElement,
    panelText: () => document.body.textContent ?? '',
    unmount: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

const setValue = (input: HTMLInputElement, value: string) => {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Todo schedule editor date without a time', () => {
  it('translates an open validation error while preserving the time draft and save target', async () => {
    const saved: SuperChecklistTodoPatch[] = []
    const editor = await mountEditor(async (patch) => {
      saved.push(patch)
      return true
    })
    try {
      expect(editor.date.lang).toBe('en-US')
      expect(editor.time.lang).toBe('en-US')
      setValue(editor.time, '17:45')
      await act(async () => editor.save.click())
      expect(editor.panelText()).toContain('Choose a valid due date.')
      await act(() => changeLanguage('pt-PT'))
      expect(editor.panelText()).toContain('Escolha uma data de vencimento válida.')
      expect(document.querySelector('[role="group"][aria-label="Agendamento de «Buy milk»"]')).not.toBeNull()
      expect(editor.time).toBe(document.querySelector('input[type="time"]'))
      expect(editor.date.lang).toBe('pt-PT')
      expect(editor.time.lang).toBe('pt-PT')
      expect(editor.time.value).toBe('17:45')
      expect(saved).toHaveLength(0)
      setValue(editor.date, '2026-08-20')
      await act(async () => editor.save.click())
      expect(saved).toHaveLength(1)
      expect(checklistDueAtToLocalInput(saved[0].dueAt as string)).toBe('2026-08-20T17:45')
    } finally {
      editor.unmount()
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates the custom recurrence field names and interval range when the language changes', async () => {
    const editor = await mountEditor(() => Promise.resolve(true))
    try {
      const preset = Array.from(document.querySelectorAll('select')).find((select) =>
        select.querySelector('[value="custom"]'),
      )!
      act(() => {
        preset.value = 'custom'
        preset.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const interval = document.querySelector<HTMLInputElement>('input[aria-label="Custom recurrence interval"]')!
      const unit = document.querySelector<HTMLSelectElement>('select[aria-label="Custom recurrence unit"]')!
      expect(interval.lang).toBe('en-US')
      expect(unit.value).toBe('day')
      setValue(editor.date, '2026-08-20')
      setValue(interval, '1000')
      await act(async () => editor.save.click())
      expect(editor.panelText()).toContain('Enter an interval from 1 to 999.')

      await act(() => changeLanguage('pt-PT'))
      expect(interval.getAttribute('aria-label')).toBe('Intervalo de recorrência personalizado')
      expect(unit.getAttribute('aria-label')).toBe('Unidade de recorrência personalizada')
      expect(interval.lang).toBe('pt-PT')
      expect(interval.value).toBe('1000')
      expect(editor.panelText()).toContain('Introduza um intervalo entre 1 e 999.')
    } finally {
      editor.unmount()
      await act(() => changeLanguage('en-US'))
    }
  })

  it('exposes a separate, optional time field next to the due date', async () => {
    const editor = await mountEditor(() => Promise.resolve(true))
    expect(editor.date).not.toBeNull()
    expect(editor.time).not.toBeNull()
    expect(editor.time.value).toBe('')
    expect(editor.panelText()).toContain('Time (optional)')
    editor.unmount()
  })

  it('saves a date with a blank time as local 00:00', async () => {
    const saved: SuperChecklistTodoPatch[] = []
    const editor = await mountEditor((patch) => {
      saved.push(patch)
      return Promise.resolve(true)
    })

    setValue(editor.date, '2026-08-20')
    await act(async () => {
      editor.save.click()
    })

    expect(saved).toHaveLength(1)
    expect(checklistDueAtToLocalInput(saved[0].dueAt as string)).toBe('2026-08-20T00:00')
    editor.unmount()
  })

  it('leaves a supplied time untouched', async () => {
    const saved: SuperChecklistTodoPatch[] = []
    const editor = await mountEditor((patch) => {
      saved.push(patch)
      return Promise.resolve(true)
    })

    setValue(editor.date, '2026-08-20')
    setValue(editor.time, '17:45')
    await act(async () => {
      editor.save.click()
    })

    expect(checklistDueAtToLocalInput(saved[0].dueAt as string)).toBe('2026-08-20T17:45')
    editor.unmount()
  })

  it('refuses a time with no date and says the time is optional', async () => {
    const saved: SuperChecklistTodoPatch[] = []
    const editor = await mountEditor((patch) => {
      saved.push(patch)
      return Promise.resolve(true)
    })

    setValue(editor.time, '09:30')
    await act(async () => {
      editor.save.click()
    })

    expect(saved).toHaveLength(0)
    expect(editor.panelText()).toContain('Choose a valid due date. Leave the time blank for 00:00.')
    editor.unmount()
  })
})

describe('Todo schedule editor recurrence anchor', () => {
  /**
   * A monthly task anchored on the 31st, already rolled to a CLAMPED Feb 28. The
   * anchor is what the occurrence grid computes every candidate from, so losing it
   * is permanent downward drift: the task would never see a 31st again.
   */
  const monthlyRule = createChecklistRecurrence('monthly', '2027-01-31T09:00:00.000Z', 'UTC') as ChecklistRecurrence
  const clampedDueAt = '2027-02-28T09:00:00.000Z'
  const clamped = {
    item: { ...item, dueAt: clampedDueAt, recurrence: monthlyRule },
    target: { ...target, dueAt: clampedDueAt, recurrence: monthlyRule },
  }

  it('keeps the persisted anchor when Save is pressed without changing the date', async () => {
    // This was the bug: the due input deliberately preserves the exact instant
    // when the draft is unchanged, and rebuilding the rule from that instant
    // rewrote anchor.day to 28 permanently — reachable by pressing a button.
    expect(monthlyRule.anchor.day).toBe(31)
    const saved: SuperChecklistTodoPatch[] = []
    const editor = await mountEditor((patch) => {
      saved.push(patch)
      return Promise.resolve(true)
    }, clamped)

    await act(async () => {
      editor.save.click()
    })

    expect(saved).toHaveLength(1)
    expect(saved[0].dueAt).toBe(clampedDueAt)
    expect((saved[0].recurrence as ChecklistRecurrence).anchor.day).toBe(31)
    // The whole rule is handed back unchanged, not a look-alike rebuilt from it.
    expect(saved[0].recurrence).toEqual(monthlyRule)
    editor.unmount()
  })

  it('still re-anchors when the user actually moves the due date', async () => {
    // The guard must be "the instant did not move", not "never re-anchor": an
    // explicit date edit is how a user changes which day a rule falls on.
    const saved: SuperChecklistTodoPatch[] = []
    const editor = await mountEditor((patch) => {
      saved.push(patch)
      return Promise.resolve(true)
    }, clamped)

    setValue(editor.date, '2027-03-15')
    await act(async () => {
      editor.save.click()
    })

    expect(saved).toHaveLength(1)
    expect((saved[0].recurrence as ChecklistRecurrence).anchor.day).toBe(15)
    editor.unmount()
  })
})
