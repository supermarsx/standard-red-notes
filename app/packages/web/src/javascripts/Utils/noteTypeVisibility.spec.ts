/** @jest-environment jsdom */
import { NativeFeatureIdentifier, FeatureStatus, NoteType } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import {
  CalendarEditorIdentifier,
  CanvasEditorIdentifier,
  JsSandboxEditorIdentifier,
  structuredNoteEditors,
} from '@/Constants/StructuredNoteEditors'
import { legacyNoteTypesVisible, refreshEditorBehavior } from '@/View/editorBehavior'
import { createEditorMenuGroups } from './createEditorMenuGroups'
import { getDropdownItemsForAllEditors, groupEditorDropdownItems } from './DropdownItemsForEditors'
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
        {
          identifier: 'local.test.editor',
          uuid: '59ca8ef7-1554-49e3-96f9-c012d5c503a0',
          displayName: 'Custom writing',
          noteType: NoteType.RichText,
        },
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

it('groups installed editors by origin and structured editors by purpose, with every option available once', () => {
  const { application } = fixture()
  const nativeGroups = createEditorMenuGroups(application, true)
  expect(nativeGroups.find(({ id }) => id === 'writing')?.items[0].uiFeature.featureIdentifier).toBe(types.SuperEditor)
  expect(
    nativeGroups
      .find(({ id }) => id === 'planning')
      ?.items.some(({ uiFeature }) => uiFeature.noteType === NoteType.Task),
  ).toBe(true)
  expect(
    nativeGroups.find(({ id }) => id === 'installed')?.items.map(({ uiFeature }) => uiFeature.featureIdentifier),
  ).toEqual(['local.test.editor'])
  expect(nativeGroups.find(({ id }) => id === 'study')).toBeUndefined()

  const defaults = getDropdownItemsForAllEditors(application)
  const groups = groupEditorDropdownItems(defaults, (label) => label)
  const idsFor = (id: string) => groups.find((group) => group.id === id)?.items.map(({ value }) => value)
  expect(idsFor('planning')).toContain(CalendarEditorIdentifier)
  expect(idsFor('visual')).toContain(CanvasEditorIdentifier)
  expect(idsFor('development')).toContain(JsSandboxEditorIdentifier)
  expect(idsFor('installed')).toEqual(['local.test.editor'])
  const groupedIds = groups.flatMap(({ items }) => items.map(({ value }) => value))
  expect(groupedIds.sort()).toEqual(defaults.map(({ value }) => value).sort())
  expect(new Set(groupedIds).size).toBe(groupedIds.length)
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
