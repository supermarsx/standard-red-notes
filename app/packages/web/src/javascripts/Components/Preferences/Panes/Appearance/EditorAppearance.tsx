import { WebApplication } from '@/Application/WebApplication'
import Dropdown from '@/Components/Dropdown/Dropdown'
import Icon from '@/Components/Icon/Icon'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Switch from '@/Components/Switch/Switch'
import {
  classNames,
  EditorFontSize,
  EditorLineHeight,
  LocalPrefKey,
  PrefKey,
  SuperToolbarIconSize,
} from '@standardrednotes/snjs'
import { ChangeEventHandler, useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Subtitle, Title, Text } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { CHANGE_EDITOR_WIDTH_COMMAND } from '@standardrednotes/ui-services'
import usePreference, { useLocalPreference } from '../../../../Hooks/usePreference'
import {
  BuiltInEditorFonts,
  BundledEditorFonts,
  findBundledEditorFont,
  getPrimaryFontFamily,
  isLocalFontAccessSupported,
  LocalFontEntry,
  queryLocalFonts,
} from '@/Utils/editorFont'

type Props = {
  application: WebApplication
}

const inputClasses = classNames(
  'w-full min-w-55 rounded border border-solid border-passive-3 bg-default px-2 py-1.5 text-base md:w-auto md:translucent-ui:bg-transparent lg:text-sm',
  'focus-within:ring-2 focus-within:ring-info',
)

type FontMode = 'default' | 'builtin' | 'local' | 'bundled'

const fontCategoryKeys = {
  System: 'editorAppearanceSystem',
  'Sans-serif': 'editor:tocFontSans',
  Serif: 'editor:tocFontSerif',
  Monospace: 'editor:tocFontMono',
  Handwriting: 'editorAppearanceHandwriting',
} as const

