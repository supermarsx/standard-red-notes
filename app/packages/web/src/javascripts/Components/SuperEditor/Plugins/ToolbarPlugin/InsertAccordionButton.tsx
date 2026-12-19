import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  BaseSelection,
  HISTORY_PUSH_TAG,
  LexicalEditor,
} from 'lexical'
import Popover from '@/Components/Popover/Popover'
import ToolbarButton from './ToolbarButton'
import { INSERT_COLLAPSIBLE_COMMAND } from '../CollapsiblePlugin'

type AccordionInsertError = 'accordionSelectionChanged' | 'accordionSelectionInvalid'

export default function InsertAccordionButton({ editor }: { editor: LexicalEditor }) {
  const { t } = useTranslation('editor')
  const anchor = useRef<HTMLButtonElement>(null)
  const selection = useRef<BaseSelection | null>(null)
  const [open, setOpen] = useState(false)
  const [titleDraft, setTitleDraft] = useState<string>()
  const [wrap, setWrap] = useState(false)
  const [expanded, setExpanded] = useState(true)
  const [error, setError] = useState<AccordionInsertError>()
  return (
    <>
      <ToolbarButton
        ref={anchor}
        name={t('accordionZone')}
        aria-label={t('accordionInsert')}
        iconName="details-block"
        ribbonLabel={t('accordionZone')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onSelect={() => {
          selection.current = editor.getEditorState().read(() => $getSelection()?.clone() ?? null)
          setWrap($isRangeSelection(selection.current) && !selection.current.isCollapsed())
          setError(undefined)
          setOpen(true)
        }}
      />
      <Popover
        title={t('accordionZone')}
        open={open}
        anchorElement={anchor}
        togglePopover={() => setOpen(false)}
        side="bottom"
        align="start"
        portal
        disableMobileFullscreenTakeover
      >
        <form
          className="bg-default text-text flex w-72 flex-col gap-3 p-3"
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Escape') {
              event.preventDefault()
              setOpen(false)
              anchor.current?.focus()
            }
          }}
          onSubmit={(event) => {
            event.preventDefault()
            if (!editor.isEditable()) {
              return
            }
            editor.update(
              () => {
                const saved = selection.current
                if ($isRangeSelection(saved) && (!$getNodeByKey(saved.anchor.key) || !$getNodeByKey(saved.focus.key))) {
                  setError('accordionSelectionChanged')
                  return
                }
                $setSelection(saved?.clone() ?? null)
                if (
                  editor.dispatchCommand(INSERT_COLLAPSIBLE_COMMAND, {
                    title: titleDraft,
                    open: expanded,
                    wrapSelection: wrap,
                  })
                ) {
                  setOpen(false)
                  editor.focus()
                } else {
                  setError('accordionSelectionInvalid')
                }
              },
              { tag: HISTORY_PUSH_TAG },
            )
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            {t('accordionTitle')}
            <input
              aria-label={t('accordionTitleLabel')}
              dir="auto"
              className="border-border bg-default text-text rounded border px-2 py-1"
              value={titleDraft ?? t('accordionDefaultTitle')}
              maxLength={256}
              onChange={(event) => setTitleDraft(event.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={wrap} onChange={(event) => setWrap(event.target.checked)} />
            {t('accordionWrapSelection')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={expanded} onChange={(event) => setExpanded(event.target.checked)} />
            {t('accordionInitiallyExpanded')}
          </label>
          {error && (
            <p role="alert" className="text-danger text-xs">
              {t(error)}
            </p>
          )}
          <button className="bg-info text-info-contrast rounded px-3 py-1 text-sm" type="submit">
            {t('accordionAdd')}
          </button>
        </form>
      </Popover>
    </>
  )
}
