import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { focusAssistantWindowIfOpen } from '@/Assistant/assistantWindow'

type Props = {
  application: WebApplication
}

const AssistantButton: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation('settings')
  const isOpen = application.paneController.panes.includes(AppPaneId.Assistant)
  const label = t('openAssistant')

  const handleClick = () => {
    // If the assistant is popped out into another window, bring that to the
    // front instead of opening a second copy here.
    if (focusAssistantWindowIfOpen()) {
      return
    }
    application.paneController.presentPane(AppPaneId.Assistant)
  }

  return (
    <StyledTooltip label={label} localizeLabel={false}>
      <button
        onClick={handleClick}
        className="flex h-full w-8 cursor-pointer items-center justify-center"
        aria-label={label}
        aria-pressed={isOpen}
      >
        <div className="h-5">
          <Icon type="assistant" className={classNames(isOpen && 'text-info', 'hover:text-info rounded')} />
        </div>
      </button>
    </StyledTooltip>
  )
}

export default observer(AssistantButton)
