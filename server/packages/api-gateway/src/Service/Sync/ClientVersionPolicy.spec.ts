import { requiredClientVersion } from './ClientVersionPolicy'

const env = { SRN_MIN_MOBILE_VERSION: '3.10.1', SRN_CLIENT_UPDATE_AFTER: '2027-01-01T00:00:00Z' }
const deadline = Date.parse(env.SRN_CLIENT_UPDATE_AFTER)
it('enforces only scheduled minimums on the intended platforms', () => {
  expect(requiredClientVersion('Mobile-3.9.9 (123)', env, deadline)).toBe('3.10.1')
  expect(requiredClientVersion('Mobile-3.9.9', env, deadline - 1)).toBeUndefined()
  expect(requiredClientVersion('Mobile-3.9.9', env, deadline)).toBe('3.10.1')
  for (const header of ['Mobile-3.10.1', 'Mobile-4.1.1', 'Desktop-3.1.1', 'Web-1.0.0', 'invalid', undefined]) {
    expect(requiredClientVersion(header, env, deadline)).toBeUndefined()
  }
  expect(requiredClientVersion('Mobile-3.0.0', { ...env, SRN_CLIENT_UPDATE_AFTER: 'bad' }, deadline)).toBeUndefined()
})
