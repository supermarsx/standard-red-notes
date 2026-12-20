import { AdminNotice } from './AdminNotice'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import {
  applyDeploymentBranding,
  bundledBrandAsset,
  DEFAULT_BRANDING,
  normalizeDeploymentBranding,
  type DeploymentBranding,
} from '@/Branding/DeploymentBranding'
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
const columns = { gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 17rem), 1fr))' }
const inputClass =
  'border-border bg-default text-text min-w-0 w-full rounded border px-2.5 py-2 focus:ring-2 focus:ring-info'

function PreviewImage({ url, fallback, size, label }: { url?: string; fallback: string; size: number; label: string }) {
  const { t } = useTranslation('settings')
  const [loadedUrl, setLoadedUrl] = useState(url)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (loadedUrl === url) {
      return
    }
    // Avoid requesting every partial URL while the administrator types.
    const timer = setTimeout(() => {
      setLoadedUrl(url)
      setFailed(false)
    }, 400)
    return () => clearTimeout(timer)
  }, [loadedUrl, url])
  const custom = loadedUrl === url && url
  return (
    <span className="flex shrink-0 items-center gap-1">
      <img
        key={custom || fallback}
        src={custom && !failed ? custom : bundledBrandAsset(fallback)}
        alt={label}
        referrerPolicy="no-referrer"
        className="rounded-[20%] object-contain"
        style={{ width: size, height: size }}
        onError={custom && !failed ? () => setFailed(true) : undefined}
      />
      {failed && custom && (
        <span role="img" aria-label={t('brandingImageError')} title={t('brandingImageError')} className="cursor-help">
          ⚠
        </span>
      )}
    </span>
  )
}

