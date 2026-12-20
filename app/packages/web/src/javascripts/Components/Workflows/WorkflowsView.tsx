import { forwardRef, ReactNode, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { classNames } from '@standardrednotes/utils'
import { ToastType } from '@standardrednotes/toast'
import { confirmDialog } from '@standardrednotes/ui-services'

import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import Button from '@/Components/Button/Button'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { ErrorBoundary } from '@/Utils/ErrorBoundary'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { useWorkflowsStatus } from './useWorkflowsStatus'
import { openExternalWorkflowsUrl, resolveWorkflowsPublicUrl } from './workflowsStatus'

type Props = {
  application: WebApplication
  className?: string
  id?: string
  children?: ReactNode
}

const WorkflowsView = forwardRef<HTMLDivElement, Props>(({ application, className, id, children }, ref) => {
  const { t, i18n } = useTranslation(['settings', 'files'])
  const { state, signedIn, refresh } = useWorkflowsStatus(application)
  const status = state.kind === 'loaded' ? state.status : undefined
  const apiHost = application.getHost.execute().getValue()
  const browserOrigin = typeof window === 'undefined' ? null : window.location.origin
  const publicUrl = resolveWorkflowsPublicUrl(status?.publicUrl ?? null, apiHost, browserOrigin)
  const available = status?.available === true && publicUrl !== null

  const openN8n = useCallback(async () => {
    if (!publicUrl) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:workflowsBadAddress') }))
      return
    }
    const confirmed = await confirmDialog({
      title: () => i18n.t('settings:workflowsOpenConfirm'),
      text: () => i18n.t('settings:workflowsOpenConfirmHelp'),
      confirmButtonText: () => i18n.t('settings:workflowsOpen'),
    })
    if (!confirmed) {
      return
    }
    openExternalWorkflowsUrl(publicUrl)
  }, [publicUrl, i18n])

  const renderBody = () => {
    if (!signedIn) {
      return <div className="text-passive-1 px-4 py-10 text-center text-sm">{t('workflowsSignIn')}</div>
    }
    if (state.kind === 'unknown' || state.kind === 'loading') {
      return (
        <SkeletonList
          count={4}
          className="p-4"
          rowClassName="first:h-5 first:w-48 last-of-type:h-24"
          label={t('workflowsLoading')}
        />
      )
    }
    if (state.kind === 'unavailable') {
      return (
        <div className="flex flex-col gap-3 p-4">
          <p className="text-passive-0 text-sm">{t('workflowsExplainer')}</p>
          <p className="text-passive-1 text-sm">{t('workflowsLoadFailed')}</p>
          <div>
            <Button label={t('files:tryAgain')} onClick={() => void refresh()} />
          </div>
        </div>
      )
    }
    if (!status?.enabled) {
      return (
        <div className="flex flex-col gap-3 p-4">
          <p className="text-passive-0 text-sm">{t('workflowsExplainer')}</p>
          <p className="text-warning text-sm font-semibold">{t('workflowsDisabled')}</p>
          <div>
            <Button label={t('files:tryAgain')} onClick={() => void refresh()} />
          </div>
        </div>
      )
    }

    return (
      <div className="flex flex-col gap-4 p-4">
        <p className="text-passive-0 text-sm">{t('workflowsExplainer')}</p>

        {!available ? (
          <div className="border-warning rounded border p-4" role="alert">
            <div className="font-semibold">{t('workflowsUnsafeTitle')}</div>
            <p className="text-passive-0 mt-1 text-sm">{t('workflowsUnsafeHelp')}</p>
          </div>
        ) : (
          <div className="border-border rounded border p-4">
            <div className="flex items-start gap-2">
              <Icon type="tune" className="text-info mt-0.5 flex-shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold">{t('workflowsManaged')}</div>
                <p className="text-passive-0 mt-1 text-sm">{t('workflowsNewTabHelp')}</p>
                <p className="text-passive-1 mt-2 text-xs break-all">
                  <bdi dir="ltr">{publicUrl}</bdi>
                </p>
              </div>
            </div>
            <div className="mt-3">
              <Button primary label={t('workflowsOpenNewTab')} onClick={() => void openN8n()} />
            </div>
          </div>
        )}

        <div className="border-warning rounded border p-4">
          <div className="font-semibold">{t('workflowsCredentialTitle')}</div>
          <p className="text-passive-0 mt-1 text-sm">{t('workflowsCredentialHelp')}</p>
        </div>
      </div>
    )
  }

  return (
    <div
      id={id}
      ref={ref}
      className={classNames(className, 'border-border bg-default flex h-full flex-col overflow-hidden border-s')}
    >
      <div className="border-border bg-contrast flex items-center justify-between border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="tune" className="text-info flex-shrink-0" />
          <span className="text-base font-bold">{t('workflows')}</span>
          {status?.enabled && (
            <span
              className={classNames(
                'rounded-full border px-2 py-0.5 text-xs font-semibold',
                available ? 'border-success text-success' : 'border-warning text-warning',
              )}
            >
              {t(available ? 'workflowsExternal' : 'workflowsNeedsConfig')}
            </span>
          )}
        </div>
        <StyledTooltip label={t('workflowsClose')} localizeLabel={false}>
          <button
            type="button"
            className="hover:bg-default rounded p-1"
            onClick={() => application.paneController.closeViewTab(AppPaneId.Workflows)}
            aria-label={t('workflowsClose')}
          >
            <Icon type="close" />
          </button>
        </StyledTooltip>
      </div>

      <div className="flex min-h-0 flex-grow flex-col overflow-y-auto">
        <ErrorBoundary region="workflows">{renderBody()}</ErrorBoundary>
      </div>
      {children}
    </div>
  )
})

WorkflowsView.displayName = 'WorkflowsView'

export default observer(WorkflowsView)
