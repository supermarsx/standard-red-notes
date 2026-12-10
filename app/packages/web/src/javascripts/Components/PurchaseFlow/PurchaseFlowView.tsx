import { WebApplication } from '@/Application/WebApplication'
import { PurchaseFlowPane } from '@/Controllers/PurchaseFlow/PurchaseFlowPane'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import CreateAccount from './Panes/CreateAccount'
import SignIn from './Panes/SignIn'
import { BrandLockup } from '@/Branding/BrandMark'
import Icon from '../Icon/Icon'

type PaneSelectorProps = {
  currentPane: PurchaseFlowPane
} & PurchaseFlowViewProps

type PurchaseFlowViewProps = {
  application: WebApplication
}

const PurchaseFlowPaneSelector: FunctionComponent<PaneSelectorProps> = ({ currentPane, application }) => {
  switch (currentPane) {
    case PurchaseFlowPane.CreateAccount:
      return <CreateAccount application={application} />
    case PurchaseFlowPane.SignIn:
      return <SignIn application={application} />
  }
}

const PurchaseFlowView: FunctionComponent<PurchaseFlowViewProps> = ({ application }) => {
  const { t } = useTranslation('common')
  const { currentPane } = application.purchaseFlowController

  return (
    <div className="z-purchase-flow bg-passive-super-light absolute top-0 left-0 flex h-full w-full items-center justify-center overflow-hidden">
      <div className="relative w-fit">
        <div className="rounded-0 border-border bg-default relative mb-4 w-full border border-solid px-8 py-8 md:rounded md:p-12">
          <button
            type="button"
            aria-label={t('close')}
            className="hover:bg-info-backdrop absolute end-4 top-4 rounded-full p-1"
            onClick={() => {
              application.purchaseFlowController.closePurchaseFlow()
            }}
          >
            <Icon type="close" className="text-neutral" />
          </button>
          <BrandLockup size={28} className="text-text mb-5 text-lg" />
          <PurchaseFlowPaneSelector currentPane={currentPane} application={application} />
        </div>
      </div>
    </div>
  )
}

export default observer(PurchaseFlowView)
