import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Switch from '@/Components/Switch/Switch'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import {
  getStripImageMetadataEnabled,
  setStripImageMetadataEnabled,
  subscribeStripImageMetadata,
} from '@/Utils/StripImageMetadataSetting'

/**
 * Standard Red Notes: privacy toggle controlling whether EXIF/GPS/metadata is
 * stripped from images before they are uploaded. Stored per-device in
 * localStorage and defaults ON.
 */
const FileUploadPrivacy: FunctionComponent = () => {
  const { t } = useTranslation('settings')
  const [enabled, setEnabled] = useState<boolean>(() => getStripImageMetadataEnabled())

  useEffect(() => {
    return subscribeStripImageMetadata(() => {
      setEnabled(getStripImageMetadataEnabled())
    })
  }, [])

  const toggle = useCallback(() => {
    const next = !getStripImageMetadataEnabled()
    setStripImageMetadataEnabled(next)
    setEnabled(next)
  }, [])

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('settingsFileUploadPrivacy')}</Title>
        <div className="flex justify-between gap-2 md:items-center">
          <div className="flex flex-col">
            <Subtitle>{t('settingsStripImageMetadata')}</Subtitle>
            <Text>{t('settingsStripImageMetadataDescription')}</Text>
          </div>
          <Switch onChange={toggle} checked={enabled}>
            <span className="sr-only">{t('settingsStripImageMetadata')}</span>
          </Switch>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(FileUploadPrivacy)
