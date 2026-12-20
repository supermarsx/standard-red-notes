/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { WebApplication } from '@/Application/WebApplication'
import AiProfilesSection from './AiProfilesSection'
import BackendProfilesSection from './BackendProfilesSection'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLElement
let root: Root
beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const click = (label: string) =>
  act(() => {
    const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)
    expect(button).toBeDefined()
    button!.click()
  })
const input = (selector: string) => container.querySelector<HTMLInputElement>(selector)!
const typeInto = (selector: string, value: string) =>
  act(() => {
    const field = input(selector)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
const search = 'input[type="search"]'
const password = 'input[type="password"]'

it('filters assistants by backend and inherited model, preserves drafts and saves all rows', async () => {
  const onSave = jest.fn().mockResolvedValue(true)
  const base = { provider: 'anthropic' as const, enabled: true, keyConfigured: true }
  await act(() =>
    root.render(
      <AiProfilesSection
        application={{} as WebApplication}
        busy={false}
        onSave={onSave}
        profiles={[
          { ...base, id: 'a', name: 'First', model: 'sonnet' },
          { ...base, id: 'b', name: 'Second', backendProfileId: 'team' },
        ]}
        defaultProfileId="a"
        backendProfiles={[
          { id: 'team', name: 'Shared', type: 'api-key', provider: 'anthropic', model: 'haiku', keyConfigured: true },
        ]}
      />,
    ),
  )
  expect(container.querySelectorAll('tbody tr')).toHaveLength(2)
  expect(input(password)).toBeNull()
  typeInto(search, 'SHARED haiku')
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
  click('Second')
  expect(container.querySelector('table')).toBeNull()
  expect(container.querySelectorAll(password)).toHaveLength(1)
  act(() => input('input[type="radio"]').click())
  click('Back')
  expect(input(search).value).toBe('SHARED haiku')
  typeInto(search, '')
  click('First')
  typeInto(password, 'draft-secret')
  click('Back')
  typeInto(search, 'draft-secret')
  expect(container.textContent).toContain('No results')
  typeInto(search, 'First')
  click('First')
  expect(input(password).value).toBe('draft-secret')
  click('Back')
  click('Add profile')
  click('Delete')
  await click('Save profiles')
  expect(onSave).toHaveBeenCalledWith({
    defaultProfileId: 'b',
    profiles: [expect.objectContaining({ id: 'a', apiKey: 'draft-secret' }), expect.objectContaining({ id: 'b' })],
  })
})

it('opens new backends directly, keeps edits across Back and removes only the selected backend', async () => {
  const onSave = jest.fn().mockResolvedValue(true)
  await act(() =>
    root.render(
      <BackendProfilesSection
        application={{} as WebApplication}
        busy={false}
        onSave={onSave}
        backendProfiles={[{ id: 'old', name: 'Old', type: 'api-key', provider: 'anthropic', keyConfigured: true }]}
      />,
    ),
  )
  click('Add API-key backend')
  typeInto('input[placeholder="e.g. Team Anthropic"]', 'Work')
  typeInto(password, 'new-key')
  click('Back')
  typeInto(search, 'work')
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
  click('Work')
  expect(input(password).value).toBe('new-key')
  click('Back')
  typeInto(search, '')
  click('Old')
  click('Delete')
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
  await click('Save backends')
  expect(onSave).toHaveBeenCalledWith({
    backendProfiles: [expect.objectContaining({ name: 'Work', apiKey: 'new-key' })],
  })
})

it('loads the paired backend catalogue only while editing and saves the selected model id', async () => {
  const onSave = jest.fn().mockResolvedValue(true)
  const httpOnlyJsonRequest = jest.fn().mockResolvedValue({
    ok: true,
    data: {
      models: [
        { model: 'remote-model', label: 'Remote model', efforts: ['high'], defaultEffort: 'high', isDefault: true },
      ],
    },
  })
  await act(async () =>
    root.render(
      <BackendProfilesSection
        application={{ httpOnlyJsonRequest } as unknown as WebApplication}
        backendProfiles={[
          {
            id: 'team',
            name: 'Team',
            type: 'subscription',
            subscriptionId: 'work',
            model: 'retired',
            keyConfigured: true,
          },
        ]}
        busy={false}
        onSave={onSave}
      />,
    ),
  )
  expect(httpOnlyJsonRequest).not.toHaveBeenCalled()
  await click('Team')
  expect(httpOnlyJsonRequest).toHaveBeenCalledWith(
    'POST',
    '/v1/assistant/subscription/models',
    { subscriptionId: 'work' },
    expect.anything(),
  )
  const select = container.querySelector<HTMLOptionElement>('option[value="remote-model"]')!.closest('select')!
  expect(select.value).toBe('retired')
  expect(select.selectedOptions[0].disabled).toBe(true)
  act(() => {
    select.value = 'remote-model'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await click('Save backends')
  expect(onSave).toHaveBeenCalledWith({
    backendProfiles: [expect.objectContaining({ id: 'team', model: 'remote-model', subscriptionId: 'work' })],
  })
})

it('allows a subscription profile to inherit its backend model or choose an override from that subscription', async () => {
  const onSave = jest.fn().mockResolvedValue(true)
  const httpOnlyJsonRequest = jest.fn().mockResolvedValue({
    ok: true,
    data: {
      models: [{ model: 'another-model', label: 'Alternative', efforts: [], defaultEffort: '', isDefault: true }],
    },
  })
  await act(async () =>
    root.render(
      <AiProfilesSection
        application={{ httpOnlyJsonRequest } as unknown as WebApplication}
        profiles={[
          {
            id: 'p',
            name: 'Shared',
            enabled: true,
            provider: 'codex-subscription',
            backendProfileId: 'team',
            keyConfigured: true,
          },
        ]}
        backendProfiles={[
          {
            id: 'team',
            name: 'Team',
            type: 'subscription',
            subscriptionId: 'work',
            model: 'inherited',
            keyConfigured: true,
          },
        ]}
        defaultProfileId="p"
        busy={false}
        onSave={onSave}
      />,
    ),
  )
  await click('Shared')
  expect(httpOnlyJsonRequest.mock.calls[0][2]).toEqual({ subscriptionId: 'work' })
  const select = container.querySelector<HTMLOptionElement>('option[value="another-model"]')!.closest('select')!
  expect(select.value).toBe('')
  expect(select.selectedOptions[0].textContent).toContain('inherited')
  act(() => {
    select.value = 'another-model'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await click('Save profiles')
  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ profiles: [expect.objectContaining({ model: 'another-model' })] }),
  )
})
