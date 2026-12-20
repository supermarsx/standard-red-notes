import {
  ComponentArea,
  FindNativeFeature,
  GetIframeAndNativeEditors,
  NativeFeatureIdentifier,
  NoteType,
} from '@standardrednotes/features'
import { getIconAndTintForNoteType } from './Items/Icons/getIconAndTintForNoteType'
import { DropdownItem } from '@/Components/Dropdown/DropdownItem'
import { WebApplicationInterface } from '@standardrednotes/ui-services'
import { classNames } from '@standardrednotes/snjs'
import { isStructuredNoteEditor, structuredNoteEditors } from '@/Constants/StructuredNoteEditors'
import { isLegacyNoteEditor } from './noteTypeVisibility'
import { getEditorPickerGroupId, groupEditorChoices, type EditorPickerGroupId } from './editorPickerGroups'
import { getNoteTypePickerMetadata, type NoteTypePickerCopy } from './noteTypePickerCopy'

export type EditorOption = DropdownItem & {
  value: string
  groupId: EditorPickerGroupId
}

export function getDropdownItemsForAllEditors(
  application: WebApplicationInterface,
  showLegacy = false,
  copy?: NoteTypePickerCopy,
): EditorOption[] {
  const options: EditorOption[] = []

  options.push(
    ...GetIframeAndNativeEditors()
      .filter((editor) => showLegacy || !isLegacyNoteEditor(editor.identifier))
      .map((editor) => {
        const [iconType, tint] = getIconAndTintForNoteType(editor.note_type)

        return {
          label: editor.name,
          value: editor.identifier,
          groupId: getEditorPickerGroupId(editor.identifier, editor.note_type),
          id: NativeFeatureIdentifier.create(editor.identifier).getValue(),
          ...(iconType ? { icon: iconType } : null),
          ...(tint
            ? {
                iconClassName: classNames(
                  `text-accessory-tint-${tint}`,
                  editor.note_type === NoteType.Plain && 'group-hover:text-info-contrast',
                ),
              }
            : null),
        }
      }),
  )

  options.push(
    ...application.componentManager
      .thirdPartyComponentsForArea(ComponentArea.Editor)
      .filter((component) => {
        const nativeFeature = FindNativeFeature(component.identifier)
        return (
          !isStructuredNoteEditor(component.identifier) &&
          (showLegacy || !isLegacyNoteEditor(component.identifier)) &&
          (!nativeFeature || nativeFeature.deprecated) &&
          !options.some((option) => option.value === component.identifier)
        )
      })
      .map((editor): EditorOption => {
        const [iconType, tint] = getIconAndTintForNoteType(editor.noteType)

        return {
          label: editor.displayName,
          value: editor.identifier,
          groupId: getEditorPickerGroupId(
            editor.identifier,
            editor.noteType,
            FindNativeFeature(editor.identifier) === undefined,
          ),
          ...(iconType ? { icon: iconType } : null),
          ...(tint ? { iconClassName: `text-accessory-tint-${tint}` } : null),
        }
      }),
  )

  options.push(
    ...structuredNoteEditors.map(({ identifier, label, icon }) => ({
      label,
      value: identifier,
      icon,
      groupId: getEditorPickerGroupId(identifier),
    })),
  )

  const labeled = copy
    ? options.map((option) => ({
        ...option,
        label: getNoteTypePickerMetadata(option.value, option, copy).label,
      }))
    : options
  return labeled.sort((a, b) => a.label.localeCompare(b.label))
}

export function groupEditorDropdownItems(items: readonly EditorOption[], translate: (key: string) => string) {
  const grouped = groupEditorChoices(items, (item) => item.groupId)
  return grouped.map(({ id, labelKey, items }) => ({ id, label: translate(labelKey), items }))
}
