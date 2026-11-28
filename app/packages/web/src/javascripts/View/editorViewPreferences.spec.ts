import { DEFAULT_EDITOR_VIEW, mergeEditorView, readEditorView } from './editorViewPreferences'

it('hides the floating contents button across notes when disabled in user settings', () => {
  const application = { getPreference: () => JSON.stringify({ tocToggle: false }) } as never
  const note = { getAppDomainValue: () => ({ tocToggle: true, tocVisible: true }) } as never
  expect(readEditorView(note, application)).toMatchObject({ tocToggle: false, tocVisible: true })
  expect(mergeEditorView(DEFAULT_EDITOR_VIEW, { tocToggle: false }).tocToggle).toBe(false)
  expect(mergeEditorView(DEFAULT_EDITOR_VIEW, { tocToggle: true }).tocToggle).toBe(true)
})
