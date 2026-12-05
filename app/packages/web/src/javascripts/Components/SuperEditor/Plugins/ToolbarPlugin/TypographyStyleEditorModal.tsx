/**
 * Standard Red Notes: Typography Profiles popup style editor.
 *
 * A modal to FULLY edit the per-block styles of the ACTIVE typography profile,
 * with a live, truthful preview. Layout:
 *   - Left: block-type selector — the preview-square grid (each square is a
 *     live preview of that block under the profile being edited); selecting a
 *     square loads its editable `BlockStyle`.
 *   - Right/top: a live `BlockStylePreview` re-rendering on every change.
 *   - Right/body: GROUPED, progressive controls (Typography, Colour,
 *     Spacing & Indent, Alignment, Box/Border for quote/code, List for lists).
 *     All controls are OPTIONAL — an empty value means "inherit".
 *   - Footer: Cancel (discard) / Save (persist).
 *
 * Which profile: the currently ACTIVE profile (`resolveActiveTypographyProfile`).
 * Save writes the edited blocks back and persists via
 * `application.setPreference(PrefKey.TypographyProfiles, …)`, which NoteView's
 * `usePreference` already reacts to → live re-apply across editor/read/preview.
 *
 * Reuse: the profile model + `blockStyleToInlineStyle`/`resolveActiveTypographyProfile`;
 * `BlockStylePreview` + `GALLERY_BLOCKS`; `blockFormatting` presets;
 * `editorFont` grammar (font family); the shared `Modal`/`ModalOverlay`,
 * `Dropdown`, and native colour-swatch inputs. Sanitisation +
 * profile-write live in `Utils/typographyProfileEditor`.
 */
import {
  createContext,
  CSSProperties,
  type PointerEvent,
  ReactNode,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { classNames, PrefKey } from '@standardnotes/snjs'
import {
  DEFAULT_TYPOGRAPHY_PROFILE,
  type BlockStyle,
  type BlockTypeKey,
  type TypographyProfile,
} from '@standardnotes/models'
import { useApplication } from '@/Components/ApplicationProvider'
import usePreference from '@/Hooks/usePreference'
import Icon from '@/Components/Icon/Icon'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import Dropdown from '@/Components/Dropdown/Dropdown'
import {
  blockStyleToInlineStyle,
  getProfileBlockStyle,
  resolveActiveTypographyProfile,
} from '@/Utils/typographyProfiles'
import { sanitizeBlockStyle, setProfileBlocks } from '@/Utils/typographyProfileEditor'
import { BlockStylePreview } from './BlockStyleGallery'
import {
  moveGalleryKeyTo,
  orderGalleryBlocks,
  reorderGalleryKeys,
  type GalleryBlockDescriptor,
} from './typographyGallery'
import { INDENT_STEP, LINE_HEIGHT_PRESETS, SPACING_PRESETS } from './blockFormatting'

type DraftBlocks = Partial<Record<BlockTypeKey, BlockStyle>>

/** Deep-copy a profile's block map so editing never mutates the pref object. */
const cloneBlocks = (profile: TypographyProfile | null): DraftBlocks => {
  const clone: DraftBlocks = {}
  if (!profile) {
    return clone
  }
  for (const key of Object.keys(profile.blocks) as BlockTypeKey[]) {
    const style = getProfileBlockStyle(profile, key)
    if (style) {
      clone[key] = { ...style }
    }
  }
  return clone
}

/* -------------------------------------------------------------- primitives */

const FieldInputId = createContext<string | undefined>(undefined)

const Field = ({ label, children }: { label: string; children: ReactNode }) => {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id + '-label'} className="flex items-center justify-between gap-3 py-1">
      <label id={id + '-label'} htmlFor={id} className="text-text flex-shrink-0 text-sm">
        {label}
      </label>
      <span className="flex min-w-0 items-center gap-1.5">
        <FieldInputId.Provider value={id}>{children}</FieldInputId.Provider>
      </span>
    </div>
  )
}

