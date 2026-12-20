import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import { groupSharedItemsByType, labelForContentType, type SharedItemLike } from './sharingSummary'

const pageSize = 20

/** Mounted only for the open vault. The page budget spans all content types. */
export function SharedVaultItems({ items }: { items: SharedItemLike[] }) {
  const { t, i18n } = useTranslation('sharing')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const untitled = t('untitled')
  const groups = useMemo(() => groupSharedItemsByType(items, locale), [items, locale])
  const term = query.trim().toLocaleLowerCase(locale)
  // Fold each title once per search session, even when typing across a large vault.
  const searching = term.length > 0
  const titles = useMemo(() => {
    if (!searching) {
      return undefined
    }
    return new Map(items.map((item) => [item.uuid, (item.title || untitled).toLocaleLowerCase(locale)]))
  }, [items, locale, searching, untitled])
  const matches = useMemo(() => {
    if (!titles) {
      return groups
    }
    return groups.map((group) => ({
      ...group,
      items: group.items.filter((item) => titles.get(item.uuid)?.includes(term)),
    }))
  }, [groups, term, titles])
  const total = matches.reduce((sum, group) => sum + group.items.length, 0)
  const last = Math.max(0, Math.ceil(total / pageSize) - 1)
  const current = Math.min(page, last)
  const start = current * pageSize
  const end = Math.min(start + pageSize, total)
  let offset = 0
  const visible = matches.flatMap((group) => {
    const from = Math.max(0, start - offset)
    const to = Math.min(group.items.length, end - offset)
    offset += group.items.length
    return from < to ? [{ ...group, items: group.items.slice(from, to), count: group.items.length }] : []
  })

  return (
    <div className="border-border space-y-3 border-t p-3">
      {(items.length > pageSize || query) && (
        <input
          type="search"
          className="border-border bg-default text-text focus:ring-info w-full rounded border px-2 py-1.5 text-sm focus:ring-2"
          aria-label={t('common:search')}
          placeholder={t('common:search')}
          value={query}
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(0)
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span role="status" className="text-passive-0 tabular-nums">
          {!items.length ? (
            t('overviewEmpty')
          ) : !total ? (
            t('files:noResults')
          ) : (
            <bdi dir="ltr">
              {numbers.format(start + 1)}–{numbers.format(end)} / {numbers.format(total)}
            </bdi>
          )}
        </span>
        {last > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button
              small
              label={t('files:previousPage')}
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            />
            <Button
              small
              label={t('files:nextPage')}
              disabled={current === last}
              onClick={() => setPage(current + 1)}
            />
          </div>
        )}
      </div>
      {visible.map((group) => (
        <div key={group.contentType}>
          <h4 className="text-passive-0 m-0 text-xs font-semibold tracking-wide uppercase">
            {labelForContentType(group.contentType, t)} ({numbers.format(group.count)})
          </h4>
          <ul className="mt-1 space-y-0.5">
            {group.items.map((item) => (
              <li key={item.uuid} className="text-text truncate text-sm" dir="auto" title={item.title || untitled}>
                {item.title || untitled}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
