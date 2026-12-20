import { NativeFeatureIdentifier, NoteType } from '@standardrednotes/features'
import { useTranslation } from 'react-i18next'
import { useCallback } from 'react'
import {
  CanvasEditorIdentifier,
  BaseEditorIdentifier,
  JsSandboxEditorIdentifier,
  WebSandboxEditorIdentifier,
  CalendarEditorIdentifier,
  KanbanEditorIdentifier,
  TimelineEditorIdentifier,
  FlashcardsEditorIdentifier,
  MapEditorIdentifier,
  structuredNoteEditors,
  type StructuredNoteEditorIdentifier,
} from '@/Constants/StructuredNoteEditors'
import englishPickerCopy from '@/Internationalization/Resources/en/noteTypePickerDetails'
import i18n from '@/Internationalization/i18n'

type PickerKey = keyof typeof englishPickerCopy
type PickerValues = Record<string, string>
export type NoteTypePickerCopy = (key: PickerKey, values?: PickerValues) => string

const metadata: Readonly<Record<string, readonly [PickerKey, PickerKey?]>> = {
  [NativeFeatureIdentifier.TYPES.SuperEditor]: ['noteTypePickerRed', 'noteTypePickerRedDescription'],
  [NativeFeatureIdentifier.TYPES.PlainEditor]: ['noteTypePickerPlain'],
  [NativeFeatureIdentifier.TYPES.TokenVaultEditor]: [
    'noteTypePickerAuthenticator',
    'noteTypePickerAuthenticatorDescription',
  ],
  [NativeFeatureIdentifier.TYPES.SheetsEditor]: ['noteTypePickerSpreadsheet', 'noteTypePickerSpreadsheetDescription'],
  [NativeFeatureIdentifier.TYPES.DeprecatedCodeEditor]: ['noteTypePickerCode', 'noteTypePickerCodeDescription'],
  [NativeFeatureIdentifier.TYPES.DeprecatedPlusEditor]: ['noteTypePickerRichText', 'noteTypePickerRichTextDescription'],
  [NativeFeatureIdentifier.TYPES.DeprecatedMarkdownProEditor]: [
    'noteTypePickerMarkdown',
    'noteTypePickerMarkdownDescription',
  ],
  [NativeFeatureIdentifier.TYPES.DeprecatedTaskEditor]: [
    'noteTypePickerChecklist',
    'noteTypePickerChecklistDescription',
  ],
  [NativeFeatureIdentifier.TYPES.DeprecatedMarkdownBasicEditor]: [
    'noteTypePickerBasicMarkdown',
    'noteTypePickerBasicMarkdownDescription',
  ],
  [NativeFeatureIdentifier.TYPES.DeprecatedMarkdownMinimistEditor]: [
    'noteTypePickerMinimalMarkdown',
    'noteTypePickerMinimalMarkdownDescription',
  ],
  [NativeFeatureIdentifier.TYPES.DeprecatedMarkdownMathEditor]: [
    'noteTypePickerMarkdownMath',
    'noteTypePickerMarkdownMathDescription',
  ],
  [NativeFeatureIdentifier.TYPES.DeprecatedMarkdownVisualEditor]: [
    'noteTypePickerMarkdownVisual',
    'noteTypePickerMarkdownVisualDescription',
  ],
  [NativeFeatureIdentifier.TYPES.AdvancedChecklistEditor]: [
    'noteTypePickerAdvancedChecklist',
    'noteTypePickerAdvancedChecklistDescription',
  ],
  [NativeFeatureIdentifier.TYPES.DeprecatedBoldEditor]: [
    'noteTypePickerAlternativeRichText',
    'noteTypePickerAlternativeRichTextDescription',
  ],
  [CanvasEditorIdentifier]: ['noteTypePickerCanvas', 'noteTypePickerCanvasDescription'],
  [BaseEditorIdentifier]: ['noteTypePickerBase', 'noteTypePickerBaseDescription'],
  [JsSandboxEditorIdentifier]: ['noteTypePickerJsSandbox', 'noteTypePickerJsSandboxDescription'],
  [WebSandboxEditorIdentifier]: ['noteTypePickerWebSandbox', 'noteTypePickerWebSandboxDescription'],
  [CalendarEditorIdentifier]: ['noteTypePickerCalendar', 'noteTypePickerCalendarDescription'],
  [KanbanEditorIdentifier]: ['noteTypePickerKanban', 'noteTypePickerKanbanDescription'],
  [TimelineEditorIdentifier]: ['noteTypePickerTimeline', 'noteTypePickerTimelineDescription'],
  [FlashcardsEditorIdentifier]: ['noteTypePickerFlashcards', 'noteTypePickerFlashcardsDescription'],
  [MapEditorIdentifier]: ['noteTypePickerMap', 'noteTypePickerMapDescription'],
}

export const getNoteTypePickerMetadata = (
  identifier: string,
  fallback: { label: string; description?: string },
  copy: NoteTypePickerCopy,
) => {
  if (!Object.hasOwn(metadata, identifier)) {
    return fallback
  }
  const keys = metadata[identifier]
  const [label, description] = keys
  return { label: copy(label), description: description ? copy(description) : fallback.description }
}

export const getStructuredNotePickerLabel = (identifier: StructuredNoteEditorIdentifier, copy: NoteTypePickerCopy) => {
  const editor = structuredNoteEditors.find((item) => item.identifier === identifier)
  return getNoteTypePickerMetadata(identifier, { label: editor?.label ?? identifier }, copy).label
}

const noteTypeFilterLabels: Record<NoteType, PickerKey> = {
  [NoteType.Authentication]: 'noteTypePickerAuthenticator',
  [NoteType.Code]: 'noteTypePickerCode',
  [NoteType.Markdown]: 'noteTypePickerMarkdown',
  [NoteType.RichText]: 'noteTypePickerRichText',
  [NoteType.Spreadsheet]: 'noteTypePickerSpreadsheet',
  [NoteType.Task]: 'noteTypePickerChecklist',
  [NoteType.Plain]: 'noteTypePickerPlain',
  [NoteType.Super]: 'noteTypePickerRed',
  [NoteType.Unknown]: 'noteTypePickerUnknown',
}

export const getNoteTypeFilterLabel = (noteType: NoteType, copy: NoteTypePickerCopy) =>
  copy(noteTypeFilterLabels[noteType])

const pickerOptions = (key: PickerKey, values?: PickerValues) => ({
  ...values,
  defaultValue: englishPickerCopy[key].replace(
    /\{\{(\w+)\}\}/g,
    (original, name: string) => values?.[name] ?? original,
  ),
})

export const readNoteTypePickerCopy: NoteTypePickerCopy = (key, values) =>
  i18n.t(`notes:${key}`, pickerOptions(key, values))

export const useNoteTypePickerCopy = () => {
  const { t } = useTranslation(['notes', 'common'])
  const copy = useCallback<NoteTypePickerCopy>((key, values) => t(key, pickerOptions(key, values)), [t])
  return { t, copy }
}
