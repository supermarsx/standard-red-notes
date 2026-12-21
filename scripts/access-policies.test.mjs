import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as auth from '../server/packages/domain-core/src/Runtime/AccessPolicies.ts'
import * as preview from '../app/packages/web/src/javascripts/Components/Preferences/Panes/Admin/adminAccessPolicies.ts'

const id = n => 'abcd0000-0000-4000-8000-' + String(n).padStart(12, '0')
const subject = { userUuid: id(1), groups: [id(2)], roles: ['Editor'], email: 'alex@Example.org' }
const policy = {
  id: id(3), name: 'Baseline', enabled: true, everyone: true,
  groups: [], users: [], roles: [], domains: [], deny: ['ai'], limits: { aiRequests: 20 },
}

test('the preview and authorization service accept the same policy vocabulary', () => {
  for (const effect of preview.effects) {
    for (const key of preview.limitKeys) {
      const row = { ...policy, deny: [effect], limits: { [key]: 1 } }
      for (const api of [auth, preview]) {
        assert.equal(api.validAccessPolicies([row]), true)
        assert.equal(api.validAccessPolicies([{ ...row, [key]: 1 }]), false)
        assert.equal(api.validAccessPolicies([{ ...row, limits: { [key]: 0 } }]), false)
        assert.equal(api.validAccessPolicies([row, row]), false)
      }
    }
  }
})

test('the preview and authorization service agree across overlapping and disabled assignments', () => {
  const targets = [{ users: [id(1)] }, { groups: [id(2)] }, { domains: ['example.org'] }, { roles: ['Editor'] }]
  const rows = targets.map((target, i) => ({
    ...policy, ...target, id: id(i + 4), everyone: false, deny: ['mcp'], limits: { aiRequests: 10 - i },
  }))
  for (const api of [auth, preview]) {
    const policies = [policy, ...rows, { ...policy, id: id(8), enabled: false, deny: ['liveSync'] }]
    assert.equal(api.validAccessPolicies(policies), true)
    assert.deepEqual(api.resolveAccessPolicies(policies, subject), {
      matched: [3, 4, 5, 6, 7].map(id), deny: ['ai', 'mcp'], limits: { aiRequests: 7 },
    })
    assert.deepEqual(api.resolveAccessPolicies(policies, {
      userUuid: id(9), roles: ['editor'], groups: [], email: 'alex@sub.example.org',
    }), { matched: [id(3)], deny: ['ai'], limits: { aiRequests: 20 } })
  }
})
