import { FunctionComponent, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'
import { Subtitle, Text, SmallText } from '@/Components/Preferences/PreferencesComponents/Content'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import {
  CustomTheme,
  CustomThemeColors,
  CustomThemesAction,
  DefaultCustomThemeColors,
  customThemesReducer,
  generateCustomThemeVariables,
  hasReadableContrast,
} from './CustomTheme'
import { loadCustomThemesState, normalizeCustomThemesState } from './CustomThemeManager'
import { useApplication } from '@/Components/ApplicationProvider'
import { useLocalPreference } from '@/Hooks/usePreference'
import { LocalPrefKey } from '@standardrednotes/snjs'
import { persistAndApplyCustomThemesState } from '../ThemeSelection'

const COLOR_FIELDS = [
  { key: 'accent', label: 'customThemeAccentColor', hint: 'customThemeAccentHelp' },
  { key: 'background', label: 'notes:backgroundColor', hint: 'customThemeBackgroundHelp' },
  { key: 'foreground', label: 'editor:textColor', hint: 'customThemeTextHelp' },
  { key: 'contrast', label: 'customThemeContrastSurface', hint: 'customThemeContrastHelp' },
] as const satisfies readonly { key: keyof CustomThemeColors; label: string; hint: string }[]

type EditorMode = { kind: 'create' } | { kind: 'edit'; id: string } | null

const ThemePreview: FunctionComponent<{ colors: CustomThemeColors }> = ({ colors }) => {
  const { t } = useTranslation('settings')
  const variables = useMemo(() => generateCustomThemeVariables(colors), [colors])
  return (
    <div
      className="border-border overflow-hidden rounded border"
      style={{ background: colors.background, color: colors.foreground }}
    >
      <div className="flex items-center justify-between px-3 py-2" style={{ background: colors.contrast }}>
        <span className="text-sm font-bold">{t('customThemePreview')}</span>
        <span
          className="rounded px-2 py-0.5 text-xs font-bold"
          style={{ background: colors.accent, color: variables['--sn-stylekit-info-contrast-color'] }}
        >
          {t('customThemeAccent')}
        </span>
      </div>
      <div className="px-3 py-2">
        <div className="text-sm">{t('customThemeSampleText')}</div>
        <a className="text-sm underline" style={{ color: colors.accent }}>
          {t('customThemeSampleLink')}
        </a>
      </div>
    </div>
  )
}

const ColorInput: FunctionComponent<{
  label: string
  hint: string
  value: string
  onChange: (value: string) => void
}> = ({ label, hint, value, onChange }) => (
  <label className="flex items-center justify-between gap-3 py-1">
    <span className="flex flex-col">
      <span className="text-sm font-medium">{label}</span>
      <span className="text-passive-0 text-xs">{hint}</span>
    </span>
    <span className="flex items-center gap-2">
      <span className="text-passive-0 font-mono text-xs">{value}</span>
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="border-border h-8 w-10 cursor-pointer rounded border bg-transparent p-0"
      />
    </span>
  </label>
)

const ThemeEditor: FunctionComponent<{
  initialName: string
  initialColors: CustomThemeColors
  submitLabel: string
  onSubmit: (name: string, colors: CustomThemeColors) => void
  onCancel: () => void
}> = ({ initialName, initialColors, submitLabel, onSubmit, onCancel }) => {
  const { t } = useTranslation(['settings', 'common', 'notes', 'editor'])
  const [name, setName] = useState(initialName)
  const [colors, setColors] = useState<CustomThemeColors>(initialColors)

  const setColor = useCallback((key: keyof CustomThemeColors, value: string) => {
    setColors((prev) => ({ ...prev, [key]: value }))
  }, [])

  const readable = hasReadableContrast(colors.foreground, colors.background)

  return (
    <div className="border-border mt-3 rounded border p-3">
      <label className="mb-3 flex flex-col gap-1">
        <span className="text-sm font-medium">{t('customThemeName')}</span>
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('customThemeExampleName')}
          className="border-border bg-default text-text rounded border px-2 py-1.5 text-sm"
        />
      </label>

      <div className="grid gap-3 @min-[37rem]/settings-pane:grid-cols-2 @min-[37rem]/settings-pane:gap-x-6">
        <div>
          {COLOR_FIELDS.map((field) => (
            <ColorInput
              key={field.key}
              label={t(field.label)}
              hint={t(field.hint)}
              value={colors[field.key]}
              onChange={(value) => setColor(field.key, value)}
            />
          ))}
        </div>
        <div>
          <ThemePreview colors={colors} />
          {!readable && <SmallText className="text-warning mt-2">{t('customThemeLowContrast')}</SmallText>}
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <Button primary small label={submitLabel} onClick={() => onSubmit(name, colors)} />
        <Button small label={t('common:cancel')} onClick={onCancel} />
      </div>
    </div>
  )
}

