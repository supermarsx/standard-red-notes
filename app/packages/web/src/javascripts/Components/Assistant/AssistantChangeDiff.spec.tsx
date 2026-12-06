/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import AssistantChangeDiff from './AssistantChangeDiff'
import { ASSISTANT_DIFF_TRUNCATION_MARKER } from '@/Assistant/assistantNoteChanges'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('allocates large diff rows only while expanded and shows the latest patch on reopening', () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  const patch = Array.from({ length: 5000 }, (_, index) => `+line ${index}`).join('\n')
  const toggle = (open: boolean) =>
    act(() => {
      const details = container.querySelector('details')!
      details.open = open
      details.dispatchEvent(new Event('toggle'))
    })
  try {
    act(() => root.render(<AssistantChangeDiff patch={patch} noteTitle="Large note" />))
    expect(container.querySelector('pre')).toBeNull()
    expect(container.querySelectorAll('span')).toHaveLength(0)
    toggle(true)
    expect(container.querySelectorAll('pre span')).toHaveLength(5000)
    toggle(false)
    expect(container.querySelector('pre')).toBeNull()
    act(() => root.render(<AssistantChangeDiff patch="+latest" noteTitle="Large note" />))
    expect(container.querySelector('pre')).toBeNull()
    toggle(true)
    expect(container.querySelector('pre')?.textContent).toBe('+latest')
  } finally {
    act(() => root.unmount())
  }
})

it('retranslates the legacy truncation marker and untitled label without changing diff content', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    act(() =>
      root.render(
        <AssistantChangeDiff patch={`+Original\n${ASSISTANT_DIFF_TRUNCATION_MARKER}`} noteTitle="" truncated />,
      ),
    )
    const details = container.querySelector('details')!
    act(() => {
      details.open = true
      details.dispatchEvent(new Event('toggle'))
    })
    expect(container.querySelector('pre')?.textContent).toContain('Fragment was safely truncated.')
    await act(() => changeLanguage('pt-PT'))
    const diff = container.querySelector('pre')!
    expect(diff.getAttribute('aria-label')).toBe('Alterações a Nota sem título')
    expect(diff.textContent).toContain('O fragmento foi abreviado em segurança.')
    expect(diff.textContent).toContain('+Original')
    expect(details.open).toBe(true)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
