import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { WebApplication } from '@/Application/WebApplication'
import { useTranslation } from 'react-i18next'
import StyledTooltip from '../StyledTooltip/StyledTooltip'

type Props = {
  application: WebApplication
}

/**
 * Standard Red Notes: a quiet footer status counter of the total number of
 * notes (and folders and tags) in the account. Reads observable counts off the
 * navigation controller so it updates live as items are created/deleted —
 * `allNotesCount` is the total countable notes (the same figure shown for the
 * "Notes" smart view), independent of the current tag/folder selection.
 */
const NotesFolderCounter: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation(['settings', 'navigation'])
  const nav = application.navigationController
  const notes = nav.allNotesCount
  const folders = nav.folders.length
  const tags = nav.tags.length

  const counts = [t('footerNamedCount', { label: t('navigation:notes'), count: notes })]
  if (folders > 0) {
    counts.push(t('footerNamedCount', { label: t('navigation:folders'), count: folders }))
  }
  if (tags > 0) {
    counts.push(t('footerNamedCount', { label: t('navigation:tags'), count: tags }))
  }
  const label = counts.join(' · ')

  return (
    <StyledTooltip label={label} side="top" localizeLabel={false}>
      <div className="text-neutral text-xs font-bold whitespace-nowrap select-none">{label}</div>
    </StyledTooltip>
  )
}

export default observer(NotesFolderCounter)
