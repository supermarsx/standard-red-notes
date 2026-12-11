import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { createSearchNormalizer, normalizeSearchText } from '@/Utils/normalizeSearchText'
import type { MermaidFlowClassReading } from './MermaidFlowDoc'
import { setMermaidFlowClassDefinition } from './MermaidFlowEdits'
import type { MermaidFlowEdit } from './MermaidOracle'

type Props = {
  classes: MermaidFlowClassReading[]
  disabled: boolean
  query: string
  edit: (operation: MermaidFlowEdit) => Promise<boolean>
}

type Draft = { id: string; declarations: string; original?: string }

const fieldClass = 'border-border bg-default text-foreground min-w-0 rounded border px-1.5 py-1 focus:border-info'
const buttonClass = 'border-border hover:bg-contrast rounded border px-2 py-1 disabled:opacity-50'

// Mermaid exposes literal commas in a property's value. In classDef source those commas are escaped.
const sourceDeclarations = (definition: MermaidFlowClassReading) =>
  definition.styles.map((style) => style.replace(/,/g, '\\,')).join(',')

export default function MermaidFlowBuilderClasses({ classes, disabled, query, edit }: Props) {
  const { t, i18n } = useTranslation(['editor', 'common'])
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState<Draft>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const busy = disabled || saving
  const trimmedQuery = query.trim()
  const normalize = createSearchNormalizer(i18n.resolvedLanguage ?? i18n.language)
  const nameSearch = normalize(trimmedQuery)
  const declarationSearch = normalizeSearchText(trimmedQuery)
  const visible = trimmedQuery
    ? classes.filter(
        (definition) =>
          normalize(definition.id).includes(nameSearch) ||
          definition.styles.some((style) => normalizeSearchText(style).includes(declarationSearch)),
      )
    : classes
  const existing = draft && classes.find((definition) => definition.id === draft.id.trim())
  const creating = draft?.original === undefined
  const duplicate = creating && !!existing
  const stale = draft && !creating && (!existing || sourceDeclarations(existing) !== draft.original)
  const canSave = Boolean(
    draft?.id.trim() &&
    draft.declarations.trim() &&
    draft.declarations !== draft.original &&
    !busy &&
    !duplicate &&
    !stale,
  )

  const open = (definition?: MermaidFlowClassReading) => {
    setFailed(false)
    const source = definition && sourceDeclarations(definition)
    setDraft({ id: definition?.id ?? '', declarations: source ?? '', original: source })
  }
  const save = async () => {
    if (!draft || !canSave) {
      return
    }
    setSaving(true)
    setFailed(false)
    try {
      if (await edit(setMermaidFlowClassDefinition(draft.id.trim(), draft.declarations))) {
        setDraft(undefined)
      } else {
        setFailed(true)
      }
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <details className="mb-3 min-w-0 text-xs" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">
        {t('mermaidFlowStylesCount', { count: classes.length })}
      </summary>
      {expanded && (
        <div className="mt-1 grid gap-1">
          {!draft && (
            <button
              type="button"
              className={`${buttonClass} justify-self-start`}
              disabled={busy}
              onClick={() => open()}
            >
              + {t('mermaidFlowAddStyle')}
            </button>
          )}
          {draft && (
            <div className="border-border grid min-w-0 gap-1.5 rounded border p-2">
              <label className="grid gap-0.5">
                {t('mermaidFlowClassName')}
                <input
                  className={`${fieldClass} font-mono`}
                  autoFocus={creating}
                  spellCheck={false}
                  value={draft.id}
                  readOnly={!creating}
                  disabled={busy}
                  aria-invalid={duplicate || undefined}
                  onChange={(event) => {
                    setFailed(false)
                    setDraft({ ...draft, id: event.target.value })
                  }}
                />
              </label>
              <label className="grid gap-0.5">
                {t('mermaidFlowStyleDeclarations')}
                <textarea
                  autoFocus={!creating}
                  className={`${fieldClass} resize-y font-mono`}
                  rows={2}
                  spellCheck={false}
                  value={draft.declarations}
                  disabled={busy}
                  placeholder="fill:#e3f2fd,stroke:#1565c0"
                  onChange={(event) => {
                    setFailed(false)
                    setDraft({ ...draft, declarations: event.target.value })
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
                      event.preventDefault()
                      event.stopPropagation()
                      void save()
                    }
                  }}
                />
              </label>
              {duplicate && (
                <p className="text-danger" role="status">
                  {t('mermaidFlowStyleExists')}
                </p>
              )}
              {stale && !saving && (
                <p className="text-danger" role="status">
                  {t('mermaidFlowStyleChanged')}
                </p>
              )}
              {failed && !stale && (
                <p className="text-danger" role="status">
                  {t('mermaidFlowStyleSaveFailed')}
                </p>
              )}
              <div className="flex gap-1">
                <button type="button" className={buttonClass} disabled={!canSave} onClick={() => void save()}>
                  {t(creating ? 'mermaidFlowCreateStyle' : 'mermaidFlowSaveStyle')}
                </button>
                <button type="button" className={buttonClass} disabled={saving} onClick={() => setDraft(undefined)}>
                  {t('common:cancel')}
                </button>
              </div>
            </div>
          )}
          {visible.length > 0 && (
            <ul className="m-0 list-none space-y-1 p-0">
              {visible.map((definition) => (
                <li
                  className="border-border flex min-w-0 items-center gap-1 rounded border px-1.5 py-1"
                  key={definition.id}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-mono font-medium break-words">{definition.id}</div>
                    <code className="text-passive-1 block break-all">{sourceDeclarations(definition)}</code>
                  </div>
                  <button
                    type="button"
                    className="hover:bg-contrast rounded p-1 disabled:opacity-50"
                    disabled={busy || !!draft}
                    aria-label={t('mermaidFlowEditStyleById', { id: definition.id })}
                    title={t('mermaidFlowEditStyle')}
                    onClick={() => open(definition)}
                  >
                    <Icon type="pencil" size="small" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {trimmedQuery && classes.length > 0 && !visible.length && (
            <p className="text-passive-1">{t('mermaidFlowNoMatchingStyles')}</p>
          )}
        </div>
      )}
    </details>
  )
}
