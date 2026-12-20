import { AdminNotice } from './AdminNotice'
import {
  currentAdminProfileCopy,
  useAdminProfileCopy,
  type AdminProfileCopy,
} from '@/Internationalization/useAdminProfileCopy'
import { useTranslation } from 'react-i18next'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { isErrorResponse } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

import { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import Dropdown from '@/Components/Dropdown/Dropdown'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import Spinner from '@/Components/Spinner/Spinner'
import { AdminServerSettings, settingSource, settingSourceChipClass } from './adminHelpers'
import EmailDeliveryControlPlane, { EmailDeliveryControlPlaneAvailability } from './EmailDeliveryControlPlane'

type EmailDeliveryPatch = Parameters<WebApplication['legacyApi']['adminSetServerSettings']>[0]

type Props = {
  application: WebApplication
  settings: AdminServerSettings | null
  sources: Record<string, string> | null
  loading: boolean
  unavailable: boolean
  error: string | null
  saving: boolean
  noteIfForbidden: (response: { status?: number }) => void
  onRetry: () => void
  saveSettings: (partial: EmailDeliveryPatch, successMessage: () => string) => Promise<boolean>
}

const tlsItems = (copy: AdminProfileCopy) => [
  { label: copy('adminProfilesEmailStartTLS'), value: 'starttls' },
  { label: copy('adminProfilesEmailImplicitTLS'), value: 'implicit' },
  { label: copy('adminProfilesEmailNoTLS'), value: 'insecure' },
]

const SourceChip: FunctionComponent<{ sources: Record<string, string> | null; keyName: string }> = ({
  sources,
  keyName,
}) => {
  const copy = useAdminProfileCopy()
  const source = settingSource(sources, keyName)

  return (
    <span className={`rounded px-2 py-0.5 text-xs font-bold ${settingSourceChipClass(source)}`}>
      {source === 'env'
        ? copy('adminProfilesSourceEnvironment')
        : source === 'persisted'
          ? copy('adminProfilesSourceSaved')
          : copy('adminProfilesDefault')}
    </span>
  )
}

const FieldLabel: FunctionComponent<{
  htmlFor: string
  label: string
  sources: Record<string, string> | null
  sourceKey: string
}> = ({ htmlFor, label, sources, sourceKey }) => (
  <div className="mb-1 flex flex-wrap items-center gap-2">
    <label htmlFor={htmlFor} className="text-sm font-semibold">
      {label}
    </label>
    <SourceChip sources={sources} keyName={sourceKey} />
  </div>
)

const AdminEmailDeliveryTab: FunctionComponent<Props> = ({
  application,
  settings,
  sources,
  loading,
  unavailable,
  error,
  saving,
  noteIfForbidden,
  onRetry,
  saveSettings,
}) => {
  const copy = useAdminProfileCopy()
  const { t } = useTranslation(['common', 'account'])
  const [host, setHost] = useState('')
  const [port, setPort] = useState('587')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [clearPassword, setClearPassword] = useState(false)
  const [from, setFrom] = useState('')
  const [tlsMode, setTlsMode] = useState<'implicit' | 'starttls' | 'insecure'>('starttls')
  const [testRecipient, setTestRecipient] = useState('')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<'invalid' | 'failed' | 'accepted' | null>(null)
  const [controlPlaneAvailability, setControlPlaneAvailability] =
    useState<EmailDeliveryControlPlaneAvailability>('probing')

  const handleControlPlaneAvailability = useCallback((availability: EmailDeliveryControlPlaneAvailability) => {
    setControlPlaneAvailability(availability)
  }, [])

  const emailDelivery = settings?.emailDelivery
  useEffect(() => {
    setHost(emailDelivery?.host ?? '')
    setPort(String(emailDelivery?.port ?? 587))
    setUsername(emailDelivery?.username ?? '')
    setFrom(emailDelivery?.from ?? '')
    setTlsMode(emailDelivery?.tlsMode ?? 'starttls')
    setPassword('')
    setClearPassword(false)
  }, [emailDelivery])

  const save = async (): Promise<void> => {
    const parsedPort = Number(port)
    if (!Number.isSafeInteger(parsedPort) || parsedPort < 1 || parsedPort > 65_535) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: currentAdminProfileCopy('adminProfilesEmailPortInvalid'),
      }))
      return
    }

    const patch: EmailDeliveryPatch = {
      emailDelivery: {
        host: host.trim() || null,
        port: parsedPort,
        username: username.trim() || null,
        from: from.trim() || null,
        tlsMode,
        ...(password.length > 0 ? { password } : clearPassword ? { password: null } : {}),
      },
    }
    const saved = await saveSettings(patch, () => currentAdminProfileCopy('adminProfilesEmailSaved'))
    if (saved) {
      setPassword('')
      setClearPassword(false)
    }
  }

  const testDelivery = async (): Promise<void> => {
    if (!/^\S+@\S+$/.test(testRecipient.trim())) {
      setTestResult('invalid')
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const response = await application.legacyApi.adminTestEmailDelivery(testRecipient.trim())
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        setTestResult('failed')
        return
      }
      setTestResult('accepted')
    } catch {
      setTestResult('failed')
    } finally {
      setTesting(false)
    }
  }

  return (
    <PreferencesSegment>
      <Title>{copy('adminProfilesEmailDelivery')}</Title>
      <Text>{copy('adminProfilesEmailDescription')}</Text>

      <EmailDeliveryControlPlane
        application={application}
        noteIfForbidden={noteIfForbidden}
        onAvailabilityChange={handleControlPlaneAvailability}
      />

      {controlPlaneAvailability === 'unavailable' ? (
        <div className="border-border mt-7 border-t pt-5">
          <Subtitle>{copy('adminProfilesEmailConfig')}</Subtitle>
          <Text className="mt-1 text-xs">{copy('adminProfilesEmailConfigHelp')}</Text>

          {loading ? (
            <Spinner className="mt-3 h-5 w-5" label={t('common:loading', { defaultValue: 'Loading…' })} />
          ) : unavailable ? (
            <Text className="mt-3">{copy('adminProfilesEmailUnavailable')}</Text>
          ) : error ? (
            <div className="mt-3">
              <Button className="mt-2" label={copy('adminProfilesRetry')} onClick={onRetry} />
            </div>
          ) : (
            <div className="mt-4 flex max-w-3xl flex-col gap-4">
              <div
                className={`rounded border p-3 ${
                  emailDelivery?.configured ? 'border-success bg-success-faded' : 'border-border bg-passive-5'
                }`}
              >
                <Subtitle>
                  {emailDelivery?.configured
                    ? copy('adminProfilesEmailReady')
                    : copy('adminProfilesEmailNotConfigured')}
                </Subtitle>
                <Text className="mt-1 text-xs">
                  {emailDelivery?.passwordConfigured
                    ? copy('adminProfilesEmailPasswordSetStatus')
                    : copy('adminProfilesEmailPasswordMissingStatus')}
                </Text>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <FieldLabel
                    htmlFor="email-smtp-host"
                    label={copy('adminProfilesEmailHost')}
                    sources={sources}
                    sourceKey="emailDelivery.host"
                  />
                  <DecoratedInput
                    id="email-smtp-host"
                    placeholder="smtp.example.com"
                    value={host}
                    onChange={setHost}
                    disabled={saving}
                  />
                </div>
                <div>
                  <FieldLabel
                    htmlFor="email-smtp-port"
                    label={copy('adminProfilesEmailPort')}
                    sources={sources}
                    sourceKey="emailDelivery.port"
                  />
                  <DecoratedInput
                    id="email-smtp-port"
                    type="number"
                    value={port}
                    onChange={setPort}
                    disabled={saving}
                  />
                </div>
                <div>
                  <FieldLabel
                    htmlFor="email-smtp-username"
                    label={copy('auth:username')}
                    sources={sources}
                    sourceKey="emailDelivery.username"
                  />
                  <DecoratedInput
                    id="email-smtp-username"
                    autocomplete={false}
                    value={username}
                    onChange={setUsername}
                    disabled={saving}
                  />
                </div>
                <div>
                  <FieldLabel
                    htmlFor="email-smtp-password"
                    label={copy('adminProfilesEmailPassword')}
                    sources={sources}
                    sourceKey="emailDelivery.password"
                  />
                  <DecoratedInput
                    id="email-smtp-password"
                    type="password"
                    placeholder={
                      emailDelivery?.passwordConfigured
                        ? copy('adminProfilesEmailPreservePassword')
                        : copy('adminProfilesEmailEnterPassword')
                    }
                    value={password}
                    onChange={(value) => {
                      setPassword(value)
                      if (value.length > 0) {
                        setClearPassword(false)
                      }
                    }}
                    disabled={saving || clearPassword}
                  />
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      label={
                        clearPassword ? copy('adminProfilesEmailCancelClear') : copy('adminProfilesEmailClearPassword')
                      }
                      onClick={() => {
                        setClearPassword((value) => !value)
                        setPassword('')
                      }}
                      disabled={saving || !emailDelivery?.passwordConfigured}
                    />
                    {clearPassword ? (
                      <Text className="text-warning text-xs">{copy('adminProfilesEmailClearWarning')}</Text>
                    ) : null}
                  </div>
                </div>
                <div>
                  <FieldLabel
                    htmlFor="email-smtp-from"
                    label={copy('adminProfilesEmailFrom')}
                    sources={sources}
                    sourceKey="emailDelivery.from"
                  />
                  <DecoratedInput
                    id="email-smtp-from"
                    placeholder="Standard Red Notes <notes@example.com>"
                    value={from}
                    onChange={setFrom}
                    disabled={saving}
                  />
                </div>
                <div>
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <label className="text-sm font-semibold">{copy('adminProfilesEmailTlsMode')}</label>
                    <SourceChip sources={sources} keyName="emailDelivery.tlsMode" />
                  </div>
                  <Dropdown
                    label={copy('adminProfilesEmailSmtpTls')}
                    items={tlsItems(copy)}
                    value={tlsMode}
                    onChange={(value) => setTlsMode(value as typeof tlsMode)}
                    disabled={saving}
                  />
                </div>
              </div>

              {tlsMode === 'insecure' ? (
                <div className="border-danger bg-danger-faded rounded border p-3" role="alert">
                  <Subtitle>{copy('adminProfilesEmailInsecure')}</Subtitle>
                  <Text className="mt-1 text-xs">{copy('adminProfilesEmailInsecureHelp')}</Text>
                </div>
              ) : null}

              <div>
                <Button
                  label={saving ? copy('adminProfilesSaving') : copy('adminProfilesEmailSave')}
                  onClick={() => void save()}
                  disabled={saving}
                />
              </div>

              <div className="border-border mt-2 border-t pt-4">
                <Subtitle>{copy('adminProfilesEmailTestTitle')}</Subtitle>
                <Text className="mt-1 text-xs">{copy('adminProfilesEmailTestHelp')}</Text>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <DecoratedInput
                    className={{ container: 'w-96 max-w-full' }}
                    aria-label={t('account:email', { defaultValue: 'Email' })}
                    placeholder="operator@example.com"
                    value={testRecipient}
                    onChange={setTestRecipient}
                    onEnter={() => void testDelivery()}
                    disabled={testing}
                  />
                  <Button
                    label={testing ? copy('adminProfilesEmailSending') : copy('adminProfilesEmailSendTest')}
                    onClick={() => void testDelivery()}
                    disabled={testing || !emailDelivery?.configured}
                  />
                </div>
                {testResult ? (
                  <AdminNotice
                    info={testResult === 'accepted'}
                    message={
                      testResult === 'invalid'
                        ? copy('adminProfilesEmailRecipientInvalid')
                        : testResult === 'failed'
                          ? copy('adminProfilesEmailTestFailed')
                          : copy('adminProfilesEmailTestSuccess')
                    }
                  />
                ) : null}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </PreferencesSegment>
  )
}

export default AdminEmailDeliveryTab
