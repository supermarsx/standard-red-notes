import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { isErrorResponse } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { confirmDialog } from '@standardrednotes/ui-services'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import i18n from '@/Internationalization/i18n'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesPane from '@/Components/Preferences/PreferencesComponents/PreferencesPane'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Spinner from '@/Components/Spinner/Spinner'
import { shareExpiresAt } from './shareExpiry'
import ShareLinksTable from './ShareLinksTable'

type Props = {
  application: WebApplication
}

type Share = {
  uuid: string
  type: string
  nickname: string | null
  createdAt: string
  revoked: boolean
  oneTimeView?: boolean
  viewExpiresMinutes?: number | null
  firstOpenedAt?: string | null
}

const Shares: FunctionComponent<Props> = ({ application }: Props) => {
  const { t } = useTranslation('sharing')
  const [shares, setShares] = useState<Share[]>([])
  const [loading, setLoading] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const deadlines = shares.map(shareExpiresAt).filter((value): value is number => value !== undefined && value > now)
    if (!deadlines.length) {
      return
    }
    const timeout = setTimeout(() => setNow(Date.now()), Math.min(2_147_483_647, Math.min(...deadlines) - now))
    return () => clearTimeout(timeout)
  }, [shares, now])

  const loadShares = useCallback(async () => {
    setLoading(true)
    try {
      const response = await application.legacyApi.listShares()
      if (!isErrorResponse(response)) {
        const data = (response as { data?: { shares?: Share[] } }).data
        setNow(Date.now())
        setShares(data?.shares ?? [])
      }
    } catch (error) {
      console.error(error)
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void loadShares()
  }, [loadShares])

  const handleRevoke = useCallback(
    async (shareId: string) => {
      const confirmed = await confirmDialog({
        text: () => i18n.t('sharing:linkRevokeConfirm'),
        title: () => i18n.t('sharing:linkRevokeTitle'),
        confirmButtonText: () => i18n.t('settings:adminSignupRevoke'),
      })
      if (!confirmed) {
        return
      }

      try {
        const response = await application.legacyApi.revokeShare(shareId)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('sharing:linkRevokeFailed') }))
          return
        }
        await loadShares()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('sharing:linkRevokeFailed') }))
      }
    },
    [application, loadShares],
  )

  return (
    <PreferencesPane>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('shareLinks')}</Title>
          <Text>{t('linkIntro')}</Text>

          <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
            <Subtitle className="text-warning">{t('linkWarningTitle')}</Subtitle>
            <Text className="mt-1">{t('linkWarning')}</Text>
          </div>

          <Text className="mt-2">{t('linkHow')}</Text>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        <PreferencesSegment>
          <Subtitle>{t('linkYourLinks')}</Subtitle>
          {loading && <Spinner className="mt-2 h-4 w-4" />}
          {!loading && shares.length === 0 && <Text className="mt-2">{t('linkNone')}</Text>}
          {shares.length > 0 && (
            <ShareLinksTable
              shares={shares}
              now={now}
              onRevoke={(id) => {
                void handleRevoke(id)
              }}
            />
          )}
        </PreferencesSegment>
      </PreferencesGroup>
    </PreferencesPane>
  )
}

export default observer(Shares)
