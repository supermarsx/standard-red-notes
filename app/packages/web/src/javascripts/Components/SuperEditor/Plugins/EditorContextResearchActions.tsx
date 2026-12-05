import { useState } from 'react'
import { Translation, useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import { getSelectionActions, getSelectionAIAvailability } from '@/Assistant/selectionActions'
import { useSelectionActionRunner } from '@/Assistant/useSelectionActionRunner'
import Button from '@/Components/Button/Button'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuItemSeparator from '@/Components/Menu/MenuItemSeparator'
import type useModal from '../Lexical/Hooks/useModal'

export default function EditorContextResearchActions({
  application,
  noteUuid,
  text,
  close,
  showDialog,
}: {
  application: WebApplication
  noteUuid: string
  text: string
  close: () => void
  showDialog: ReturnType<typeof useModal>[1]
}) {
  const { t } = useTranslation('editor')
  const run = useSelectionActionRunner(application, noteUuid)
  const actions = getSelectionActions(application).filter((action) => action.enabled)
  const ask = actions.find((action) => action.id === 'ask' && action.freeform)
  const quickActions = actions.filter((action) => action.id === 'explain' || action.id === 'summarize')
  const available = getSelectionAIAvailability(application, (key) => t(`settings:${key}`))
  const accountUuid = application.sessions.getUser()?.uuid
  const authorized = () => {
    const note = application.items.findItem(noteUuid)
    return (
      application.sessions.getUser()?.uuid === accountUuid &&
      !!note &&
      !note.trashed &&
      !note.locked &&
      application.isAuthorizedToRenderItem(note)
    )
  }

  if (!authorized()) {
    return null
  }

  return (
    <>
      <MenuItemSeparator />
      {ask && (
        <MenuItem
          icon="assistant"
          disabled={!available.available}
          title={available.reason}
          onClick={() => {
            close()
            showDialog(<Translation ns="editor">{(translate) => translate('contextAskAI')}</Translation>, (dismiss) => (
              <AskSelectionForm
                submit={(instruction) => {
                  if (authorized() && run(ask, text, 'selection', { customInstruction: instruction })) {
                    dismiss()
                  }
                }}
              />
            ))
          }}
        >
          {t('contextAskAI')}
        </MenuItem>
      )}
      {quickActions.map((action) => (
        <MenuItem
          key={action.id}
          icon={action.id === 'explain' ? 'info' : 'list-bulleted'}
          disabled={!available.available}
          title={available.reason}
          onClick={() => {
            if (authorized()) {
              run(action, text, 'selection')
            }
            close()
          }}
        >
          {t(action.id === 'explain' ? 'contextExplainAI' : 'contextSummarizeAI')}
        </MenuItem>
      ))}
      <MenuItem
        icon="search"
        title={t('contextSearchGoogleDetail')}
        onClick={() => {
          if (authorized()) {
            const url = new URL('https://www.google.com/search')
            url.searchParams.set('q', text)
            window.open(url.href, '_blank', 'noopener,noreferrer')
          }
          close()
        }}
      >
        {t('contextSearchGoogle')}
      </MenuItem>
    </>
  )
}

function AskSelectionForm({ submit }: { submit: (instruction: string) => void }) {
  const { t } = useTranslation('editor')
  const [instruction, setInstruction] = useState('')
  return (
    <form
      className="flex w-full min-w-0 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (instruction.trim()) {
          submit(instruction.trim())
        }
      }}
    >
      <label className="flex flex-col gap-2 text-sm">
        {t('contextAskAIQuestion')}
        <textarea
          className="border-border bg-default text-text focus:border-info w-full resize-y rounded-md border p-2 outline-none"
          value={instruction}
          rows={3}
          onChange={(event) => setInstruction(event.target.value)}
        />
      </label>
      <Button primary disabled={!instruction.trim()} type="submit" className="self-end">
        {t('contextAskAISubmit')}
      </Button>
    </form>
  )
}
