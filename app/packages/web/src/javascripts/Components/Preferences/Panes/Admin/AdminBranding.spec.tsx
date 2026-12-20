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
  DEFAULT_BRANDING: { name: 'Standard Red Notes', shortName: 'Red Notes' },
  applyDeploymentBranding: jest.fn(),
}))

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

    await act(async () => button('save').click())
    expect(toastStore.get().at(-1)?.message).toBe('brandingSaveError')
    expect(applyDeploymentBranding).not.toHaveBeenCalled()

    await act(async () => button('save').click())
    expect(save).toHaveBeenLastCalledWith('/v1/admin/branding', 'PUT', branding)
    expect(applyDeploymentBranding).toHaveBeenLastCalledWith(branding, server)

    await act(async () => button('brandingReset').click())
    expect(save).toHaveBeenLastCalledWith('/v1/admin/branding', 'PUT', {})
    expect(applyDeploymentBranding).toHaveBeenLastCalledWith(defaults, server)
    expect(host.querySelector('input')?.value).toBe(defaults.name)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
