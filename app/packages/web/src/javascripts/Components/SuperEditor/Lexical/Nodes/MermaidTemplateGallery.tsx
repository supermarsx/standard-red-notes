import { Popover, PopoverDisclosure, usePopoverStore } from '@ariakit/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { MERMAID_TEMPLATES } from './MermaidGraphBuilder'

type Template = (typeof MERMAID_TEMPLATES)[number]
const categories = {
  Flows: 'mermaidGalleryFlows',
  Hierarchy: 'mermaidGalleryHierarchy',
  Planning: 'mermaidGalleryPlanning',
  Charts: 'mermaidGalleryCharts',
  Systems: 'mermaidGallerySystems',
} as const satisfies Record<Template['group'], string>

// The gallery never queues work on the shared Mermaid renderer.
const previews: Record<Template['id'], string> = {
  flowchart: 'M8 16h10m12 0h10M2 12h6v8H2zM18 16l6-6 6 6-6 6zM40 12h6v8h-6zM24 22v6h16',
  'process-workflow': 'M3 8h10v8H3zM19 8h10v8H19zM35 8h10v8H35zM13 12h6m10 0h6M40 16v9H8v-9m-3 3 3-3 3 3',
  state: 'M4 16h8m12 0h9M4 14a2 2 0 1 0 .1 0M18 10a6 6 0 1 0 .1 0M39 10a6 6 0 1 0 .1 0M39 22v6H18v-6',
  sankey:
    'M4 5h4v22H4zM40 2h4v14h-4zM40 22h4v8h-4zM8 5C25 5 23 2 40 2v14C23 16 25 19 8 19zM8 19C25 19 23 22 40 22v8C23 30 25 27 8 27z',
  'org-chart': 'M18 2h12v7H18zM24 9v12M7 21v-6h34v6M2 21h10v7H2zM19 21h10v7H19zM36 21h10v7H36z',
  shareholders: 'M18 21h12v7H18zM24 21V10M7 10v5h34v-5M2 3h10v7H2zM19 3h10v7H19zM36 3h10v7H36z',
  mindmap: 'M24 10a6 6 0 1 0 .1 0M19 13 10 5H3m16 14-9 8H3M29 13l9-8h7M29 19l9 8h7M18 16H5m25 0h13',
  treeView: 'M4 3h12v5H4zM9 8v17h8M9 14h8m0-3h12v6H17zM17 22h12v6H17zM29 14h5v5h10',
  cynefin:
    'M3 3h42v26H3zM27 3Q19 9 21 13L16 18Q24 20 24 29M3 13Q12 11 19 15M45 18Q35 13 28 16L25 20 21 13M10 7h6m15 1h7m-6 15h7M9 22h5',
  treemap: 'M3 3h42v26H3zM20 3v26m0-16h25M33 13v16M3 21h17',
  gantt: 'M3 3v26h43M8 5h14v4H8zM15 13h19v4H15zM28 21h14v4H28z',
  journey:
    'M3 5h12v5H3zM18 5h12v5H18zM33 5h12v5H33zM9 10v6m15-6v13m15-13v8M9 16a3 3 0 1 0 .1 0M24 23a3 3 0 1 0 .1 0M39 18a3 3 0 1 0 .1 0',
  timeline: 'M2 16h44M9 16V6h9M24 16v10h9M38 16V6h7',
  kanban: 'M3 3h12v26H3zM18 3h12v26H18zM33 3h12v26H33zM6 9h6m9 0h6m9 0h6M6 15h6m9 0h6M6 21h6',
  quadrant: 'M4 3h40v26H4zM24 3v26M4 16h40M12 9h2m17 2h2m4-4h2M16 21h2m12 3h2',
  pie: 'M22 4a13 13 0 1 0 13 13H22zM26 2v11h11A11 11 0 0 0 26 2zM22 17l-9 9',
  xychart: 'M5 28V18h6v10zM15 28V14h6v14zM25 28V19h6v9zM35 28V8h6v20zM4 14l14-6 10 5L43 2',
  bar: 'M5 28V18h6v10zM15 28V6h6v22zM25 28V13h6v15zM35 28V3h6v25z',
  line: 'M4 3v25h40M8 22l9-10 8 5L40 4',
  radar: 'M24 2 40 12 34 29H14L8 12zM24 2v15L8 12M40 12l-16 5 10 12M24 17 14 29M24 8l13 5-9 9-12 4-2-12z',
  venn: 'M18 11a9 9 0 1 0 .1 0M30 11a9 9 0 1 0 .1 0M24 2a9 9 0 1 0 .1 0',
  sequence: 'M4 3h12v6H4zM32 3h12v6H32zM10 9v20M38 9v20M10 14h26l-3-3M38 23H12l3 3',
  class: 'M2 4h16v24H2zM30 4h16v24H30zM2 11h16m12 0h16M2 20h16m12 0h16M18 16h12l-4-3',
  er: 'M2 4h15v17H2zM31 11h15v17H31zM2 10h15m14 7h15M17 15h7v5h7m-3 0 3-3m-3 3 3 3',
  gitGraph: 'M4 23h40M9 23C17 23 12 8 22 8h9c9 0 5 15 13 15M9 20v6M23 5v6M31 5v6M42 20v6',
  block: 'M3 3h42v6H3zM3 13h12v6H3zM18 13h12v6H18zM33 13h12v6H33zM3 23h42v6H3z',
  c4: 'M8 6a3 3 0 1 0 .1 0M3 23v-5q5-7 10 0v5zM13 17h7M20 10h10v14H20zM30 17h5M35 10h10v14H35z',
  requirement: 'M3 3h22v26H3zM3 10h22M8 16h11M8 22h7M25 16h7M32 15l4 4 9-10',
}

