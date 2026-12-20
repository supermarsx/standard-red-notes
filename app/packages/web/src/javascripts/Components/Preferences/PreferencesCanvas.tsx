import { FunctionComponent } from 'react'
import { observer } from 'mobx-react-lite'
import { PreferencesSessionController } from './Controller/PreferencesSessionController'
import PreferencesMenuView from './PreferencesMenuView'
import PaneSelector from './PaneSelector'
import { PreferencesProps } from './PreferencesProps'
import { FOCUSABLE_BUT_NOT_TABBABLE } from '@/Constants/Constants'
import { classNames } from '@standardrednotes/snjs'
import { WidePaneContext } from './PreferencesComponents/WidePaneContext'

type Props = PreferencesProps & {
  menu: PreferencesSessionController
  /**
   * In a narrow settings tab, switch between the menu and the selected pane.
   * Wider tabs show both columns.
   */
  mobileShowContent: boolean
  onSelectPane: () => void
}

const PreferencesCanvas: FunctionComponent<Props> = (props) => (
  <div className="flex min-h-0 flex-grow flex-col @min-[44rem]/settings:flex-row">
    <div
      className={classNames(
        'min-h-0 flex-grow overflow-auto @min-[44rem]/settings:flex @min-[44rem]/settings:flex-none',
        props.mobileShowContent ? 'hidden' : 'flex',
      )}
    >
      <PreferencesMenuView menu={props.menu} onSelectPane={props.onSelectPane} />
    </div>
    <div
      className={classNames(
        'min-h-0 min-w-0 flex-grow overflow-auto bg-(--preferences-background-color) @min-[44rem]/settings:block',
        props.mobileShowContent ? 'block' : 'hidden',
      )}
      tabIndex={FOCUSABLE_BUT_NOT_TABBABLE}
    >
      <WidePaneContext.Provider value={props.menu.isSelectedPaneWide}>
        <PaneSelector {...props} />
      </WidePaneContext.Provider>
    </div>
  </div>
)

export default observer(PreferencesCanvas)
