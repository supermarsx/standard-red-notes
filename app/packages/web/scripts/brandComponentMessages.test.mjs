import assert from 'node:assert/strict'
import test from 'node:test'
import { brandComponentMessages } from './brandComponentMessages.mjs'

test('brands the host in editor prompts while keeping attribution, links and identifiers intact', () => {
  const upstream = 'Standard Notes Blue https://standardnotes.com/help/36 org.standardnotes.sn'
  for (const phrase of ['communicate with', 'editor to', 'outside of', 'within']) {
    const result = brandComponentMessages(`${phrase} Standard Notes. ${upstream}`)
    assert.equal(result, `${phrase} Standard Red Notes. ${upstream}`)
    assert.equal(brandComponentMessages(result), result)
  }
})
