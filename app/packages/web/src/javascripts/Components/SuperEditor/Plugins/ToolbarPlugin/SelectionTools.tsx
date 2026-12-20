import { FunctionComponent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { $getRoot, LexicalEditor } from 'lexical'
import { ApplicationEvent } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import Icon, { isIconEmoji } from '@/Components/Icon/Icon'
import Popover from '@/Components/Popover/Popover'
import { useApplication } from '@/Components/ApplicationProvider'
import {
  getSelectionActions,
  getSelectionAIAvailability,
  SelectionAction,
  SelectionActionGroup,
} from '@/Assistant/selectionActions'
import { COMMON_LANGUAGE_OPTIONS } from '@/Assistant/languages'
import { presentSelectionAction } from '@/Assistant/selectionActionPresentation'
import { useSelectionActionRunner, type SelectionActionInput } from '@/Assistant/useSelectionActionRunner'
import { captureSelectionSnapshot } from './SelectionReplacement'
import { superEditorPortalTarget } from '../../ownSuperEditorElements'

const BTN =
  'border-border bg-default text-text flex select-none items-center gap-1.5 rounded-md border px-2 py-1.5 transition-colors duration-75 hover:bg-contrast focus-visible:border-info focus-visible:outline-none disabled:opacity-40'

type RunExtra = SelectionActionInput

/**
 * One toolbar icon per AI action (replacing the former single greyed-out
 * dropdown). Plain actions run on click; the freeform "Ask" and the
 * language-picking "Translate" actions open a small popover for their extra
 * input. Actions use the selected text, or the current note when no text is selected.
 */
const ActionButton: FunctionComponent<{
  action: SelectionAction
  disabledBase: boolean
  unavailableReason?: string
  busy: string | null
  run: (action: SelectionAction, extra?: RunExtra) => Promise<void>
  /**
   * The editor this toolbar belongs to. Needed only to resolve the popover's own Super
   * editor: taken as a prop rather than from `useLexicalComposerContext` because this
   * component is also rendered outside a composer (SelectionTools.spec.tsx), where the
   * context hook throws.
   */
  editor: LexicalEditor
}> = ({ action, disabledBase, unavailableReason, busy, run, editor }) => {
  const { t } = useTranslation('settings')
  const { label } = presentSelectionAction(action, (key, values) => t(key, values))
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [askText, setAskText] = useState('')
  const [languageQuery, setLanguageQuery] = useState('')

  const isBusy = busy === action.id
  const disabled = disabledBase || busy !== null
  const title = unavailableReason ?? (isBusy ? `${label}…` : label)
  const opensPopover = action.freeform || action.needsLanguage

  const button = (
    <button
      ref={ref}
      type="button"
      className={classNames(BTN, open && 'bg-passive-3')}
      disabled={disabled}
      title={title}
      aria-label={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => (opensPopover ? setOpen((value) => !value) : void run(action))}
    >
      <Icon
        type={isIconEmoji(action.icon) ? 'assistant' : action.icon}
        size="custom"
        className="super-toolbar-icon shrink-0 !text-current"
      />
      <span className="text-xs font-medium whitespace-nowrap">{label}</span>
    </button>
  )

  if (!opensPopover) {
    return button
  }

  return (
    <>
      {button}
      <Popover
        title={label}
        anchorElement={ref}
        open={open}
        togglePopover={() => setOpen(!open)}
        side="bottom"
        align="end"
        className="w-64 p-2"
        // Clamp against THIS note's own Super editor, walked up from its own Lexical root.
        // Left unset, the popover is positioned against the whole document instead, so with
        // more than one note open it is sized and flipped against the wrong box. Resolved
        // here, on every render of this button, so the render that opens it is current.
        documentElement={superEditorPortalTarget(editor.getRootElement())}
      >
        {action.freeform ? (
          <div className="flex flex-col gap-1">
            <textarea
              className="border-border bg-default text-text focus:border-info w-full resize-none rounded border px-2 py-1 text-sm outline-none"
              rows={2}
              autoFocus
              aria-label={t('editor:contextAskAIQuestion')}
              placeholder={t('editor:contextAskAIQuestion')}
              value={askText}
              onChange={(event) => setAskText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && askText.trim()) {
                  void run(action, { customInstruction: askText }).then(() => {
                    setOpen(false)
                    setAskText('')
                  })
                }
              }}
            />
            <button
              className="bg-info text-info-contrast w-full rounded px-2 py-1 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              onClick={() =>
                void run(action, { customInstruction: askText }).then(() => {
                  setOpen(false)
                  setAskText('')
                })
              }
              disabled={!askText.trim() || busy !== null}
            >
              {isBusy ? t('editor:assistantWorking') : t('editor:contextAskAISubmit')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <input
              className="border-border bg-default text-text focus:border-info w-full rounded border px-2 py-1 text-sm outline-none"
              type="text"
              autoFocus
              aria-label={t('assistantSelectionLanguage')}
              placeholder={t('assistantSelectionLanguage')}
              value={languageQuery}
              onChange={(event) => setLanguageQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && languageQuery.trim()) {
                  void run(action, { language: languageQuery }).then(() => {
                    setOpen(false)
                    setLanguageQuery('')
                  })
                }
              }}
            />
            <LanguageOptions
              query={languageQuery}
              disabled={busy !== null}
              select={(language) =>
                void run(action, { language }).then(() => {
                  setOpen(false)
                  setLanguageQuery('')
                })
              }
            />
          </div>
        )}
      </Popover>
    </>
  )
}

