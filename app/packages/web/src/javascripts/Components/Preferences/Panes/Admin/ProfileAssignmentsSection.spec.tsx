/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ProfileAssignmentsSection from './ProfileAssignmentsSection'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
  return changeLanguage('en-US')
})

it('displays the translated Full user role and saves its canonical identifier', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const onSave = jest.fn().mockResolvedValue(true)

  try {
    await act(async () => {
      root.render(
        <ProfileAssignmentsSection
          profiles={[{ id: 'main', name: 'Main', provider: 'ollama', enabled: true, keyConfigured: false }]}
          assignments={{ users: {}, roles: {} }}
          busy={false}
          onSave={onSave}
        />,
      )
    })
    expect(container.textContent).toContain('Full user')
    await act(() => changeLanguage('pt-PT'))
    const select = Array.from(container.querySelectorAll('select')).find(
      (field) => field.labels?.[0]?.querySelector('span')?.textContent === 'Utilizador completo',
    )
    expect(select).toBeDefined()

    await act(async () => {
      if (select) {
        select.value = 'main'
        select.dispatchEvent(new Event('change', { bubbles: true }))
      }
    })
    const save = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Save assignments',
    )
    expect(save).toBeDefined()
    await act(async () => save?.click())
    expect(onSave).toHaveBeenCalledWith({ assignments: { users: {}, roles: { PRO_USER: 'main' } } })
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
