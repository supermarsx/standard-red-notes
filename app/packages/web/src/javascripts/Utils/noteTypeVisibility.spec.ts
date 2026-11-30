/** @jest-environment jsdom */
import { NativeFeatureIdentifier, FeatureStatus } from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { structuredNoteEditors } from '@/Constants/StructuredNoteEditors'
import { legacyNoteTypesVisible, refreshEditorBehavior } from '@/View/editorBehavior'
import { createEditorMenuGroups } from './createEditorMenuGroups'
import { getDropdownItemsForAllEditors } from './DropdownItemsForEditors'
import { isLegacyNoteEditor, visibleDefaultEditor } from './noteTypeVisibility'

const types = NativeFeatureIdentifier.TYPES

function fixture() {
  const getPreference = jest.fn()
  const serverGetJsonRequest = jest.fn()
  const getDefaultEditorIdentifier = jest.fn().mockReturnValue(types.DeprecatedMarkdownMathEditor)
  const application = {
    getPreference,
    serverGetJsonRequest,
    sessions: { getUser: () => ({ uuid: 'user' }) },
    features: { isExperimentalFeature: () => false, getFeatureStatus: () => FeatureStatus.Entitled },
    componentManager: {
      getDefaultEditorIdentifier,
      thirdPartyComponentsForArea: () => [
        { identifier: types.DeprecatedMarkdownMathEditor, displayName: 'Markdown with Math' },
      ],
    },
  } as unknown as WebApplication
  return { application, getPreference, serverGetJsonRequest, getDefaultEditorIdentifier }
}

it('hides all eight legacy editors from creation pickers, including installed copies', () => {
  const { application } = fixture()
  const ids = (show: boolean) =>
    createEditorMenuGroups(application, show).flatMap((group) =>
      group.items.map((item) => item.uiFeature.featureIdentifier),
    )
  expect(ids(false).filter(isLegacyNoteEditor)).toEqual([])
  expect(ids(true).filter(isLegacyNoteEditor)).toHaveLength(8)
  const defaults = getDropdownItemsForAllEditors(application)
  expect(defaults.filter(({ value }) => isLegacyNoteEditor(value))).toEqual([])
  expect(defaults.find(({ value }) => value === types.SuperEditor)?.label).toBe('Red Note')
  expect(defaults.map(({ value }) => value)).toEqual(
    expect.arrayContaining(structuredNoteEditors.map(({ identifier }) => identifier)),
  )
})

it('uses Red Note for a hidden legacy default, preserving the saved choice and respecting admin overrides', async () => {
  const { application, getPreference, serverGetJsonRequest, getDefaultEditorIdentifier } = fixture()
  expect(legacyNoteTypesVisible(application)).toBe(false)
  expect(visibleDefaultEditor(application)).toBe(types.SuperEditor)
  getDefaultEditorIdentifier.mockReturnValue(types.PlainEditor)
  expect(visibleDefaultEditor(application, undefined, types.DeprecatedCodeEditor)).toBe(types.PlainEditor)
  getPreference.mockReturnValue(true)
  expect(visibleDefaultEditor(application, undefined, types.DeprecatedCodeEditor)).toBe(types.DeprecatedCodeEditor)
  serverGetJsonRequest.mockResolvedValue({ ok: true, data: { showLegacyNoteTypes: false } })
  await refreshEditorBehavior(application, true)
  expect(visibleDefaultEditor(application, undefined, types.DeprecatedCodeEditor)).toBe(types.PlainEditor)
  getPreference.mockReturnValue(false)
  serverGetJsonRequest.mockResolvedValue({ ok: true, data: { showLegacyNoteTypes: true } })
  await refreshEditorBehavior(application, true)
  expect(visibleDefaultEditor(application, undefined, types.DeprecatedCodeEditor)).toBe(types.DeprecatedCodeEditor)
})
