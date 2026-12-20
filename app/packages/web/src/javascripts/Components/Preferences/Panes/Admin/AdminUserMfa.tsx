import { AdminNotice } from './AdminNotice'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import type { WebApplication } from '@/Application/WebApplication'
import { isErrorResponse, type AdminUserMfaStatus } from '@standardrednotes/snjs'
import { confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'

type FactorError = 'adminFactorStatusFailed' | 'adminFactorResetFailed'

const AdminUserMfa = ({
  application,
  userUuid,
  email,
  noteIfForbidden,
  onReset,
}: {
  application: WebApplication
  userUuid: string
  email: string
  noteIfForbidden: (response: { status?: number }) => void
  onReset?: (uuid: string) => void
}) => {
  const { t, i18n } = useTranslation('settings')
  const number = new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language)
  const generation = useRef<{ active: boolean; busy: boolean } | undefined>(undefined)
  const [snapshot, setSnapshot] = useState<{ uuid: string; status: AdminUserMfaStatus }>()
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState<FactorError>()
  useEffect(() => {
    const request = { active: true, busy: false }
    generation.current = request
    setLoading(true)
    setError(undefined)
    setResetting(false)
    void (async () => {
      try {
        const response = await application.legacyApi.adminGetUserMfaStatus(userUuid)
        if (generation.current !== request || !request.active) {
          return
        }
        noteIfForbidden(response)
        if (isErrorResponse(response) || !response.data) {
          setSnapshot(undefined)
          setError('adminFactorStatusFailed')
          return
        }
        setSnapshot({ uuid: userUuid, status: response.data })
      } catch {
        if (generation.current === request && request.active) {
          setSnapshot(undefined)
          setError('adminFactorStatusFailed')
        }
      } finally {
        if (generation.current === request && request.active) {
          setLoading(false)
        }
      }
    })()
    return () => {
      request.active = false
    }
  }, [application, userUuid, revision, noteIfForbidden])
  const status = snapshot?.uuid === userUuid ? snapshot.status : undefined
  const reset = async () => {
    const request = generation.current
    if (!request?.active || request.busy || loading || resetting || !status) {
      return
    }
    request.busy = true
    setResetting(true)
    setError(undefined)
    const isCurrent = () => request.active && generation.current === request
    try {
      const confirmed = await confirmDialog({
        title: () => i18n.t('settings:adminFactorReset'),
        text: () => i18n.t('settings:adminFactorResetConfirm', { email: escapeHtmlString(email) }),
        confirmButtonText: () => i18n.t('settings:adminFactorResetAndSignOut'),
        confirmButtonStyle: 'danger',
      })
      if (!confirmed || !isCurrent()) {
        return
      }
      const response = await application.legacyApi.adminResetAllUserFactors(userUuid)
      if (!isCurrent()) {
        return
      }
      noteIfForbidden(response)
      if (
        isErrorResponse(response) ||
        response.data?.success !== true ||
        response.data.userUuid !== userUuid ||
        response.data.scope !== 'all_factors'
      ) {
        setError('adminFactorResetFailed')
        return
      }
      setSnapshot({ uuid: userUuid, status: response.data.status })
      onReset?.(userUuid)
    } catch {
      if (isCurrent()) {
        setError('adminFactorResetFailed')
      }
    } finally {
      request.busy = false
      if (isCurrent()) {
        setResetting(false)
      }
    }
  }

  return (
    <section aria-label={t('adminFactorRegion')} className="border-border my-4 border-b pb-4">
      <div className="flex items-center justify-between gap-2">
        <h3 data-settings-section="" className="font-semibold">
          {t('adminFactorHeading')}
        </h3>
        <Button
          small
          label={t('adminFactorRefresh')}
          disabled={loading || resetting}
          onClick={() => setRevision((value) => value + 1)}
        />
      </div>
      {loading && <SkeletonList count={3} label={t('adminFactorLoading')} />}
      <AdminNotice message={error ? t(error) : null} />
      {status && (
        <>
          <dl className="mt-2 grid grid-cols-2 gap-1 text-sm">
            <dt>{t('adminUserTableAuthenticator')}</dt>
            <dd>{t(status.totpConfigured ? 'adminSecurityConfigured' : 'adminSecurityNotConfigured')}</dd>
            <dt>{t('adminFactorSecurityKeys')}</dt>
            <dd>{number.format(status.securityKeyCount)}</dd>
            <dt>{t('adminFactorRecoveryCodes')}</dt>
            <dd>{t(status.recoveryCodesAvailable ? 'adminFactorRecoveryAvailable' : 'adminFactorRecoveryNone')}</dd>
            <dt>{t('adminFactorMagicLink')}</dt>
            <dd>{t(status.magicLinkEnabled ? 'adminFactorMagicLinkEnabled' : 'adminFactorMagicLinkDisabled')}</dd>
            <dt>{t('trustedDevicesTitle')}</dt>
            <dd>{number.format(status.trustedDeviceCount)}</dd>
            <dt>{t('appPasswordTitle')}</dt>
            <dd>{number.format(status.appPasswordCount)}</dd>
            <dt>{t('adminFactorOpenSessions')}</dt>
            <dd>{number.format(status.openSessionCount)}</dd>
          </dl>
          <Button
            className="mt-3"
            small
            colorStyle="danger"
            label={t('adminFactorReset')}
            disabled={loading || resetting}
            onClick={() => void reset()}
          />
        </>
      )}
    </section>
  )
}

export default AdminUserMfa
