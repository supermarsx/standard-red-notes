import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type Row = { id: string; label: string; cells: ReactNode[]; searchText: string }
type TableProps = {
  title: string
  createLabel: string
  onCreate: () => void
  columns: string[]
  rows: Row[]
  onManage: (id: string) => void
  empty: string
  query?: string
  onQueryChange?: (query: string) => void
}

export function CredentialTable({
  title,
  createLabel,
  onCreate,
  columns,
  rows,
  onManage,
  empty,
  query,
  onQueryChange,
}: TableProps) {
  const { t } = useTranslation(['common', 'files', 'settings'])
  const [filter, setFilter] = useState('')
  const search = query ?? filter
  const terms = search.trim().toLowerCase().split(/\s+/)
  const matches = search.trim()
    ? rows.filter((row) => {
        const text = (row.label + ' ' + row.searchText).toLowerCase()
        return terms.every((term) => text.includes(term))
      })
    : rows
  const manage = t('settings:credentialManage', { defaultValue: 'Manage' })
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-info m-0 text-lg font-bold">{title}</h2>
        <button
          type="button"
          className="bg-info text-info-contrast rounded-md px-4 py-2 text-sm font-semibold hover:brightness-110"
          onClick={onCreate}
        >
          {createLabel}
        </button>
      </div>
      {rows.length > 0 && (
        <input
          type="search"
          className="bg-default border-border focus:border-info w-full rounded-md border px-3 py-2 text-sm"
          aria-label={t('common:search')}
          placeholder={t('common:search')}
          value={search}
          onChange={(event) => {
            setFilter(event.target.value)
            onQueryChange?.(event.target.value)
          }}
        />
      )}
      {matches.length === 0 ? (
        <p role="status" className="bg-contrast text-passive-0 m-0 rounded-md p-5 text-center text-sm">
          {rows.length ? t('files:noResults') : empty}
        </p>
      ) : (
        <div className="border-border max-w-full overflow-x-auto rounded-lg border">
          <table aria-label={title} className="w-full border-collapse text-start text-sm">
            <thead className="bg-contrast text-passive-0 text-xs">
              <tr>
                {columns.map((column, index) => (
                  <th key={index} scope="col" className="px-3 py-2 text-start font-semibold">
                    {column}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2 text-end font-semibold">
                  {manage}
                </th>
              </tr>
            </thead>
            <tbody>
              {matches.map((row) => (
                <tr key={row.id} className="border-border hover:bg-contrast focus-within:bg-contrast border-t">
                  {row.cells.map((cell, index) => {
                    return index === 0 ? (
                      <th
                        key={index}
                        scope="row"
                        className="min-w-32 px-3 py-3 text-start font-medium [overflow-wrap:anywhere]"
                      >
                        {cell}
                      </th>
                    ) : (
                      <td key={index} className="px-3 py-3 [overflow-wrap:anywhere]">
                        {cell}
                      </td>
                    )
                  })}
                  <td className="w-px px-3 py-2 text-end">
                    <button
                      type="button"
                      aria-label={manage + ' · ' + row.label}
                      className="text-info border-border bg-default rounded-md border px-3 py-1.5 font-medium hover:underline"
                      onClick={() => onManage(row.id)}
                    >
                      {manage}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function CredentialPage({
  title,
  onBack,
  children,
}: {
  title: string
  onBack: () => void
  children: ReactNode
}) {
  const { t } = useTranslation('common')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [])
  return (
    <section className="min-w-0 space-y-4" aria-label={title}>
      <div className="border-border flex flex-wrap items-center gap-3 border-b pb-3">
        <button
          type="button"
          onClick={onBack}
          className="text-info hover:bg-contrast rounded-md px-2 py-1.5 text-sm font-semibold"
        >
          <span aria-hidden="true" className="me-2 inline-block rtl:-scale-x-100">
            ←
          </span>
          {t('back')}
        </button>
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-foreground m-0 min-w-0 text-base font-semibold [overflow-wrap:anywhere]"
        >
          {title}
        </h2>
      </div>
      {children}
    </section>
  )
}
