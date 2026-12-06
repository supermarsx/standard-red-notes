import { ChangeEvent, FunctionComponent, useCallback, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import Avatar from '@/Avatar/Avatar'
import {
  AvatarImageError,
  type AvatarImageErrorKey,
  processAndStoreAvatar,
  removeStoredAvatar,
} from '@/Avatar/avatarService'
import { useStoredAvatar } from '@/Avatar/useStoredAvatar'
import { ACCEPTED_IMAGE_TYPES, MAX_SOURCE_BYTES } from '@/Avatar/avatarCore'
import { formatBytes } from '@/Utils/StorageQuota'
import { Subtitle, Text, Title, SmallText } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { useTranslation } from 'react-i18next'

type Props = {
  application: WebApplication
}

const ProfilePicture: FunctionComponent<Props> = ({ application }) => {
  const { t, i18n } = useTranslation('settings')
  const inputRef = useRef<HTMLInputElement>(null)
  const avatar = useStoredAvatar(application)
  const [error, setError] = useState<AvatarImageErrorKey | 'avatarSaveFailed' | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)

  const user = application.sessions.getUser()
  const email = user?.email
  const size = formatBytes(MAX_SOURCE_BYTES, i18n.resolvedLanguage)

  const onPickClick = useCallback(() => {
    setError(null)
    inputRef.current?.click()
  }, [])

  const onFileSelected = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      // Allow re-picking the same file later.
      event.target.value = ''
      if (!file) {
        return
      }
      setError(null)
      setIsProcessing(true)
      try {
        await processAndStoreAvatar(application, file)
      } catch (caught) {
        setError(caught instanceof AvatarImageError ? caught.key : 'avatarSaveFailed')
      } finally {
        setIsProcessing(false)
      }
    },
    [application],
  )

  const onRemove = useCallback(() => {
    setError(null)
    try {
      removeStoredAvatar(application)
    } catch {
      setError('avatarSaveFailed')
    }
  }, [application])

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('avatarTitle')}</Title>
        <Text>{t('avatarDescription')}</Text>

        <div className="mt-3 flex items-center gap-4">
          <Avatar email={email} size={64} className="border-border border" />
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                label={t(avatar ? 'avatarChange' : 'avatarUpload')}
                onClick={onPickClick}
                disabled={isProcessing}
              />
              {avatar && <Button label={t('avatarRemove')} onClick={onRemove} disabled={isProcessing} />}
            </div>
            <Subtitle className="m-0">{isProcessing ? t('avatarProcessing') : t('avatarFormats', { size })}</Subtitle>
          </div>
        </div>

        {error && <Text className="text-danger mt-2">{t(error, { size })}</Text>}

        <SmallText className="text-passive-0 mt-3">{t('avatarDeviceOnly')}</SmallText>

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(',')}
          className="hidden"
          onChange={onFileSelected}
        />
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(ProfilePicture)
