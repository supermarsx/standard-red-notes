import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ContentType, SystemViewId } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import QuickActionsBar from './QuickActionsBar'
import { loadQuickActions, saveQuickActions, type QuickAction } from './quickActionsStorage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('@/Components/Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) => {
    return open ? <section aria-label={title}>{children}</section> : null
  },
}))
jest.mock('@/Components/StyledTooltip/StyledTooltip', () => ({
  __esModule: true,
  default: ({ label, localizeLabel, children }: { label: string; localizeLabel: boolean; children: ReactNode }) => (
    <span data-tooltip-label={label} data-tooltip-localizes={localizeLabel}>
      {children}
    </span>
  ),
}))

it('relocalizes quick actions without altering a custom label, draft, or stored action', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const storageKey = 'standardnotes.quickActions.v1'
  const tag = { uuid: 'tag-uuid', title: 'Archive', content_type: ContentType.TYPES.Tag, starred: false }
  const note = { uuid: 'untitled-note', title: '' }
  const starredView = { uuid: SystemViewId.StarredNotes, title: 'Server name for the starred view' }
  const actions: QuickAction[] = [
    { id: 'custom', type: 'go-to', targetUuid: tag.uuid, label: 'Archive', icon: 'pencil' },
    { id: 'recent', type: 'recent-in', targetUuid: starredView.uuid },
    { id: 'missing', type: 'open-note', targetUuid: 'deleted-note' },
  ]
  saveQuickActions(actions)
  const storedActions = localStorage.getItem(storageKey)
  const setSelectedTag = jest.fn(async () => undefined)
  const application = {
    items: {
      findItem: (uuid: string) => [tag, note, starredView].find((item) => item.uuid === uuid),
      getDisplayableTags: () => [tag],
      getDisplayableNotes: () => [note],
    },
    navigationController: { setSelectedTag, smartViews: [starredView] },
  } as unknown as WebApplication
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
  const setSelectValue = (select: HTMLSelectElement, value: string) => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }

  try {
    await act(async () => root.render(<QuickActionsBar application={application} />))
    act(() => button('Configure quick actions').click())
    const [actionType, target] = container.querySelectorAll('select')
    expect(target.querySelector(`option[value="${starredView.uuid}"]`)?.textContent).toBe('Starred')
    act(() => setSelectValue(actionType, 'open-note'))
    expect(target.querySelector(`option[value="${note.uuid}"]`)?.textContent).toBe('Untitled note')
    const label = container.querySelector('input')!
    act(() => {
      setSelectValue(target, note.uuid)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(label, 'Unsaved custom label')
      label.dispatchEvent(new Event('input', { bubbles: true }))
      button('Use history icon').click()
      label.focus()
    })

    await act(() => changeLanguage('pt-PT'))

    expect(container.querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe('Ações rápidas')
    expect(container.querySelector('section')?.getAttribute('aria-label')).toBe('Configurar ações rápidas')
    expect(container.textContent).toContain('Nota recente em \u2068Com estrela\u2069')
    expect(container.textContent).toContain('Item em falta')
    const tooltip = container.querySelector('[data-tooltip-label="Archive"]')
    expect(tooltip?.getAttribute('data-tooltip-localizes')).toBe('false')
    expect(button('Archive').textContent).toBe('Archive')
    expect(container.querySelector('input')).toBe(label)
    expect(document.activeElement).toBe(label)
    expect(label.value).toBe('Unsaved custom label')
    expect(label.placeholder).toBe('Usa o nome do destino por predefinição')
    expect(actionType.value).toBe('open-note')
    expect(target.value).toBe(note.uuid)
    expect(target.querySelector(`option[value="${note.uuid}"]`)?.textContent).toBe('Nota sem título')
    expect(button('Usar o ícone de histórico').getAttribute('aria-pressed')).toBe('true')
    expect(localStorage.getItem(storageKey)).toBe(storedActions)

    const add = [...container.querySelectorAll('button')].find(
      (item) => item.textContent === 'Adicionar uma ação rápida',
    )!
    act(() => add.click())
    expect(loadQuickActions()).toEqual([
      ...actions,
      {
        id: expect.any(String),
        type: 'open-note',
        targetUuid: note.uuid,
        label: 'Unsaved custom label',
        icon: 'restore',
      },
    ])

    await act(async () => button('Archive').click())
    expect(setSelectedTag).toHaveBeenCalledWith(tag, 'all', { userTriggered: true })
  } finally {
    act(() => root.unmount())
    container.remove()
    localStorage.removeItem(storageKey)
    await changeLanguage('en-US')
  }
})
