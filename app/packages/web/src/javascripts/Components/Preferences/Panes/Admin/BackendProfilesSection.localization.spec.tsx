import type { WebApplication } from '@/Application/WebApplication'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import BackendProfilesSection from './BackendProfilesSection'

jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes protocol options and validation feedback without resetting the backend draft', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const onSave = jest.fn().mockResolvedValue(true)
  const button = (label: string) => [...container.querySelectorAll('button')].find((item) => item.textContent === label)
  try {
    await act(() =>
      root.render(
        <BackendProfilesSection application={{} as WebApplication} backendProfiles={[]} busy={false} onSave={onSave} />,
      ),
    )
    act(() => button('Add API-key backend')!.click())
    const protocol = container.querySelector<HTMLSelectElement>('select[aria-label="OpenAI wire protocol"]')!
    expect(protocol.selectedOptions[0].textContent).toBe('Chat completions')
    act(() => {
      protocol.value = 'responses'
      protocol.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(() => button('Save backends')!.click())
    const notification = jest.mocked(addLocalizedToast).mock.lastCall?.[1]
    expect(notification?.().message).toBe('Each backend profile needs a name.')

    await act(() => changeLanguage('pt-PT'))
    expect(protocol.value).toBe('responses')
    expect(protocol.selectedOptions[0].textContent).toBe('Respostas')
    expect(protocol.options[0].textContent).toBe('Geração de mensagens de conversa')
    expect(container.textContent).toContain('As ligações por subscrição utilizam normalmente Respostas.')
    expect(notification?.().message).toBe('Cada perfil de ligação precisa de um nome.')
    expect(onSave).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
