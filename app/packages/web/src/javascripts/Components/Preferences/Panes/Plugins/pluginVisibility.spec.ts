import { isDefaultPlugin } from './pluginVisibility'

it('hides active and retired built-ins by identity, including bundled tools', () => {
  for (const identifier of [
    'org.standardnotes.standard-sheets',
    'org.standardnotes.token-vault',
    'org.standardnotes.simple-markdown-editor',
    'org.standardnotes.folders',
  ]) {
    expect(isDefaultPlugin({ identifier, content_type: 'SN|Component' })).toBe(true)
  }
  expect(isDefaultPlugin({ identifier: 'org.standardnotes.theme-coffee', content_type: 'SN|Theme' })).toBe(true)
})

it('keeps independently installed plugins and action extensions visible', () => {
  expect(isDefaultPlugin({ identifier: 'com.community.theme-coffee', content_type: 'SN|Theme' })).toBe(false)
  expect(isDefaultPlugin({ content_type: 'SN|ActionsExtension' })).toBe(false)
})