function LanguageOptions({
  query,
  disabled,
  select,
}: {
  query: string
  disabled: boolean
  select: (language: string) => void
}) {
  const { t, i18n } = useTranslation('settings')
  const locale = i18n.resolvedLanguage
  const options = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: 'language' })
    return COMMON_LANGUAGE_OPTIONS.map(([code, value]) => ({ code, value, label: names.of(code) ?? value })).sort(
      (a, b) => a.label.localeCompare(b.label, locale),
    )
  }, [locale])
  const filter = query.trim().toLocaleLowerCase(locale)
  const matches = options.filter(({ code, value, label }) =>
    [label, value, code].some((name) => name.toLocaleLowerCase(locale).includes(filter)),
  )
  return (
    <div className="max-h-40 overflow-y-auto">
      {matches.map(({ code, value, label }) => (
        <button
          key={code}
          type="button"
          className="text-text hover:bg-contrast flex w-full items-center rounded px-2 py-1 text-start text-sm disabled:opacity-50"
          onClick={() => select(value)}
          disabled={disabled}
        >
          {label}
        </button>
      ))}
      {matches.length === 0 && (
        <div className="text-passive-1 px-2 py-1 text-xs">
          {t('assistantSelectionEnterLanguage', { language: query.trim() })}
        </div>
      )}
    </div>
  )
}

const ACTION_GROUPS: { id: SelectionActionGroup; label: string; icon: string }[] = [
  { id: 'text-review', label: 'assistantSelectionReview', icon: 'pencil-filled' },
  { id: 'transforms', label: 'assistantSelectionTransforms', icon: 'arrows-sort-down' },
  { id: 'assistant', label: 'assistant', icon: 'assistant' },
  { id: 'checklists', label: 'editor:ribbonGroup_checklist', icon: 'list-check' },
]

const SelectionTools: FunctionComponent<{ editor: LexicalEditor; hasSelection: boolean; noteUuid?: string }> = ({
  editor,
  hasSelection,
  noteUuid,
}) => {
  const { t } = useTranslation('settings')
  const groupId = useId()
  const application = useApplication()
  const runSelectionAction = useSelectionActionRunner(application, noteUuid)
  const busy = null
  const [activeGroup, setActiveGroup] = useState<SelectionActionGroup>('text-review')

  const [, refreshActions] = useState(0)
  useEffect(
    () =>
      application.addEventObserver(async (event) => {
        if (event === ApplicationEvent.PreferencesChanged) {
          refreshActions((revision) => revision + 1)
        }
      }, ApplicationEvent.PreferencesChanged),
    [application],
  )
  const actions = getSelectionActions(application).filter((action) => action.enabled)
  const visibleActions = actions.filter((action) => action.group === activeGroup)
  // Computed each render (cheap) so the greyed-out state tracks sign-in changes.
  const availability = getSelectionAIAvailability(application, (key) => t(key))

  const run = useCallback(
    async (action: SelectionAction, extra?: RunExtra) => {
      const snap = captureSelectionSnapshot(editor)
      const hasTextSelection = !!snap?.text.trim()
      const text = hasTextSelection ? snap!.text : editor.getEditorState().read(() => $getRoot().getTextContent())
      runSelectionAction(action, text, hasTextSelection ? 'selection' : 'note', extra)
    },
    [editor, runSelectionAction],
  )

  const disabledBase = (!hasSelection && !noteUuid) || !availability.available

  return (
    <div
      className="text-text flex h-full min-w-max items-stretch gap-1.5"
      role="group"
      aria-label={t('assistantActionsTitle')}
    >
      <div
        className="border-border grid grid-cols-2 content-center gap-0.5 border-r pr-1.5"
        role="tablist"
        aria-label={t('assistantSelectionGroups')}
      >
        {ACTION_GROUPS.map((group) => (
          <button
            key={group.id}
            id={`${groupId}-${group.id}`}
            type="button"
            role="tab"
            aria-selected={activeGroup === group.id}
            className={classNames(
              'focus-visible:ring-info flex items-center gap-1.5 rounded border px-2 py-1 text-left text-xs whitespace-nowrap focus-visible:ring-1 focus-visible:outline-none',
              activeGroup === group.id
                ? 'border-info/30 bg-info-backdrop text-info font-semibold'
                : 'text-passive-0 hover:bg-default border-transparent',
            )}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setActiveGroup(group.id)}
          >
            <Icon type={group.icon} size="custom" className="super-toolbar-icon shrink-0 !text-current" />
            {t(group.label)}
          </button>
        ))}
      </div>
      <div
        className="grid auto-cols-max grid-flow-col grid-rows-3 items-center gap-0.5"
        role="tabpanel"
        aria-labelledby={`${groupId}-${activeGroup}`}
      >
        {visibleActions.map((action) => (
          <ActionButton
            key={action.id}
            action={action}
            disabledBase={disabledBase}
            unavailableReason={!availability.available ? availability.reason : undefined}
            busy={busy}
            run={run}
            editor={editor}
          />
        ))}
      </div>
    </div>
  )
}

export default SelectionTools
