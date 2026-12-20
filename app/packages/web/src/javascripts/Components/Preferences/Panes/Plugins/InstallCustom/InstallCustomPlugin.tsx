import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { FunctionComponent, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import ConfirmCustomPlugin from './ConfirmCustomPlugin'
import PreferencesSegment from '../../../PreferencesComponents/PreferencesSegment'
import { settingsScrollBehavior } from '../../../PreferencesComponents/settingsScroll'
import { useApplication } from '@/Components/ApplicationProvider'
import { ThirdPartyFeatureDescription } from '@standardrednotes/snjs'
import { alertDialog } from '@standardrednotes/ui-services'
import { achievements, METRICS } from '@/Achievements'

type Props = {
  className?: string
}

const InstallCustomPlugin: FunctionComponent<Props> = ({ className = '' }) => {
  const { t, i18n } = useTranslation('settings')
  const application = useApplication()

  const [customUrl, setCustomUrl] = useState('')
  const [confirmablePlugin, setConfirmablePlugin] = useState<ThirdPartyFeatureDescription | undefined>(undefined)

  const confirmableEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (confirmablePlugin) {
      confirmableEnd.current?.scrollIntoView({ behavior: settingsScrollBehavior() })
    }
  }, [confirmablePlugin, confirmableEnd])

  const submitPluginUrl = async (url: string) => {
    const plugin = await application.pluginsService.getPluginDetailsFromUrl(url).catch((error: unknown) => {
      console.error(error)
      void alertDialog({ text: () => i18n.t('settings:pluginsDownloadFailed') })
      return undefined
    })
    if (plugin) {
      setConfirmablePlugin(plugin)
    }
  }

  const confirmPlugin = async (confirm: boolean) => {
    if (confirm && confirmablePlugin) {
      try {
        const installed = await application.pluginsService.installExternalPlugin(confirmablePlugin)
        if (installed) {
          achievements.markEvent(METRICS.pluginInstalled)
        }
      } catch (error) {
        console.error(error)
        void alertDialog({ text: () => i18n.t('settings:pluginsInstallFailed') })
        return
      }
    }
    setConfirmablePlugin(undefined)
    setCustomUrl('')
  }

  return (
    <div className={className}>
      <div>
        {!confirmablePlugin && (
          <PreferencesSegment>
            <div>
              <DecoratedInput
                placeholder={t('pluginsEnterUrl')}
                aria-label={t('pluginsEnterUrl')}
                value={customUrl}
                onChange={(value) => {
                  setCustomUrl(value)
                }}
              />
            </div>
            <Button
              hidden={customUrl.length === 0}
              disabled={customUrl.length === 0}
              className="mt-4 min-w-20"
              primary
              label={t('pluginsInstall')}
              onClick={() => submitPluginUrl(customUrl)}
            />
          </PreferencesSegment>
        )}
        {confirmablePlugin && (
          <PreferencesSegment>
            <ConfirmCustomPlugin plugin={confirmablePlugin} callback={confirmPlugin} />
            <div ref={confirmableEnd} />
          </PreferencesSegment>
        )}
      </div>
    </div>
  )
}

export default observer(InstallCustomPlugin)
