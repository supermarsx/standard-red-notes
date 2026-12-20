/** @jest-environment jsdom */
import { toastStore } from '@standardrednotes/toast'
jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { applyDeploymentBranding } from '@/Branding/DeploymentBranding'
import AdminBranding from './AdminBranding'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
jest.mock('@/Branding/DeploymentBranding', () => ({
  ...jest.requireActual('@/Branding/DeploymentBranding'),
  applyDeploymentBranding: jest.fn(),
}))

function edit(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

it('previews local edits, validates inputs and can discard changes to both modes', async () => {
  const data = { name: 'Workspace', shortName: 'Notes', lightLogo: '/logo.svg' }
  const save = jest.fn()
  const application = {
    serverGetJsonRequest: jest.fn().mockResolvedValue({ ok: true, data }),
    serverJsonRequestWithMethod: save,
  } as unknown as WebApplication
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const input = (name: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label)!
  try {
    await act(async () => root.render(<AdminBranding application={application} noteIfForbidden={jest.fn()} />))
    expect(button('save').disabled).toBe(true)
    const logo = host.querySelector<HTMLImageElement>('img[src="/logo.svg"]')!
    expect(logo.referrerPolicy || logo.getAttribute('referrerpolicy')).toBe('no-referrer')
    act(() => {
      logo.dispatchEvent(new Event('error'))
    })
    expect(logo.getAttribute('src')).toContain('brand/icon-light.svg')
    expect(host.querySelector('[aria-label="brandingImageError"]')).toBeTruthy()
    edit(input('name'), 'Studio')
    edit(input('shortName'), 'Desk')
    const previews = host.querySelectorAll('figure')
    expect(previews).toHaveLength(2)
    for (const preview of previews) {
      expect(preview.textContent).toContain('Studio')
      expect(preview.textContent).toContain('Desk')
    }
    edit(host.querySelector<HTMLInputElement>('input[type=color]')!, '#abc123')
    expect(input('lightAccent').value).toBe('#ABC123')
    act(() => button('brandingCopyLight').click())
    expect(input('darkAccent').value).toBe('#ABC123')
    expect(input('darkLogo').value).toBe('/logo.svg')
    edit(input('lightLogo'), 'javascript:alert(1)')
    edit(input('darkAccent'), '#bad')
    for (const name of ['lightLogo', 'darkAccent']) {
      expect(input(name).getAttribute('aria-invalid')).toBe('true')
      expect(document.getElementById(input(name).getAttribute('aria-describedby')!)?.textContent).toBeTruthy()
    }
    expect(host.querySelector('img[src^="javascript:"]')).toBeNull()
    expect(button('save').disabled).toBe(true)
    act(() => button('brandingDiscard').click())
    expect(input('name').value).toBe('Workspace')
    expect(input('darkLogo').value).toBe('')
    expect(button('save').disabled).toBe(true)
    expect(save).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

it('saves and restores branding, and applies the server response only on success', async () => {
  const branding = {
    name: 'Writing Space',
    shortName: 'Writing',
    lightLogo: '/assets/day.svg',
    darkFavicon: '/assets/night.png',
    darkAccent: '#FFAABB',
  }
  const defaults = { name: 'Standard Red Notes', shortName: 'Red Notes' }
  const server = 'https://notes.example.test'
  const save = jest
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 400 })
    .mockResolvedValueOnce({ ok: true, status: 200, data: branding })
    .mockResolvedValueOnce({ ok: true, status: 200, data: defaults })
  const application = {
    getHost: { execute: () => ({ getValue: () => server }) },
    serverGetJsonRequest: jest.fn().mockResolvedValue({ ok: true, status: 200, data: branding }),
    serverJsonRequestWithMethod: save,
  } as unknown as WebApplication
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label)!
  try {
    await act(async () => root.render(<AdminBranding application={application} noteIfForbidden={jest.fn()} />))
    expect(host.querySelector('input')?.value).toBe(branding.name)
    edit(host.querySelector('input')!, 'New name')

    await act(async () => button('save').click())
    expect(toastStore.get().at(-1)?.message).toBe('brandingSaveError')
    expect(applyDeploymentBranding).not.toHaveBeenCalled()

    await act(async () => button('save').click())
    expect(save).toHaveBeenLastCalledWith('/v1/admin/branding', 'PUT', { ...branding, name: 'New name' })
    expect(applyDeploymentBranding).toHaveBeenLastCalledWith(branding, server)

    await act(async () => button('brandingReset').click())
    expect(save).toHaveBeenCalledTimes(2)
    expect(host.querySelector('figure')?.textContent).toContain(defaults.name)
    await act(async () => button('save').click())
    expect(save).toHaveBeenLastCalledWith('/v1/admin/branding', 'PUT', {})
    expect(applyDeploymentBranding).toHaveBeenLastCalledWith(defaults, server)
    expect(host.querySelector('input')?.value).toBe(defaults.name)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
