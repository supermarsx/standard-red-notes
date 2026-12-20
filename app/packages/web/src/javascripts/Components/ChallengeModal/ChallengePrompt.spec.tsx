/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ChallengePrompt, ChallengeValidation, UnprotectedAccessSecondsDuration } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ChallengeModalPrompt from './ChallengePrompt'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels protected-access controls while preserving the passcode field and selected duration', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const application = { isNativeMobileWeb: () => false } as unknown as WebApplication
  const passcode = new ChallengePrompt(ChallengeValidation.LocalPasscode)
  const duration = new ChallengePrompt(ChallengeValidation.ProtectionSessionDuration)
  const values = {
    [passcode.id]: { prompt: passcode, value: '', invalid: false },
    [duration.id]: { prompt: duration, value: UnprotectedAccessSecondsDuration.FiveMinutes, invalid: false },
  }
  const onValueChange = jest.fn()
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () =>
      root.render(
        <form>
          <ChallengeModalPrompt
            application={application}
            prompt={passcode}
            values={values}
            index={0}
            isInvalid={false}
            onValueChange={onValueChange}
          />
          <ChallengeModalPrompt
            application={application}
            prompt={duration}
            values={values}
            index={1}
            isInvalid={false}
            onValueChange={onValueChange}
          />
        </form>,
      ),
    )
    const field = container.querySelector<HTMLInputElement>('input[type="password"]')!
    const selected = container.querySelector<HTMLInputElement>('input[type="radio"]:checked')!
    expect(field.placeholder).toBe('App passcode')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, 'test-passcode')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(onValueChange).toHaveBeenLastCalledWith('test-passcode', passcode)

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector<HTMLInputElement>('input[type="password"]')).toBe(field)
    expect(field.value).toBe('test-passcode')
    expect(field.getAttribute('aria-label')).toBe('Código da aplicação')
    expect(container.querySelector('input[type="radio"]:checked')).toBe(selected)
    expect(container.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe(
      'Permitir acesso aos elementos protegidos durante',
    )
    await act(async () => container.querySelector<HTMLInputElement>('input[type="radio"]')!.click())
    expect(onValueChange).toHaveBeenLastCalledWith(UnprotectedAccessSecondsDuration.OneMinute, duration)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
