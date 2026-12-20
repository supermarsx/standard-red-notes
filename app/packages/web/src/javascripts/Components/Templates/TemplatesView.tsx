import { forwardRef, ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { ApplicationEvent, ContentType, SNNote } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { TemplateEntry, collectTemplates, filterTemplates } from '@/Templates/templates'

type Props = {
  application: WebApplication
  className?: string
  id: string
  children?: ReactNode
}

const RECOMPUTE_THROTTLE_MS = 1500

/**
 * Standard Red Notes: the Templates aggregate pane.
 *
 * Lists every note flagged as a reusable template (the flag lives in the note's
 * appData — see Templates/templates.ts). Derived in-memory, throttled — no server
 * polling, exactly like the Bookmarks/Research/Dashboard views. Each row shows the
 * template's title + a short preview. "New note from this template" creates a
 * fresh, INDEPENDENT note that copies the template's text + editor type (but is
 * not itself a template) and opens it.
 */
const TemplatesView = forwardRef<HTMLDivElement, Props>(({ application, className, id, children }, ref) => {
  const { t, i18n } = useTranslation('notes')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const { presentPane } = useResponsiveAppPane()

  const readNotes = useCallback(() => application.items.getItems<SNNote>(ContentType.TYPES.Note), [application])

  const [templates, setTemplates] = useState<TemplateEntry[]>(() => collectTemplates(readNotes()))
  const [query, setQuery] = useState('')
  const [actionError, setActionError] = useState<'templatesOpenError' | 'templatesCreateError'>()

  // Throttled recompute from local item state — no server polling. Driven by item
  // streams + sync completion, exactly like the Bookmarks / Research views.
  useEffect(() => {
    let throttleTimeout: ReturnType<typeof setTimeout> | undefined
    let pending = false

    const recompute = () => {
      pending = false
      setTemplates(collectTemplates(readNotes()))
    }

    const scheduleRecompute = () => {
      if (throttleTimeout) {
        pending = true
        return
      }
      recompute()
      throttleTimeout = setTimeout(() => {
        throttleTimeout = undefined
        if (pending) {
          recompute()
        }
      }, RECOMPUTE_THROTTLE_MS)
    }

    const removeItemObserver = application.items.streamItems([ContentType.TYPES.Note], () => scheduleRecompute())
    const removeSyncObserver = application.addEventObserver(async () => {
      scheduleRecompute()
    }, ApplicationEvent.CompletedFullSync)

    return () => {
      removeItemObserver()
      removeSyncObserver()
      if (throttleTimeout) {
        clearTimeout(throttleTimeout)
      }
    }
  }, [application, readNotes])

  const untitled = t('editor:forkUntitled')
  const filtered = useMemo(
    () => filterTemplates(templates, query, untitled, locale),
    [templates, query, untitled, locale],
  )

  /** Open the template note itself (to edit the template). */
  const openTemplate = useCallback(
    async (entry: TemplateEntry) => {
      setActionError(undefined)
      try {
        const { didSelect } = await application.itemListController.selectItemUsingInstance(entry.note, true)
        if (didSelect) {
          presentPane(AppPaneId.Editor)
        }
      } catch {
        setActionError('templatesOpenError')
      }
    },
    [application, presentPane],
  )

  /** Create a fresh independent note from the template and open it. */
  const newFromTemplate = useCallback(
    async (entry: TemplateEntry) => {
      setActionError(undefined)
      try {
        const created = await application.notesController.createNoteFromTemplate(entry.note)
        if (created) {
          presentPane(AppPaneId.Editor)
        } else {
          setActionError('templatesCreateError')
        }
      } catch {
        setActionError('templatesCreateError')
      }
    },
    [application, presentPane],
  )

  return (
    <div
      id={id}
      ref={ref}
      className={classNames(className, 'border-border bg-default flex h-full flex-col overflow-hidden border-l')}
    >
      <div className="border-border bg-contrast flex items-center justify-between border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="copy" className="text-info flex-shrink-0" />
          <span className="text-base font-bold">{t('settings:templates')}</span>
          <span className="text-passive-1 text-xs">({new Intl.NumberFormat(locale).format(templates.length)})</span>
        </div>
        <button
          className="hover:bg-default rounded p-1"
          onClick={() => application.paneController.closeViewTab(AppPaneId.Templates)}
          aria-label={t('templatesClose')}
          title={t('common:close')}
        >
          <Icon type="close" />
        </button>
      </div>

      <div className="border-border flex items-center gap-2 border-b px-4 py-2">
        <div className="relative flex min-w-[160px] flex-1 items-center">
          <Icon type="search" size="small" className="text-neutral pointer-events-none absolute start-2" />
          <input
            className="border-border bg-default text-text focus:border-info w-full rounded border px-2 py-1 ps-7 text-sm focus:outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('templatesSearch')}
            placeholder={t('templatesSearch')}
          />
        </div>
        {query && (
          <button className="text-neutral hover:bg-contrast rounded px-2 py-1 text-xs" onClick={() => setQuery('')}>
            {t('common:clear')}
          </button>
        )}
      </div>

      {actionError && (
        <p className="text-danger px-4 py-2 text-sm" role="alert">
          {t(actionError)}
        </p>
      )}

      <div className="min-h-0 flex-grow overflow-y-auto">
        {templates.length === 0 ? (
          <div className="text-passive-1 px-4 py-10 text-center text-sm">
            {t('templatesEmpty', { organize: t('organize'), save: t('saveTemplate') })}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-passive-1 px-4 py-10 text-center text-sm">{t('templatesNoMatches')}</div>
        ) : (
          <ul>
            {filtered.map((entry) => (
              <li key={entry.note.uuid}>
                <div className="border-border hover:bg-contrast flex items-start gap-3 border-b px-4 py-3">
                  <Icon type="copy" className="text-neutral mt-0.5 flex-shrink-0" />
                  <button
                    className="flex min-w-0 flex-grow flex-col text-start"
                    onClick={() => openTemplate(entry)}
                    aria-label={t('templatesEdit', { title: entry.title })}
                    title={t('templatesEdit', { title: entry.title })}
                  >
                    <span dir="auto" className="text-text truncate text-sm font-semibold">
                      {entry.title}
                    </span>
                    {entry.preview && (
                      <span dir="auto" className="text-passive-1 truncate text-xs">
                        {entry.preview}
                      </span>
                    )}
                  </button>
                  <button
                    className="bg-info text-info-contrast flex flex-shrink-0 items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold hover:brightness-110"
                    onClick={() => newFromTemplate(entry)}
                    aria-label={t('templatesCreate', { title: entry.title })}
                    title={t('templatesCreate', { title: entry.title })}
                  >
                    <Icon type="add" size="small" />
                    {t('editor:assistantNewNote')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {children}
    </div>
  )
})

TemplatesView.displayName = 'TemplatesView'

export default observer(TemplatesView)
