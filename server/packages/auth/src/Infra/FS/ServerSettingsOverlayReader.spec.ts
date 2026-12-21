import { promises as fs } from 'fs'
import * as os from 'os'
import * as path from 'path'

import { ServerSettingsOverlayReader } from './ServerSettingsOverlayReader'

describe('ServerSettingsOverlayReader', () => {
  let filePath: string

  const writeOverlay = async (contents: unknown): Promise<void> => {
    await fs.writeFile(filePath, JSON.stringify(contents), 'utf8')
  }

  beforeEach(async () => {
    filePath = path.join(os.tmpdir(), `srn-overlay-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
  })

  afterEach(async () => {
    try {
      await fs.unlink(filePath)
    } catch {
      // best-effort cleanup
    }
  })

  describe('accessPolicies()', () => {
    const policy = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Test',
      everyone: true,
      enabled: true,
      users: [],
      groups: [],
      roles: [],
      domains: [],
      deny: ['ai'],
      limits: {},
    }

    it('treats an unset path, missing file or absent policy key as no restrictions', async () => {
      expect(await new ServerSettingsOverlayReader(undefined).accessPolicies()).toEqual([])
      const reader = new ServerSettingsOverlayReader(filePath)
      expect(await reader.accessPolicies()).toEqual([])
      await writeOverlay({ unrelated: true })
      expect(await reader.accessPolicies()).toEqual([])
    })

    it('stats every time and reopens only on change, including equal-size atomic swaps with preserved mtime', async () => {
      const reader = new ServerSettingsOverlayReader(filePath)
      const replacement = filePath + '.tmp'
      const fixed = new Date('2026-01-01')
      await writeOverlay({ accessPolicies: [policy] })
      await fs.utimes(filePath, fixed, fixed)
      const open = jest.spyOn(fs, 'open')
      const stat = jest.spyOn(fs, 'stat')
      try {
        expect(await reader.accessPolicies()).toEqual([policy])
        expect(await reader.accessPolicies()).toEqual([policy])
        expect(open).toHaveBeenCalledTimes(1)
        expect(stat).toHaveBeenCalledTimes(2)
        expect(stat).toHaveBeenCalledWith(filePath, { bigint: true })
        const next = { ...policy, name: 'Next' }
        await fs.writeFile(replacement, JSON.stringify({ accessPolicies: [next] }))
        await fs.utimes(replacement, fixed, fixed)
        await fs.rename(replacement, filePath)
        expect(await reader.accessPolicies()).toEqual([next])
        expect(open).toHaveBeenCalledTimes(2)
        await fs.unlink(filePath)
        expect(await reader.accessPolicies()).toEqual([])
      } finally {
        stat.mockRestore()
        open.mockRestore()
        await fs.rm(replacement, { force: true })
      }
    })

    it('never returns a stale allow or caches a read failure or malformed settings', async () => {
      const reader = new ServerSettingsOverlayReader(filePath)
      await writeOverlay({ accessPolicies: [] })
      expect(await reader.accessPolicies()).toEqual([])
      const stat = jest.spyOn(fs, 'stat').mockRejectedValueOnce(Object.assign(new Error(), { code: 'EACCES' }))
      try {
        expect(await reader.accessPolicies()).toBeNull()
      } finally {
        stat.mockRestore()
      }
      for (const raw of ['{', 'null', '[]', '{"accessPolicies":null}', '{"accessPolicies":[{}]}']) {
        await fs.writeFile(filePath, raw)
        expect(await reader.accessPolicies()).toBeNull()
      }
      await writeOverlay({ accessPolicies: [policy] })
      expect(await reader.accessPolicies()).toEqual([policy])
    })
  })

  describe('signupLimits()', () => {
    it('reads only the numeric signup-cap fields an admin has persisted', async () => {
      await writeOverlay({
        registration: {
          defaultRole: 'CORE_USER',
          signupsPerIpMax: 5,
          signupsPerIpWindowHours: 12,
          signupsPerWeekMax: 100,
          signupsPerDeviceMax: 2,
          signupsPerDeviceWindowHours: 6,
        },
      })

      const reader = new ServerSettingsOverlayReader(filePath)

      expect(await reader.signupLimits()).toEqual({
        perIpMax: 5,
        perIpWindowHours: 12,
        perWeekMax: 100,
        perDeviceMax: 2,
        perDeviceWindowHours: 6,
      })
    })

    it('ignores non-numeric values and returns only the present fields', async () => {
      await writeOverlay({
        registration: { signupsPerIpMax: 5, signupsPerWeekMax: 'lots', signupsPerDeviceMax: null },
      })

      const reader = new ServerSettingsOverlayReader(filePath)

      expect(await reader.signupLimits()).toEqual({ perIpMax: 5 })
    })

    it('returns undefined when no signup-cap fields are present', async () => {
      await writeOverlay({ registration: { defaultRole: 'CORE_USER' } })

      const reader = new ServerSettingsOverlayReader(filePath)

      expect(await reader.signupLimits()).toBeUndefined()
    })

    it('returns undefined (never throws) when the file is missing/unset', async () => {
      expect(await new ServerSettingsOverlayReader(undefined).signupLimits()).toBeUndefined()
      expect(await new ServerSettingsOverlayReader('/no/such/file.json').signupLimits()).toBeUndefined()
    })
  })

  describe('emailDelivery()', () => {
    it('reads the shared write-only SMTP overlay lazily on every call', async () => {
      const reader = new ServerSettingsOverlayReader(filePath)
      await writeOverlay({ emailDelivery: { host: 'smtp.example.com', password: 'first', tlsMode: 'starttls' } })
      expect(await reader.emailDelivery()).toEqual({
        host: 'smtp.example.com',
        password: 'first',
        tlsMode: 'starttls',
      })

      await writeOverlay({ emailDelivery: { host: '127.0.0.1', password: 'second', tlsMode: 'insecure' } })
      expect(await reader.emailDelivery()).toEqual({ host: '127.0.0.1', password: 'second', tlsMode: 'insecure' })
    })

    it('never throws for a missing or malformed overlay', async () => {
      expect(await new ServerSettingsOverlayReader(undefined).emailDelivery()).toBeUndefined()
      await fs.writeFile(filePath, '{bad json', 'utf8')
      expect(await new ServerSettingsOverlayReader(filePath).emailDelivery()).toBeUndefined()
    })
  })
})
