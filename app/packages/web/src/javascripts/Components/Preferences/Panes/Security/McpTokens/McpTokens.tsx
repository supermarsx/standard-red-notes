import { confirmDialog } from '@standardnotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { ContentType, isErrorResponse, type KeySystemItemsKeyInterface } from '@standardnotes/snjs'
import { SNWebCrypto } from '@standardnotes/sncrypto-web'
import { ToastType } from '@standardnotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import appI18n from '@/Internationalization/i18n'
import { Trans, useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Checkbox from '@/Components/Checkbox/Checkbox'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Spinner from '@/Components/Spinner/Spinner'
import { sheetTools } from '@/Components/SuperEditor/Lexical/Nodes/SpreadsheetTools'
import { McpSetup } from './McpSetup'
import CopyButton from '../TwoFactorAuth/CopyButton'

import { wrapItemsKeys, WrappableItemsKey } from './wrapKeys'
import { achievements, METRICS } from '@/Achievements'

type Props = {
  application: WebApplication
}

type McpToken = {
  uuid: string
  label: string
  scope: McpTokenScope | 'read' | 'write'
  vaultUuid?: string
  tools?: string[]
  scopeTagUuids: string[] | null
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
}

type McpTokenScope = 'read-only' | 'read-write'

const scopeLabelKeys = {
  read: 'sharing:permission_read',
  write: 'sharing:permission_write',
  'read-only': 'sharing:permission_read',
  'read-write': 'sharing:permission_write',
} as const satisfies Record<McpToken['scope'], string>

const readTools = [
  ...sheetTools.filter((tool) => !tool.mutating).map((tool) => tool.name),
  'notes.list',
  'notes.search',
  'notes.read',
  'notes.range',
  'notes.filter',
  'notes.metadata',
  'notes.links',
  'tags.list',
  'tags.search',
  'vaults.list',
  'export.create',
]
const writeTools = [
  ...sheetTools.filter((tool) => tool.mutating).map((tool) => tool.name),
  'notes.create',
  'notes.update',
  'notes.rename',
  'notes.pin',
  'notes.archive',
  'notes.delete',
  'tags.apply',
  'files.attach',
  'vaults.create',
]

const McpTokens: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common', 'sharing', 'navigation', 'files'])
  const [mcpTokens, setMcpTokens] = useState<McpToken[]>([])
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [label, setLabel] = useState('')
  const [scope, setScope] = useState<McpTokenScope>('read-only')
  const [scopeTagUuids, setScopeTagUuids] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [createdWrites, setCreatedWrites] = useState(false)
  const [createdToken, setCreatedToken] = useState<string | null>(null)

  const [vaultUuid, setVaultUuid] = useState('')
  const [vaultSearch, setVaultSearch] = useState('')
  const [topicSearch, setTopicSearch] = useState('')
  const [toolSearch, setToolSearch] = useState('')
  const [tokenSearch, setTokenSearch] = useState('')
  const [excludedTools, setExcludedTools] = useState<string[]>([
    'export.create',
    'notes.delete',
    'vaults.create',
    'format.delete',
  ])
  const vaults = application.vaults.getVaults()
  const matches = (text: string, search: string) => text.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  const tools = [...readTools, ...(scope === 'read-write' && !vaultUuid ? writeTools : [])].filter(
    (tool) => !(vaultUuid || scopeTagUuids.length) || (tool !== 'export.create' && tool !== 'vaults.create'),
  )
  const allowedTools = tools.filter((tool) => !excludedTools.includes(tool))
  const toolGroups = [
    { title: t('navigation:notes'), prefix: 'notes.' },
    { title: 'Spreadsheets', prefix: 'spreadsheet.' },
    { title: 'Workbooks', prefix: 'workbook.' },
    { title: 'Charts', prefix: 'charts.' },
    { title: 'Formatting', prefix: 'format.' },
    { title: t('navigation:tags'), prefix: 'tags.' },
    { title: t('vaults'), prefix: 'vaults.' },
    { title: t('navigation:files'), prefix: 'files.' },
    { title: t('common:export'), prefix: 'export.' },
  ]
    .map(({ title, prefix }) => ({
      title,
      entries: tools.filter((tool) => tool.startsWith(prefix) && matches(title + ' ' + tool, toolSearch)),
    }))
    .filter((group) => group.entries.length)
  const visibleTokens = mcpTokens.filter((token) =>
    matches(
      [
        token.label,
        token.scope,
        token.vaultUuid,
        vaults.find((vault) => vault.uuid === token.vaultUuid)?.name,
        ...(token.tools ?? []),
      ].join(' '),
      tokenSearch,
    ),
  )
  const tags = application.items
    .getDisplayableTags()
    .filter((tag) => !vaultUuid || application.vaults.getItemVault(tag)?.uuid === vaultUuid)
  const visibleTags = tags.filter((tag) => matches(tag.title, topicSearch))
  const formatDate = (value: string | null): string => {
    if (!value) {
      return t('never')
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? t('sessionDateUnavailable') : date.toLocaleString(i18n.resolvedLanguage)
  }

  const loadMcpTokens = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      const response = await application.legacyApi.listMcpTokens()
      if (isErrorResponse(response)) {
        setLoadFailed(true)
        return
      }
      const data = (response as { data?: { mcpTokens?: McpToken[] } }).data
      setMcpTokens(data?.mcpTokens ?? [])
    } catch (error) {
      console.error(error)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void loadMcpTokens()
  }, [loadMcpTokens])

  const toggleTag = useCallback((tagUuid: string) => {
    setScopeTagUuids((current) => {
      return current.includes(tagUuid) ? current.filter((uuid) => uuid !== tagUuid) : [...current, tagUuid]
    })
  }, [])

  const handleCreate = async () => {
    const trimmed = label.trim()
    if (trimmed.length === 0) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenMissingLabel') }))
      return
    }
    if (trimmed.length > 255) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: appI18n.t('settings:mcpTokenLabelTooLong', { limit: 255 }),
      }))
      return
    }

    setCreating(true)
    try {
      const vault = application.vaults.getVaults().find((candidate) => candidate.uuid === vaultUuid)
      if (vaultUuid && (!vault || !vault.systemIdentifier || application.vaultLocks.isVaultLocked(vault))) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenKeysUnavailable') }))
        return
      }
      const keys = vault
        ? application.items
            .getItems<KeySystemItemsKeyInterface>(ContentType.TYPES.KeySystemItemsKey)
            .filter((key) => key.key_system_identifier === vault.systemIdentifier)
        : application.items.getDisplayableItemsKeys()
      const itemsKeys: WrappableItemsKey[] = keys.map((key) => ({
        ...(vault && {
          vault: {
            uuid: vault.uuid,
            systemIdentifier: vault.systemIdentifier,
            name: vault.name,
            shared: vault.isSharedVaultListing(),
          },
        }),
        uuid: key.uuid,
        itemsKey: key.itemsKey,
        version: key.keyVersion,
      }))

      if (itemsKeys.length === 0) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: appI18n.t('settings:mcpTokenKeysUnavailable'),
        }))
        return
      }

      const crypto = new SNWebCrypto()
      await crypto.initialize()
      let wrapped
      try {
        wrapped = await wrapItemsKeys(itemsKeys, crypto, allowedTools)
      } finally {
        crypto.deinit()
      }

      const response = await application.legacyApi.createMcpToken({
        label: trimmed,
        scope: !vault && allowedTools.some((tool) => writeTools.includes(tool)) ? 'write' : 'read',
        scopeTagUuids: scopeTagUuids.length > 0 ? scopeTagUuids : undefined,
        wrappedKeys: wrapped.wrappedKeys,
        kdfSalt: wrapped.kdfSalt,
        kdfParams: wrapped.kdfParams,
      })

      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenCreateFailed') }))
        return
      }

      const data = (response as { data?: { token?: string } }).data
      const serverToken = data?.token
      if (!serverToken) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenMissingSecret') }))
        return
      }

      // The full token is the server token plus the client-only wrap secret.
      // It is never logged and never persisted; it is shown to the user once.
      const fullToken = serverToken + '.' + wrapped.wrapSecret
      achievements.markEvent(METRICS.mcpTokenAdded)
      setCreatedWrites(!vault && allowedTools.some((tool) => writeTools.includes(tool)))
      setCreatedToken(fullToken)
      setLabel('')
      setScope('read-only')
      setScopeTagUuids([])
      await loadMcpTokens()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenCreateFailed') }))
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = useCallback(
    async (mcpTokenId: string) => {
      const confirmed = await confirmDialog({
        text: () => appI18n.t('settings:mcpTokenRevokePrompt'),
        title: () => appI18n.t('settings:mcpTokenRevokeTitle'),
        confirmButtonText: () => appI18n.t('settings:sessionRevoke'),
      })
      if (!confirmed) {
        return
      }

      try {
        const response = await application.legacyApi.deleteMcpToken(mcpTokenId)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenRevokeFailed') }))
          return
        }
        await loadMcpTokens()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenRevokeFailed') }))
      }
    },
    [application, loadMcpTokens],
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('mcpTokenTitle')}</Title>
        <Text>{t('mcpTokenDescription')}</Text>
        <Text className="mt-2">{t('mcpTokenOneTimeHelp')}</Text>

        <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
          <Subtitle className="text-warning">{t('mcpTokenWarningTitle')}</Subtitle>
          <Text className="mt-1">{t('mcpTokenWarning')}</Text>
        </div>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <details open>
          <summary className="cursor-pointer font-semibold">{t('mcpTokenCreate')}</summary>
          <div className="mt-2 flex flex-col gap-2">
            <DecoratedInput
              aria-label={t('appPasswordLabel')}
              placeholder={t('appPasswordLabelPlaceholder')}
              value={label}
              onChange={(value) => setLabel(value)}
              disabled={creating}
            />

            {vaults.length > 0 && (
              <details open className="border-border rounded border p-3">
                <summary className="cursor-pointer font-medium">
                  {t('vaults')} · {vaults.find((vault) => vault.uuid === vaultUuid)?.name ?? t('navigation:allNotes')}
                </summary>
                <input
                  type="search"
                  aria-label={t('vaults')}
                  placeholder={t('common:search')}
                  value={vaultSearch}
                  onChange={(event) => setVaultSearch(event.target.value)}
                  className="bg-default border-border my-2 w-full rounded border p-2"
                />
                <select
                  aria-label={t('vaults')}
                  name="mcp-vault"
                  className="bg-default border-border rounded border p-1"
                  disabled={creating}
                  value={vaultUuid}
                  onChange={(event) => {
                    setVaultUuid(event.currentTarget.value)
                    setScopeTagUuids([])
                    if (event.currentTarget.value) {
                      setScope('read-only')
                    }
                  }}
                >
                  <option value="">{t('navigation:allNotes')}</option>
                  {vaults
                    .filter((vault) => vault.uuid === vaultUuid || matches(vault.name, vaultSearch))
                    .map((vault) => (
                      <option
                        key={vault.uuid}
                        value={vault.uuid}
                        disabled={application.vaultLocks.isVaultLocked(vault)}
                      >
                        {vault.name}
                      </option>
                    ))}
                </select>
              </details>
            )}
            <fieldset className="mt-1 flex flex-col">
              <legend>
                <Subtitle>{t('mcpTokenScope')}</Subtitle>
              </legend>
              {(['read-only', 'read-write'] as const).map((value) => (
                <label key={value} className="mt-1 flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="mcp-token-scope"
                    value={value}
                    checked={scope === value}
                    onChange={() => setScope(value)}
                    disabled={creating || (!!vaultUuid && value === 'read-write')}
                  />
                  {t(scopeLabelKeys[value])}
                </label>
              ))}
            </fieldset>

            <details className="border-border rounded border p-3">
              <summary className="cursor-pointer font-medium">
                {t('mcpTokenTools')} · {allowedTools.length}/{tools.length}
              </summary>
              <Text className="my-2">{t('mcpTokenToolHelp')}</Text>
              <input
                type="search"
                aria-label={t('mcpTokenTools')}
                placeholder={t('common:search')}
                value={toolSearch}
                onChange={(event) => setToolSearch(event.target.value)}
                className="bg-default border-border my-2 w-full rounded border p-2"
              />
              {!toolGroups.length && <Text>{t('files:noResults')}</Text>}
              {toolGroups.map(({ title, entries }) => (
                <fieldset key={title} className="border-border mt-2 border-t pt-2">
                  <legend className="text-passive-0 pe-2 text-xs font-semibold">{title}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {entries.map((tool) => (
                      <Checkbox
                        key={tool}
                        name={'mcp-' + tool}
                        label={tool === 'tags.apply' ? 'tags.apply / add / remove' : tool}
                        checked={allowedTools.includes(tool)}
                        disabled={creating}
                        onChange={() =>
                          setExcludedTools((previous) =>
                            previous.includes(tool) ? previous.filter((item) => item !== tool) : [...previous, tool],
                          )
                        }
                      />
                    ))}
                  </div>
                </fieldset>
              ))}
            </details>
            <details className="border-border rounded border p-3">
              <summary className="cursor-pointer font-medium">
                {t('mcpTokenLimitTopics')} · {scopeTagUuids.length}
              </summary>
              <input
                type="search"
                aria-label={t('mcpTokenLimitTopics')}
                placeholder={t('common:search')}
                value={topicSearch}
                onChange={(event) => setTopicSearch(event.target.value)}
                className="bg-default border-border my-2 w-full rounded border p-2"
              />
              <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
                {!vaultUuid && <Text className="mb-2">{t('mcpTokenLimitTopicsHelp')}</Text>}
                {tags.length === 0 && <Text>{t('mcpTokenNoTopics')}</Text>}
                {!!tags.length && !visibleTags.length && <Text>{t('files:noResults')}</Text>}
                {visibleTags.map((tag) => (
                  <Checkbox
                    key={tag.uuid}
                    name={`mcp-token-tag-${tag.uuid}`}
                    label={tag.title}
                    checked={scopeTagUuids.includes(tag.uuid)}
                    onChange={() => toggleTag(tag.uuid)}
                    disabled={creating}
                  />
                ))}
              </div>
            </details>

            <div>
              <Button
                label={t('common:create')}
                primary
                disabled={creating || !!createdToken || !allowedTools.length}
                onClick={handleCreate}
              />
            </div>
          </div>
        </details>
        {createdToken && (
          <div className="border-border mt-3 rounded border border-solid p-3">
            <Subtitle>{t('mcpTokenCopy')}</Subtitle>
            <Text className="mb-2">
              <Trans
                t={t}
                i18nKey="mcpTokenCopyHelp"
                components={{ tokenVariable: <code dir="ltr">STANDARD_RED_NOTES_MCP_TOKEN</code> }}
              />
            </Text>
            <div className="flex flex-row items-center gap-2">
              <code dir="ltr" className="bg-contrast rounded px-2 py-1 text-sm break-all select-text">
                {createdToken}
              </code>
              <CopyButton copyValue={createdToken} />
            </div>
            <McpSetup host={application.legacyApi.getHost()} writes={createdWrites} token={createdToken} />
            <Button className="mt-3" label={t('common:done')} onClick={() => setCreatedToken(null)} />
          </div>
        )}
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <details open>
          <summary className="cursor-pointer font-semibold">
            {t('mcpTokenList')} · {mcpTokens.length}
          </summary>
          <input
            type="search"
            aria-label={t('mcpTokenList')}
            placeholder={t('common:search')}
            value={tokenSearch}
            onChange={(event) => setTokenSearch(event.target.value)}
            className="bg-default border-border my-2 w-full rounded border p-2"
          />
          {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
          {!loading && loadFailed && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Text>{t('mcpTokenLoadFailed')}</Text>
              <Button label={t('brandingRetry')} onClick={loadMcpTokens} />
            </div>
          )}
          {!loading && !loadFailed && mcpTokens.length === 0 && <Text className="mt-2">{t('mcpTokenEmpty')}</Text>}
          {!loading && !loadFailed && !!mcpTokens.length && !visibleTokens.length && (
            <Text>{t('files:noResults')}</Text>
          )}
          {!loading &&
            visibleTokens.map((mcpToken) => (
              <div
                key={mcpToken.uuid}
                className="border-border mt-2 flex flex-col gap-2 rounded border border-solid p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="text-base font-medium break-words lg:text-sm">
                    <bdi>{mcpToken.label}</bdi>
                  </span>
                  <span className="text-passive-0 text-sm break-words lg:text-xs">
                    {t(scopeLabelKeys[mcpToken.scope])}
                    {mcpToken.vaultUuid && (
                      <>
                        {' '}
                        ·{' '}
                        <bdi>
                          {vaults.find((vault) => vault.uuid === mcpToken.vaultUuid)?.name ?? mcpToken.vaultUuid}
                        </bdi>
                      </>
                    )}
                    {!!mcpToken.scopeTagUuids?.length && (
                      <> · {t('mcpTokenTopicCount', { total: mcpToken.scopeTagUuids.length })}</>
                    )}
                    {!mcpToken.vaultUuid && !mcpToken.scopeTagUuids?.length && <> · {t('navigation:allNotes')}</>}
                  </span>
                  <div className="text-passive-0 text-sm break-words lg:text-xs">
                    <McpSetup
                      host={application.legacyApi.getHost()}
                      writes={!mcpToken.vaultUuid && ['write', 'read-write'].includes(mcpToken.scope)}
                    />
                    {mcpToken.tools && (
                      <details>
                        <summary className="cursor-pointer">
                          {t('mcpTokenTools')} · {mcpToken.tools.length}
                        </summary>
                        <div dir="ltr">{mcpToken.tools.join(', ')}</div>
                      </details>
                    )}
                    {t('mcpTokenDates', {
                      created: formatDate(mcpToken.createdAt),
                      lastUsed: formatDate(mcpToken.lastUsedAt),
                    })}
                  </div>
                </div>
                <Button
                  className="flex-shrink-0"
                  label={t('sessionRevoke')}
                  onClick={() => handleDelete(mcpToken.uuid)}
                />
              </div>
            ))}
        </details>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(McpTokens)