const CustomThemesSection: FunctionComponent = () => {
  const application = useApplication()
  const { t, i18n } = useTranslation(['settings', 'common', 'editor'])
  const [storedState] = useLocalPreference(LocalPrefKey.CustomThemes)
  const state = useMemo(() => normalizeCustomThemesState(storedState), [storedState])
  const dispatch = useCallback(
    (action: CustomThemesAction) => {
      const current = loadCustomThemesState(application.preferences)
      const next = customThemesReducer(current, action)
      if (next !== current) {
        persistAndApplyCustomThemesState(application, next)
      }
    },
    [application],
  )
  const [editorMode, setEditorMode] = useState<EditorMode>(null)

  const editingTheme: CustomTheme | undefined =
    editorMode?.kind === 'edit' ? state.themes.find((theme) => theme.id === editorMode.id) : undefined

  const handleCreate = useCallback(
    (name: string, colors: CustomThemeColors) => {
      dispatch({ type: 'add', name, colors, select: true })
      setEditorMode(null)
    },
    [dispatch],
  )

  const handleEdit = useCallback(
    (id: string, name: string, colors: CustomThemeColors) => {
      dispatch({ type: 'update', id, name, colors })
      setEditorMode(null)
    },
    [dispatch],
  )

  const handleDelete = useCallback(
    async (theme: CustomTheme) => {
      const { id, name } = theme
      if (
        await confirmDialog({
          text: () =>
            i18n.t('settings:customThemeDeleteConfirm', {
              name: escapeHtmlString(name || i18n.t('settings:customThemeUnnamed')),
            }),
          confirmButtonStyle: 'danger',
        })
      ) {
        dispatch({ type: 'delete', id })
        setEditorMode((current) => (current?.kind === 'edit' && current.id === id ? null : current))
      }
    },
    [dispatch, i18n],
  )

  const handleSelect = useCallback(
    (id: string | null) => {
      dispatch({ type: 'select', id })
    },
    [dispatch],
  )

  return (
    <>
      <HorizontalSeparator classes="my-4" />
      <div>
        <Subtitle>{t('customThemesTitle')}</Subtitle>
        <Text>{t('customThemesHelp')}</Text>

        <div className="mt-3 flex flex-col gap-2">
          {state.themes.length === 0 && <SmallText className="text-passive-0">{t('customThemesEmpty')}</SmallText>}
          {state.themes.map((theme) => {
            const isSelected = state.selectedId === theme.id
            return (
              <div
                key={theme.id}
                className="border-border flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2"
              >
                <div className="flex items-center gap-2 overflow-hidden">
                  <span
                    className="border-border h-5 w-5 flex-shrink-0 rounded-full border"
                    style={{ background: theme.colors.accent }}
                    aria-hidden
                  />
                  <span className="truncate text-sm font-medium">{theme.name || t('customThemeUnnamed')}</span>
                  {isSelected && <span className="text-info text-xs font-bold">{t('customThemeActive')}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    small
                    colorStyle={isSelected ? 'info' : 'default'}
                    label={isSelected ? t('customThemeApplied') : t('editor:apply')}
                    disabled={isSelected}
                    onClick={() => handleSelect(theme.id)}
                  />
                  <Button
                    small
                    label={t('common:edit')}
                    onClick={() => setEditorMode({ kind: 'edit', id: theme.id })}
                  />
                  <Button small colorStyle="danger" label={t('common:delete')} onClick={() => handleDelete(theme)} />
                </div>
              </div>
            )
          })}
        </div>

        {state.selectedId !== null && (
          <div className="mt-2">
            <Button small label={t('customThemeUseBuiltIn')} onClick={() => handleSelect(null)} />
          </div>
        )}

        {editorMode === null && (
          <div className="mt-3">
            <Button small label={t('customThemeCreate')} onClick={() => setEditorMode({ kind: 'create' })} />
          </div>
        )}

        {editorMode?.kind === 'create' && (
          <ThemeEditor
            initialName=""
            initialColors={DefaultCustomThemeColors}
            submitLabel={t('common:create')}
            onSubmit={handleCreate}
            onCancel={() => setEditorMode(null)}
          />
        )}

        {editorMode?.kind === 'edit' && editingTheme && (
          <ThemeEditor
            initialName={editingTheme.name}
            initialColors={editingTheme.colors}
            submitLabel={t('common:save')}
            onSubmit={(name, colors) => handleEdit(editingTheme.id, name, colors)}
            onCancel={() => setEditorMode(null)}
          />
        )}
      </div>
    </>
  )
}

export default CustomThemesSection
