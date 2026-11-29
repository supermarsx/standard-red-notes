import { builtInReplacement } from './builtInReplacement'

it('recognizes legacy editors and official themes including Coffee', () => {
  expect(
    builtInReplacement({ identifier: 'org.standardnotes.simple-markdown-editor', content_type: 'SN|Component' })?.pane,
  ).toBe('general')
  expect(builtInReplacement({ identifier: 'org.standardnotes.theme-coffee', content_type: 'SN|Theme' })?.pane).toBe(
    'appearance',
  )
})
it('leaves third-party plugins and distinct specialized editors alone', () => {
  for (const identifier of [
    'com.community.theme-coffee',
    'org.standardnotes.standard-sheets',
    'org.standardnotes.token-vault',
    'com.standardnotes.super-editor',
  ]) {
    expect(builtInReplacement({ identifier, content_type: 'SN|Component' })).toBeUndefined()
  }
  expect(
    builtInReplacement({ identifier: 'org.standardnotes.theme-coffee', content_type: 'SN|Component' }),
  ).toBeUndefined()
})