/** A free-text CSS value input; empty string = inherit. */
const TextControl = ({
  value,
  placeholder,
  onChange,
}: {
  value: string
  placeholder?: string
  onChange: (value: string) => void
}) => {
  const { t } = useTranslation('editor')
  const id = useContext(FieldInputId)
  return (
    <input
      id={id}
      type="text"
      value={value}
      placeholder={placeholder ?? t('styleEditorInherit')}
      onChange={(event) => onChange(event.target.value)}
      className="border-border bg-default text-text focus:border-info w-40 min-w-0 rounded border px-2 py-1 text-sm focus:outline-none"
    />
  )
}

/** A text value with quick preset chips (spacing / line-height / indent). */
const PresetControl = ({
  value,
  presets,
  placeholder,
  onChange,
}: {
  value: string
  presets: readonly string[]
  placeholder?: string
  onChange: (value: string) => void
}) => (
  <span className="flex items-center gap-1">
    <span className="hidden flex-wrap gap-1 md:flex">
      {presets.map((preset) => (
        <button
          key={preset}
          type="button"
          onClick={() => onChange(preset)}
          className={classNames(
            'rounded border px-1.5 py-0.5 text-xs',
            value.trim() === preset
              ? 'border-info bg-info text-info-contrast'
              : 'border-border text-passive-0 hover:bg-contrast',
          )}
        >
          {preset}
        </button>
      ))}
    </span>
    <TextControl value={value} placeholder={placeholder} onChange={onChange} />
  </span>
)

/** A colour value: a native swatch (writes hex) plus a text input (accepts var()). */
const ColorControl = ({
  value,
  label,
  onChange,
}: {
  value: string
  label: string
  onChange: (value: string) => void
}) => {
  const { t } = useTranslation('editor')
  // The native picker only understands hex; fall back to black when the current
  // value is a var()/keyword so the swatch is still usable.
  const swatchValue = /^#[0-9a-fA-F]{3,8}$/.test(value.trim()) ? value.trim() : '#000000'
  return (
    <span className="flex items-center gap-1.5">
      <input
        type="color"
        aria-label={t('styleEditorSwatch', { field: label })}
        value={swatchValue}
        onChange={(event) => onChange(event.target.value)}
        className="border-border h-7 w-8 flex-shrink-0 cursor-pointer rounded border bg-transparent p-0"
      />
      <TextControl value={value} onChange={onChange} />
    </span>
  )
}

/** A dropdown for enumerated properties. The first item (value '') = inherit. */
const SelectControl = ({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: string
  items: readonly Choice[]
  onChange: (value: string) => void
}) => {
  const { t } = useTranslation('editor')
  return (
    <Dropdown
      label={label}
      value={value}
      items={items.map(([value, key]) => ({
        value,
        label: !key ? value : value === '400' || value === '700' ? `${value} (${t(key)})` : t(key),
      }))}
      onChange={onChange}
      showLabel
      fullWidth
      popoverPlacement="bottom"
      classNameOverride={{
        wrapper: 'text-text flex items-center justify-between gap-3 py-1 text-sm',
        button: '!w-40 !min-w-0 !py-1 !text-sm',
      }}
    />
  )
}