function BrandingPreview({ brand, mode }: { brand: DeploymentBranding; mode: 'light' | 'dark' }) {
  const { t } = useTranslation('settings')
  const night = mode === 'dark'
  const mark = `brand/icon-${mode}.svg`
  return (
    <figure
      aria-label={t(night ? 'brandingDark' : 'brandingLight') + ' · ' + t('brandingPreview')}
      className="border-border m-0 min-w-0 overflow-hidden rounded-lg border"
      style={{ backgroundColor: night ? '#191b22' : '#fff', color: night ? '#f5f6fa' : '#22242c', colorScheme: mode }}
    >
      <figcaption className="flex flex-wrap items-center justify-between gap-2 bg-current/5 px-3 py-2 text-xs">
        <span className="flex min-w-0 items-center gap-2">
          <PreviewImage url={brand[`${mode}Favicon`]} fallback={mark} size={16} label={t('brandingFavicon')} />
          <bdi className="truncate">{brand.name}</bdi>
        </span>
        <span>{t('brandingPreview')}</span>
      </figcaption>
      <div className="flex min-w-0 items-center justify-between gap-3 p-4">
        <div className="flex min-w-0 flex-col items-start gap-2">
          <PreviewImage url={brand[`${mode}Logo`]} fallback={mark} size={40} label={t('brandingLogo')} />
          <bdi className="w-full truncate text-base font-semibold" title={brand.name}>
            {brand.name}
          </bdi>
          <span
            className="h-1 w-12 rounded-full"
            style={{ backgroundColor: brand[`${mode}Accent`] ?? (night ? '#F36C8F' : '#B81C42') }}
          />
        </div>
        <div className="flex w-20 shrink-0 flex-col items-center gap-1 text-xs">
          <PreviewImage
            url={brand[`${mode}AppIcon`]}
            fallback={`android-chrome-192x192${night ? '-dark' : ''}.png`}
            size={44}
            label={t('brandingAppIcon')}
          />
          <bdi className="w-full truncate text-center" title={brand.shortName}>
            {brand.shortName}
          </bdi>
        </div>
      </div>
    </figure>
  )
}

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
  const [saved, setSaved] = useState<Partial<DeploymentBranding>>({})
  const id = useId()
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
        setSaved(response.data)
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

  const branding: Partial<DeploymentBranding> = {}
  for (const { field } of fields) {
    const value = values[field]?.trim()
    if (value) {
      branding[field] = value
    }
  }
  const preview = normalizeDeploymentBranding(branding)
  const dirty = fields.some(({ field }) => (values[field] ?? '') !== (saved[field] ?? ''))
  const invalid = (field: keyof DeploymentBranding) => {
    const value = branding[field]
    if (!value) {
      return false
    }
    return field === 'name' || field === 'shortName' ? preview[field] !== value : !preview[field]
  }
  const change = (next: Partial<DeploymentBranding>) => {
    setValues(next)
    setStatus('ready')
  }

  const canSave = dirty && status !== 'saving' && !fields.some(({ field }) => invalid(field))
  const save = async () => {
    if (!canSave) {
      return
    }
    const host = application.getHost.execute().getValue()
    setStatus('saving')
    try {
      const response = await application.serverJsonRequestWithMethod<unknown>(brandingPath, 'PUT', branding)
      noteIfForbidden(response)
      if (!response.ok || !isBranding(response.data)) {
        setStatus('save-error')
        return
      }
      applyDeploymentBranding(response.data, host)
      setSaved(response.data)
      setValues(response.data)
      setStatus('saved')
    } catch {
      setStatus('save-error')
    }
  }

  const renderFields = (group: readonly (typeof fields)[number][]) =>
    group.map(({ field, label, limit }) => {
      const color = field === 'lightAccent' || field === 'darkAccent'
      const name = field === 'name' || field === 'shortName'
      const value = values[field] ?? ''
      const inputId = id + field
      const fallback = field === 'darkAccent' ? '#F36C8F' : '#B81C42'
      const error = invalid(field)
      return (
        <div key={field} className="flex min-w-0 flex-col gap-1 text-sm">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={inputId} className="font-medium">
              {t(label)}
            </label>
            {name && (
              <span className="text-passive-0 text-xs" dir="ltr">
                {value.length}/{limit}
              </span>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {color && (
              <input
                type="color"
                className="border-border h-10 w-11 shrink-0 cursor-pointer rounded border bg-transparent p-1"
                aria-label={t('brandingPickColor')}
                value={preview[field] ?? fallback}
                onChange={(event) => change({ ...values, [field]: event.target.value.toUpperCase() })}
              />
            )}
            <input
              id={inputId}
              name={field}
              className={inputClass + (color ? ' flex-1 basis-24 font-mono' : '') + (error ? ' border-danger' : '')}
              value={value}
              onChange={(event) => change({ ...values, [field]: event.target.value })}
              maxLength={limit}
              placeholder={
                name
                  ? DEFAULT_BRANDING[field]
                  : color
                    ? fallback
                    : '/assets/' +
                      (field.endsWith('Logo') ? 'logo.svg' : field.endsWith('Favicon') ? 'favicon.png' : 'icon-512.png')
              }
              aria-invalid={error}
              aria-describedby={error ? inputId + '-error' : undefined}
              spellCheck={false}
              autoComplete="off"
              inputMode={name || color ? 'text' : 'url'}
              dir={name ? 'auto' : 'ltr'}
            />
            {color && (
              <Button
                small
                aria-label={common('clear') + ' · ' + t(label)}
                disabled={!value}
                label={common('clear')}
                onClick={() => change({ ...values, [field]: '' })}
              />
            )}
          </div>
          {error && (
            <span id={inputId + '-error'} className="text-danger text-xs" role="alert">
              {name ? t('brandingInvalidName') : color ? '#RRGGBB' : t('brandingInvalidImage')}
            </span>
          )}
        </div>
      )
    })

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
          className="mt-4 flex min-w-0 flex-col gap-4"
          aria-busy={status === 'saving'}
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <fieldset className="grid min-w-0 gap-4" disabled={status === 'saving'}>
            <div className="grid min-w-0 gap-3" style={columns}>
              {renderFields(names)}
            </div>
            <Text className="text-sm">{t('brandingAssetHelp')}</Text>
            <div className="grid min-w-0 gap-4" style={columns}>
              {(['light', 'dark'] as const).map((mode) => (
                <fieldset key={mode} className="border-border flex min-w-0 flex-col gap-3 rounded-xl border p-3">
                  <legend className="px-1 text-sm font-semibold">
                    {t(mode === 'light' ? 'brandingLight' : 'brandingDark')}
                  </legend>
                  <BrandingPreview brand={preview} mode={mode} />
                  {renderFields(mode === 'light' ? light : dark)}
                  {mode === 'dark' && (
                    <Button
                      small
                      label={t('brandingCopyLight')}
                      onClick={() =>
                        change({
                          ...values,
                          darkLogo: values.lightLogo,
                          darkFavicon: values.lightFavicon,
                          darkAppIcon: values.lightAppIcon,
                          darkAccent: values.lightAccent,
                        })
                      }
                    />
                  )}
                </fieldset>
              ))}
            </div>
          </fieldset>
          <div role="status" className="text-sm">
            {dirty && t('brandingUnsaved')}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" primary label={common('save')} loading={status === 'saving'} disabled={!canSave} />
            <Button
              label={t('brandingDiscard')}
              disabled={!dirty || status === 'saving'}
              onClick={() => change(saved)}
            />
            <Button
              type="button"
              label={t('brandingReset')}
              disabled={status === 'saving'}
              onClick={() => change({})}
            />
          </div>
          {status === 'saved' && <AdminNotice info message={t('brandingSaved')} />}
          {status === 'save-error' && <AdminNotice message={t('brandingSaveError')} />}
        </form>
      )}
    </PreferencesSegment>
  )
}
