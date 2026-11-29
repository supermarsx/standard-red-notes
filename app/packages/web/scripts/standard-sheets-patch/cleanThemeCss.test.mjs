import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanThemeCss } from './cleanThemeCss.mjs'

test('removes only known broken declarations, retaining source map positions', () => {
  const css = '.k{color:red;color:false;\r\npadding:null null;background-image:linear-gradient(false);--literal:false}'
  const result = cleanThemeCss(css)
  assert.equal(result.replace(/\s/g, ''), '.k{color:red;--literal:false}')
  assert.equal(result.indexOf('--literal'), css.indexOf('--literal'))
  assert.equal(result.indexOf('\r\n'), css.indexOf('\r\n'))
  assert.equal(cleanThemeCss(result), result)
})

test('removes a legacy Mozilla declaration only alongside an identical standard fallback', () => {
  const css =
    '.a{-moz-border-radius:2px;border-radius:2px}.b{-moz-box-shadow:none!important;box-shadow:none}.c{-moz-border-radius:3px}'
  assert.equal(cleanThemeCss(css).replace(/\s/g, ''), css.replace('-moz-border-radius:2px;', ''))
})
