import { confirmDialog } from '@standardnotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { isErrorResponse } from '@standardnotes/snjs'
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
import CopyButton from '../TwoFactorAuth/CopyButton'

import { wrapItemsKeys, WrappableItemsKey } from './wrapKeys'
import { achievements, METRICS } from '@/Achievements'

type Props = {
  application: WebApplication
}

type McpToken = {
  uuid: string
  label: string
  scope: string
  scopeTagUuids: string[] | null
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
}

type McpTokenScope = 'read-only' | 'read-write'

const scopeLabelKeys = {
  'read-only': 'sharing:permission_read',
  'read-write': 'sharing:permission_write',
} as const satisfies Record<McpTokenScope, string>

const McpTokens: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common', 'sharing', 'navigation'])
  const [mcpTokens, setMcpTokens] = useState<McpToken[]>([])
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [label, setLabel] = useState('')
  const [scope, setScope] = useState<McpTokenScope>('read-only')
  const [scopeTagUuids, setScopeTagUuids] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [createdToken, setCreatedToken] = useState<string | null>(null)

  const tags = useMemo(() => application.items.getDisplayableTags(), [application])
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

  const handleCreate = useCallback(async () => {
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
      const itemsKeys: WrappableItemsKey[] = application.items.getDisplayableItemsKeys().map((key) => ({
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
        wrapped = await wrapItemsKeys(itemsKeys, crypto)
      } finally {
        crypto.deinit()
      }

      const response = await application.legacyApi.createMcpToken({
        label: trimmed,
        scope,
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
  }, [application, label, scope, scopeTagUuids, loadMcpTokens])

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
        <Subtitle>{t('mcpTokenCreate')}</Subtitle>
        <div className="mt-2 flex flex-col gap-2">
          <DecoratedInput
            aria-label={t('appPasswordLabel')}
            placeholder={t('appPasswordLabelPlaceholder')}
            value={label}
            onChange={(value) => setLabel(value)}
            disabled={creating}
          />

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
                  disabled={creating}
                />
                {t(scopeLabelKeys[value])}
              </label>
            ))}
          </fieldset>

          <div className="mt-1 flex flex-col">
            <Subtitle>{t('mcpTokenLimitTopics')}</Subtitle>
            <Text className="mb-2">{t('mcpTokenLimitTopicsHelp')}</Text>
            {tags.length === 0 && <Text>{t('mcpTokenNoTopics')}</Text>}
            {tags.map((tag) => (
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

          <div>
            <Button label={t('common:create')} primary disabled={creating} onClick={handleCreate} />
          </div>
        </div>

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
            <Button className="mt-3" label={t('common:done')} onClick={() => setCreatedToken(null)} />
          </div>
        )}
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        <Subtitle>{t('mcpTokenList')}</Subtitle>
        {loading && <Spinner className="mt-2 h-4 w-4" label={t('common:loading')} />}
        {!loading && loadFailed && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Text>{t('mcpTokenLoadFailed')}</Text>
            <Button label={t('brandingRetry')} onClick={loadMcpTokens} />
          </div>
        )}
        {!loading && !loadFailed && mcpTokens.length === 0 && <Text className="mt-2">{t('mcpTokenEmpty')}</Text>}
        {!loading &&
          mcpTokens.map((mcpToken) => (
            <div
              key={mcpToken.uuid}
              className="border-border mt-2 flex flex-col gap-2 rounded border border-solid p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col">
                <span className="text-base font-medium break-words lg:text-sm">
                  <bdi>{mcpToken.label}</bdi>
                </span>
                <span className="text-passive-0 text-sm break-words lg:text-xs">
                  {mcpToken.scope === 'read-only' || mcpToken.scope === 'read-write'
                    ? t(scopeLabelKeys[mcpToken.scope])
                    : mcpToken.scope}
                  {' · '}
                  {mcpToken.scopeTagUuids?.length
                    ? t('mcpTokenTopicCount', { total: mcpToken.scopeTagUuids.length })
                    : t('navigation:allNotes')}
                </span>
                <span className="text-passive-0 text-sm break-words lg:text-xs">
                  {t('mcpTokenDates', {
                    created: formatDate(mcpToken.createdAt),
                    lastUsed: formatDate(mcpToken.lastUsedAt),
                  })}
                </span>
              </div>
              <Button
                className="flex-shrink-0"
                label={t('sessionRevoke')}
                onClick={() => handleDelete(mcpToken.uuid)}
              />
            </div>
          ))}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(McpTokens)