export default function MermaidTemplateGallery({ choose }: { choose: (id: string) => void }) {
  const { t } = useTranslation('editor')
  const [group, setGroup] = useState<Template['group']>('Flows')
  const [query, setQuery] = useState('')
  const popover = usePopoverStore({
    placement: 'bottom-end',
    setOpen: (open) => {
      if (!open) setQuery('')
    },
  })
  const term = query.trim().toLowerCase()
  const matches = MERMAID_TEMPLATES.filter((item) =>
    term
      ? [item.id, t(item.labelKey), t(categories[item.group]), item.source.split('\n')[0]]
          .join(' ')
          .toLowerCase()
          .includes(term)
      : item.group === group,
  )
  function apply(id: string) {
    popover.hide()
    choose(id)
  }
  return (
    <>
      <PopoverDisclosure
        store={popover}
        type="button"
        aria-label={t('mermaidBlockInsertTemplate')}
        className="border-border bg-default text-foreground hover:bg-contrast flex items-center gap-1 rounded border px-2 py-1"
      >
        {t('mermaidBlockTemplates')}
        <Icon type="chevron-down" size="small" />
      </PopoverDisclosure>
      <Popover
        store={popover}
        portal
        unmountOnHide
        gutter={6}
        aria-label={t('mermaidBlockTemplates')}
        className="srn-ribbon-popup z-dropdown-menu bg-default text-text border-border flex max-h-[min(70dvh,28rem)] w-[30rem] max-w-[calc(100vw-1rem)] flex-col gap-2 rounded-lg border p-3 shadow-lg"
      >
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && matches.length === 1 && !event.nativeEvent.isComposing) {
              event.preventDefault()
              apply(matches[0].id)
            }
          }}
          placeholder={t('common:search')}
          aria-label={t('common:search')}
          className="border-border bg-contrast focus:border-info w-full rounded border px-3 py-2 text-sm"
        />
        <div className="border-border flex flex-wrap gap-1 border-b pb-2">
          {(Object.keys(categories) as Template['group'][]).map((id) => (
            <button
              type="button"
              key={id}
              data-template-group={id}
              aria-pressed={!term && group === id}
              className="text-passive-1 hover:bg-contrast aria-pressed:bg-info-backdrop aria-pressed:text-info rounded px-2 py-1.5 text-xs font-medium"
              onClick={() => {
                setGroup(id)
                setQuery('')
              }}
            >
              {t(categories[id])}
            </button>
          ))}
        </div>
        <div
          key={term || group}
          className="grid min-h-0 grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-1.5 overflow-y-auto"
        >
          {matches.map((item) => (
            <button
              key={item.id}
              type="button"
              data-template={item.id}
              onClick={() => apply(item.id)}
              className="border-border hover:border-info hover:bg-info-backdrop focus-visible:border-info flex flex-col items-center gap-2 rounded-md border p-2 text-center text-xs"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 48 32"
                className="text-info h-12 w-20"
                stroke="currentColor"
                fill="currentColor"
                fillOpacity=".14"
                strokeWidth="1.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <path d={previews[item.id]} />
              </svg>
              {t(item.labelKey)}
            </button>
          ))}
          {!matches.length && (
            <span role="status" className="text-passive-1 p-3 text-center text-sm">
              {t('files:noResults')}
            </span>
          )}
        </div>
      </Popover>
    </>
  )
}
