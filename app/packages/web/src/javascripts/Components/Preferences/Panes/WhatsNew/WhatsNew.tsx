import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import PreferencesPane from '../../PreferencesComponents/PreferencesPane'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import { WebApplication } from '@/Application/WebApplication'
import { useEffect, useMemo, useState } from 'react'
import { Changelog } from '@standardrednotes/ui-services'
import { LinkButton, Subtitle, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { getSectionItems } from './getSectionItems'
import { isDesktopApplication } from '@/Utils'
import { compareSemVersions } from '@standardrednotes/snjs'
import { useTranslation } from 'react-i18next'

const WhatsNewSection = ({ items, sectionName }: { items: string[] | undefined; sectionName: string }) => {
  if (!items) {
    return null
  }
  return (
    <div>
      <Subtitle>{sectionName}</Subtitle>
      <ul className="list-inside">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

const WhatsNew = ({ application }: { application: WebApplication }) => {
  const { t } = useTranslation('settings')
  const [changelog, setChangelog] = useState<Changelog | null>(null)

  const appVersion = application.version
  const lastReadVersion = useMemo(() => application.changelogService.getLastReadVersion(), [application])

  useEffect(() => {
    application.changelogService.getChangelog().then(setChangelog).catch(console.error)
  }, [application])

  useEffect(() => {
    if (changelog) {
      application.changelogService.markAsRead()
    }
  }, [changelog, application])

  if (!changelog) {
    return <SkeletonList className="p-4" rowClassName="even:w-4/5" />
  }

  const firstValidVersionIndex = changelog.versions.findIndex(
    (version) => version.version && (getSectionItems(version, 'Bug Fixes') || getSectionItems(version, 'Features')),
  )

  return (
    <PreferencesPane>
      {changelog.versions.map((version, index) => {
        const bugFixes = getSectionItems(version, 'Bug Fixes')
        const features = getSectionItems(version, 'Features')

        if (!bugFixes && !features) {
          return null
        }

        if (!version.version) {
          return null
        }

        const isUnreadVersion = lastReadVersion && compareSemVersions(version.version, lastReadVersion) > 0

        const isLatest = index === firstValidVersionIndex
        const isDesktopEnvironment = isDesktopApplication()
        const showDownloadLink = isDesktopEnvironment && isLatest

        return (
          <PreferencesGroup key={version.version}>
            <div key={version.version}>
              <div className="flex justify-between">
                <div className="flex items-start">
                  <Title className="mb-3 flex">{version.version}</Title>
                  {version.version === appVersion && (
                    <div className="bg-info text-info-contrast ms-2 rounded px-2 py-1 text-[0.625rem] font-bold select-none">
                      {t('whatsNewYourVersion')}
                    </div>
                  )}
                  {isLatest && (
                    <div className="bg-success text-success-contrast ms-2 rounded px-2 py-1 text-[0.625rem] font-bold select-none">
                      {t('whatsNewLatestVersion')}
                    </div>
                  )}
                  {isUnreadVersion && (
                    <div className="bg-success text-success-contrast ms-2 rounded px-2 py-1 text-[0.625rem] font-bold select-none">
                      {t('whatsNewUnread')}
                    </div>
                  )}
                </div>
                {showDownloadLink && (
                  <LinkButton
                    label={t('whatsNewOpenDownloads')}
                    link={application.changelogService.getDesktopDownloadsUrl(version.version)}
                    className="mb-3"
                  />
                )}
              </div>
              <WhatsNewSection sectionName={t('whatsNewFeatures')} items={features} />
              {features && bugFixes && <HorizontalSeparator classes="my-4" />}
              <WhatsNewSection sectionName={t('whatsNewFixes')} items={bugFixes} />
            </div>
          </PreferencesGroup>
        )
      })}
    </PreferencesPane>
  )
}

export default WhatsNew
