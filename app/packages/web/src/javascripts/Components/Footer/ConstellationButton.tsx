import { FunctionComponent } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { focusConstellationWindowIfOpen } from '../Constellation/constellationWindow'

type Props = {
  application: WebApplication
}

const ConstellationButton: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation('settings')
  const label = t('commandTitle_global-open-constellation')
  const activeViewTab = application.paneController.activeViewTab
  const isOpen = activeViewTab?.kind === 'pane' && activeViewTab.paneId === AppPaneId.Constellation

  const handleClick = () => {
    // If the constellation is popped out into another window, refocus it.
    if (focusConstellationWindowIfOpen()) {
      return
    }
    // Standard Red Notes: open the constellation graph as an editor TAB (like
    // Bookmarks/Templates) rather than a full column pane.
    application.paneController.openPaneTab(AppPaneId.Constellation)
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
          <Icon type="star-filled" className={classNames(isOpen && 'text-info', 'hover:text-info rounded')} />
        </div>
      </button>
    </StyledTooltip>
  )
}

export default observer(ConstellationButton)