/** A collapsible group of related controls. */
const Group = ({ title, defaultOpen, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) => {
  const [open, setOpen] = useState(Boolean(defaultOpen))
  return (
    <div className="border-border border-b">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="text-text hover:bg-contrast flex w-full items-center justify-between px-3 py-2 text-start text-sm font-semibold"
      >
        {title}
        <Icon type="chevron-down" size="small" className={classNames('text-passive-1', open ? 'rotate-180' : '')} />
      </button>
      {open && <div className="px-3 pb-3">{children}</div>}
    </div>
  )
}

/* ----------------------------------------------------------- select option sets */

type Choice = readonly [value: string, labelKey?: string]
const inherit: Choice = ['', 'styleEditorInherit']
const FONT_WEIGHT_ITEMS: Choice[] = [
  inherit,
  ['300'],
  ['400', 'normal'],
  ['500'],
  ['600'],
  ['700', 'bold'],
  ['800'],
  ['900'],
]
const FONT_STYLE_ITEMS: Choice[] = [inherit, ['normal', 'normal'], ['italic', 'italic']]
const TEXT_TRANSFORM_ITEMS: Choice[] = [
  inherit,
  ['none', 'none'],
  ['uppercase', 'uppercase'],
  ['lowercase', 'lowercase'],
  ['capitalize', 'styleEditorCapitalize'],
]
const TEXT_ALIGN_ITEMS: Choice[] = [
  inherit,
  ['left', 'layoutBandAlign_left'],
  ['center', 'tocCenter'],
  ['right', 'layoutBandAlign_right'],
  ['justify', 'justify'],
]
const BORDER_STYLE_ITEMS: Choice[] = [
  inherit,
  ['solid', 'styleEditorSolid'],
  ['dashed', 'styleEditorDashed'],
  ['dotted', 'styleEditorDotted'],
  ['double', 'styleEditorDouble'],
  ['none', 'none'],
]
const BORDER_SIDE_ITEMS: Choice[] = [
  ['all', 'styleEditorAllSides'],
  ['inline-start', 'styleEditorStart'],
  ['inline-end', 'styleEditorEnd'],
  ['left', 'layoutBandAlign_left'],
  ['right', 'layoutBandAlign_right'],
  ['top', 'styleEditorTop'],
  ['bottom', 'styleEditorBottom'],
]
const LIST_MARKER_ITEMS: Choice[] = [
  inherit,
  ['disc', 'styleEditorDisc'],
  ['circle', 'styleEditorCircle'],
  ['square', 'styleEditorSquare'],
  ['decimal', 'styleEditorDecimal'],
  ['lower-alpha', 'styleEditorLowerAlpha'],
  ['upper-alpha', 'styleEditorUpperAlpha'],
  ['lower-roman', 'styleEditorLowerRoman'],
  ['upper-roman', 'styleEditorUpperRoman'],
  ['none', 'none'],
]

const galleryText: Partial<Record<BlockTypeKey, [string, string?]>> = {
  paragraph: ['normal', 'styleEditorBodySample'],
  normalSpaced: ['styleEditorSpaced', 'styleEditorSpacedSample'],
  title: ['notes:title'],
  accented: ['styleEditorAccented', 'styleEditorAccentSample'],
  strong: ['styleEditorStrong', 'styleEditorStrongSample'],
  emphasis: ['styleEditorEmphasis', 'styleEditorEmphasisSample'],
  quote: ['quote', 'styleEditorQuoteSample'],
  code: ['codeBlock'],
  bulletList: ['bulleted', 'styleEditorBulletSample'],
  numberedList: ['numbered', 'styleEditorNumberSample'],
  checkList: ['ribbonGroup_checklist', 'checklistItem'],
}

function localizeGalleryBlock(descriptor: GalleryBlockDescriptor, t: TFunction): GalleryBlockDescriptor {
  const keys = galleryText[descriptor.key]
  if (!keys && !/^h[1-6]$/.test(descriptor.key)) {
    return descriptor
  }
  const label = keys ? t(keys[0]) : t('contextHeadingNumber', { level: descriptor.key.slice(1) })
  const sample = keys?.[1] ? t(keys[1]) : descriptor.key === 'code' ? descriptor.sample : label
  return { ...descriptor, label, sample }
}

const isBoxBlock = (key: BlockTypeKey): boolean => key === 'quote' || key === 'code' || key === 'callout'
const isListBlock = (key: BlockTypeKey): boolean =>
  key === 'bulletList' || key === 'numberedList' || key === 'checkList'

/* ------------------------------------------------------------------- content */

const ModalContent = ({ close, profileId }: { close: () => void; profileId?: string }) => {
  const { t } = useTranslation('editor')
  const application = useApplication()
  const profiles = usePreference(PrefKey.TypographyProfiles)
  const activeId = usePreference(PrefKey.ActiveTypographyProfileId)

  // The block-style gallery display order (synced pref; empty = built-in default),
  // resolved to ordered descriptors for the left selector column. Reordering is a
  // GLOBAL preference, orthogonal to `draftBlocks` and to this modal's Save/Cancel:
  // its `setPreference` writes take effect immediately and are never part of the
  // profile draft, so switching order never touches the style edits in progress.
  const galleryOrder = usePreference(PrefKey.BlockStyleGalleryOrder)
  const orderedBlocks = useMemo(
    () => orderGalleryBlocks(galleryOrder).map((block) => localizeGalleryBlock(block, t)),
    [galleryOrder, t],
  )
  const [reordering, setReordering] = useState(false)
  const reorderList = useRef<HTMLDivElement>(null)
  const dragging = useRef<{ key: BlockTypeKey; pointer: number } | undefined>(undefined)
  const [dropTarget, setDropTarget] = useState<BlockTypeKey>()
  const [orderNotice, setOrderNotice] = useState<'reset' | 'error' | { moved: BlockTypeKey; position: number }>()

  const saveOrder = async (keys: BlockTypeKey[], moved?: BlockTypeKey) => {
    try {
      await application.setPreference(PrefKey.BlockStyleGalleryOrder, keys)
      setOrderNotice(moved ? { moved, position: keys.indexOf(moved) + 1 } : 'reset')
    } catch {
      setOrderNotice('error')
    }
  }

  const targetForPointer = (event: PointerEvent<HTMLButtonElement>) => {
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-style-order-key]')
    if (row && reorderList.current?.contains(row)) {
      return orderedBlocks.find(({ key }) => key === row.dataset.styleOrderKey)?.key
    }
    return undefined
  }
  const finishDrag = (event: PointerEvent<HTMLButtonElement>, save: boolean) => {
    const source = dragging.current
    if (!source || source.pointer !== event.pointerId) {
      return
    }
    dragging.current = undefined
    setDropTarget(undefined)
    const target = save ? targetForPointer(event) : undefined
    if (target && target !== source.key) {
      const keys = orderedBlocks.map(({ key }) => key)
      void saveOrder(moveGalleryKeyTo(keys, source.key, target), source.key)
    }
  }

  const moveBlock = (key: BlockTypeKey, direction: -1 | 1): void => {
    const orderedKeys = orderedBlocks.map((descriptor) => descriptor.key)
    void saveOrder(reorderGalleryKeys(orderedKeys, key, direction), key)
  }
  const resetOrder = (): void => {
    void saveOrder([])
  }

  // The profile being edited: an explicit `profileId` (P4 — edit ANY profile from
  // Settings) when given, otherwise the ACTIVE profile (P3 — in-editor button).
  const targetProfile: TypographyProfile | null = useMemo(
    () =>
      (profileId ? profiles?.find((p) => p.id === profileId) : undefined) ??
      resolveActiveTypographyProfile(profiles, activeId),
    [profiles, activeId, profileId],
  )

  const [draftBlocks, setDraftBlocks] = useState<DraftBlocks>(() => cloneBlocks(targetProfile))
  const [selectedKey, setSelectedKey] = useState<BlockTypeKey>('paragraph')

  const selectedDescriptor = orderedBlocks.find((descriptor) => descriptor.key === selectedKey) ?? orderedBlocks[0]
  const draft = draftBlocks[selectedKey] ?? {}

  const inlineFor = (key: BlockTypeKey): CSSProperties => {
    // Layer the built-in `baseStyle` (paragraph-variant identity) under the draft
    // so a variant previews correctly before the user overrides anything — the
    // same merge used at apply time and in the toolbar gallery squares.
    const base = orderedBlocks.find((descriptor) => descriptor.key === key)?.baseStyle ?? {}
    return blockStyleToInlineStyle(sanitizeBlockStyle({ ...base, ...draftBlocks[key] })) as CSSProperties
  }

  const setField = (prop: keyof BlockStyle, value: string): void => {
    setDraftBlocks((prev) => {
      // Edit through a string-map view: `prop` spans a key union (incl. the
      // borderSide enum), which TS won't let us assign a plain string to directly.
      const current = { ...(prev[selectedKey] ?? {}) } as Record<string, string>
      if (value.trim() === '') {
        delete current[prop]
      } else {
        current[prop] = value
      }
      return { ...prev, [selectedKey]: current as BlockStyle }
    })
  }

  const get = (prop: keyof BlockStyle): string => (draft[prop] as string | undefined) ?? ''

  const onSave = (): void => {
    if (!targetProfile) {
      close()
      return
    }
    const updated = setProfileBlocks(profiles, targetProfile.id, draftBlocks)
    void application.setPreference(PrefKey.TypographyProfiles, updated)
    close()
  }

  return (
    <Modal
      title={t('styleEditorTitle', {
        name:
          !targetProfile ||
          (targetProfile.id === DEFAULT_TYPOGRAPHY_PROFILE.id && targetProfile.name === DEFAULT_TYPOGRAPHY_PROFILE.name)
            ? t('multilevelLevelDefault')
            : targetProfile.name,
      })}
      close={close}
      className="p-0"
      actions={[
        { label: t('common:cancel'), type: 'cancel', onClick: close, mobileSlot: 'left' },
        { label: t('common:save'), type: 'primary', onClick: onSave, mobileSlot: 'right' },
      ]}
    >
      <div className="md:divide-border flex flex-col md:flex-row md:divide-x">
        {/* Left: block-type selector (P2 preview squares, now live on the draft),
            in the user's saved gallery order. A "Reorder" toggle swaps the grid
            for a draggable list that writes the global order
            pref immediately (independent of this modal's Save/Cancel). */}
        <div className="border-border flex-shrink-0 border-b p-2 md:w-52 md:border-b-0">
          <div className="mb-1 flex items-center justify-between gap-2 px-1">
            <span className="text-passive-1 text-xs">{t('styleEditorBlockType')}</span>
            <button
              type="button"
              aria-pressed={reordering}
              onClick={() => setReordering((prev) => !prev)}
              className={classNames(
                'flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs transition-colors duration-75',
                reordering
                  ? 'border-info bg-info text-info-contrast'
                  : 'border-border text-passive-0 hover:bg-contrast',
              )}
            >
              <Icon type="arrows-vertical" size="custom" className="h-3.5 w-3.5 flex-shrink-0" />
              {reordering ? t('doneReordering') : t('reorderBlockStyles')}
            </button>
          </div>
          {reordering ? (
            <div ref={reorderList} className="flex flex-col gap-1">
              <span role="status" className={orderNotice === 'error' ? 'text-danger text-xs' : 'sr-only'}>
                {orderNotice === 'reset'
                  ? t('styleEditorOrderReset')
                  : orderNotice === 'error'
                    ? t('styleEditorOrderFailed')
                    : orderNotice &&
                      t('styleEditorMoved', {
                        style: orderedBlocks.find(({ key }) => key === orderNotice.moved)?.label,
                        position: orderNotice.position,
                        total: orderedBlocks.length,
                      })}
              </span>
              {orderedBlocks.map((descriptor, index) => (
                <div
                  key={descriptor.key}
                  data-style-order-key={descriptor.key}
                  className={classNames(
                    'bg-default flex items-center gap-1 rounded border px-2 py-1',
                    dropTarget === descriptor.key ? 'border-info' : 'border-border',
                  )}
                >
                  <button
                    type="button"
                    aria-label={t('dragBlockStyle', {
                      style: descriptor.label,
                      defaultValue: 'Drag {{style}} to reorder',
                    })}
                    title={t('dragBlockStyle', { style: descriptor.label, defaultValue: 'Drag {{style}} to reorder' })}
                    className="text-passive-1 hover:bg-contrast cursor-grab touch-none rounded p-0.5 active:cursor-grabbing"
                    onPointerDown={(event) => {
                      if (event.button !== 0 || dragging.current) {
                        return
                      }
                      event.currentTarget.setPointerCapture(event.pointerId)
                      dragging.current = { key: descriptor.key, pointer: event.pointerId }
                      setDropTarget(descriptor.key)
                    }}
                    onPointerMove={(event) => {
                      if (dragging.current?.pointer === event.pointerId) {
                        setDropTarget(targetForPointer(event))
                      }
                    }}
                    onPointerUp={(event) => finishDrag(event, true)}
                    onPointerCancel={(event) => finishDrag(event, false)}
                    onLostPointerCapture={(event) => finishDrag(event, false)}
                  >
                    <Icon type="arrows-vertical" size="custom" className="h-4 w-4" />
                  </button>
                  <Icon type={descriptor.iconName} size="custom" className="text-passive-1 h-3.5 w-3.5 flex-shrink-0" />
                  <span className="text-text min-w-0 flex-grow overflow-hidden text-xs text-ellipsis whitespace-nowrap">
                    {descriptor.label}
                  </span>
                  <button
                    type="button"
                    aria-label={`${descriptor.label} · ${t('moveBlockStyleUp')}`}
                    title={t('moveBlockStyleUp')}
                    disabled={index === 0}
                    onClick={() => moveBlock(descriptor.key, -1)}
                    className="text-passive-1 hover:bg-contrast flex-shrink-0 rounded p-0.5 disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <Icon type="chevron-up" size="custom" className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${descriptor.label} · ${t('moveBlockStyleDown')}`}
                    title={t('moveBlockStyleDown')}
                    disabled={index === orderedBlocks.length - 1}
                    onClick={() => moveBlock(descriptor.key, 1)}
                    className="text-passive-1 hover:bg-contrast flex-shrink-0 rounded p-0.5 disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <Icon type="chevron-down" size="custom" className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={resetOrder}
                className="border-border text-passive-0 hover:bg-contrast mt-1 rounded border px-2 py-1 text-xs"
              >
                {t('resetBlockStyleOrder')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 md:grid-cols-2">
              {orderedBlocks.map((descriptor) => (
                <button
                  key={descriptor.key}
                  type="button"
                  aria-label={descriptor.label}
                  aria-pressed={descriptor.key === selectedKey}
                  onClick={() => setSelectedKey(descriptor.key)}
                  className={classNames(
                    'flex flex-col items-stretch gap-1 rounded border p-1.5 transition-colors duration-75 select-none',
                    descriptor.key === selectedKey
                      ? 'border-info bg-contrast'
                      : 'border-border bg-default hover:border-info',
                  )}
                >
                  <div
                    className="flex h-10 items-center overflow-hidden rounded-sm px-1.5"
                    style={{
                      backgroundColor: 'var(--sn-stylekit-editor-background-color)',
                      color: 'var(--sn-stylekit-editor-foreground-color)',
                    }}
                  >
                    <BlockStylePreview descriptor={descriptor} style={inlineFor(descriptor.key)} />
                  </div>
                  <span className="flex items-center gap-1 overflow-hidden">
                    <Icon
                      type={descriptor.iconName}
                      size="custom"
                      className="text-passive-1 h-3.5 w-3.5 flex-shrink-0"
                    />
                    <span className="text-passive-0 overflow-hidden text-[0.65rem] leading-none text-ellipsis whitespace-nowrap">
                      {descriptor.label}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: live preview + grouped controls for the selected block. */}
        <div className="flex min-w-0 flex-grow flex-col">
          <div className="border-border border-b p-3">
            <div className="text-passive-1 mb-1 text-xs">
              {t('styleEditorPreview', { style: selectedDescriptor.label })}
            </div>
            <div
              className="flex min-h-16 items-center overflow-hidden rounded px-3 py-2"
              style={{
                backgroundColor: 'var(--sn-stylekit-editor-background-color)',
                color: 'var(--sn-stylekit-editor-foreground-color)',
              }}
            >
              <BlockStylePreview descriptor={selectedDescriptor} style={inlineFor(selectedKey)} />
            </div>
          </div>

          <div className="min-h-0 flex-grow overflow-y-auto">
            <Group title={t('typographyTitle')} defaultOpen>
              <Field label={t('fontFamily')}>
                <TextControl
                  value={get('fontFamily')}
                  placeholder={t('styleEditorExample', { value: 'Georgia, serif · google:Inter' })}
                  onChange={(v) => setField('fontFamily', v)}
                />
              </Field>
              <Field label={t('fontSize')}>
                <TextControl
                  value={get('fontSize')}
                  placeholder={t('styleEditorExample', { value: '1rem, 18px' })}
                  onChange={(v) => setField('fontSize', v)}
                />
              </Field>
              <SelectControl
                label={t('styleEditorWeight')}
                value={get('fontWeight')}
                items={FONT_WEIGHT_ITEMS}
                onChange={(v) => setField('fontWeight', v)}
              />
              <SelectControl
                label={t('styleEditorFontStyle')}
                value={get('fontStyle')}
                items={FONT_STYLE_ITEMS}
                onChange={(v) => setField('fontStyle', v)}
              />
              <Field label={t('styleEditorLetterSpacing')}>
                <TextControl
                  value={get('letterSpacing')}
                  placeholder={t('styleEditorExample', { value: '0.02em' })}
                  onChange={(v) => setField('letterSpacing', v)}
                />
              </Field>
              <SelectControl
                label={t('styleEditorCase')}
                value={get('textTransform')}
                items={TEXT_TRANSFORM_ITEMS}
                onChange={(v) => setField('textTransform', v)}
              />
              <Field label={t('lineSpacing')}>
                <PresetControl
                  value={get('lineHeight')}
                  presets={LINE_HEIGHT_PRESETS}
                  placeholder={t('styleEditorExample', { value: '1.5' })}
                  onChange={(v) => setField('lineHeight', v)}
                />
              </Field>
            </Group>

            <Group title={t('notes:colorLabel')}>
              <Field label={t('textColor')}>
                <ColorControl label={t('textColor')} value={get('color')} onChange={(v) => setField('color', v)} />
              </Field>
              <Field label={t('notes:backgroundColor')}>
                <ColorControl
                  label={t('notes:backgroundColor')}
                  value={get('backgroundColor')}
                  onChange={(v) => setField('backgroundColor', v)}
                />
              </Field>
            </Group>

            <Group title={t('styleEditorSpacing')}>
              <Field label={t('spaceBefore')}>
                <PresetControl
                  value={get('marginTop')}
                  presets={SPACING_PRESETS}
                  onChange={(v) => setField('marginTop', v)}
                />
              </Field>
              <Field label={t('spaceAfter')}>
                <PresetControl
                  value={get('marginBottom')}
                  presets={SPACING_PRESETS}
                  onChange={(v) => setField('marginBottom', v)}
                />
              </Field>
              <Field label={t('styleEditorLeftIndent')}>
                <PresetControl
                  value={get('paddingLeft')}
                  presets={['0', INDENT_STEP]}
                  onChange={(v) => setField('paddingLeft', v)}
                />
              </Field>
              <Field label={t('styleEditorRightIndent')}>
                <PresetControl
                  value={get('paddingRight')}
                  presets={['0', INDENT_STEP]}
                  onChange={(v) => setField('paddingRight', v)}
                />
              </Field>
              <Field label={t('styleEditorFirstIndent')}>
                <TextControl
                  value={get('textIndent')}
                  placeholder={t('styleEditorExample', { value: '2em' })}
                  onChange={(v) => setField('textIndent', v)}
                />
              </Field>
              <Field label={t('styleEditorLeftMargin')}>
                <TextControl value={get('marginLeft')} onChange={(v) => setField('marginLeft', v)} />
              </Field>
              <Field label={t('styleEditorRightMargin')}>
                <TextControl value={get('marginRight')} onChange={(v) => setField('marginRight', v)} />
              </Field>
              <Field label={t('styleEditorStartIndent')}>
                <TextControl value={get('paddingInlineStart')} onChange={(v) => setField('paddingInlineStart', v)} />
              </Field>
              <Field label={t('styleEditorEndIndent')}>
                <TextControl value={get('paddingInlineEnd')} onChange={(v) => setField('paddingInlineEnd', v)} />
              </Field>
              <Field label={t('styleEditorStartMargin')}>
                <TextControl value={get('marginInlineStart')} onChange={(v) => setField('marginInlineStart', v)} />
              </Field>
              <Field label={t('styleEditorEndMargin')}>
                <TextControl value={get('marginInlineEnd')} onChange={(v) => setField('marginInlineEnd', v)} />
              </Field>
            </Group>

            <Group title={t('alignment')}>
              <SelectControl
                label={t('alignment')}
                value={get('textAlign')}
                items={TEXT_ALIGN_ITEMS}
                onChange={(v) => setField('textAlign', v)}
              />
            </Group>

            {isBoxBlock(selectedKey) && (
              <Group title={t('styleEditorBox')}>
                <SelectControl
                  label={t('styleEditorBorderSide')}
                  value={get('borderSide') || 'all'}
                  items={BORDER_SIDE_ITEMS}
                  onChange={(v) => setField('borderSide', v)}
                />
                <Field label={t('styleEditorBorderColor')}>
                  <ColorControl
                    label={t('styleEditorBorderColor')}
                    value={get('borderColor')}
                    onChange={(v) => setField('borderColor', v)}
                  />
                </Field>
                <Field label={t('styleEditorBorderWidth')}>
                  <TextControl
                    value={get('borderWidth')}
                    placeholder={t('styleEditorExample', { value: '4px' })}
                    onChange={(v) => setField('borderWidth', v)}
                  />
                </Field>
                <SelectControl
                  label={t('styleEditorBorderStyle')}
                  value={get('borderStyle')}
                  items={BORDER_STYLE_ITEMS}
                  onChange={(v) => setField('borderStyle', v)}
                />
                <Field label={t('styleEditorBorderRadius')}>
                  <TextControl
                    value={get('borderRadius')}
                    placeholder={t('styleEditorExample', { value: '0.25rem' })}
                    onChange={(v) => setField('borderRadius', v)}
                  />
                </Field>
                <Field label={t('styleEditorPadding')}>
                  <TextControl
                    value={get('paddingBlock')}
                    placeholder={t('styleEditorExample', { value: '1rem' })}
                    onChange={(v) => setField('paddingBlock', v)}
                  />
                </Field>
              </Group>
            )}

            {isListBlock(selectedKey) && (
              <Group title={t('listStyle')}>
                <SelectControl
                  label={t('styleEditorMarker')}
                  value={get('listMarkerStyle')}
                  items={LIST_MARKER_ITEMS}
                  onChange={(v) => setField('listMarkerStyle', v)}
                />
                <Field label={t('styleEditorMarkerColor')}>
                  <ColorControl
                    label={t('styleEditorMarkerColor')}
                    value={get('markerColor')}
                    onChange={(v) => setField('markerColor', v)}
                  />
                </Field>
              </Group>
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}

/**
 * The popup style editor. Mounted (and its draft seeded) only while open, so
 * Cancel/close discards; reopening starts fresh from the target profile.
 *
 * `profileId` selects which profile to edit: omit it (P3 in-editor button) to
 * edit the ACTIVE profile, or pass an id (P4 Settings) to edit that profile.
 */
const TypographyStyleEditorModal = ({
  isOpen,
  close,
  profileId,
}: {
  isOpen: boolean
  close: () => void
  profileId?: string
}) => (
  <ModalOverlay isOpen={isOpen} close={close} className="md:!w-auto md:max-w-[52rem]">
    <ModalContent close={close} profileId={profileId} />
  </ModalOverlay>
)

export default TypographyStyleEditorModal
