import type { WebApplication } from '@/Application/WebApplication'
import { addToast, ToastType } from '@standardnotes/toast'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import { useResponsiveAppPane } from '@/Components/Panes/ResponsivePaneProvider'
import { useCallback } from 'react'
import { buildTranslateInstruction, getSelectionAIAvailability, type SelectionAction } from './selectionActions'
import { publishAssistantDirective } from './assistantDirectives'

export type SelectionActionInput = { customInstruction?: string; language?: string }

export function useSelectionActionRunner(application: WebApplication, noteUuid?: string) {
  const { presentPane } = useResponsiveAppPane()
  return useCallback(
    (action: SelectionAction, text: string, contextKind: 'selection' | 'note', extra?: SelectionActionInput) => {
      const sourceNote = noteUuid ? application.items.findItem(noteUuid) : undefined
      if (!sourceNote || sourceNote.trashed || sourceNote.locked || !application.isAuthorizedToRenderItem(sourceNote)) {
        addToast({ type: ToastType.Error, message: 'This note is not available to the Assistant.' })
        return false
      }
      if (!text.trim()) {
        return false
      }
      const avail = getSelectionAIAvailability(application)
      if (!avail.available) {
        addToast({ type: ToastType.Error, message: avail.reason ?? 'The AI assistant is not available.' })
        return false
      }
      let instruction: string
      if (action.needsLanguage) {
        const language = (extra?.language ?? '').trim()
        if (!language) {
          return false
        }
        instruction = buildTranslateInstruction(action.prompt, language)
      } else if (action.freeform) {
        instruction = (extra?.customInstruction ?? '').trim()
        if (!instruction) {
          return false
        }
      } else {
        instruction = action.prompt
      }

      const metadataInstruction =
        action.group === 'checklists'
          ? '\n\nBefore relying on checked state or task metadata, use notes.readBlocks for Super notes (or notes.read for other note types) with the normal permission checks. Plain text alone does not establish completion. Do not silently broaden selected-text access.'
          : ''
      const accountScope = application.sessions.getUser()?.uuid ?? `anonymous:${application.identifier}`
      presentPane(AppPaneId.Assistant)
      const published = publishAssistantDirective({
        accountScope,
        noteUuid,
        instruction: `${instruction}${metadataInstruction}\n\nDiscuss proposed changes in this chat. Use the normal permission and change-review controls before editing the note.`,
        selectedText: text,
        contextKind,
      })
      if (!published) {
        addToast({ type: ToastType.Error, message: 'The note context could not be sent to the Assistant.' })
      }
      return published
    },
    [application, noteUuid, presentPane],
  )
}
