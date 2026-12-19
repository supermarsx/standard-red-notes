import { AdminNotice } from './AdminNotice'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import { applyDeploymentBranding, DEFAULT_BRANDING, type DeploymentBranding } from '@/Branding/DeploymentBranding'
import Button from '@/Components/Button/Button'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'

type Props = {
  application: WebApplication
  noteIfForbidden: (response: { status?: number }) => void
}

const names = [
  { field: 'name', label: 'brandingName', limit: 80 },
  { field: 'shortName', label: 'brandingShortName', limit: 32 },
] as const
const light = [
  { field: 'lightLogo', label: 'brandingLogo', limit: 2048 },
  { field: 'lightFavicon', label: 'brandingFavicon', limit: 2048 },
  { field: 'lightAppIcon', label: 'brandingAppIcon', limit: 2048 },
  { field: 'lightAccent', label: 'brandingAccent', limit: 7 },
] as const
const dark = [
  { field: 'darkLogo', label: 'brandingLogo', limit: 2048 },
  { field: 'darkFavicon', label: 'brandingFavicon', limit: 2048 },
  { field: 'darkAppIcon', label: 'brandingAppIcon', limit: 2048 },
  { field: 'darkAccent', label: 'brandingAccent', limit: 7 },
] as const
const fields = [...names, ...light, ...dark]
const brandingPath = '/v1/admin/branding'

function isBranding(value: unknown): value is DeploymentBranding {
  return (
    value !== null &&
    typeof value === 'object' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'shortName' in value &&
    typeof value.shortName === 'string'
  )
}

export default function AdminBranding({ application, noteIfForbidden }: Props) {
  const { t } = useTranslation('settings')
  const { t: common } = useTranslation('common')
  const [values, setValues] = useState<Partial<DeploymentBranding>>({})
  const [status, setStatus] = useState<'loading' | 'ready' | 'load-error' | 'saving' | 'saved' | 'save-error'>(
    'loading',
  )
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    const request = new AbortController()
    void application
      .serverGetJsonRequest<unknown>(brandingPath, request.signal)
      .then((response) => {
        if (request.signal.aborted) {
          return
        }
        if (!response.ok || !isBranding(response.data)) {
          setStatus('load-error')
          return
        }
        setValues(response.data)
        setStatus('ready')
      })
      .catch(() => {
        if (!request.signal.aborted) {
          setStatus('load-error')
        }
      })
    return () => request.abort()
  }, [application, loadAttempt])

  const save = async (reset = false) => {
    const host = application.getHost.execute().getValue()
    setStatus('saving')
    const branding: Partial<DeploymentBranding> = {}
    if (!reset) {
      for (const { field } of fields) {
        const value = values[field]?.trim()
        if (value) {
          branding[field] = value
        }
      }
    }
    try {
      const response = await application.serverJsonRequestWithMethod<unknown>(brandingPath, 'PUT', branding)
      noteIfForbidden(response)
      if (!response.ok || !isBranding(response.data)) {
        setStatus('save-error')
        return
      }
      applyDeploymentBranding(response.data, host)
      setValues(response.data)
      setStatus('saved')
    } catch {
      setStatus('save-error')
    }
  }

  const renderFields = (group: readonly (typeof fields)[number][]) =>
    group.map(({ field, label, limit }) => (
      <label key={field} className="flex flex-col gap-1 text-sm">
        {t(label)}
        <input
          className="border-border bg-default text-text rounded border px-2 py-1.5"
          value={values[field] ?? ''}
          onChange={(event) => {
            setValues((current) => ({ ...current, [field]: event.target.value }))
            setStatus('ready')
          }}
          maxLength={limit}
          placeholder={
            field === 'lightAccent'
              ? '#B81C42'
              : field === 'darkAccent'
                ? '#F36C8F'
                : field === 'name' || field === 'shortName'
                  ? DEFAULT_BRANDING[field]
                  : undefined
          }
          pattern={field.endsWith('Accent') ? '#[0-9a-fA-F]{6}' : undefined}
          spellCheck={false}
          autoComplete="off"
          dir="auto"
        />
      </label>
    ))

  return (
    <PreferencesSegment>
      <Title>{t('brandingTitle')}</Title>
      <Text>{t('brandingDescription')}</Text>
      {status === 'loading' ? (
        <p role="status">{common('loading')}</p>
      ) : status === 'load-error' ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <AdminNotice message={t('brandingLoadError')} />
          <Button
            label={t('brandingRetry')}
            onClick={() => {
              setStatus('loading')
              setLoadAttempt((attempt) => attempt + 1)
            }}
          />
        </div>
      ) : (
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <fieldset className="grid gap-3" disabled={status === 'saving'}>
            {renderFields(names)}
            <div className="grid gap-3 md:grid-cols-2">
              <fieldset className="border-border grid gap-3 rounded border p-3">
                <legend className="px-1 text-sm font-semibold">{t('brandingLight')}</legend>
                {renderFields(light)}
              </fieldset>
              <fieldset className="border-border grid gap-3 rounded border p-3">
                <legend className="px-1 text-sm font-semibold">{t('brandingDark')}</legend>
                {renderFields(dark)}
              </fieldset>
            </div>
          </fieldset>
          <Text className="text-sm">{t('brandingAssetHelp')}</Text>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              primary
              label={common('save')}
              loading={status === 'saving'}
              disabled={status === 'saving'}
            />
            <Button
              type="button"
              label={t('brandingReset')}
              disabled={status === 'saving'}
              onClick={() => void save(true)}
            />
          </div>
          {status === 'saved' && <AdminNotice info message={t('brandingSaved')} />}
          {status === 'save-error' && <AdminNotice message={t('brandingSaveError')} />}
        </form>
      )}
    </PreferencesSegment>
  )
}
