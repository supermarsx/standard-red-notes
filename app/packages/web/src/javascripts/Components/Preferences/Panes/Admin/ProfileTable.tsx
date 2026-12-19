import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import { Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { useAdminProfileCopy } from '@/Internationalization/useAdminProfileCopy'

type ProfileSummary = {
  name: string
  provider: string
  model: string
  details: string[]
}

type Props<Row> = {
  title: string
  description: string
  empty: string
  rows: Row[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  addActions: ReactNode
  saveAction: ReactNode
  summarize: (row: Row) => ProfileSummary
  children: (row: Row) => ReactNode
}

export default function ProfileTable<Row extends { id: string }>({
  title,
  description,
  empty,
  rows,
  selectedId,
  onSelect,
  addActions,
  saveAction,
  summarize,
  children,
}: Props<Row>) {
  const { t } = useTranslation('common')
  const copy = useAdminProfileCopy()
  const [query, setQuery] = useState('')
  const selected = rows.find((row) => row.id === selectedId)
  const terms = query.trim().toLowerCase().split(/\s+/)
  const matches = selected
    ? []
    : rows
        .map((row) => ({ id: row.id, ...summarize(row) }))
        .filter(({ id, name, provider, model, details }) => {
          const text = [id, name, provider, model, ...details].join(' ').toLowerCase()
          return terms.every((term) => text.includes(term))
        })
  const search = t('search', { defaultValue: 'Search' })
  return (
    <PreferencesSegment>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Title>{title}</Title>
        <div className="flex flex-wrap items-center gap-2">
          {selected ? (
            <Button label={t('back', { defaultValue: 'Back' })} onClick={() => onSelect(null)} />
          ) : (
            addActions
          )}
          {saveAction}
        </div>
      </div>
      {selected ? (
        children(selected)
      ) : (
        <>
          <Text className="mt-1">{description}</Text>
          {rows.length === 0 ? (
            <Text className="text-passive-1 mt-3">{empty}</Text>
          ) : (
            <>
              <input
                type="search"
                aria-label={search + ' ' + title}
                placeholder={search}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="border-border bg-default text-foreground mt-3 w-full rounded border px-2 py-1.5 text-sm"
              />
              <table aria-label={title} className="mt-2 w-full table-fixed text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-2 py-1">
                      {copy('adminProfilesName')}
                    </th>
                    <th scope="col" className="px-2 py-1">
                      {copy('adminProfilesProvider')}
                    </th>
                    <th scope="col" className="px-2 py-1">
                      {copy('adminProfilesModel')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map(({ id, name, provider, model, details }) => (
                    <tr key={id} className="border-border border-t align-top">
                      <th scope="row" className="px-2 py-2 text-left break-words">
                        <button
                          type="button"
                          className="text-info text-left font-semibold hover:underline"
                          onClick={() => onSelect(id)}
                        >
                          {name}
                        </button>
                        <div className="text-passive-1 text-xs font-normal">{details.join(' · ')}</div>
                      </th>
                      <td className="px-2 py-2 break-words">{provider}</td>
                      <td className="px-2 py-2 break-words">{model || '—'}</td>
                    </tr>
                  ))}
                  {matches.length === 0 && (
                    <tr>
                      <td colSpan={3} className="text-passive-1 p-3 text-center">
                        {t('files:noResults', { defaultValue: 'No results' })}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
      <HorizontalSeparator classes="my-4" />
    </PreferencesSegment>
  )
}
