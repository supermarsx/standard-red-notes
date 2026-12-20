import { WebApplication } from '@/Application/WebApplication'
import { normalizeSearchText } from '@/Utils/normalizeSearchText'
import { observer } from 'mobx-react-lite'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import {
  ConfigurableShortcut,
  isMobilePlatform,
  KEYBOARD_COMMAND_CATALOG,
  KeyboardShortcutCategory,
  SerializedKeyboardShortcut,
  ShortcutImportError,
} from '@standardrednotes/ui-services'
import { useTranslation } from 'react-i18next'
import PreferencesPane from '../../PreferencesComponents/PreferencesPane'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Subtitle, Text, Title } from '../../PreferencesComponents/Content'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { achievements, METRICS } from '@/Achievements'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import { KeyboardShortcutIndicator } from '@/Components/KeyboardShortcutIndicator/KeyboardShortcutIndicator'
import ShortcutCaptureInput from './ShortcutCaptureInput'
import { shortcutCategoryKeys, shortcutCommandLabel, shortcutNamespaces } from './shortcutLabels'

type Props = {
  application: WebApplication
}

const CATEGORY_ORDER: KeyboardShortcutCategory[] = [
  'General',
  'Notes list',
  'Current note',
  'Super notes',
  'Formatting',
]

type Row = ConfigurableShortcut & { label: string; category: KeyboardShortcutCategory }
type TransferStatus = { kind: 'exported' | 'imported' } | { kind: 'failed'; error: unknown }

const ShortcutRow: FunctionComponent<{
  row: Row
  application: WebApplication
  isCapturing: boolean
  onStartCapture: () => void
  onStopCapture: () => void
}> = ({ row, application, isCapturing, onStartCapture, onStopCapture }) => {
  const { t } = useTranslation(shortcutNamespaces)
  const keyboardService = application.keyboardService
  const [conflictingCommand, setConflictingCommand] = useState<string | null>(null)

  const handleCapture = useCallback(
    (shortcut: SerializedKeyboardShortcut) => {
      const conflictKey = keyboardService.findConflictingCommandKey(shortcut, row.commandKey)
      if (conflictKey) {
        setConflictingCommand(conflictKey)
        return
      }
      setConflictingCommand(null)
      keyboardService.setShortcutOverride(row.commandKey, shortcut)
      achievements.markEvent(METRICS.shortcutsChanged)
      onStopCapture()
    },
    [keyboardService, row.commandKey, onStopCapture],
  )

  const handleCancel = useCallback(() => {
    setConflictingCommand(null)
    onStopCapture()
  }, [onStopCapture])

  const handleReset = useCallback(() => {
    setConflictingCommand(null)
    keyboardService.resetShortcutOverride(row.commandKey)
  }, [keyboardService, row.commandKey])

  return (
    <div className="flex flex-col gap-1 py-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="text-base lg:text-sm">{row.label}</span>
          {row.isOverridden && <span className="text-passive-1 text-xs">{t('shortcutSettingsCustomized')}</span>}
        </div>
        <div className="ms-auto flex max-w-full min-w-0 flex-wrap items-center gap-2">
          {isCapturing ? (
            <ShortcutCaptureInput platform={application.platform} onCapture={handleCapture} onCancel={handleCancel} />
          ) : (
            <button
              className="border-border bg-default hover:bg-contrast flex min-h-9 items-center gap-1 rounded border px-3 py-1.5"
              onClick={onStartCapture}
              aria-label={t('shortcutSettingsChangeCommand', { command: row.label })}
            >
              {row.isDisabled ? (
                t('common:disabled')
              ) : row.effectiveShortcut.key || row.effectiveShortcut.code ? (
                <KeyboardShortcutIndicator shortcut={row.effectiveShortcut} small={false} dimmed={false} />
              ) : (
                t('shortcutSettingsAssign')
              )}
            </button>
          )}
          {row.isOverridden && (
            <button
              className="text-passive-1 hover:bg-contrast hover:text-text rounded p-1"
              onClick={handleReset}
              aria-label={t('shortcutSettingsResetCommand', { command: row.label })}
              title={t('shortcutSettingsReset')}
            >
              <Icon type="restore" size="medium" />
            </button>
          )}
          {!row.isDisabled && (row.effectiveShortcut.key || row.effectiveShortcut.code) && (
            <button
              type="button"
              className="text-passive-1 hover:bg-contrast rounded p-1 text-xs"
              aria-label={t('shortcutSettingsDisableCommand', { command: row.label })}
              onClick={() => {
                keyboardService.setShortcutOverride(row.commandKey, { disabled: true })
                onStopCapture()
              }}
            >
              {t('shortcutSettingsDisable')}
            </button>
          )}
        </div>
      </div>
      {conflictingCommand && (
        <div className="text-danger text-xs" role="status">
          {t('shortcutSettingsConflict', { command: shortcutCommandLabel(t, conflictingCommand) })}
        </div>
      )}
    </div>
  )
}

