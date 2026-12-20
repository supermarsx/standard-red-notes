import { confirmDialog } from '@standardrednotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import {
  ContentType,
  FolderContentType,
  type SNFolder,
  isErrorResponse,
  type KeySystemItemsKeyInterface,
} from '@standardrednotes/snjs'
import { SNWebCrypto } from '@standardrednotes/sncrypto-web'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { forgetRelayGrant, saveRelayGrant } from '@/Services/McpRelay'
import { productivityTools } from '@/Services/McpProductivity'
import appI18n from '@/Internationalization/i18n'
import { Trans, useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { CredentialTable, CredentialPage } from '../CredentialViews'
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
  relay?: boolean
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

const EXPIRY_DAYS = [7, 30, 90] as const

const noteTools = [...sheetTools, ...productivityTools]
const toolHelp = new Map(productivityTools.map((tool) => [tool.name, tool.description]))
toolHelp.set('notifications.events', 'Recent shared vault activity received by this bridge. Only available for account-wide access.')
const readTools = [
  'notifications.events',
  ...noteTools.filter((tool) => !tool.mutating).map((tool) => tool.name),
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
const relayWriteTools = [
  ...noteTools.filter((tool) => tool.mutating).map((tool) => tool.name),
  'notes.create',
  'notes.update',
  'notes.rename',
  'notes.pin',
  'notes.archive',
]
const writeTools = [...relayWriteTools, 'notes.delete', 'tags.apply', 'files.attach', 'vaults.create']

const McpTokens: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common', 'sharing', 'navigation', 'files'])
  const [mcpTokens, setMcpTokens] = useState<McpToken[]>([])
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [view, setView] = useState<'list' | 'create' | { id: string }>('list')
  const [tokenSearch, setTokenSearch] = useState('')
  const vaults = application.vaults.getVaults()
  const back = () => setView('list')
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

  const expiryLabel = (value: string | null) => {
    if (!value) {
      return t('never')
    }
    return t(new Date(value).getTime() <= Date.now() ? 'appPasswordExpiredOn' : 'appPasswordExpiresOn', {
      date: formatDate(value),
    })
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
        setMcpTokens((tokens) => tokens.filter((token) => token.uuid !== mcpTokenId))
        setView((current) => (typeof current === 'object' && current.id === mcpTokenId ? 'list' : current))
        try {
          await forgetRelayGrant(application, mcpTokenId)
        } catch {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpRelayForgetFailed') }))
        }
        await loadMcpTokens()
      } catch {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenRevokeFailed') }))
      }
    },
    [application, loadMcpTokens],
  )

  const permissions = (token: McpToken) => (
    <div className="flex flex-col gap-1">
      <span>{t(scopeLabelKeys[token.scope])}</span>
      {token.vaultUuid && <bdi>{vaults.find((vault) => vault.uuid === token.vaultUuid)?.name ?? token.vaultUuid}</bdi>}
      {!!token.scopeTagUuids?.length && <span>{t('mcpTokenTopicCount', { total: token.scopeTagUuids.length })}</span>}
    </div>
  )
  const selected = typeof view === 'object' ? mcpTokens.find((token) => token.uuid === view.id) : undefined

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        {view === 'create' ? (
          <CreateMcpToken
            application={application}
            onBack={back}
            loadMcpTokens={loadMcpTokens}
            expiryLabel={expiryLabel}
          />
        ) : selected ? (
          <CredentialPage title={selected.label} onBack={back}>
            <div className="flex flex-col gap-4 break-words">
              <div className="border-border rounded border p-3 text-sm">
                <Subtitle>{t('mcpTokenScope')}</Subtitle>
                {permissions(selected)}
                {selected.relay && <Text>{t('mcpRelayHelp')}</Text>}
                <Text className="mt-2">
                  {t('mcpTokenDates', {
                    created: formatDate(selected.createdAt),
                    lastUsed: formatDate(selected.lastUsedAt),
                  })}
                </Text>
                <Text>
                  {selected.expiresAt ? (
                    expiryLabel(selected.expiresAt)
                  ) : (
                    <>
                      {t('appPasswordExpires')} {t('never')}
                    </>
                  )}
                </Text>
              </div>
              {selected.tools && (
                <details className="border-border rounded border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">
                    {t('mcpTokenTools')} · {selected.tools.length}
                  </summary>
                  <div className="mt-2" dir="ltr">
                    {selected.tools.join(', ')}
                  </div>
                </details>
              )}
              <McpSetup
                host={application.legacyApi.getHost()}
                writes={['write', 'read-write'].includes(selected.scope)}
              />
              <div>
                <Button label={t('sessionRevoke')} onClick={() => handleDelete(selected.uuid)} />
              </div>
            </div>
          </CredentialPage>
        ) : (
          <>
            {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
            {!loading && loadFailed && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Text>{t('mcpTokenLoadFailed')}</Text>
                <Button label={t('brandingRetry')} onClick={loadMcpTokens} />
              </div>
            )}

            <CredentialTable
              title={t('mcpTokenTitle')}
              createLabel={t('mcpTokenCreate')}
              onCreate={() => setView('create')}
              query={tokenSearch}
              onQueryChange={setTokenSearch}
              columns={[t('appPasswordLabel'), t('mcpTokenScope'), t('appPasswordExpires')]}
              rows={mcpTokens.map((token) => ({
                id: token.uuid,
                label: token.label,
                cells: [<bdi key="label">{token.label}</bdi>, permissions(token), expiryLabel(token.expiresAt)],
                searchText: [
                  token.label,
                  token.scope,
                  t(scopeLabelKeys[token.scope]),
                  token.vaultUuid,
                  vaults.find((vault) => vault.uuid === token.vaultUuid)?.name,
                  ...(token.tools ?? []),
                ].join(' '),
              }))}
              onManage={(id) => setView({ id })}
              empty={loading || loadFailed ? '' : t('mcpTokenEmpty')}
            />
          </>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

type CreateProps = Props & {
  onBack: () => void
  loadMcpTokens: () => Promise<void>
  expiryLabel: (value: string | null) => string
}

const CreateMcpToken = observer(({ application, onBack, loadMcpTokens, expiryLabel }: CreateProps) => {
  const { t, i18n } = useTranslation(['settings', 'common', 'sharing', 'navigation', 'files'])
  const [label, setLabel] = useState('')
  const [scope, setScope] = useState<McpTokenScope>('read-only')
  const [scopeTagUuids, setScopeTagUuids] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [createdWrites, setCreatedWrites] = useState(false)
  const [createdToken, setCreatedToken] = useState<string | null>(null)

  const [expiresInDays, setExpiresInDays] = useState<number | null>(null)
  const [createdExpiry, setCreatedExpiry] = useState<string | null>(null)
  const [folderUuids, setFolderUuids] = useState<string[]>([])
  const [folderSearch, setFolderSearch] = useState('')
  const expiryDuration = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'unit',
    unit: 'day',
    unitDisplay: 'long',
  })
  const [vaultUuid, setVaultUuid] = useState('')
  const [vaultSearch, setVaultSearch] = useState('')
  const [topicSearch, setTopicSearch] = useState('')
  const [toolSearch, setToolSearch] = useState('')
  const [excludedTools, setExcludedTools] = useState<string[]>([
    'notifications.events',
    'export.create',
    'notes.delete',
    'vaults.create',
    'format.delete',
  ])
  const vaults = application.vaults.getVaults()
  const matches = (text: string, search: string) => text.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  const visibleVaults = vaults.filter((vault) => matches(vault.name, vaultSearch))
  const sharedVault = vaults.find((vault) => vault.uuid === vaultUuid)?.isSharedVaultListing()
  const relayScope = folderUuids.length > 0 || !!sharedVault
  const availableWrites = relayScope ? relayWriteTools : writeTools
  const tools = [...readTools, ...(scope === 'read-write' ? availableWrites : [])].filter((tool) => {
    if (tool === 'notifications.events' && (vaultUuid || relayScope || scopeTagUuids.length)) return false
    if (vaultUuid && ['files.attach', 'tags.apply', 'notes.delete'].includes(tool)) return false
    if (scopeTagUuids.length && tool === 'notes.create') return false
    return !(vaultUuid || relayScope || scopeTagUuids.length) || (tool !== 'export.create' && tool !== 'vaults.create')
  })
  const allowedTools = tools.filter((tool) => !excludedTools.includes(tool))
  const toolGroups = [
    { title: t('navigation:notes'), prefix: 'notes.' },
    { title: t('bookmarks'), prefix: 'bookmarks.' },
    { title: t('reminders'), prefix: 'reminders.' },
    { title: t('notifications'), prefix: 'notifications.' },
    { title: t('todos'), prefix: 'todos.' },
    { title: t('templates'), prefix: 'templates.' },
    { title: t('research'), prefix: 'research.' },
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
      entries: tools.filter(
        (tool) => tool.startsWith(prefix) && matches(`${title} ${tool} ${toolHelp.get(tool) ?? ''}`, toolSearch),
      ),
    }))
    .filter((group) => group.entries.length)
  const tags = application.items
    .getDisplayableTags()
    .filter((tag) => !vaultUuid || application.vaults.getItemVault(tag)?.uuid === vaultUuid)
  const folders = application.items
    .getItems<SNFolder>(FolderContentType)
    .filter((folder) => (application.vaults.getItemVault(folder)?.uuid ?? '') === vaultUuid)
  const visibleFolders = folders.filter((folder) => matches(folder.title, folderSearch))
  const visibleTags = tags.filter((tag) => matches(tag.title, topicSearch))
  const toggleSelection = (uuid: string) => (current: string[]) =>
    current.includes(uuid) ? current.filter((id) => id !== uuid) : [...current, uuid]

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
      const writes = allowedTools.some((tool) => writeTools.includes(tool))
      const relay = writes && relayScope
      const primaryKeyUuid =
        vault && writes && !relay ? application.primaryVaultItemsKeyUuid(vault.systemIdentifier) : undefined
      if (
        (vault &&
          writes &&
          !relay &&
          (!keys.some((key) => key.uuid === primaryKeyUuid) || vault.isSharedVaultListing())) ||
        (relay && vault?.isSharedVaultListing() && !vault.sharing?.sharedVaultUuid)
      ) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenKeysUnavailable') }))
        return
      }
      const itemsKeys: WrappableItemsKey[] = keys.map((key) => ({
        ...(vault && {
          vault: {
            uuid: vault.uuid,
            systemIdentifier: vault.systemIdentifier,
            name: vault.name,
            shared: vault.isSharedVaultListing(),
            sharedVaultUuid: vault.sharing?.sharedVaultUuid,
            primaryKeyUuid,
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
        wrapped = await wrapItemsKeys(itemsKeys, crypto, allowedTools, folderUuids, relay)
      } finally {
        crypto.deinit()
      }

      const response = await application.legacyApi.createMcpToken({
        label: trimmed,
        ...(expiresInDays !== null && { expiresInDays }),
        scope: writes ? 'write' : 'read',
        scopeTagUuids: scopeTagUuids.length > 0 ? scopeTagUuids : undefined,
        wrappedKeys: wrapped.wrappedKeys,
        kdfSalt: wrapped.kdfSalt,
        kdfParams: wrapped.kdfParams,
      })

      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenCreateFailed') }))
        return
      }

      const data = (
        response as { data?: { token?: string; mcpToken?: Pick<McpToken, 'expiresAt' | 'uuid' | 'relay'> } }
      ).data
      const created = data?.mcpToken
      const serverToken = data?.token
      const discard = async () => {
        let revoked = false
        if (created?.uuid) {
          try {
            revoked = !isErrorResponse(await application.legacyApi.deleteMcpToken(created.uuid))
          } catch {
            // Never disclose a token if rollback cannot be confirmed.
          }
        }
        await loadMcpTokens()
        return revoked
      }
      if (relay && (created?.relay !== true || !created.uuid || !wrapped.relayKey || !serverToken)) {
        const revoked = await discard()
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: revoked ? appI18n.t('settings:mcpRelayUnsupported') : appI18n.t('settings:mcpRelayCleanupFailed'),
        }))
        return
      }
      if (!serverToken) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenMissingSecret') }))
        return
      }

      // Older servers ignore expiresInDays. Never hand out a permanent credential for a timed request.
      if (expiresInDays !== null && !(Date.parse(created?.expiresAt ?? '') > Date.now())) {
        const revoked = await discard()
        if (relay && !revoked) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpRelayCleanupFailed') }))
          return
        }
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: appI18n.t('settings:mcpTokenExpiryUnsupported', {
            defaultValue:
              'The server did not confirm an expiration date. Update the server before creating a timed token.',
          }),
        }))
        return
      }

      if (relay && created && wrapped.relayKey) {
        try {
          await saveRelayGrant(application, {
            tokenUuid: created.uuid,
            key: wrapped.relayKey,
            vaultUuid: vault?.uuid,
            sharedVaultUuid: vault?.sharing?.sharedVaultUuid,
            folderUuids,
            tagUuids: scopeTagUuids,
            tools: allowedTools,
            expiresAt: created.expiresAt ?? undefined,
          })
        } catch {
          const revoked = await discard()
          await forgetRelayGrant(application, created.uuid).catch(() => undefined)
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: revoked ? appI18n.t('settings:mcpRelaySaveFailed') : appI18n.t('settings:mcpRelayCleanupFailed'),
          }))
          return
        }
      }

      // The full token is the server token plus the client-only wrap secret.
      // It is never logged and never persisted; it is shown to the user once.
      const fullToken = serverToken + '.' + wrapped.wrapSecret
      achievements.markEvent(METRICS.mcpTokenAdded)
      setCreatedWrites(writes)
      setCreatedExpiry(data?.mcpToken?.expiresAt ?? null)
      setCreatedToken(fullToken)
      await loadMcpTokens()
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: appI18n.t('settings:mcpTokenCreateFailed') }))
    } finally {
      setCreating(false)
    }
  }

  if (createdToken) {
    return (
      <CredentialPage key="secret" title={t('mcpTokenCopy')} onBack={onBack}>
        {createdExpiry && <Text>{expiryLabel(createdExpiry)}</Text>}
        {createdWrites && relayScope && <Text>{t('mcpRelayHelp')}</Text>}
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
        <Button className="mt-3" label={t('common:done')} onClick={onBack} />
      </CredentialPage>
    )
  }
  return (
    <CredentialPage
      title={t('mcpTokenCreate')}
      onBack={() => {
        if (!creating) onBack()
      }}
    >
      <Text>{t('mcpTokenDescription')}</Text>
      <Text className="mt-2">{t('mcpTokenOneTimeHelp')}</Text>

      <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
        <Subtitle className="text-warning">{t('mcpTokenWarningTitle')}</Subtitle>
        <Text className="mt-1">{t('mcpTokenWarning')}</Text>
        <Text className="mt-1">
          {t('mcpTokenBridgeLimits', {
            defaultValue:
              'Tool, topic and folder limits are advisory. The MCP bridge applies them after decryption. Anyone with the full token can bypass these filters and read other notes encrypted with the same keys.',
          })}
        </Text>
      </div>
      <div className="mt-2 flex flex-col gap-2">
        <DecoratedInput
          aria-label={t('appPasswordLabel')}
          placeholder={t('appPasswordLabelPlaceholder')}
          value={label}
          onChange={(value) => setLabel(value)}
          disabled={creating}
        />

        <label className="text-passive-0 flex flex-shrink-0 items-center gap-2 text-sm">
          {t('appPasswordExpires')}
          <select
            className="border-border bg-default text-foreground rounded border border-solid px-2 py-1.5 text-sm"
            value={expiresInDays === null ? '' : String(expiresInDays)}
            onChange={(event) => setExpiresInDays(event.target.value === '' ? null : Number(event.target.value))}
            disabled={creating}
          >
            <option value="">{t('never')}</option>
            {EXPIRY_DAYS.map((days) => (
              <option key={days} value={days}>
                {expiryDuration.format(days)}
              </option>
            ))}
          </select>
        </label>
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
            <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
              {[undefined, ...visibleVaults].map((vault) => {
                const uuid = vault?.uuid ?? ''
                return (
                  <label key={uuid} className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="mcp-vault"
                      value={uuid}
                      checked={vaultUuid === uuid}
                      disabled={creating || (!!vault && application.vaultLocks.isVaultLocked(vault))}
                      onChange={() => {
                        setVaultUuid(uuid)
                        setScopeTagUuids([])
                        setFolderUuids([])
                        setScope('read-only')
                      }}
                    />
                    {vault?.name ?? t('navigation:allNotes')}
                  </label>
                )
              })}
              {!visibleVaults.length && <Text>{t('files:noResults')}</Text>}
            </div>
          </details>
        )}
        <fieldset className="mt-1 flex flex-col">
          <legend>
            <Subtitle>{t('mcpTokenScope')}</Subtitle>
          </legend>
          {relayScope && <Text>{t('mcpRelayHelp')}</Text>}
          {(['read-only', 'read-write'] as const).map((value) => (
            <label key={value} className="mt-1 flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="mcp-token-scope"
                value={value}
                checked={scope === value}
                onChange={() => setScope(value)}
                disabled={creating}
              />
              {t(scopeLabelKeys[value])}
            </label>
          ))}
        </fieldset>

        <details className="border-border rounded border p-3">
          <summary className="cursor-pointer font-medium">
            {t('mcpTokenTools')} · {allowedTools.length}/{tools.length}
          </summary>
          <Text className="my-2">{t('mcpScopedToolHelp')}</Text>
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
                  <div key={tool}>
                    <Checkbox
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
                    {toolHelp.has(tool) && <Text className="text-passive-1 ms-5 text-xs">{toolHelp.get(tool)}</Text>}
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
        </details>
        <details className="border-border rounded border p-3">
          <summary className="cursor-pointer font-medium">
            {t('navigation:folders')} · {folderUuids.length}
          </summary>
          <Text className="my-2">{t('mcpTokenFolderHelp')}</Text>
          <input
            type="search"
            aria-label={t('navigation:folders')}
            placeholder={t('common:search')}
            value={folderSearch}
            onChange={(event) => setFolderSearch(event.target.value)}
            className="bg-default border-border my-2 w-full rounded border p-2"
          />
          <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
            {!visibleFolders.length && <Text>{t('files:noResults')}</Text>}
            {visibleFolders.map((folder) => (
              <Checkbox
                key={folder.uuid}
                name={`mcp-token-folder-${folder.uuid}`}
                label={folder.title || folder.uuid}
                checked={folderUuids.includes(folder.uuid)}
                onChange={() => setFolderUuids(toggleSelection(folder.uuid))}
                disabled={creating}
              />
            ))}
          </div>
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
            {!relayScope && <Text className="mb-2">{t('mcpTokenLimitTopicsHelp')}</Text>}
            {tags.length === 0 && <Text>{t('mcpTokenNoTopics')}</Text>}
            {!!tags.length && !visibleTags.length && <Text>{t('files:noResults')}</Text>}
            {visibleTags.map((tag) => (
              <Checkbox
                key={tag.uuid}
                name={`mcp-token-tag-${tag.uuid}`}
                label={tag.title}
                checked={scopeTagUuids.includes(tag.uuid)}
                onChange={() => setScopeTagUuids(toggleSelection(tag.uuid))}
                disabled={creating}
              />
            ))}
          </div>
        </details>

        <div>
          <Button
            label={t('common:create')}
            primary
            disabled={creating || !allowedTools.length}
            onClick={handleCreate}
          />
        </div>
      </div>
    </CredentialPage>
  )
})

export default observer(McpTokens)
