import {
  FeatureStatus,
  FindNativeFeature,
  GetIframeAndNativeEditors,
  ComponentArea,
  UIFeature,
  IframeComponentFeatureDescription,
  Uuid,
  NativeFeatureIdentifier,
} from '@standardrednotes/snjs'
import type { EditorMenuItem } from '@/Components/NotesOptions/EditorMenuItem'
import type { WebApplicationInterface } from '@standardrednotes/ui-services'
import { isStructuredNoteEditor } from '@/Constants/StructuredNoteEditors'
import { getEditorPickerGroupId, groupEditorChoices } from './editorPickerGroups'
import { isLegacyNoteEditor } from './noteTypeVisibility'

export function createEditorMenuItems(application: WebApplicationInterface, showLegacy = false): EditorMenuItem[] {
  const items: EditorMenuItem[] = []
  for (const feature of GetIframeAndNativeEditors()) {
    if (
      application.features.isExperimentalFeature(feature.identifier) ||
      feature.deprecated ||
      (!showLegacy && isLegacyNoteEditor(feature.identifier))
    ) {
      continue
    }

    const nativeId = NativeFeatureIdentifier.create(feature.identifier).getValue()
    items.push({
      isEntitled: application.features.getFeatureStatus(nativeId) === FeatureStatus.Entitled,
      uiFeature: new UIFeature(feature),
    })
  }

  const installed = [...application.componentManager.thirdPartyComponentsForArea(ComponentArea.Editor)].sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  )
  const added = new Set(items.map((item) => item.uiFeature.featureIdentifier))
  for (const editor of installed) {
    if (
      added.has(editor.identifier) ||
      isStructuredNoteEditor(editor.identifier) ||
      (!showLegacy && isLegacyNoteEditor(editor.identifier))
    ) {
      continue
    }

    const native = FindNativeFeature<IframeComponentFeatureDescription>(editor.identifier)
    const identifier = native
      ? NativeFeatureIdentifier.create(native.identifier).getValue()
      : Uuid.create(editor.uuid).getValue()
    items.push({
      isEntitled: application.features.getFeatureStatus(identifier) === FeatureStatus.Entitled,
      uiFeature: new UIFeature<IframeComponentFeatureDescription>(native ?? editor),
    })
    added.add(editor.identifier)
  }

  const redNoteIndex = items.findIndex(
    ({ uiFeature }) => uiFeature.featureIdentifier === NativeFeatureIdentifier.TYPES.SuperEditor,
  )
  if (redNoteIndex > 0) {
    items.unshift(...items.splice(redNoteIndex, 1))
  }
  return items
}

export const getEditorMenuItemGroup = ({ uiFeature }: EditorMenuItem) =>
  getEditorPickerGroupId(uiFeature.featureIdentifier, uiFeature.noteType, uiFeature.isComponent)

export const createEditorMenuGroups = (application: WebApplicationInterface, showLegacy = false) =>
  groupEditorChoices(createEditorMenuItems(application, showLegacy), getEditorMenuItemGroup)