const Shortcuts: FunctionComponent<Props> = ({ application }) => {
  const { t, i18n } = useTranslation(shortcutNamespaces)
  const language = i18n.resolvedLanguage ?? i18n.language
  const keyboardService = application.keyboardService
  const [version, setVersion] = useState(0)
  const [capturingKey, setCapturingKey] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [customizedOnly, setCustomizedOnly] = useState(false)
  const [transfer, setTransfer] = useState('')
  const [transferStatus, setTransferStatus] = useState<TransferStatus | null>(null)

  const transferMessage = (() => {
    if (!transferStatus) {
      return null
    }
    if (transferStatus.kind === 'exported') {
      return t('shortcutSettingsExportReady')
    }
    if (transferStatus.kind === 'imported') {
      return t('shortcutSettingsImportSuccess')
    }
    if (transferStatus.kind === 'failed' && transferStatus.error instanceof ShortcutImportError) {
      const { issue } = transferStatus.error
      switch (issue.code) {
        case 'unsupported-format':
          return t('shortcutSettingsWrongFormat')
        case 'invalid-shortcut':
          return t('shortcutSettingsInvalidCommand', { command: shortcutCommandLabel(t, issue.command) })
        case 'conflict':
          return t('shortcutSettingsImportConflict', {
            first: shortcutCommandLabel(t, issue.first),
            second: shortcutCommandLabel(t, issue.second),
          })
      }
    }
    return t('shortcutSettingsInvalidImport')
  })()

  // Re-render whenever overrides change (set/reset) so chords update live.
  useEffect(() => {
    return keyboardService.addOverrideChangeObserver(() => setVersion((value) => value + 1))
  }, [keyboardService])

  // Prevent the global KeyboardService from firing commands while the user is
  // capturing a new chord, otherwise the captured keys would also trigger actions.
  useEffect(() => {
    if (capturingKey) {
      keyboardService.disableEventHandling()
      return () => keyboardService.enableEventHandling()
    }
    return undefined
  }, [capturingKey, keyboardService])

  const grouped = useMemo(() => {
    // version is intentionally a dependency to recompute after overrides change.
    void version
    const configurable = keyboardService.getConfigurableShortcuts()
    const byKey = new Map(configurable.map((item) => [item.commandKey, item]))

    const groups = new Map<KeyboardShortcutCategory, Row[]>()
    const search = normalizeSearchText(query.trim(), language)
    for (const entry of KEYBOARD_COMMAND_CATALOG) {
      const commandKey = entry.command.description
      if (!commandKey) {
        continue
      }
      const shortcut = byKey.get(commandKey)
      if (!shortcut) {
        continue
      }
      const label = shortcutCommandLabel(t, commandKey)
      if (
        (categoryFilter !== 'All' && entry.category !== categoryFilter) ||
        (customizedOnly && !shortcut.isOverridden) ||
        (!normalizeSearchText(label, language).includes(search) &&
          !normalizeSearchText(entry.label, language).includes(search))
      ) {
        continue
      }
      const rows = groups.get(entry.category) ?? []
      rows.push({ ...shortcut, label, category: entry.category })
      groups.set(entry.category, rows)
    }
    return groups
  }, [keyboardService, version, query, categoryFilter, customizedOnly, t, language])

  const hasAnyOverride = useMemo(() => {
    void version
    return keyboardService.getConfigurableShortcuts().some((item) => item.isOverridden)
  }, [keyboardService, version])

  const handleResetAll = useCallback(() => {
    keyboardService.resetAllShortcutOverrides()
  }, [keyboardService])

  if (isMobilePlatform(application.platform)) {
    return (
      <PreferencesPane>
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('auth:keyboardShortcuts')}</Title>
            <Text className="mt-2">{t('shortcutSettingsDesktopOnly')}</Text>
          </PreferencesSegment>
        </PreferencesGroup>
      </PreferencesPane>
    )
  }

  return (
    <PreferencesPane>
      <PreferencesGroup>
        <PreferencesSegment>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Title>{t('auth:keyboardShortcuts')}</Title>
            <Button
              label={t('shortcutSettingsResetAll')}
              onClick={handleResetAll}
              disabled={!hasAnyOverride}
              className="min-w-fit"
            />
          </div>
          <Text className="mt-2">{t('shortcutSettingsInstructions')}</Text>
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label={t('shortcutSettingsSearch')}
              placeholder={t('shortcutSettingsSearchPlaceholder')}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setCapturingKey(null)
              }}
              className="border-border bg-default min-w-0 flex-1 rounded border p-2 text-sm"
            />
            <select
              aria-label={t('shortcutSettingsCategory')}
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value)
                setCapturingKey(null)
              }}
              className="border-border bg-default max-w-full rounded border p-2 text-sm"
            >
              <option value="All">{t('shortcutSettingsAll')}</option>
              {CATEGORY_ORDER.map((category) => (
                <option key={category} value={category}>
                  {t(shortcutCategoryKeys[category])}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={customizedOnly}
                onChange={(event) => {
                  setCustomizedOnly(event.target.checked)
                  setCapturingKey(null)
                }}
              />
              {t('shortcutSettingsCustomizedOnly')}
            </label>
          </div>
          {!grouped.size && (
            <p role="status" className="text-passive-1 mt-3 text-sm">
              {t('shortcutSettingsEmpty')}
            </p>
          )}
          <details className="border-border mt-3 rounded border p-2 text-sm">
            <summary className="cursor-pointer">{t('shortcutSettingsTransfer')}</summary>
            <p className="my-2 text-xs">{t('shortcutSettingsTransferHelp')}</p>
            <textarea
              aria-label={t('shortcutSettingsJson')}
              spellCheck={false}
              rows={5}
              value={transfer}
              onChange={(event) => setTransfer(event.target.value)}
              className="border-border bg-default w-full min-w-0 rounded border p-2 font-mono text-xs"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                small
                onClick={() => {
                  setTransfer(keyboardService.exportShortcutOverrides())
                  setTransferStatus({ kind: 'exported' })
                }}
              >
                {t('shortcutSettingsExport')}
              </Button>
              <Button
                small
                disabled={!transfer.trim()}
                onClick={() => {
                  try {
                    keyboardService.importShortcutOverrides(transfer)
                    setTransferStatus({ kind: 'imported' })
                  } catch (error) {
                    setTransferStatus({ kind: 'failed', error })
                  }
                }}
              >
                {t('shortcutSettingsImport')}
              </Button>
            </div>
            {transferMessage && (
              <p role="status" className="mt-2 text-xs">
                {transferMessage}
              </p>
            )}
          </details>
        </PreferencesSegment>
      </PreferencesGroup>

      {CATEGORY_ORDER.map((category) => {
        const rows = grouped.get(category)
        if (!rows || rows.length === 0) {
          return null
        }
        return (
          <PreferencesGroup key={category}>
            <PreferencesSegment>
              <Subtitle>{t(shortcutCategoryKeys[category])}</Subtitle>
              <div className="mt-1">
                {rows.map((row, index) => (
                  <div key={row.commandKey}>
                    {index > 0 && <HorizontalSeparator classes="my-1" />}
                    <ShortcutRow
                      row={row}
                      application={application}
                      isCapturing={capturingKey === row.commandKey}
                      onStartCapture={() => setCapturingKey(row.commandKey)}
                      onStopCapture={() => setCapturingKey(null)}
                    />
                  </div>
                ))}
              </div>
            </PreferencesSegment>
          </PreferencesGroup>
        )
      })}
    </PreferencesPane>
  )
}

export default observer(Shortcuts)
