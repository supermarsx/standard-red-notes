import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { $getNodeByKey } from 'lexical'
import { Toolbar, useToolbarStore } from '@ariakit/react'
import {
  $isTableOfContentsNode,
  DEFAULT_TABLE_OF_CONTENTS_FORMAT,
  TableOfContentsFormat,
} from '../../Lexical/Nodes/TableOfContentsNode'
import {
  $noteSectionTargets,
  $readTocHeadings,
  orderTocHeadings,
  TocHeading,
  tocSibling,
} from '../../Lexical/Utils/tableOfContentsOutline'
import { changeTableOfContents, moveContentsEntry, moveContentsNoteSection } from './tableOfContentsActions'
import { RibbonGroup as Group } from './RibbonGroup'

const inputClass = 'border-border bg-default text-text min-w-0 rounded border px-1.5 py-0.5 text-xs disabled:opacity-50'

/** Full contextual ribbon, bound to one explicit index even in a multi-index note. */
export default function TableOfContentsRibbon({ nodeKey }: { nodeKey: string }) {
  const { t, i18n } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const contents = t('tocShortContents', { defaultValue: 'Contents' })
  const defaultTitle = t('tocDefaultTitle', { defaultValue: 'Table of Contents' })
  const fieldLabel = (label: string) =>
    t('tocFieldLabel', {
      defaultValue: `Contents ${label.toLowerCase()}`,
      scope: contents,
      field: i18n.language?.startsWith('en') ? label.toLowerCase() : label,
    })
  const editable = useLexicalEditable()
  const store = useToolbarStore()
  const [snapshot, setSnapshot] = useState<{
    format: TableOfContentsFormat
    headings: TocHeading[]
    sectionMoves: Record<string, [boolean, boolean]>
  } | null>(null)
  const [headingKey, setHeadingKey] = useState('')
  useEffect(() => {
    let previous = ''
    const read = () =>
      editor.getEditorState().read(() => {
        const node = $getNodeByKey(nodeKey)
        if (!$isTableOfContentsNode(node)) {
          setSnapshot(null)
          return
        }
        const format = node.getFormat()
        const headings = orderTocHeadings($readTocHeadings(), format.entryOrder).filter(
          ({ level }) => level <= format.maxLevel,
        )
        const targets = $noteSectionTargets()
        const sectionMoves: Record<string, [boolean, boolean]> = Object.fromEntries(
          headings.map(({ key }) => [key, [Boolean(targets.get(key)?.[0]), Boolean(targets.get(key)?.[1])]]),
        )
        const next = { format, headings, sectionMoves }
        const signature = JSON.stringify(next)
        if (signature !== previous) {
          previous = signature
          setSnapshot(next)
          setHeadingKey((current) => (headings.some(({ key }) => key === current) ? current : (headings[0]?.key ?? '')))
        }
      })
    read()
    return editor.registerUpdateListener(read)
  }, [editor, nodeKey])
  if (!snapshot) {
    return null
  }
  const { format, headings, sectionMoves } = snapshot
  const selected = headings.find(({ key }) => key === headingKey) ?? headings[0]
  const change = (patch: Partial<TableOfContentsFormat>) => changeTableOfContents(editor, nodeKey, patch)
  const text = (key: 'title' | 'subtitle', label: string, maxLength: number) => (
    <label className={`flex items-center justify-between gap-2 text-xs ${key === 'subtitle' ? 'row-span-2' : ''}`}>
      {label}
      {key === 'subtitle' ? (
        <textarea
          rows={2}
          aria-label={fieldLabel(t('tocSubtitle', { defaultValue: 'Subtitle' }))}
          className={`${inputClass} w-44`}
          value={format.subtitle}
          maxLength={maxLength}
          onChange={(event) => change({ subtitle: event.target.value })}
        />
      ) : (
        <input
          aria-label={fieldLabel(label)}
          className={`${inputClass} w-44`}
          value={format.title ?? defaultTitle}
          maxLength={maxLength}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      )}
    </label>
  )
  const number = (
    key: 'titleSize' | 'subtitleSize' | 'entrySize' | 'indentation' | 'entrySpacing',
    label: string,
    min: number,
    max: number,
  ) => (
    <label className="flex items-center justify-between gap-2 text-xs">
      {label}
      <input
        type="number"
        aria-label={fieldLabel(label)}
        className={`${inputClass} w-14`}
        min={min}
        max={max}
        value={format[key]}
        onChange={(event) => {
          if (event.target.value !== '') {
            change({ [key]: Number(event.target.value) })
          }
        }}
      />
    </label>
  )
  const select = (
    key: 'font' | 'alignment' | 'titleWeight' | 'appearance',
    label: string,
    values: [string, string][],
  ) => (
    <label className="flex items-center justify-between gap-2 text-xs">
      {label}
      <select
        aria-label={fieldLabel(label)}
        className={`${inputClass} max-w-32`}
        value={format[key]}
        onChange={(event) => change({ [key]: event.target.value })}
      >
        {values.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
  const check = (key: 'numbered' | 'showTitle' | 'titleItalic' | 'uppercaseTitle' | 'wrapEntries', label: string) => (
    <label className="flex items-center gap-1.5 text-xs">
      <input type="checkbox" checked={format[key]} onChange={(event) => change({ [key]: event.target.checked })} />
      {label}
    </label>
  )
  const buttonClass = `${inputClass} hover:bg-contrast disabled:cursor-not-allowed disabled:opacity-40`
  return (
    <Toolbar
      store={store}
      aria-label={t('tocTools', { defaultValue: 'Table of contents tools' })}
      data-toc-ribbon={nodeKey}
      className="super-toolbar flex w-full min-w-0 flex-none flex-nowrap items-start gap-1.5 overflow-x-auto overflow-y-hidden px-1 py-1"
      onKeyDownCapture={(event) => {
        if ((event.target as Element).closest('input, select, textarea')) {
          event.stopPropagation()
        }
      }}
    >
      <fieldset disabled={!editable} className="contents">
        <Group label={t('tocText', { defaultValue: 'Contents text' })}>
          {text('title', t('tocTitle', { defaultValue: 'Title' }), 256)}
          {text('subtitle', t('tocSubtitle', { defaultValue: 'Subtitle' }), 1000)}
          {check('showTitle', t('tocShowTitle', { defaultValue: 'Show title' }))}
        </Group>
        <Group label={t('tocTitleTypography', { defaultValue: 'Title typography' })}>
          {number('titleSize', t('tocTitleSize', { defaultValue: 'Title size' }), 8, 48)}
          {number('subtitleSize', t('tocSubtitleSize', { defaultValue: 'Subtitle size' }), 8, 32)}
          {select('titleWeight', t('tocTitleWeight', { defaultValue: 'Title weight' }), [
            ['normal', t('tocNormal', { defaultValue: 'Normal' })],
            ['semibold', t('tocSemibold', { defaultValue: 'Semibold' })],
            ['bold', t('tocBold', { defaultValue: 'Bold' })],
          ])}
          <div className="flex gap-2">
            {check('titleItalic', t('tocItalic', { defaultValue: 'Italic' }))}
            {check('uppercaseTitle', t('tocUppercaseTitle', { defaultValue: 'Uppercase title' }))}
          </div>
        </Group>
        <Group label={t('tocEntries', { defaultValue: 'Contents entries' })}>
          {select('font', t('tocFont', { defaultValue: 'Font' }), [
            ['document', t('tocDocumentFont', { defaultValue: 'Document font' })],
            ['sans', t('tocFontSans', { defaultValue: 'Sans serif' })],
            ['serif', t('tocFontSerif', { defaultValue: 'Serif' })],
            ['mono', t('tocFontMono', { defaultValue: 'Monospace' })],
          ])}
          <label className="flex items-center justify-between gap-2 text-xs">
            {t('tocHeadingDepth', { defaultValue: 'Heading depth' })}
            <select
              aria-label={fieldLabel(t('tocHeadingDepth', { defaultValue: 'Heading depth' }))}
              className={inputClass}
              value={format.maxLevel}
              onChange={(event) => change({ maxLevel: Number(event.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6].map((level) => (
                <option key={level} value={level}>
                  {level === 1
                    ? t('contextHeadingNumber', { level })
                    : t('tocHeadingDepthRange', { first: 1, last: level })}
                </option>
              ))}
            </select>
          </label>
          {number('entrySize', t('tocEntrySize', { defaultValue: 'Entry size' }), 8, 32)}
          <div className="flex gap-2">
            {check('numbered', t('tocNumbered', { defaultValue: 'Numbered' }))}
            {check('wrapEntries', t('tocWrapEntries', { defaultValue: 'Wrap entries' }))}
          </div>
        </Group>
        <Group label={t('tocAppearanceGroup', { defaultValue: 'Contents appearance' })}>
          {select('alignment', t('tocAlignment', { defaultValue: 'Alignment' }), [
            ['start', t('tocStart', { defaultValue: 'Start' })],
            ['center', t('tocCenter', { defaultValue: 'Center' })],
            ['end', t('tocEnd', { defaultValue: 'End' })],
          ])}
          {select('appearance', t('tocAppearance', { defaultValue: 'Appearance' }), [
            ['card', t('tocBorderedCard', { defaultValue: 'Bordered card' })],
            ['plain', t('tocPlainText', { defaultValue: 'Plain text' })],
          ])}
          {number('indentation', t('tocNestedIndent', { defaultValue: 'Nested heading indent' }), 0, 64)}
          {number('entrySpacing', t('tocEntrySpacing', { defaultValue: 'Entry spacing' }), 0, 24)}
        </Group>
        <Group label={t('tocColors', { defaultValue: 'Contents colors' })}>
          {(
            [
              [
                'titleColor',
                t('tocTitle', { defaultValue: 'Title' }),
                t('tocTitleColor', { defaultValue: 'Title color' }),
              ],
              [
                'subtitleColor',
                t('tocSubtitle', { defaultValue: 'Subtitle' }),
                t('tocSubtitleColor', { defaultValue: 'Subtitle color' }),
              ],
              [
                'entryColor',
                t('tocEntryLabel', { defaultValue: 'Entries' }),
                t('tocEntryColor', { defaultValue: 'Entry color' }),
              ],
            ] as const
          ).map(([key, label, color]) => (
            <label key={key} className="flex items-center justify-between gap-2 text-xs">
              {label}
              <input
                type="color"
                className="h-5 w-8 border-0 bg-transparent p-0"
                aria-label={fieldLabel(color)}
                value={format[key] || '#808080'}
                onChange={(event) => change({ [key]: event.target.value })}
              />
              <button
                type="button"
                className="text-info text-xs underline"
                aria-label={t('tocThemeApply', {
                  defaultValue: `Use theme ${color.toLowerCase()}`,
                  field: i18n.language?.startsWith('en') ? color.toLowerCase() : color,
                })}
                onClick={() => change({ [key]: '' })}
              >
                {t('tocUseTheme', { defaultValue: 'Use theme' })}
              </button>
            </label>
          ))}
          <button
            type="button"
            className={buttonClass}
            onClick={() =>
              change({
                ...DEFAULT_TABLE_OF_CONTENTS_FORMAT,
                title: format.title,
                subtitle: format.subtitle,
                entryOrder: format.entryOrder,
              })
            }
          >
            {t('tocResetFormat', { defaultValue: 'Reset formatting' })}
          </button>
        </Group>
      </fieldset>
      <Group label={t('tocOrganize', { defaultValue: 'Organize sections' })}>
        <select
          aria-label={t('tocSection', { defaultValue: 'Contents section' })}
          className={`${inputClass} max-w-64`}
          value={selected?.key ?? ''}
          disabled={!headings.length}
          onChange={(event) => setHeadingKey(event.target.value)}
        >
          {!headings.length && <option value="">{t('tocNoHeadings', { defaultValue: 'No headings found' })}</option>}
          {headings.map(({ key, text, level }) => (
            <option key={key} value={key}>
              {'  '.repeat(level - 1)}
              {text}
            </option>
          ))}
        </select>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span>{t('tocOrder', { defaultValue: 'Contents order' })}</span>
          <div className="flex gap-1">
            {([-1, 1] as const).map((direction) => (
              <button
                key={direction}
                type="button"
                aria-label={
                  direction < 0
                    ? t('tocEntryUp', { defaultValue: 'Move contents entry up' })
                    : t('tocEntryDown', { defaultValue: 'Move contents entry down' })
                }
                title={t('tocEntryHint', {
                  defaultValue: 'Move this entry and its nested entries in this contents block.',
                })}
                className={`${buttonClass} w-8`}
                disabled={!editable || !selected || !tocSibling(headings, selected.key, direction)}
                onClick={() => selected && moveContentsEntry(editor, nodeKey, selected.key, direction)}
              >
                {direction < 0 ? '↑' : '↓'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span>{t('tocNoteSection', { defaultValue: 'Note section' })}</span>
          <div className="flex gap-1">
            {([-1, 1] as const).map((direction, index) => (
              <button
                key={direction}
                type="button"
                aria-label={
                  direction < 0
                    ? t('tocSectionUp', { defaultValue: 'Move note section up' })
                    : t('tocSectionDown', { defaultValue: 'Move note section down' })
                }
                title={t('tocSectionHint', {
                  defaultValue: 'Move this heading, its body, and nested subsections in the note.',
                })}
                className={`${buttonClass} w-8`}
                disabled={!editable || !selected || !sectionMoves[selected.key]?.[index]}
                onClick={() => selected && moveContentsNoteSection(editor, nodeKey, selected.key, direction)}
              >
                {direction < 0 ? '↑' : '↓'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            className={buttonClass}
            disabled={!editable || !format.entryOrder.length}
            onClick={() => change({ entryOrder: [] })}
          >
            {t('tocFollowOrder', { defaultValue: 'Follow note order' })}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={!selected}
            onClick={() => {
              if (selected) {
                editor.getElementByKey(selected.key)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            }}
          >
            {t('tocGoSection', { defaultValue: 'Go to section' })}
          </button>
        </div>
      </Group>
    </Toolbar>
  )
}
