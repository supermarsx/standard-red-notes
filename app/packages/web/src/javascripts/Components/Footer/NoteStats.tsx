import { WebApplication } from '@/Application/WebApplication'
import { FunctionComponent } from 'react'
import { useNoteStats } from '@/Hooks/useNoteStats'
import { useTranslation } from 'react-i18next'
import StyledTooltip from '../StyledTooltip/StyledTooltip'

type Props = {
  application: WebApplication
}

const NoteStats: FunctionComponent<Props> = ({ application }) => {
  const stats = useNoteStats(application)
  const { t } = useTranslation(['notes', 'settings'])

  if (!stats) {
    return null
  }

  const words = t('wordCount', { count: stats.words })
  const characters = t('characterCount', { count: stats.characters })
  const paragraphs = t('paragraphCount', { count: stats.paragraphs })
  const lines = t('settings:footerLineCount', { count: stats.lines })
  const charactersNoSpaces = t('settings:footerCharacterCountNoSpaces', { count: stats.charactersNoSpaces })
  const compact = [words, characters, lines].join(' · ')
  const detail = [words, characters, charactersNoSpaces, lines, paragraphs].join('\n')

  return (
    <StyledTooltip label={detail} className="whitespace-pre-line" side="top" type="description" localizeLabel={false}>
      <div
        className="text-neutral flex items-center text-xs font-bold whitespace-nowrap select-none"
        role="status"
        aria-label={[words, characters, lines, paragraphs].join(' · ')}
        tabIndex={0}
      >
        <span className="lg:hidden">{words}</span>
        <span className="hidden lg:inline">{compact}</span>
      </div>
    </StyledTooltip>
  )
}

export default NoteStats
