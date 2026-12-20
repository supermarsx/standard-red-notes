import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import { classNames } from '@standardrednotes/utils'
import Icon from '@/Components/Icon/Icon'
import { useApplication } from '@/Components/ApplicationProvider'
import { initialsForUser } from './avatarCore'
import { useStoredAvatar } from './useStoredAvatar'

type Props = {
  /** Email (or name) the initials fallback is derived from. */
  email?: string | null
  /** Pixel diameter of the circular avatar. */
  size?: number
  className?: string
}

/**
 * Reusable circular avatar. Renders, in priority order:
 *  1. the locally-stored profile picture (kept live via {@link useStoredAvatar}),
 *  2. the user's initials derived from their email, or
 *  3. the existing account icon when there's no email to derive initials from.
 *
 * Theme-consistent: uses the app's neutral `passive`/`default` surface palette so
 * the badge stays subtle in both light and dark themes (matching the footer's other
 * monochrome icons rather than standing out as a saturated accent), and inherits
 * sizing from the `size` prop so it fits both the compact footer button and the
 * larger Account-pane preview.
 */
export const AvatarBadge: FunctionComponent<Props & { image?: string | null }> = ({
  email,
  image,
  size = 24,
  className,
}) => {
  const { t } = useTranslation('settings')
  const dimension = { width: size, height: size }

  const wrapperClasses = classNames(
    'flex flex-shrink-0 items-center justify-center overflow-hidden rounded-full',
    className,
  )

  if (image) {
    return (
      <span className={wrapperClasses} style={dimension}>
        <img src={image} alt={t('avatarTitle')} className="h-full w-full object-cover" style={dimension} />
      </span>
    )
  }

  const initials = initialsForUser(email)

  if (initials !== '?') {
    return (
      <span
        className={classNames(wrapperClasses, 'bg-passive-2 text-foreground font-semibold uppercase')}
        style={{ ...dimension, fontSize: Math.max(10, Math.round(size * 0.42)) }}
        aria-label={t('avatarInitials')}
      >
        {initials}
      </span>
    )
  }

  return (
    <span className={classNames(wrapperClasses, 'bg-default text-neutral')} style={dimension}>
      <Icon type="account-circle" size="custom" className="h-full w-full" />
    </span>
  )
}

const Avatar: FunctionComponent<Props> = (props) => {
  const application = useApplication()
  const image = useStoredAvatar(application)
  return <AvatarBadge {...props} image={image} />
}

export default Avatar