const EditorFontSelector = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'editor'])
  const language = i18n.resolvedLanguage
  const fontFamily = usePreference(PrefKey.EditorFontFamily)

  const setFontFamily = useCallback(
    (value: string) => {
      void application.setPreference(PrefKey.EditorFontFamily, value)
    },
    [application],
  )

  const localFontsSupported = useMemo(() => isLocalFontAccessSupported(), [])

  const [localFonts, setLocalFonts] = useState<LocalFontEntry[]>([])
  const [localFontsLoaded, setLocalFontsLoaded] = useState(false)

  /**
   * The bundled catalog entry this stored value refers to, if any. Covers a
   * stack we wrote (`'Inter', sans-serif`), a bare family name, and a LEGACY
   * `google:Inter` from before the fonts were self-hosted — all three land on
   * the same picker entry, so an existing preference opens on its real font
   * rather than on an empty text box.
   */
  const bundledSelection = useMemo(() => findBundledEditorFont(getPrimaryFontFamily(fontFamily)), [fontFamily])

  // Derive the initial UI mode from the stored value.
  const initialMode: FontMode = useMemo(() => {
    if (!fontFamily) {
      return 'default'
    }
    if (bundledSelection) {
      return 'bundled'
    }
    const matchesBuiltIn = Object.values(BuiltInEditorFonts).includes(
      fontFamily as (typeof BuiltInEditorFonts)[keyof typeof BuiltInEditorFonts],
    )
    return matchesBuiltIn ? 'builtin' : 'local'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [mode, setMode] = useState<FontMode>(initialMode)
  const [bundledFontInput, setBundledFontInput] = useState(bundledSelection?.css ?? BundledEditorFonts[0]?.css ?? '')
  const [localFontInput, setLocalFontInput] = useState(bundledSelection || !fontFamily ? '' : fontFamily)

  const modeOptions = [
    { label: t('editorAppearanceThemeDefault'), value: 'default' },
    { label: t('editorAppearanceBuiltIn'), value: 'builtin' },
    { label: t('editorAppearanceLocal'), value: 'local' },
    { label: t('editorAppearanceBundled'), value: 'bundled' },
  ]

  /**
   * The self-hosted families, labelled with their category so the flat dropdown
   * still reads as grouped. Derived from the catalog, so a font added to the
   * bundle appears here without touching this file.
   */
  const bundledFontOptions = useMemo(
    () =>
      BundledEditorFonts.filter((font): font is typeof font & { css: string } => Boolean(font.css))
        .sort((a, b) => a.name.localeCompare(b.name, language))
        .map((font) => ({
          label: t('editorAppearanceFontOption', { family: font.name, category: t(fontCategoryKeys[font.category]) }),
          value: font.css,
        })),
    [language, t],
  )

  const builtInOptions = [
    { label: t('editor:tocFontSans'), value: BuiltInEditorFonts.Sans },
    { label: t('editor:tocFontSerif'), value: BuiltInEditorFonts.Serif },
    { label: t('editor:tocFontMono'), value: BuiltInEditorFonts.Monospace },
  ]

  const handleModeChange = useCallback(
    (value: string) => {
      const nextMode = value as FontMode
      setMode(nextMode)
      if (nextMode === 'default') {
        setFontFamily('')
      } else if (nextMode === 'builtin') {
        setFontFamily(BuiltInEditorFonts.Sans)
      } else if (nextMode === 'local') {
        setFontFamily(localFontInput.trim())
      } else if (nextMode === 'bundled') {
        setFontFamily(bundledFontInput)
      }
    },
    [bundledFontInput, localFontInput, setFontFamily],
  )

  const handleBundledFontChange = useCallback(
    (value: string) => {
      setBundledFontInput(value)
      setFontFamily(value)
    },
    [setFontFamily],
  )

  const loadLocalFonts = useCallback(async () => {
    const fonts = await queryLocalFonts()
    setLocalFonts(fonts)
    setLocalFontsLoaded(true)
  }, [])

  // If the user lands on local mode and the API is supported, offer the list.
  useEffect(() => {
    if (mode === 'local' && localFontsSupported && !localFontsLoaded) {
      void loadLocalFonts()
    }
  }, [mode, localFontsSupported, localFontsLoaded, loadLocalFonts])

  const handleLocalInputChange: ChangeEventHandler<HTMLInputElement> = (event) => {
    const value = event.currentTarget.value
    setLocalFontInput(value)
    setFontFamily(value.trim())
  }

  const handleLocalDropdownChange = useCallback(
    (value: string) => {
      setLocalFontInput(value)
      setFontFamily(value)
    },
    [setFontFamily],
  )

  const localFontDropdownOptions = useMemo(
    () => localFonts.map((font) => ({ label: font.family, value: font.family })),
    [localFonts],
  )

  const builtInValue = builtInOptions.some((option) => option.value === fontFamily)
    ? fontFamily
    : BuiltInEditorFonts.Sans

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('editorAppearanceFont')}</Title>
        <div className="mt-2">
          <Subtitle>{t('editor:fontFamily')}</Subtitle>
          <Text>{t('editorAppearanceFontHelp')}</Text>
          <div className="mt-2">
            <Dropdown
              label={t('editorAppearanceFontSource')}
              items={modeOptions}
              value={mode}
              onChange={handleModeChange}
            />
          </div>

          {mode === 'builtin' && (
            <div className="mt-2">
              <Dropdown
                label={t('editorAppearanceBuiltIn')}
                items={builtInOptions}
                value={builtInValue}
                onChange={setFontFamily}
              />
            </div>
          )}

          {mode === 'local' && (
            <div className="mt-2 flex flex-col gap-2">
              {localFontsSupported && localFontDropdownOptions.length > 0 && (
                <Dropdown
                  label={t('editorAppearanceInstalledFont')}
                  items={localFontDropdownOptions}
                  value={localFontInput}
                  onChange={handleLocalDropdownChange}
                />
              )}
              <input
                className={inputClasses}
                aria-label={t('editorAppearanceLocalFontName')}
                placeholder={t('editorAppearanceLocalPlaceholder')}
                value={localFontInput}
                onChange={handleLocalInputChange}
                spellCheck={false}
              />
              <Text>
                {!localFontsSupported
                  ? t('editorAppearanceLocalUnsupported')
                  : localFontDropdownOptions.length > 0
                    ? t('editorAppearanceLocalHelp')
                    : t('editorAppearanceLocalManual')}
              </Text>
            </div>
          )}

          {mode === 'bundled' && (
            <div className="mt-2 flex flex-col gap-2">
              <Dropdown
                label={t('editorAppearanceBundled')}
                items={bundledFontOptions}
                value={bundledFontInput}
                onChange={handleBundledFontChange}
              />
              <Text>{t('editorAppearanceBundledHelp', { count: BundledEditorFonts.length })}</Text>
            </div>
          )}
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

const EditorDefaults = ({ application }: Props) => {
  const { t } = useTranslation(['settings', 'editor', 'notes'])
  const [lineHeight, setLineHeight] = useLocalPreference(LocalPrefKey.EditorLineHeight)

  const handleLineHeightChange = (value: string) => {
    setLineHeight(value as EditorLineHeight)
  }

  const lineHeightDropdownOptions = useMemo(
    () =>
      Object.values(EditorLineHeight).map((lineHeight) => ({
        label: t(`editorAppearanceHeight_${lineHeight}`),
        value: lineHeight,
      })),
    [t],
  )

  const [monospaceFont, setMonospaceFont] = useLocalPreference(LocalPrefKey.EditorMonospaceEnabled)
  const toggleMonospaceFont = () => {
    setMonospaceFont(!monospaceFont)
  }

  const [ligaturesEnabled, setLigaturesEnabled] = useLocalPreference(LocalPrefKey.EditorLigaturesEnabled)
  const toggleLigatures = () => {
    setLigaturesEnabled(!ligaturesEnabled)
  }

  const [fontSize, setFontSize] = useLocalPreference(LocalPrefKey.EditorFontSize)
  const handleFontSizeChange = (value: string) => {
    setFontSize(value as EditorFontSize)
  }

  const fontSizeDropdownOptions = useMemo(
    () =>
      Object.values(EditorFontSize).map((fontSize) => ({
        label: t(`editorAppearanceSize_${fontSize}`),
        value: fontSize,
      })),
    [t],
  )

  const [editorWidth] = useLocalPreference(LocalPrefKey.EditorLineWidth)
  const editorWidthLabel = t(`editorAppearanceWidth_${editorWidth}`, { defaultValue: editorWidth })

  const toolbarIconSize = usePreference(PrefKey.SuperToolbarIconSize)
  const handleToolbarIconSizeChange = useCallback(
    (value: string) => {
      void application.setPreference(PrefKey.SuperToolbarIconSize, value as SuperToolbarIconSize)
    },
    [application],
  )

  const toolbarIconSizeDropdownOptions = useMemo(
    () =>
      Object.values(SuperToolbarIconSize).map((size) => ({
        label: t(`editorAppearanceSize_${size}`),
        value: size,
      })),
    [t],
  )

  const toggleEditorWidthModal = useCallback(() => {
    application.keyboardService.triggerCommand(CHANGE_EDITOR_WIDTH_COMMAND, true)
  }, [application.keyboardService])

  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('editorAppearanceEditor')}</Title>
          <div className="mt-2">
            <div className="flex justify-between gap-2 md:items-center">
              <div className="flex flex-col">
                <Subtitle>{t('editor:tocFontMono')}</Subtitle>
                <Text>{t('editorAppearanceMonospaceHelp')}</Text>
              </div>
              <Switch aria-label={t('editor:tocFontMono')} onChange={toggleMonospaceFont} checked={monospaceFont} />
            </div>
            <HorizontalSeparator classes="my-4" />
            <div className="flex justify-between gap-2 md:items-center">
              <div className="flex flex-col">
                <Subtitle>{t('editorAppearanceLigatures')}</Subtitle>
                <Text>{t('editorAppearanceLigaturesHelp')}</Text>
              </div>
              <Switch
                aria-label={t('editorAppearanceLigatures')}
                onChange={toggleLigatures}
                checked={ligaturesEnabled}
              />
            </div>
            <HorizontalSeparator classes="my-4" />
            <div>
              <Subtitle>{t('editor:fontSize')}</Subtitle>
              <Text>{t('editorAppearanceFontSizeHelp')}</Text>
              <div className="mt-2">
                <Dropdown
                  label={t('editor:fontSize')}
                  items={fontSizeDropdownOptions}
                  value={fontSize}
                  onChange={handleFontSizeChange}
                />
              </div>
            </div>
            <HorizontalSeparator classes="my-4" />
            <div>
              <Subtitle>{t('editorAppearanceLineHeight')}</Subtitle>
              <Text>{t('editorAppearanceLineHeightHelp')}</Text>
              <div className="mt-2">
                <Dropdown
                  label={t('editorAppearanceLineHeight')}
                  items={lineHeightDropdownOptions}
                  value={lineHeight}
                  onChange={handleLineHeightChange}
                />
              </div>
            </div>
            <HorizontalSeparator classes="my-4" />
            <div>
              <Subtitle>{t('notes:editorWidth')}</Subtitle>
              <Text>{t('editorAppearanceWidthHelp')}</Text>
              <div className="mt-2">
                <button
                  className="border-border bg-default text-foreground flex w-full min-w-55 items-center justify-between rounded border px-3.5 py-1.5 text-start text-base md:w-fit lg:text-sm"
                  aria-label={t('editorAppearanceWidthCurrent', { width: editorWidthLabel })}
                  onClick={toggleEditorWidthModal}
                >
                  {editorWidthLabel}
                  <Icon type="chevron-down" size="normal" />
                </button>
              </div>
            </div>
            <HorizontalSeparator classes="my-4" />
            <div>
              <Subtitle>{t('editorAppearanceToolbarSize')}</Subtitle>
              <Text>{t('editorAppearanceToolbarSizeHelp')}</Text>
              <div className="mt-2">
                <Dropdown
                  label={t('editorAppearanceToolbarSize')}
                  items={toolbarIconSizeDropdownOptions}
                  value={toolbarIconSize}
                  onChange={handleToolbarIconSizeChange}
                />
              </div>
            </div>
          </div>
        </PreferencesSegment>
      </PreferencesGroup>
      <EditorFontSelector application={application} />
    </>
  )
}

export default EditorDefaults
