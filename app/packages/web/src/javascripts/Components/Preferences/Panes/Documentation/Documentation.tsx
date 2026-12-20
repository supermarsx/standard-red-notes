import { FunctionComponent, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { achievements, METRICS } from '@/Achievements'
import { classNames } from '@standardrednotes/utils'
import Icon from '@/Components/Icon/Icon'
import { DocBlock, DocCategory, DocPage, getPage, searchDocs } from './content'
import { useDocumentationContent } from './useDocumentationContent'

const CALLOUT_STYLES: Record<
  'info' | 'tip' | 'warning',
  { border: string; icon: VectorIconNameOrEmoji; iconColor: string }
> = {
  info: { border: 'border-info', icon: 'details-block', iconColor: 'text-info' },
  tip: { border: 'border-info', icon: 'star-filled', iconColor: 'text-success' },
  warning: { border: 'border-danger', icon: 'clear-circle-filled', iconColor: 'text-warning' },
}

const BlockView: FunctionComponent<{ block: DocBlock }> = ({ block }) => {
  switch (block.type) {
    case 'heading':
      return <h3 className="text-text mt-5 mb-1 text-base font-bold lg:text-sm">{block.text}</h3>
    case 'paragraph':
      return <p className="text-foreground my-2 text-base leading-relaxed lg:text-sm">{block.text}</p>
    case 'list':
      return (
        <ul className="text-foreground my-2 list-disc space-y-1 ps-5 text-base lg:text-sm">
          {block.items.map((item, index) => (
            <li key={index} className="leading-relaxed">
              {item}
            </li>
          ))}
        </ul>
      )
    case 'steps':
      return (
        <ol className="text-foreground my-2 list-decimal space-y-1 ps-5 text-base lg:text-sm">
          {block.items.map((item, index) => (
            <li key={index} className="leading-relaxed">
              {item}
            </li>
          ))}
        </ol>
      )
    case 'code':
      return (
        <pre className="bg-contrast text-text my-3 overflow-x-auto rounded p-3 text-xs" dir="ltr">
          <code>{block.code}</code>
        </pre>
      )
    case 'table':
      return (
        <div className="border-border my-3 overflow-hidden rounded border">
          <table className="w-full border-collapse text-start text-sm">
            <tbody>
              {block.rows.map((row, index) => (
                <tr key={index} className="border-border border-b last:border-b-0">
                  <th className="bg-contrast text-text w-1/3 px-3 py-2 align-top font-semibold">{row[0]}</th>
                  <td className="text-foreground px-3 py-2 align-top">{row[1]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'callout': {
      const style = CALLOUT_STYLES[block.variant]
      return (
        <div className={classNames('bg-contrast my-3 flex gap-2 rounded border-s-2 px-3 py-2', style.border)}>
          <Icon type={style.icon} className={classNames('mt-0.5 flex-shrink-0', style.iconColor)} size="small" />
          <p className="text-foreground text-sm leading-relaxed">{block.text}</p>
        </div>
      )
    }
  }
}

const RelatedLinks: FunctionComponent<{
  categories: DocCategory[]
  ids: string[]
  onNavigate: (id: string) => void
}> = ({ categories, ids, onNavigate }) => {
  const { t } = useTranslation('settings')
  const pages = ids
    .map((id) => getPage(id, categories))
    .filter((entry): entry is { page: DocPage; category: DocCategory } => !!entry)
  if (pages.length === 0) {
    return null
  }
  return (
    <div className="border-border mt-6 border-t pt-4">
      <div className="text-neutral mb-2 text-sm font-semibold">{t('documentationRelated')}</div>
      <div className="flex flex-wrap gap-2">
        {pages.map(({ page }) => (
          <button
            key={page.id}
            onClick={() => onNavigate(page.id)}
            className="border-border bg-default text-text hover:bg-contrast focus:bg-contrast flex items-center gap-1 rounded border px-2.5 py-1 text-sm"
          >
            <Icon type="open-in" size="small" className="text-neutral" />
            {page.title}
          </button>
        ))}
      </div>
    </div>
  )
}

const PageView: FunctionComponent<{
  categories: DocCategory[]
  pageId: string
  hasTranslatedBody: boolean
  onNavigate: (id: string | null) => void
}> = ({ categories, pageId, hasTranslatedBody, onNavigate }) => {
  const { t } = useTranslation(['settings', 'auth'])
  const entry = getPage(pageId, categories)
  if (!entry) {
    return <p className="text-foreground">{t('documentationMissingPage')}</p>
  }
  const { page, category } = entry
  return (
    <article className="mx-auto max-w-3xl">
      <nav
        className="text-neutral mb-3 flex flex-wrap items-center gap-1 text-sm"
        aria-label={t('documentationBreadcrumb')}
      >
        <button onClick={() => onNavigate(null)} className="hover:text-info hover:underline">
          {t('auth:documentation')}
        </button>
        <Icon type="chevron-right" size="small" className="rtl:-scale-x-100" />
        <span>{category.title}</span>
        <Icon type="chevron-right" size="small" className="rtl:-scale-x-100" />
        <span className="text-text">{page.title}</span>
      </nav>
      <h2 className="text-text m-0 mb-1 text-2xl font-bold">{page.title}</h2>
      <p className="text-neutral mb-4 text-base lg:text-sm">{page.summary}</p>
      <div lang={hasTranslatedBody ? undefined : 'en-US'} dir={hasTranslatedBody ? undefined : 'ltr'}>
        {page.blocks.map((block, index) => (
          <BlockView key={index} block={block} />
        ))}
      </div>
      {page.related && page.related.length > 0 && (
        <RelatedLinks categories={categories} ids={page.related} onNavigate={(id) => onNavigate(id)} />
      )}
    </article>
  )
}

const HomeView: FunctionComponent<{ categories: DocCategory[]; onNavigate: (id: string) => void }> = ({
  categories,
  onNavigate,
}) => {
  const { t } = useTranslation(['settings', 'auth'])
  return (
    <div className="mx-auto max-w-3xl">
      <h2 className="text-text m-0 mb-1 text-2xl font-bold">{t('auth:documentation')}</h2>
      <p className="text-neutral mb-5 text-base lg:text-sm">{t('documentationIntro')}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {categories.map((category) => (
          <div key={category.id} className="border-border bg-default rounded-md border p-3">
            <div className="mb-1.5 flex items-center gap-2">
              <Icon type={category.icon as VectorIconNameOrEmoji} className="text-info" />
              <h3 className="text-text m-0 text-base font-bold">{category.title}</h3>
            </div>
            <p className="text-neutral mb-2 text-sm">{category.description}</p>
            <ul className="marker:text-neutral list-disc space-y-0.5 ps-5">
              {category.pages.map((page) => (
                <li key={page.id}>
                  <button
                    onClick={() => onNavigate(page.id)}
                    className="text-info hover:bg-contrast w-full rounded px-1 py-0.5 text-start text-sm hover:underline"
                  >
                    {page.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

const SearchResultsView: FunctionComponent<{
  categories: DocCategory[]
  query: string
  onNavigate: (id: string) => void
}> = ({ categories, query, onNavigate }) => {
  const { t, i18n } = useTranslation('settings')
  const language = i18n.resolvedLanguage ?? i18n.language
  const results = useMemo(() => searchDocs(query, categories, language), [categories, language, query])
  return (
    <div className="mx-auto max-w-3xl">
      <h2 className="text-text m-0 mb-3 text-lg font-bold" aria-live="polite">
        {t('documentationSearchResults', { count: results.length, query })}
      </h2>
      {results.length === 0 ? (
        <p className="text-foreground">{t('documentationNoResults')}</p>
      ) : (
        <ul className="list-none space-y-2">
          {results.map(({ page, category }) => (
            <li key={page.id}>
              <button
                onClick={() => onNavigate(page.id)}
                className="border-border bg-default hover:bg-contrast w-full rounded-md border p-3 text-start"
              >
                <div className="text-neutral mb-0.5 flex items-center gap-2 text-xs">
                  <Icon type={category.icon as VectorIconNameOrEmoji} size="small" />
                  {category.title}
                </div>
                <div className="text-text font-semibold">{page.title}</div>
                <div className="text-neutral text-sm">{page.summary}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const Documentation: FunctionComponent = () => {
  const { t, i18n } = useTranslation('settings')
  const { categories, translatedBodies } = useDocumentationContent(i18n.resolvedLanguage ?? i18n.language)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const trimmedQuery = query.trim()

  // Achievements: count opening the documentation, and accumulate time spent
  // (in hours) across the open→close lifetime. Web-local, fire-and-forget.
  useEffect(() => {
    achievements.markEvent(METRICS.documentationOpened)
    const openedAt = Date.now()
    return () => {
      const hours = (Date.now() - openedAt) / (1000 * 60 * 60)
      if (hours > 0) {
        achievements.increment(METRICS.documentationHoursSpent, hours)
      }
    }
  }, [])

  const navigate = (id: string | null) => {
    setActiveId(id)
    setQuery('')
  }

  return (
    <div className="flex h-full min-h-0 flex-grow flex-col overflow-hidden md:flex-row">
      <nav
        className="border-border flex max-h-48 flex-shrink-0 flex-col overflow-y-auto border-b p-3 md:h-full md:max-h-none md:min-h-0 md:w-60 md:border-e md:border-b-0"
        aria-label={t('documentationContents')}
      >
        <div className="relative mb-3">
          <span className="text-neutral pointer-events-none absolute start-2 top-1/2 -translate-y-1/2">
            <Icon type="select-all" size="small" />
          </span>
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('documentationSearch')}
            aria-label={t('documentationSearch')}
            className="border-border bg-default text-text focus:ring-info w-full rounded border py-1.5 ps-8 pe-2 text-sm focus:ring-2 focus:outline-none"
          />
        </div>
        <button
          onClick={() => navigate(null)}
          className={classNames(
            'hover:bg-contrast mb-2 flex items-center gap-2 rounded px-2 py-1 text-start text-sm font-semibold',
            activeId === null && !trimmedQuery ? 'bg-contrast text-info' : 'text-text',
          )}
        >
          <Icon type="notes-filled" size="small" />
          {t('documentationOverview')}
        </button>
        {categories.map((category) => (
          <div key={category.id} className="mb-2">
            <div className="text-neutral flex items-center gap-2 px-2 py-1 text-xs font-bold tracking-wide uppercase">
              <Icon type={category.icon as VectorIconNameOrEmoji} size="small" />
              {category.title}
            </div>
            <ul className="list-none">
              {category.pages.map((page) => (
                <li key={page.id}>
                  <button
                    onClick={() => navigate(page.id)}
                    className={classNames(
                      'hover:bg-contrast block w-full truncate rounded px-2 py-1 ps-7 text-start text-sm',
                      activeId === page.id && !trimmedQuery ? 'bg-contrast text-info font-medium' : 'text-foreground',
                    )}
                    title={page.title}
                  >
                    {page.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="text-foreground min-h-0 flex-grow overflow-y-auto px-4 py-5 md:h-full md:px-8">
        {trimmedQuery ? (
          <SearchResultsView categories={categories} query={trimmedQuery} onNavigate={navigate} />
        ) : activeId ? (
          <PageView
            categories={categories}
            pageId={activeId}
            hasTranslatedBody={Boolean(translatedBodies?.[activeId])}
            onNavigate={navigate}
          />
        ) : (
          <HomeView categories={categories} onNavigate={navigate} />
        )}
      </div>
    </div>
  )
}

export default Documentation
