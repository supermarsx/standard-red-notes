import type { WebApplication } from '@/Application/WebApplication'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import { useResponsiveAppPane } from '@/Components/Panes/ResponsivePaneProvider'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { buildTranslateInstruction, getSelectionAIAvailability, type SelectionAction } from './selectionActions'
import { publishAssistantDirective } from './assistantDirectives'
import { presentSelectionAction } from './selectionActionPresentation'

export type SelectionActionInput = { customInstruction?: string; language?: string }

export function useSelectionActionRunner(application: WebApplication, noteUuid?: string) {
  const { i18n } = useTranslation('settings')
  const { presentPane } = useResponsiveAppPane()
  return useCallback(
    (action: SelectionAction, text: string, contextKind: 'selection' | 'note', extra?: SelectionActionInput) => {
      const t = (key: string) => i18n.t(key, { ns: 'settings' })
      const sourceNote = noteUuid ? application.items.findItem(noteUuid) : undefined
      if (!sourceNote || sourceNote.trashed || sourceNote.locked || !application.isAuthorizedToRenderItem(sourceNote)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: t('assistantSelectionNoteUnavailable') }))
        return false
      }
      if (!text.trim()) {
        return false
      }
      const avail = getSelectionAIAvailability(application, (key) => key)
      if (!avail.available) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: t(avail.reason ?? 'assistantSelectionUnavailable'),
        }))
        return false
      }
      const { prompt } = presentSelectionAction(action, (key, values) => i18n.t(key, { ...values, ns: 'settings' }))
      let instruction: string
      if (action.needsLanguage) {
        const language = (extra?.language ?? '').trim()
        if (!language) {
          return false
        }
        instruction = buildTranslateInstruction(prompt, language)
      } else if (action.freeform) {
        instruction = (extra?.customInstruction ?? '').trim()
        if (!instruction) {
          return false
        }
      } else {
        instruction = prompt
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
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: t('assistantSelectionSendFailed') }))
      }
      return published
    },
    [application, noteUuid, presentPane, i18n],
  )
}
